import * as THREE from 'three';
import { clamp, smoothstep } from './rng.js';
import { PAW_ANKLE, PAW_HULL } from './paw-bind.js';
import { LEG_QUERY_RADII } from './leg-query.js';
const UP = new THREE.Vector3(0,1,0);
export const LEG_LENGTHS = { fore: [1.75, 1.75], hind: [1.95, 1.85] };
export const PAW_WRIST_HEIGHT = PAW_ANKLE[1];

// Same actual Catmull samples, Float32 storage and unrolled cap-frame transport
// as Dragon. Physical foot placement and displayed shoulders use one convention.
export function legBodyFrames(state, frame, ds, out={}) {
  const P=state.pos,N=P.length/3,sub=2,count=(N-1)*sub+1;
  for(const key of ['p','t','n','b'])if(out[key]?.length!==count*3)out[key]=new Float32Array(count*3);
  for(let k=0;k<count;k++){
    const f=k/sub,i=Math.min(N-2,Math.floor(f)),u=f-i,u2=u*u,u3=u2*u;
    for(let c=0;c<3;c++){
      const a=P[Math.max(0,i-1)*3+c],b=P[i*3+c],d=P[(i+1)*3+c],e=P[Math.min(N-1,i+2)*3+c];
      out.p[k*3+c]=.5*(2*b+(-a+d)*u+(2*a-5*b+4*d-e)*u2+(-a+3*b-3*d+e)*u3);
    }
  }
  const t=new THREE.Vector3(),previous=new THREE.Vector3(),n=new THREE.Vector3(),rolled=new THREE.Vector3(),b=new THREE.Vector3(),q=new THREE.Quaternion();
  for(let k=0;k<count;k++){
    const a=Math.max(0,k-1)*3,d=Math.min(count-1,k+1)*3;
    t.set(out.p[a]-out.p[d],out.p[a+1]-out.p[d+1],out.p[a+2]-out.p[d+2]);
    if(t.lengthSq()<1e-12)t.copy(previous.lengthSq()>.5?previous:UP);else t.normalize();
    if(!k){
      if(frame)t.copy(frame.normal).negate();
      n.copy(frame?frame.dorsal:UP).addScaledVector(t,-(frame?frame.dorsal:UP).dot(t));
      if(n.lengthSq()<1e-8)n.set(1,0,0).addScaledVector(t,-t.x);
    }else{
      if(previous.dot(t)<-1+1e-6)q.setFromAxisAngle(n,Math.PI);else q.setFromUnitVectors(previous,t);
      n.applyQuaternion(q);
    }
    n.addScaledVector(t,-n.dot(t)).normalize();previous.copy(t);
    const roll=state.roll[Math.min(N-1,Math.round(k/sub))]*(frame?smoothstep(0,1.6,k*ds/sub):1);
    b.crossVectors(t,n);rolled.copy(n).multiplyScalar(Math.cos(roll)).addScaledVector(b,Math.sin(roll));b.crossVectors(t,rolled).normalize();
    t.toArray(out.t,k*3);rolled.toArray(out.n,k*3);b.toArray(out.b,k*3);
  }
  out.count=count;return out;
}

export function legSocket(frames,u,r,side,out={}){
  for(const key of ['hip','t','n','b'])out[key] ||= new THREE.Vector3();
  const k=Math.min(frames.count-1,Math.max(0,Math.round(u*(frames.count-1))))*3;
  out.t.fromArray(frames.t,k);out.n.fromArray(frames.n,k);out.b.fromArray(frames.b,k);
  out.hip.fromArray(frames.p,k).addScaledVector(out.b,side*r*.62).addScaledVector(out.n,-r*.38);return out;
}

function supportHeight(q){
  const up=UP.clone().applyQuaternion(q.clone().invert());let minimum=Infinity;
  for(let i=0;i<PAW_HULL.length;i+=3)minimum=Math.min(minimum,up.x*PAW_HULL[i]+up.y*PAW_HULL[i+1]+up.z*PAW_HULL[i+2]);
  return minimum;
}

