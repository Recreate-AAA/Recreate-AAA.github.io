import * as THREE from 'three';
import { DR, radiusAt, head3GroundConstraint, head3SocketFrame } from './dragon.js';
import { clamp, lerp, smoothstep } from './rng.js';
import { legBodyFrames } from './leg-pose.js';

// Elevated skull, chest below, distal body away on the ice. This changes the
// physical chain shared by rendering, hurtboxes and limb anchors.
function standingRearTarget(boss) {
  const weight=1;
  const P = boss.state.pos, ds = DR.DS, base = P.slice(), pl = boss.game.player.pos;
  const away = new THREE.Vector3(boss.seat.x - pl.x, 0, boss.seat.z - pl.z).normalize();
  if (away.lengthSq() < .5) away.set(0, 0, -1);
  const side = new THREE.Vector3(-away.z, 0, away.x);
  const rawNormal=new THREE.Vector3(base[3]-base[0],base[4]-base[1],base[5]-base[2]).normalize();
  const grounded=head3GroundConstraint(boss.state.head,rawNormal,{});
  const normal = new THREE.Vector3(0, -.7659214970696194, -.6429341026315474).applyQuaternion(grounded.quaternion).normalize();
  const previous = normal.clone(), previousOriginal = normal.clone();
  const original = new THREE.Vector3(), target = new THREE.Vector3(), direction = new THREE.Vector3();
  const axis = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const turn = (from, to, angle, out) => {
    axis.crossVectors(from, to);
    if (axis.lengthSq() < 1e-12) axis.crossVectors(from, side);
    if (axis.lengthSq() < 1e-12) axis.crossVectors(from, up);
    return out.copy(from).applyQuaternion(q.setFromAxisAngle(axis.normalize(), angle)).normalize();
  };
  let groundFailures = 0, minGroundGap = Infinity, maxNormalizedBend = 0;
  for (let i = 1; i < DR.N; i++) {
    const j = i * 3, a = j - 3, arc = (i - .5) * ds;
    original.set(base[j] - base[a], base[j + 1] - base[a + 1], base[j + 2] - base[a + 2]);
    const oldLength = original.length();
    if (oldLength > 1e-8) original.multiplyScalar(1 / oldLength); else original.copy(previousOriginal);
    const radius = radiusAt(i / (DR.N - 1));
    const bound = lerp(.41714514, 1.3 * radius, smoothstep(0, 1.6, i * ds));
    const turnRadius = Math.max(1.5, 1.8 * radius), length = lerp(oldLength, ds, weight);
    // Reserve the complete circular braking drop before leveling at the floor.
    const turnDrop = turnRadius * (1 - Math.cos(Math.asin(clamp(-previous.y, 0, 1))));
    const descendWeight = smoothstep(bound + turnDrop + .08, bound + turnDrop + .85, P[a + 1]);
    const wav = .32 * Math.sin(arc * Math.PI * 2 / 34) * smoothstep(2, 7, arc);
    target.copy(away).addScaledVector(side, wav).normalize().multiplyScalar(1 - descendWeight).addScaledVector(up, -descendWeight).normalize();
    if (i === 1) target.copy(normal);
    else if (arc < 1.5) {
      const t = smoothstep(0, 1.5, arc), angle = Math.acos(clamp(normal.dot(target), -1, 1));
      if (angle > 1e-8) turn(normal, target, angle * t, target); else target.copy(normal);
    }
    const between = Math.acos(clamp(original.dot(target), -1, 1));
    if (between < 1e-8) direction.copy(original); else turn(original, target, between * weight, direction);
    const oldTurn = i > 1 ? Math.acos(clamp(previousOriginal.dot(original), -1, 1)) : 0;
    const limit = lerp(Math.max(oldTurn, length / turnRadius), length / turnRadius, weight);
    if (i > 1) {
      const angle = Math.acos(clamp(previous.dot(direction), -1, 1));
      if (angle > limit) turn(previous, direction, limit, direction);
    }
    const floor = lerp(Math.min(base[j + 1], bound), bound, weight);
    const minY = (floor - P[a + 1]) / Math.max(length, 1e-8);
    if (direction.y < minY && i > 1) {
      const bendUp = up.clone().addScaledVector(previous, -previous.dot(up));
      if (bendUp.lengthSq() < 1e-12) bendUp.copy(side).addScaledVector(previous, -previous.dot(side));
      bendUp.normalize().multiplyScalar(Math.sin(limit)).addScaledVector(previous, Math.cos(limit)).normalize();
      if (bendUp.y >= minY) {
        let lo = 0, hi = 1;
        for (let k = 0; k < 14; k++) {
          const t = (lo + hi) / 2;
          if (direction.clone().lerp(bendUp, t).normalize().y < minY) lo = t; else hi = t;
        }
        direction.lerp(bendUp, hi).normalize();
      } else { groundFailures++; direction.copy(bendUp); }
    } else if (direction.y < minY) groundFailures++;
    P[j] = P[a] + direction.x * length;
    P[j + 1] = P[a + 1] + direction.y * length;
    P[j + 2] = P[a + 2] + direction.z * length;
    if (i > 1) maxNormalizedBend = Math.max(maxNormalizedBend, Math.acos(clamp(previous.dot(direction), -1, 1)) * bound / Math.max(length, 1e-8));
    previous.copy(direction); previousOriginal.copy(original);
    minGroundGap = Math.min(minGroundGap, P[j + 1] - floor);
  }
  boss.socketConstraints = { groundFailures, minGroundGap, maxNormalizedBend, morph: 'standing chest directions-and-lengths' };
}


