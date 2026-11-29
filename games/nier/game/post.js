// What happens to the whole picture: the colour-split glitch when 2B is hit, the flash and glow of the explosion.
// The finished frame is copied and drawn back shifted; nothing runs while no such moment is on.
import * as THREE from 'three';

export function createPost(renderer) {
  const size = new THREE.Vector2(); renderer.getDrawingBufferSize(size);
  let copy = new THREE.FramebufferTexture(size.x, size.y); copy.minFilter = copy.magFilter = THREE.LinearFilter;
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: false,
    uniforms: { uFrame: { value: copy }, uAmount: { value: 0 }, uTime: { value: 0 }, uFlash: { value: new THREE.Vector4(0, 0, 0, 0) } },
    vertexShader: `in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `precision highp float; uniform sampler2D uFrame; uniform float uAmount, uTime; uniform vec4 uFlash; in vec2 vUv; out vec4 o;
      float h(float x) { return fract(sin(x * 91.7 + uTime * 13.1) * 43758.5453); }
      void main() {
        float band = floor(vUv.y * 46.), tear = (h(band) - 0.5) * step(0.72, h(band + 7.)) * 0.05 * uAmount;      // some rows slip sideways
        vec2 uv = vec2(vUv.x + tear, vUv.y), off = vec2(0.012 + 0.01 * h(1.), 0.004 * (h(2.) - 0.5)) * uAmount;
        vec3 c = vec3(texture(uFrame, uv + off).r, texture(uFrame, uv).g, texture(uFrame, uv - off).b);
        float line = 1. - 0.18 * uAmount * step(0.5, fract(vUv.y * 300.));
        c = mix(c, c * vec3(1.18, 0.72, 0.82) + vec3(0.06, 0., 0.02), 0.55 * uAmount) * line;
        c = mix(c, uFlash.rgb, uFlash.a);
        o = vec4(c, 1.); }`,
  });
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; scene.add(quad);
  renderer.compile(scene, cam);      // (its program is asked for now: made at the first glitch or flash it held that frame up)
  return {
    render(G, camera, dt) {
      const amount = Math.min(1, G.glitch / 0.25), flash = G.flash || null;
      if (amount <= 0.001 && !(flash && flash[3] > 0.001)) return;
      renderer.getDrawingBufferSize(size);
      if (copy.image.width !== size.x || copy.image.height !== size.y) { copy.dispose(); copy = new THREE.FramebufferTexture(size.x, size.y); copy.minFilter = copy.magFilter = THREE.LinearFilter; mat.uniforms.uFrame.value = copy; }
      renderer.copyFramebufferToTexture(copy);
      mat.uniforms.uAmount.value = amount; mat.uniforms.uTime.value = Math.floor(G.time * 30);
      if (flash) mat.uniforms.uFlash.value.set(flash[0], flash[1], flash[2], flash[3]); else mat.uniforms.uFlash.value.set(0, 0, 0, 0);
      const keep = renderer.autoClear; renderer.autoClear = false; renderer.render(scene, cam); renderer.autoClear = keep;
    },
  };
}