// Rotate only the two-bone pole around the unchanged hip/ankle line. This
// is the nearest point on the exact knee circle whose elbow surface clears ice.
export function supportKneeFloor(hip,knee,ankle,A,B,out={}){
 const minimumY=LEG_QUERY_RADII.elbow+.004,beforeY=knee.y;
 out.active=beforeY<minimumY;out.beforeY=beforeY;out.requiredY=minimumY;out.feasible=true;out.reactionDegrees=0;
 if(!out.active){out.afterY=beforeY;return out;}
 const direction=ankle.clone().sub(hip),distance=direction.length();
 if(distance<1e-9){out.feasible=false;out.afterY=beforeY;return out;}
 direction.multiplyScalar(1/distance);
 const along=(A*A-B*B+distance*distance)/(2*distance),height=Math.sqrt(Math.max(0,A*A-along*along));
 const centre=hip.clone().addScaledVector(direction,along),oldPole=knee.clone().sub(centre).normalize();
 const upward=UP.clone().addScaledVector(direction,-direction.y),vertical=upward.length();
 if(height<1e-9||vertical<1e-9){out.feasible=false;out.afterY=beforeY;return out;}
 upward.multiplyScalar(1/vertical);
 const required=(minimumY-centre.y)/(height*vertical);out.feasible=required<=1+1e-9;
 const y=clamp(required,-1,1),side=oldPole.clone().addScaledVector(upward,-oldPole.dot(upward));
 if(side.lengthSq()<1e-12)side.crossVectors(direction,upward);side.normalize();
 const pole=upward.multiplyScalar(y).addScaledVector(side,Math.sqrt(Math.max(0,1-y*y))).normalize();
 out.reactionDegrees=Math.acos(clamp(oldPole.dot(pole),-1,1))*180/Math.PI;
 knee.copy(centre).addScaledVector(pole,height);out.afterY=knee.y;return out;
}