function resample(P,length,firstLength){
 const N=P.length/3,source=P.slice(),cum=new Float64Array(N);
 for(let i=2;i<N;i++)cum[i]=cum[i-1]+Math.hypot(source[i*3]-source[i*3-3],source[i*3+1]-source[i*3-2],source[i*3+2]-source[i*3-1]);
 const step=(length-firstLength)/(N-2);let cursor=2;
 for(let i=2;i<N;i++){
  const distance=step*(i-1);while(cursor<N-1&&cum[cursor]<distance)cursor++;
  const a=(cursor-1)*3,b=cursor*3,span=Math.max(1e-9,cum[cursor]-cum[cursor-1]),t=(distance-cum[cursor-1])/span;
  for(let c=0;c<3;c++)P[i*3+c]=source[a+c]+(source[b+c]-source[a+c])*t;
 }
}

// Exact displayed section extents, using the same Catmull/transport/roll frames
// as Dragon. Floor rows change the physical Y nodes, never only the drawn mesh.
function floorRows(boss,project,scratch){
 const P=boss.state.pos,N=DR.N,normal=new THREE.Vector3(P[3]-P[0],P[4]-P[1],P[5]-P[2]).normalize();
 const frame=head3SocketFrame(boss.state.head,{normal},scratch.frame||={});
 const F=legBodyFrames(boss.state,frame,DR.DS,scratch.frames||={});let minimum=Infinity,largest=0;
 for(let k=0;k<F.count;k++){
  const r=Math.fround(radiusAt(k/(F.count-1))),ny=F.n[k*3+1],by=F.b[k*3+1];let offset=Infinity;
  for(let j=0;j<=26;j++){
   const a=j/26*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a),ca2=ca*ca;
   const rr=r*(ca>0?1.10+.20*ca2*ca2*ca2*ca2:.80+.06*(1-ca2));
   const rs=r*(.94+.12*(ca<.2?Math.min(1,(.2-ca)/.7):0));offset=Math.min(offset,ny*ca*rr+by*sa*rs);
  }
  const f=k/2,i=Math.min(N-2,Math.floor(f)),u=f-i,u2=u*u,u3=u2*u;
  const ids=[Math.max(0,i-1),i,i+1,Math.min(N-1,i+2)],weights=[.5*(-u+2*u2-u3),.5*(2-5*u2+3*u3),.5*(u+4*u2-3*u3),.5*(-u2+u3)];
  const centre=ids.reduce((v,id,j)=>v+weights[j]*P[id*3+1],0),gap=centre+offset;
  minimum=Math.min(minimum,gap);const deficit=.02-gap;largest=Math.max(largest,deficit);
  if(project&&deficit>0){
   const row=new Map();for(let j=0;j<4;j++)if(ids[j]>=2)row.set(ids[j],(row.get(ids[j])||0)+weights[j]);
   let norm=0;for(const w of row.values())norm+=w*w;
   if(norm>1e-12)for(const[id,w]of row)P[id*3+1]+=deficit*w/norm;
  }
 }
 return{minimum,largest,headFeasible:frame.feasible,capDegrees:frame.requestedCapBendDegrees};
}

