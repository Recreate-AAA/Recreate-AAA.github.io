// Sparse windup-only lightning. Separate fixed pool/stream; no PointLight or gameplay mutation.
import * as THREE from 'three';
import { DR } from './dragon.js';
import { mulberry32 } from './rng.js';
const SEGMENTS=16, LIFE=.10, PERIOD=.30, WIDTH=.02, GROUND=.08;
class BiteWindupLeader {
  constructor(game) {
    this.game=game; this.group=new THREE.Group(); this.group.name='bite-windup-leader';
    this.positions=new Float32Array((SEGMENTS+1)*4*3);
    this.colors=new Float32Array((SEGMENTS+1)*4*4);
    this.indices=new Uint16Array(SEGMENTS*12);
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(this.positions,3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aCol',new THREE.BufferAttribute(this.colors,4).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(this.indices,1));
    for(let layer=0;layer<2;layer++)for(let j=0;j<SEGMENTS;j++){
      const v=layer*(SEGMENTS+1)*2+j*2, k=layer*SEGMENTS*6+j*6;
      this.indices.set([v,v+1,v+2,v+1,v+3,v+2],k);
    }
    const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
      blending:THREE.AdditiveBlending,side:THREE.DoubleSide,fog:false,
      vertexShader:'attribute vec4 aCol; varying vec4 vCol; void main(){vCol=aCol;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`varying vec4 vCol; void main(){gl_FragColor=vec4(vCol.rgb,vCol.a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`});
    this.mesh=new THREE.Mesh(geo,material);this.mesh.frustumCulled=false;this.mesh.renderOrder=32;
    this.group.add(this.mesh);game.scene.add(this.group);
    this.points=Array.from({length:SEGMENTS+1},()=>new THREE.Vector3());
    this.jitter=new Float64Array((SEGMENTS+1)*2);this.top=new THREE.Vector3();this.bottom=new THREE.Vector3();
    this.tangent=new THREE.Vector3();this.view=new THREE.Vector3();this.side=new THREE.Vector3();
    this.reset();
  }
  reset(){this.age=0;this.duration=0;this.pulseAge=LIFE;this.nextPulse=0;this.pulses=0;
    this.random=mulberry32(0x5b17eade);this.randomCalls=0;this.enabled=true;this.group.visible=true;this.active=false;
    this.mesh.geometry.setDrawRange(0,0);}
  start(duration=.5){if(!Number.isFinite(duration)||duration<=0)throw Error('Invalid leader duration');
    this.reset();this.duration=duration;this.active=true;}
  setEnabled(value){this.enabled=!!value;this.group.visible=this.enabled;}
  sampleTop(){
    const d=this.game.dragon,a=d.trunk.geometry.attributes.position.array;
    const ring=Math.round(DR.FORE_U*(d.rings-1)), stride=d.radial+1;
    let best=Infinity,at=-1;
    for(let j=0;j<stride;j++){const k=(ring*stride+j)*3;if(a[k+1]<best){best=a[k+1];at=k;}}
    if(at<0||!Number.isFinite(best))return false;
    this.top.set(a[at],a[at+1],a[at+2]).applyMatrix4(d.trunk.matrixWorld);
    return Number.isFinite(this.top.x)&&Number.isFinite(this.top.y)&&Number.isFinite(this.top.z)&&this.top.y>GROUND;
  }
  step(dt){
    if(!Number.isFinite(dt)||dt<0)throw Error('Invalid leader time');if(dt===0)return;
    if(this.game.state!=='fight'){if(this.active)this.reset();return;}
    if(!this.active)return;
    this.pulseAge+=dt;
    if(this.age>=this.nextPulse&&this.nextPulse<this.duration){
      this.nextPulse+=PERIOD;
      if(this.sampleTop()){
        this.bottom.set(this.top.x,GROUND,this.top.z);this.pulseAge=0;this.pulses++;
        for(let i=0;i<=SEGMENTS;i++)for(let j=0;j<2;j++){
          this.jitter[i*2+j]=(this.random()*2-1)*.12;this.randomCalls++;
        }
      }
    }
    this.age+=dt;
    if(this.age>=this.duration&&this.pulseAge>=LIFE){this.active=false;this.mesh.geometry.setDrawRange(0,0);}
  }
  render(camera){
    this.group.visible=this.enabled;
    if(!this.active||this.pulseAge>=LIFE||!this.sampleTop()){this.mesh.geometry.setDrawRange(0,0);return;}
    const fade=Math.pow(Math.max(0,1-this.pulseAge/LIFE),.6);
    for(let i=0;i<=SEGMENTS;i++){
      const u=i/SEGMENTS,p=this.points[i];p.copy(this.top).lerp(this.bottom,u);
      const w=Math.sin(Math.PI*u);p.x+=this.jitter[i*2]*w;p.z+=this.jitter[i*2+1]*w;
    }
    for(let layer=0;layer<2;layer++)for(let i=0;i<=SEGMENTS;i++){
      const p=this.points[i],a=this.points[Math.max(0,i-1)],b=this.points[Math.min(SEGMENTS,i+1)];
      this.tangent.subVectors(b,a);this.view.subVectors(camera.position,p);this.side.crossVectors(this.tangent,this.view);
      const width=WIDTH*(layer===0?5:1)*Math.sin(Math.PI*i/SEGMENTS);this.side.multiplyScalar(width/(this.side.length()||1));
      const v=(layer*(SEGMENTS+1)+i)*2;
      const rgb=layer===0?[.38,.68,1.5]:[1.5,1.75,2.2],alpha=fade*(layer===0?.24:.90);
      for(let sign=0;sign<2;sign++){
        const k=(v+sign)*3,c=(v+sign)*4,s=sign?1:-1;
        this.positions[k]=p.x+s*this.side.x;this.positions[k+1]=p.y+s*this.side.y;this.positions[k+2]=p.z+s*this.side.z;
        this.colors[c]=rgb[0];this.colors[c+1]=rgb[1];this.colors[c+2]=rgb[2];this.colors[c+3]=alpha;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate=true;this.mesh.geometry.attributes.aCol.needsUpdate=true;
    this.mesh.geometry.setDrawRange(0,this.indices.length);
  }
  report(){return {active:this.active,age:this.age,duration:this.duration,pulseAge:this.pulseAge,pulses:this.pulses,
    randomCalls:this.randomCalls,nextPulse:this.nextPulse,top:this.top.toArray(),bottom:this.bottom.toArray(),
    drawIndices:this.mesh.geometry.drawRange.count,width:WIDTH,life:LIFE,period:PERIOD,pointLights:0};}
}
export function createBiteWindupLeader(game){
  // Three object UUID allocation must not consume the encounter's global stream.
  const previous=Math.random;Math.random=mulberry32(0xb17e10ad);
  try{return new BiteWindupLeader(game);}finally{Math.random=previous;}
}
