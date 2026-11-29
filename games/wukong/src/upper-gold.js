// One explicit artistic gold-cloth transfer. Source display radiance is not recovered albedo.
// Original geometry/UV, skin/hair/procedural materials and all normal/ORM channels remain authoritative.
import * as THREE from 'three';
import {mulberry32} from './rng.js';
const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
export async function prepareUpperGold(scene,{amount=1}={}){
 const [field,bytes]=await Promise.all([fetch(new URL('./upper-cloth-field.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Uppercloth field missing');return r.json();}),fetch(new URL('./upper-cloth-mask.f32',import.meta.url)).then(r=>{if(!r.ok)throw Error('Uppercloth mask missing');return r.arrayBuffer();})]);
 if(await digest(bytes)!==field.maskSHA256)throw Error('Uppercloth mask hash mismatch');
 const mask=new Float32Array(bytes);if(mask.length!==field.vertexCount||!mask.every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw Error('Invalid uppercloth field');
 const control={amount:{value:amount},maskView:{value:0},dielectric:{value:1},rows:[],field,policy:{sourceMaterialExact:false,originalMapPayloadsExact:true,originalNormalORMMapsAndUVExact:true,fieldDielectricOverrideExplicit:true,geometryAndRigExact:true,artisticColorHypothesis:true}};
 const globalRandom=Math.random;Math.random=mulberry32(824413);
 try{scene.traverse(mesh=>{
  if(!mesh.isSkinnedMesh)return;const original=mesh.material;
  if(Array.isArray(original)||original.name!==field.materialName)return;
  const geometry=mesh.geometry;
  if(geometry.attributes.position.count!==field.vertexCount||geometry.index?.count!==field.indexCount||original.map?.channel!==0||!original.normalMap||!original.roughnessMap||!original.metalnessMap)throw Error('Uppercloth model/material contract differs');
  geometry.setAttribute('upperGoldRegion',new THREE.BufferAttribute(mask.slice(),1));
  const material=original.clone(),before=original.onBeforeCompile,key=original.customProgramCacheKey.bind(original);
  material.onBeforeCompile=function(shader,renderer){
   before.call(this,shader,renderer);shader.uniforms.uUpperGoldAmount=control.amount;shader.uniforms.uUpperGoldMaskView=control.maskView;shader.uniforms.uUpperClothDielectric=control.dielectric;shader.uniforms.uUpperGoldPalette={value:new THREE.Vector3(...field.paletteLinearRGB)};shader.uniforms.uUpperGoldMedian={value:field.currentFieldAreaWeightedMedianLuma};
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float upperGoldRegion; varying float vUpperGoldRegion;').replace('#include <begin_vertex>','#include <begin_vertex>\nvUpperGoldRegion=upperGoldRegion;');
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vUpperGoldRegion; uniform float uUpperGoldAmount; uniform float uUpperGoldMaskView; uniform float uUpperClothDielectric; uniform vec3 uUpperGoldPalette; uniform float uUpperGoldMedian;')
    .replace('#include <map_fragment>',`#include <map_fragment>
     float upperL=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
     float upperWarm=smoothstep(.005,.025,min(diffuseColor.r,diffuseColor.g)-diffuseColor.b);
     float upperDarkProtect=smoothstep(.009,.025,upperL);
     vec3 upperSRGB=mix(diffuseColor.rgb*12.92,1.055*pow(max(diffuseColor.rgb,vec3(0.0)),vec3(1.0/2.4))-.055,step(vec3(.0031308),diffuseColor.rgb));
     float upperRG=upperSRGB.r/max(.001,upperSRGB.g),upperBG=upperSRGB.b/max(.001,upperSRGB.g);
     float upperOlive=smoothstep(1.02,1.10,upperRG)*(1.-smoothstep(1.35,1.48,upperRG))*smoothstep(.10,.25,upperBG)*(1.-smoothstep(.78,.95,upperBG));
     float upperWeight=clamp(vUpperGoldRegion*upperOlive*upperWarm*upperDarkProtect,0.,1.);
     if(uUpperGoldAmount>0.){
       vec3 upperTransfer=uUpperGoldPalette*pow(clamp(upperL/uUpperGoldMedian,.125,8.),.7);
       upperTransfer*=min(1.,.95/max(max(upperTransfer.r,upperTransfer.g),upperTransfer.b));
       diffuseColor.rgb=mix(diffuseColor.rgb,upperTransfer,upperWeight*.5*uUpperGoldAmount);
     }`)
    .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
      if(uUpperClothDielectric>0.)metalnessFactor*=1.-upperWeight*uUpperClothDielectric;`)
    .replace('#include <opaque_fragment>',`#include <opaque_fragment>
      if(uUpperGoldMaskView>.5)gl_FragColor.rgb=mix(vec3(.03),vec3(1.,.15,.03),upperWeight);`);
   material.userData.upperGoldShader=shader;
  };
  material.customProgramCacheKey=()=>key()+'-upper-gold-colour-dielectric-causal-v3';material.needsUpdate=true;mesh.material=material;control.rows.push({mesh,original,derived:material});
 });}finally{Math.random=globalRandom;}
 if(control.rows.length!==1)throw Error('Expected one original upperbody material');
 return control;
}