export function standingRearSpine(boss,weight,dt=1/60){
 const P=boss.state.pos,N=DR.N,history=boss._standingRearFinal;
 if((boss.frozen||dt<=0)&&history){P.set(history.pos);return;}
 const raw=P.slice(),w=clamp(weight,0,1),scratch=boss._standingRearScratch||={};
 standingRearTarget(boss);const goal=P.slice();
 if(!boss._standingRearEntry){const source=history?.pos||raw;boss._standingRearEntry={pos:source.slice(),head:[source[0],source[1],source[2]]};}
 const entry=boss._standingRearEntry,base=entry.pos.slice(),dx=boss.seat.x-entry.head[0],dy=boss.seat.y-entry.head[1],dz=boss.seat.z-entry.head[2];
 for(let i=0;i<N;i++){base[i*3]+=dx;base[i*3+1]+=dy*(1-smoothstep(1.6,DR.FORE_U*DR.L,i*DR.DS));base[i*3+2]+=dz;}
 base[0]=boss.seat.x;base[1]=boss.seat.y;base[2]=boss.seat.z;
 const lengths=new Float64Array(N),yaw=new Float64Array(N),oldYaw=new Float64Array(N),newYaw=new Float64Array(N),height=new Float64Array(N),limits=new Float64Array(N);
 const oldDirection=new THREE.Vector3(),newDirection=new THREE.Vector3(),oldPrevious=new THREE.Vector3();
 const unwrap=(a,reference)=>a+Math.round((reference-a)/(Math.PI*2))*Math.PI*2;
 for(let i=1;i<N;i++){
  const j=i*3,a=j-3;oldDirection.set(base[j]-base[a],base[j+1]-base[a+1],base[j+2]-base[a+2]);newDirection.set(goal[j]-goal[a],goal[j+1]-goal[a+1],goal[j+2]-goal[a+2]);
  lengths[i]=lerp(oldDirection.length(),DR.DS,w);oldDirection.normalize();newDirection.normalize();
  oldYaw[i]=Math.atan2(oldDirection.x,-oldDirection.z);newYaw[i]=Math.atan2(newDirection.x,-newDirection.z);
  oldYaw[i]=unwrap(oldYaw[i],i>1?oldYaw[i-1]:oldYaw[i]);
  if(boss._standingRearGoalYaw)newYaw[i]=unwrap(newYaw[i],boss._standingRearGoalYaw[i]);else if(i>1)newYaw[i]=unwrap(newYaw[i],newYaw[i-1]);
  if(i>1){const oldAngle=history?.angles[i]??Math.acos(clamp(oldPrevious.dot(oldDirection),-1,1)),bound=Math.min(lengths[i-1],lengths[i])/Math.max(1.5,1.8*radiusAt(i/(N-1)));limits[i]=lerp(Math.max(oldAngle,bound),bound,w);}
  oldPrevious.copy(oldDirection);
 }
 const offset=boss._standingRearGoalYaw?0:unwrap(newYaw[1],oldYaw[1])-newYaw[1];
 if(!boss._standingRearGoalYaw)for(let i=1;i<N;i++)newYaw[i]+=offset;
 boss._standingRearGoalYaw=new Float64Array(newYaw);
 for(let i=0;i<N;i++){height[i]=lerp(base[i*3+1],goal[i*3+1],w);if(i)yaw[i]=lerp(oldYaw[i],newYaw[i],w);}
 oldDirection.set(base[3]-base[0],base[4]-base[1],base[5]-base[2]).normalize();newDirection.set(goal[3]-goal[0],goal[4]-goal[1],goal[5]-goal[2]).normalize();
 const rotation=new THREE.Quaternion().setFromUnitVectors(oldDirection,newDirection),part=new THREE.Quaternion().identity().slerp(rotation,w),first=oldDirection.applyQuaternion(part).normalize();
 const startGround=head3GroundConstraint(boss.state.head,first,scratch.startGround||={});first.copy(startGround.requiredSocketNormal);
 height[0]=base[1];height[1]=height[0]+first.y*lengths[1];yaw[1]=unwrap(Math.atan2(first.x,-first.z),yaw[1]);
 const projectHeight=()=>{
  for(let pass=0;pass<16;pass++){
   for(const backward of [false,true])for(let index=2;index<N;index++){
    const i=backward?N+1-index:index,d=height[i]-height[i-1],excess=Math.abs(d)-lengths[i];if(excess<=0)continue;
    const sign=Math.sign(d),wa=i-1<2?0:.5,wb=1-wa;height[i-1]+=sign*excess*wa;height[i]-=sign*excess*wb;
   }
   for(let i=1;i<N-1;i++){
    const a=(height[i]-height[i-1])/Math.max(lengths[i],1e-9),b=(height[i+1]-height[i])/Math.max(lengths[i+1],1e-9),pa=Math.asin(clamp(a,-1,1)),pb=Math.asin(clamp(b,-1,1)),diff=pb-pa,excess=Math.abs(diff)-limits[i+1];if(excess<=0)continue;
    const sign=Math.sign(diff),ga=sign/(lengths[i]*Math.max(.0001,Math.cos(pa))),gc=sign/(lengths[i+1]*Math.max(.0001,Math.cos(pb))),g=[ga,-ga-gc,gc],ids=[i-1,i,i+1];let norm=0;for(let j=0;j<3;j++)if(ids[j]>=2)norm+=g[j]*g[j];
    if(norm>1e-12)for(let j=0;j<3;j++)if(ids[j]>=2)height[ids[j]]-=excess*g[j]/norm;
   }
  }
 };
 const construct=()=>{
  P[0]=base[0];P[1]=height[0];P[2]=base[2];let previousPitch=Math.asin(clamp(first.y,-1,1)),previousYaw=yaw[1];
  for(let i=1;i<N;i++){
   const j=i*3,a=j-3,dy=height[i]-height[i-1],ratio=clamp(dy/Math.max(lengths[i],1e-9),-1,1),pitch=Math.asin(ratio),horizontal=Math.sqrt(Math.max(0,lengths[i]*lengths[i]-dy*dy));let angle=yaw[i];
   if(i>1){const denominator=Math.cos(previousPitch)*Math.cos(pitch),threshold=(Math.cos(limits[i])-Math.sin(previousPitch)*Math.sin(pitch))/Math.max(1e-12,denominator),allowed=Math.acos(clamp(threshold,-1,1));angle=clamp(angle,previousYaw-allowed,previousYaw+allowed);}
   P[j]=P[a]+Math.sin(angle)*horizontal;P[j+1]=height[i];P[j+2]=P[a+2]-Math.cos(angle)*horizontal;previousPitch=pitch;previousYaw=angle;
  }
 };
 let result,iterations=0;
 for(;iterations<32;iterations++){
  projectHeight();construct();result=floorRows(boss,false,scratch);
  if(result.minimum>=.01999)break;
  floorRows(boss,true,scratch);for(let i=2;i<N;i++)height[i]=P[i*3+1];
 }
 let arc=0,maxLinkError=0,linkResidual=0;for(let i=1;i<N;i++){const j=i*3,d=Math.hypot(P[j]-P[j-3],P[j+1]-P[j-2],P[j+2]-P[j-1]);arc+=d;maxLinkError=Math.max(maxLinkError,Math.abs(d-DR.DS));linkResidual=Math.max(linkResidual,Math.abs(d-lengths[i]));}
 boss.socketConstraints={morph:'standing absolute height and unwrapped horizontal yaw',weight:w,iterations:iterations+1,minGroundGap:result.minimum,groundFailures:result.minimum<0?1:0,headFeasible:result.headFeasible,capDegrees:result.capDegrees,arcLength:arc,maxLinkError,linkResidual,yawBranch:{oldFirst:oldYaw[1],goalFirst:newYaw[1],offset,oldLast:oldYaw[N-1],goalLast:newYaw[N-1],plannedLast:yaw[N-1]},goalSamples:[1,8,16,24,46,95].map(i=>({i,p:Array.from(goal.slice(i*3,i*3+3))})),firstNormal:first.toArray()};
}


