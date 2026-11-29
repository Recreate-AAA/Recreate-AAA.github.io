// Presentation-only arm ownership. Existing clips/targets/timing remain authoritative.
import * as THREE from 'three';
import {clamp,smoothstep} from './rng.js';
const states=new WeakMap(),sides=['Left','Right'],joints=['Arm','ForeArm','Hand'];
const names=sides.flatMap(side=>joints.map(joint=>side+joint));
const Y=new THREE.Vector3(0,1,0),X=new THREE.Vector3(1,0,0);
function state(m){let s=states.get(m);if(!s){s={last:null,reference:undefined,token:undefined,restore:null,solving:false};states.set(m,s);}return s;}
function worldFrames(m){m.root.updateMatrixWorld(true);return Object.fromEntries(names.filter(n=>m.bones[n]).map(n=>[n,m.bones[n].getWorldQuaternion(new THREE.Quaternion()).normalize()]));}
export function restoreStaffArmOwner(m){const s=states.get(m);if(s?.restore){for(const[n,q]of Object.entries(s.restore))m.bones[n].quaternion.copy(q);s.restore=null;m.root.updateMatrixWorld(true);}m.staffArmOwnership=null;}
export function resetStaffArmOwner(m){restoreStaffArmOwner(m);states.delete(m);}
export function ownsStaffArmAim(m,bone){return !!states.get(m)?.solving&&sides.some(side=>bone===m.bones[side+'Arm']||bone===m.bones[side+'ForeArm']);}
// Minimal SO(3) transport of an accepted frame onto its current solved bone axis.
// The exact-antipode gauge is its own transverse axis, never a world-up branch.
export function transportArmFrame(previous,direction,out=new THREE.Quaternion()){
 const q=previous.clone().normalize(),from=Y.clone().applyQuaternion(q),to=direction.clone().normalize(),dot=clamp(from.dot(to),-1,1),delta=new THREE.Quaternion();
 if(1+dot<Number.EPSILON)delta.setFromAxisAngle(X.clone().applyQuaternion(q).normalize(),Math.PI);
 else delta.setFromUnitVectors(from,to);
 return out.copy(delta).multiply(q).normalize();
}
export function composeStaffArmOwner(m,dt,token){
 const s=state(m);if(dt>0||s.reference===undefined||s.token!==token){s.reference=s.last;s.token=token;}
 if(!m.staff){s.last=worldFrames(m);return;}
 const p=m.staffPose,t=m.staffTarget,L=m.staff.userData.length,old=worldFrames(m),weights={},targets={},closed={};
 for(const side of sides){const left=side==='Left',hand=left?p.twoHand:p.rightHand,requested=left?t.twoHand:t.rightHand,free=left?m.freeLeftHand:m.freeRightHand;
  weights[side]=clamp(m.armIK*(free?1:hand),0,1);closed[side]=hand>(left?.9:.99)&&requested>.5;
  const marker=new THREE.Vector3(0,(p.gripT+(left?p.leftT:0))*L,0).applyMatrix4(m.staff.matrixWorld);
  if(free){const freeWorld=free.clone().applyMatrix4(m.tilt.matrix).applyMatrix4(m.root.matrixWorld);marker.lerp(freeWorld,1-smoothstep(.15,.70,hand));targets[side]={point:marker,kind:'existing-staff-free-blend'};}
  else if(closed[side]&&m.armIK>.99)targets[side]={point:marker,kind:'declared-closed-staff'};
 }
 const active=sides.some(side=>weights[side]>.01);
 if(active){
  // The untouched legacy positional result is the reversible baseline. Changes
  // below never become AnimationMixer input on the next frame/action/reset.
  s.restore=Object.fromEntries(names.filter(n=>m.bones[n]).map(n=>[n,m.bones[n].quaternion.clone()]));
  s.solving=true;
  try{for(const side of sides)if(targets[side]&&weights[side]>.01)m._ikArm(side,targets[side].point,m.armIK);}
  finally{s.solving=false;}
  const solved=worldFrames(m),aims=Object.fromEntries(names.filter(n=>m.bones[n]).map(n=>[n,new THREE.Vector3().setFromMatrixColumn(m.bones[n].matrixWorld,1).normalize()]));
  if(s.reference)for(const side of sides){const w=weights[side];if(w<=.01)continue;const arm=side+'Arm',fore=side+'ForeArm',hand=side+'Hand';if(!s.reference[arm]||!s.reference[fore]||!s.reference[hand])continue;
   const desired={};desired[arm]=transportArmFrame(s.reference[arm],aims[arm]);desired[fore]=transportArmFrame(s.reference[fore],aims[fore]);
   desired[hand]=desired[fore].clone().multiply(s.reference[fore].clone().invert()).multiply(s.reference[hand]).normalize();
   for(const name of[arm,fore,hand]){const bone=m.bones[name],world=solved[name].clone().slerp(desired[name],w).normalize(),inverse=bone.parent.getWorldQuaternion(new THREE.Quaternion()).normalize().invert();bone.quaternion.copy(inverse.multiply(world)).normalize();bone.updateMatrixWorld(true);}
  }
 }
 s.last=worldFrames(m);
 m.staffArmOwnership={weights,nominalClosed:closed,armIK:m.armIK,reference:!!s.reference,targets:Object.fromEntries(sides.map(side=>[side,targets[side]?{kind:targets[side].kind,point:targets[side].point.toArray()}:null]))};
}
