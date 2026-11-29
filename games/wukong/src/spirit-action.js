// Visual authoring on the 2.45-second action's NORMALIZED state phase.
// No encounter clock, camera, target positions, input tape or damage settings.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const KEYS=[
 // cut phase, right/up/forward grip, continuous yaw, pitch
 [0,-.26,1.42,.28,-20,76],
 [.28,-.16,1.16,.34,-100,3],
 [.58,.56,1.13,.19,-260,-1],
 [1,.38,.96,.42,-475,-12],
];
export function spiritVisualPose(actionPhase) {
 const p=clamp(actionPhase,0,1),cut=smooth(1.55/2.45,1.90/2.45,p),charge=smooth(.45/2.45,1.55/2.45,p),recover=smooth(1.90/2.45,2.15/2.45,p);
 let a=KEYS[0],b=KEYS[1];for(let i=1;i<KEYS.length;i++)if(cut<=KEYS[i][0]){a=KEYS[i-1];b=KEYS[i];break;}
 const blend=smooth(a[0],b[0],cut),pose=a.slice(1).map((v,i)=>mix(v,b[i+1],blend));
 // Actual own-rig inspection: active 2.1–2.65s contains the committed cut;
 // the original first .3s remains an upright lead-in of the 6.583s clip.
 const clipTime=p<1.55/2.45?mix(.85,2.10,charge):p<1.90/2.45?mix(2.10,2.65,cut):mix(2.65,3.65,recover);
 return {phase:p,cut,charge,recover,grip:pose.slice(0,3),yaw:pose[3],pitch:pose[4],clipTime,trail:p>1.55/2.45&&p<2.00/2.45};
}