// Read only the FINAL physical chain after all same-tick head/ground reactions.
// Retain branch/turn history, never renderer geometry or recorded poses.
export function rememberStandingRearFinal(boss){
 const P=boss.state.pos,N=DR.N,h=boss._standingRearFinal||={pos:new Float32Array(P.length),yaw:new Float64Array(N),angles:new Float64Array(N),initialized:false};
 const a=new THREE.Vector3(),previous=new THREE.Vector3();
 for(let i=1;i<N;i++){
  const j=i*3;a.set(P[j]-P[j-3],P[j+1]-P[j-2],P[j+2]-P[j-1]);
  let angle=Math.atan2(a.x,-a.z),reference=h.initialized?h.yaw[i]:(i>1?h.yaw[i-1]:angle);
  if(a.x*a.x+a.z*a.z<1e-12)angle=reference;else angle+=Math.round((reference-angle)/(Math.PI*2))*Math.PI*2;
  h.yaw[i]=angle;a.normalize();h.angles[i]=i>1?Math.acos(clamp(previous.dot(a),-1,1)):0;previous.copy(a);
 }
 h.pos.set(P);h.initialized=true;h.clock=boss.clock;
 if(!(boss.tracks.rear>.001)){boss._standingRearGoalYaw=null;boss._standingRearEntry=null;}
}
