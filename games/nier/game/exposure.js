// The recording's changing light. The place was made at one brightness and the footage was not filmed at one: its picture
// is brighter where the view is dark (down the arcade, toward the dark fronts) and dimmer where the view is bright (toward
// the wheel and the open sky), and it follows a turn of the camera a second or two late. air.json gives each frame of the
// walk its brightness, red, green and blue; held against how bright the place is from the same spot, that is (LEVEL /
// brightness of the view) to the power POWER, and of the ways to read a view's brightness the band from a tenth to six
// tenths of the way down the picture fits best (the middle of it, the upper half, the brightest parts and the whole were
// tried). The same rule with a lag fits the figure recording (reference against build, second by second: 0.168 apart in
// log brightness with one fixed light, 0.054 with this; the walk 0.096 and 0.067). Blue follows less than red and green
// do (air.json: 0.77 of the way, green 1.04), which is why the dark views of the footage are less violet than the place.
// So the game meters its own picture, as a camera does: the scene as drawn, before the HUD, a few times a second. The
// gain moves toward what the rule asks, starts at 1 at every entrance, and multiplies the finished scene. The sky is the
// one thing measured from the footage as filmed: it is drawn divided by the gain (sky.js).
import * as THREE from 'three';
import { skyGain } from './sky.js';

const LEVEL = 49.3, POWER = 0.5, LAG = 2;        // the brightness (of 255) the picture is drawn toward, how far, and how late (s)
const LOW = 0.75, HIGH = 1.4, EVERY = 0.2;     // the gain's bounds, and seconds between two readings
const W = 96, H = 60, X0 = 0, Y0 = 24, NX = 96, NY = 30;       // the meter's picture, and the band of it that is read (rows count from the bottom)
const TINT = [1.004, 1.042, 0.77];             // how far red, green and blue follow the gain

export function createExposure(renderer) {
  const size = new THREE.Vector2(); renderer.getDrawingBufferSize(size);
  let copy = new THREE.FramebufferTexture(size.x, size.y); copy.minFilter = copy.magFilter = THREE.LinearFilter;
  const small = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false }), pixels = new Uint8Array(NX * NY * 4);
  const vertexShader = `in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0., 1.); }`;
  const meter = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uFrame: { value: copy } }, vertexShader,
    fragmentShader: `precision highp float; uniform sampler2D uFrame; in vec2 vUv; out vec4 o;
      void main() {
        vec3 c = vec3(0.);
        for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) c += texture(uFrame, vUv + (vec2(float(i), float(j)) - 1.5) * 0.25 / vec2(${W}., ${H}.)).rgb;
        o = vec4(c / 16., 1.); }`,
  });
  // (drawn over the scene as twice the product of the two, so that a gain above 1 can be given)
  const gain = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, uniforms: { uGain: { value: new THREE.Vector3(1, 1, 1) } }, vertexShader,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    fragmentShader: `precision highp float; uniform vec3 uGain; out vec4 o; void main() { o = vec4(uGain * 0.5, 1.); }`,
  });
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), meter); quad.frustumCulled = false; scene.add(quad);
  const state = { gain: 1, view: LEVEL, wanted: 1, on: true };
  let since = EVERY;

  function read() {
    renderer.getDrawingBufferSize(size);
    if (copy.image.width !== size.x || copy.image.height !== size.y) { copy.dispose(); copy = new THREE.FramebufferTexture(size.x, size.y); copy.minFilter = copy.magFilter = THREE.LinearFilter; meter.uniforms.uFrame.value = copy; }
    renderer.copyFramebufferToTexture(copy);
    quad.material = meter; renderer.setRenderTarget(small); renderer.render(scene, cam);
    renderer.readRenderTargetPixels(small, X0, Y0, NX, NY, pixels); renderer.setRenderTarget(null);
    let sum = 0; for (let i = 0; i < pixels.length; i += 4) sum += 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
    state.view = sum / (NX * NY);
    state.wanted = Math.min(HIGH, Math.max(LOW, Math.pow(LEVEL / Math.max(state.view, 4), POWER)));
  }

  return {
    state,
    // After the scene is drawn and before anything is laid over it.
    render(dt) {
      if (!state.on) { skyGain.value.set(1, 1, 1); return; }
      since += dt; if (since >= EVERY) { since = 0; read(); }
      state.gain += (state.wanted - state.gain) * (1 - Math.exp(-dt / LAG));
      gain.uniforms.uGain.value.set(Math.pow(state.gain, TINT[0]), Math.pow(state.gain, TINT[1]), Math.pow(state.gain, TINT[2])); quad.material = gain;
      const keep = renderer.autoClear; renderer.autoClear = false; renderer.render(scene, cam); renderer.autoClear = keep;
      skyGain.value.copy(gain.uniforms.uGain.value);      // (the next frame's sky)
    },
  };
}