// L.foot is the sole-plane pivot beneath the model origin (same XZ), whose Y is
// the actual lowest indexed claw surface. The pose owns root/wrist/knee, so the
// renderer never replaces the target or adds an upright wrist after simulation.
export function solveLegPose(L,frame,{fore,side,lie,dt=0,snap=false},out={}){
  for(const key of ['hip','knee','ankle','root','contact','up','forward'])out[key] ||= new THREE.Vector3();
  out.quaternion ||= new THREE.Quaternion();
  const hip=out.hip.copy(frame.hip),contact=L.foot,rest=clamp(lie||0,0,1),planted=L.planted>.5;
  const forward=out.forward.copy(frame.t);
  if(planted)forward.y=0;
  if(forward.lengthSq()<1e-8)forward.set(0,0,1);else forward.normalize();
  const outward=frame.b.clone().multiplyScalar(side);
  const up=out.up;
  if(planted){
    outward.y=0;outward.addScaledVector(forward,-outward.dot(forward)).normalize();
    const angle=rest*75*Math.PI/180;
    up.copy(UP).multiplyScalar(Math.cos(angle)).addScaledVector(outward,-Math.sin(angle)).normalize();
  }else { up.copy(hip).sub(contact); if(up.lengthSq()<1e-10)up.copy(UP);else up.normalize(); }
  forward.addScaledVector(up,-forward.dot(up));
  if(forward.lengthSq()<1e-8)forward.copy(frame.b).cross(up);
  if(forward.lengthSq()<1e-8)forward.set(1,0,0).addScaledVector(up,-up.x);
  if(forward.lengthSq()<1e-8)forward.set(0,0,1).addScaledVector(up,-up.z);
  forward.normalize();
  const x=new THREE.Vector3().crossVectors(up,forward).normalize();forward.crossVectors(x,up).normalize();
  const desiredQuaternion=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,up,forward));
  if(!out.initialized||snap)out.quaternion.copy(desiredQuaternion);
  else out.quaternion.slerp(desiredQuaternion,1-Math.exp(-10*Math.max(0,dt)));
  out.initialized=true;
  const minimum=supportHeight(out.quaternion),offset=new THREE.Vector3().fromArray(PAW_ANKLE).applyQuaternion(out.quaternion);offset.y-=minimum;
  const [A,B]=fore?LEG_LENGTHS.fore:LEG_LENGTHS.hind,maxDistance=(A+B)*.985;
  // Genuine reachable placement changes physical sole targets, rather than
  // clamping a displayed ankle away from its model. Sole altitude stays exact.
  let dx=contact.x+offset.x-hip.x,dz=contact.z+offset.z-hip.z,dy=contact.y+offset.y-hip.y;
  const before=contact.clone();
  if(Math.abs(dy)>maxDistance*.995){contact.y=Math.max(0,hip.y-offset.y+Math.sign(dy)*maxDistance*.995);dy=contact.y+offset.y-hip.y;}
  const horizontal=Math.hypot(dx,dz),available=Math.sqrt(Math.max(.0001,maxDistance*maxDistance-dy*dy));
  if(horizontal>available){const f=available/horizontal;contact.x=hip.x+dx*f-offset.x;contact.z=hip.z+dz*f-offset.z;}
  const minimumDistance=Math.abs(A-B)+.0001,minimumHorizontal=Math.sqrt(Math.max(0,minimumDistance*minimumDistance-dy*dy));
  dx=contact.x+offset.x-hip.x;dz=contact.z+offset.z-hip.z;
  if(Math.hypot(dx,dz)<minimumHorizontal){const outDir=frame.b.clone().setY(0).normalize().multiplyScalar(side);contact.x=hip.x+outDir.x*(minimumHorizontal+.0001)-offset.x;contact.z=hip.z+outDir.z*(minimumHorizontal+.0001)-offset.z;}
  out.contact.copy(contact);out.root.copy(contact);out.root.y-=minimum;out.ankle.copy(out.root).add(new THREE.Vector3().fromArray(PAW_ANKLE).applyQuaternion(out.quaternion));
  const direction=out.ankle.clone().sub(hip);let distance=direction.length();
  direction.multiplyScalar(1/Math.max(distance,1e-9));
  const along=(A*A-B*B+distance*distance)/(2*Math.max(distance,1e-9)),height=Math.sqrt(Math.max(0,A*A-along*along));
  const reference=frame.t.clone().multiplyScalar(fore?-.8:.9).addScaledVector(frame.b,side*.75).addScaledVector(frame.n,.25);
  const pole=reference.clone().addScaledVector(direction,-reference.dot(direction));
  if(pole.lengthSq()<1e-10)pole.crossVectors(direction,UP);
  if(pole.lengthSq()<1e-10)pole.copy(frame.b).addScaledVector(direction,-frame.b.dot(direction));
  if(pole.lengthSq()<1e-10)pole.set(1,0,0).addScaledVector(direction,-direction.x);
  pole.normalize();
  const flat=new THREE.Vector3().crossVectors(UP,direction);
  if(flat.lengthSq()<1e-10)flat.copy(frame.t).setY(0);
  if(flat.lengthSq()<1e-10)flat.copy(frame.b).setY(0);
  flat.normalize();
  const preferred=frame.t.clone().multiplyScalar(fore?-1:1);
  if(flat.dot(preferred)<0)flat.negate();
  const angle=Math.atan2(direction.dot(new THREE.Vector3().crossVectors(pole,flat)),clamp(pole.dot(flat),-1,1));
  pole.applyAxisAngle(direction,angle*rest).normalize();
  out.knee.copy(hip).addScaledVector(direction,along).addScaledVector(pole,height);
  out.kneeFloor=supportKneeFloor(hip,out.knee,out.ankle,A,B,out.kneeFloor||{});
  out.reachCorrection=before.distanceTo(contact);out.restWeight=rest;out.soleMinimumY=contact.y;
  out.upperLength=hip.distanceTo(out.knee);out.lowerLength=out.knee.distanceTo(out.ankle);
  out.valid=[...out.hip.toArray(),...out.knee.toArray(),...out.ankle.toArray(),...out.root.toArray(),...out.quaternion.toArray()].every(Number.isFinite)&&Math.abs(out.upperLength-A)<.0001&&Math.abs(out.lowerLength-B)<.0001;
  return out;
}
