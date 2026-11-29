// Isolated photographed-radiance exclusion from bloom EXTRACTION only.
// Scene RGB, photo alpha/shadows, live bloom kernel and grade stay unchanged.
import * as THREE from 'three';
import {Pass,FullScreenQuad} from '../lib/jsm/postprocessing/Pass.js';
import {RenderPass} from '../lib/jsm/postprocessing/RenderPass.js';

function callbacks(scene){
 const rows=[];
 scene.traverse(object=>{
  if(object.onBeforeRender!==THREE.Object3D.prototype.onBeforeRender){
   if(!['static-photographed-ice','measured-distant-landscape','backdrop'].includes(object.name))throw Error('Unaudited repeated onBeforeRender: '+object.name+'/'+object.type);
   rows.push({object,callback:object.onBeforeRender,source:String(object.onBeforeRender)});
  }
  const materials=object.material?(Array.isArray(object.material)?object.material:[object.material]):[];
  for(const material of materials)if(material.onBeforeRender!==THREE.Material.prototype.onBeforeRender)throw Error('Unaudited repeated material onBeforeRender: '+object.name);
 });return rows;
}
function uniformSnapshots(hooks){return hooks.flatMap(({object})=>{
 const u=object.material.uniforms;
 return(object.name==='static-photographed-ice'?['uPhotoResolution','uPhotoToneExposure']:object.name==='backdrop'?['uEyeLocal','uView','uDilate']:['viewport']).map(name=>({uniform:u[name],value:u[name].value?.clone?u[name].value.clone():u[name].value}));
})}
function restoreUniforms(rows){for(const row of rows){if(row.uniform.value?.copy&&row.value?.clone)row.uniform.value.copy(row.value);else row.uniform.value=row.value;}}

export class PhotographedIceBloomPass extends Pass{
 constructor(scene,mainRenderPass,bloom,width,height,tier){
  super();this.needsSwap=false;this.scene=scene;this.mainRenderPass=mainRenderPass;this.bloom=bloom;this.isolationEnabled=true;
  this.extraction=new THREE.WebGLRenderTarget(width,height,{type:THREE.HalfFloatType,samples:tier.software?0:4});this.extraction.texture.name='Photo-radiance-excluded-bloom-input';
  this.extractionPass=new RenderPass(scene,mainRenderPass.camera);this.addQuad=new FullScreenQuad(bloom.blendMaterial);this.renders=0;this.diagnostics={kind:'Separate scene bloom extraction with photo RGB zero, alpha/occlusion retained',last:null};
 }
 setSize(width,height){this.extraction.setSize(width,height);this.bloom.setSize(width,height);}
 render(renderer,writeBuffer,readBuffer,deltaTime,maskActive){
  if(!this.isolationEnabled){this.bloom.render(renderer,writeBuffer,readBuffer,deltaTime,maskActive);return;}
  if(maskActive)throw Error('Photographed ice bloom prototype does not support stencil masks');
  const photo=this.scene.getObjectByName('static-photographed-ice');if(!photo?.material?.uniforms?.uPhotoBloomBlack)throw Error('Photographed ice exclusion uniform missing');
  const hooks=callbacks(this.scene),uniforms=uniformSnapshots(hooks),flag=photo.material.uniforms.uPhotoBloomBlack,oldFlag=flag.value;
  const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel(),viewport=renderer.getViewport(new THREE.Vector4()),scissor=renderer.getScissor(new THREE.Vector4()),scissorTest=renderer.getScissorTest(),color=renderer.getClearColor(new THREE.Color()).clone(),alpha=renderer.getClearAlpha(),autoClear=renderer.autoClear,shadowAuto=renderer.shadowMap.autoUpdate,shadowNeeds=renderer.shadowMap.needsUpdate;
  const began=performance.now();let complete=false;
  try{
   flag.value=true;
   // Primary RenderPass already sorted these static splats for THIS camera.
   // Reuse exactly those current derived buffers; do not sort or dirty twice.
   for(const hook of hooks)if(hook.object.name==='backdrop')hook.object.onBeforeRender=()=>{};
   // The primary pass has already produced current shadow maps. Reuse them;
   // no duplicate shadow draw/callback or new shadow state is introduced.
   renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false;
   this.extractionPass.camera=this.mainRenderPass.camera;
   this.extractionPass.render(renderer,writeBuffer,this.extraction);
   flag.value=oldFlag;renderer.shadowMap.autoUpdate=shadowAuto;renderer.shadowMap.needsUpdate=shadowNeeds;
   // The library kernel remains unchanged. Its ordinary final additive write
   // goes to the throwaway extraction target; reuse only its composite glow.
   this.bloom.render(renderer,writeBuffer,this.extraction,deltaTime,false);
   renderer.setRenderTarget(readBuffer);const addClear=renderer.autoClear;renderer.autoClear=false;
   try{this.addQuad.render(renderer)}finally{renderer.autoClear=addClear}
   complete=true;this.renders++;
  }finally{
   flag.value=oldFlag;for(const hook of hooks)hook.object.onBeforeRender=hook.callback;restoreUniforms(uniforms);renderer.shadowMap.autoUpdate=shadowAuto;renderer.shadowMap.needsUpdate=shadowNeeds;
   renderer.setClearColor(color,alpha);renderer.autoClear=autoClear;renderer.setRenderTarget(target,face,mip);renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(scissorTest);
   this.diagnostics.last={complete,cpuSubmissionMilliseconds:performance.now()-began,callbacks:hooks.map(r=>({name:r.object.name,type:r.object.type,source:r.source,extractionPolicy:r.object.name==='backdrop'?'reuse-primary-sort-no-repeat':'idempotent-uniform-write-restored'})),photoFlagRestored:Object.is(flag.value,oldFlag),shadowSettingsRestored:renderer.shadowMap.autoUpdate===shadowAuto&&renderer.shadowMap.needsUpdate===shadowNeeds};
  }
 }
 dispose(){this.extraction.dispose();this.extractionPass.dispose();this.addQuad.dispose();this.bloom.dispose();}
}
