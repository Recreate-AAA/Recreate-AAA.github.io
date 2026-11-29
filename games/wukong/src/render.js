import {PhotographedIceBloomPass} from './photo-bloom-pass.js';
// Renderer + post chain (bloom, grade, radial blur, fades). HUD is a separate 2D canvas and is never graded.
import * as THREE from 'three';
import { EffectComposer } from '../lib/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../lib/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from '../lib/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from '../lib/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../lib/jsm/postprocessing/OutputPass.js';

export function detectTier(gl) {
  let name = '';
  try { const info = gl.getExtension('WEBGL_debug_renderer_info'); name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (e) { name = ''; }
  const soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  return { renderer: name, software: soft, tier: soft ? 'software' : 'hardware' };
}

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, uExposure: { value: 1.0 }, uContrast: { value: 1.0 }, uSaturation: { value: 1.0 },
    uTint: { value: new THREE.Vector3(1, 1, 1) }, uLift: { value: new THREE.Vector3(0, 0, 0) }, uVignette: { value: 0.18 },
    uBlur: { value: 0.0 }, uBlurCenter: { value: new THREE.Vector2(0.5, 0.5) }, uFade: { value: new THREE.Vector4(0, 0, 0, 0) },
    uUnder: { value: 0.0 }, uTime: { value: 0 }, uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uExposure, uContrast, uSaturation, uVignette, uBlur, uUnder, uTime;
    uniform vec3 uTint, uLift; uniform vec2 uBlurCenter; uniform vec4 uFade; uniform vec4 uFlash; varying vec2 vUv;
    void main(){
      vec2 uv = vUv;
      if (uUnder > 0.0) { uv += vec2(sin(uv.y * 18.0 + uTime * 1.3), cos(uv.x * 14.0 + uTime * 1.1)) * 0.004 * uUnder; }
      vec3 c;
      if (uBlur > 0.001) {
        vec2 d = (uv - uBlurCenter) * uBlur; c = vec3(0.0);
        for (int i = 0; i < 12; i++) { c += texture2D(tDiffuse, uv - d * (float(i) / 11.0)).rgb; }
        c /= 12.0;
      } else c = texture2D(tDiffuse, uv).rgb;
      c *= uExposure;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSaturation);
      c = (c - 0.18) * uContrast + 0.18;
      c = max(c * uTint + uLift, 0.0);
      float r = length((vUv - 0.5) * vec2(1.0, 0.72));
      c *= 1.0 - uVignette * smoothstep(0.35, 0.85, r);
      c = mix(c, uFlash.rgb * 1.6, uFlash.a);
      c = mix(c, uFade.rgb, uFade.a);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function createRenderer(width, height) {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
  const tier = detectTier(renderer.getContext());
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return { renderer, canvas, tier };
}

export function createPost(renderer, scene, camera, width, height, tier) {
  const rt = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: tier.software ? 0 : 4 });
  const composer = new EffectComposer(renderer, rt);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.22, 0.6, 1.6);
  const photoBloom=new PhotographedIceBloomPass(scene,renderPass,bloom,width,height,tier);
  composer.addPass(photoBloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  return {
    composer, bloom, grade, renderPass, photoBloom,
    setSize(w, h) { composer.setSize(w, h); },
    setCamera(c) { renderPass.camera = c; },
    render(dt) { composer.render(dt); },
  };
}
