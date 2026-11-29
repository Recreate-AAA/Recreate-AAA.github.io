// One frame at the card at a time.
//
// The page can put a frame together several times faster than the card draws one. Nothing then holds the page back but a
// reading from the card, which waits until the card has drawn all it was sent: the HUD's canvas while it has something to
// read back, the light meter five times a second. With the HUD idle (after the fight, its elements gone) frames piled up
// at the card between two readings of the meter, and each reading held the page until the whole pile was drawn: a jolt of
// a tenth of a second and more, several a second, worst at a sprint.
// So a finished frame leaves one point of itself in a small texture (mark), and before the next frame is sent that point
// is drawn into a target of its own and read back (wait): the reading needs the frame before, so the page waits for
// exactly that frame and no pile forms. What is shown is not touched: the point goes nowhere but into the reading.
import * as THREE from 'three';

export function createPace(renderer) {
  const point = new THREE.FramebufferTexture(1, 1), target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }), read = new Uint8Array(4), at = new THREE.Vector2(0, 0);
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uPoint: { value: point } },
    vertexShader: `in vec3 position; void main() { gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `precision highp float; uniform sampler2D uPoint; out vec4 o; void main() { o = texture(uPoint, vec2(0.5)); }`,
  });
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material); quad.frustumCulled = false; scene.add(quad);
  let marked = false;
  return {
    // after a frame's last drawing, with the picture itself as the target
    mark() { renderer.copyFramebufferToTexture(point, at); marked = true; },
    // before the next frame's scene is sent
    wait() {
      if (!marked) return;
      const keep = renderer.getRenderTarget();
      renderer.setRenderTarget(target); renderer.render(scene, cam); renderer.readRenderTargetPixels(target, 0, 0, 1, 1, read); renderer.setRenderTarget(keep);
    },
  };
}
