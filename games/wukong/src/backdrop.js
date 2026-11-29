// Reconstructed distant massifs (Gaussian splats trained on the masked recording) as a static backdrop layer.
// The reconstruction lives in arbitrary structure-from-motion units; it is registered to the game by the recording's
// own opening view: the ice plane fitted to the sparse points gives "up", the first registered camera gives the
// heading and the eye, and the eye height (0.173 units = 2.04 m) gives the scale. Only solid, distant, above-horizon
// splats are kept: the live game supplies sky, ice, haze, actors and effects. Its colours are baked from the footage,
// so the layer is written in display-referred values and is not lit, fogged or shadowed by the live scene.
import * as THREE from 'three';
import { loadSplats } from '../place/splats.js';

export const REG = {
  scale: 11.8,
  normal: [0.273777, 0.961653, -0.016437], f0: [0.00142, -0.017495, -0.999846], e0: [0.961792, -0.273712, 0.006156], cam0: [-0.059844, 1.511844, -0.040427],
  camGame: [0.4, 2.04, 10.7],
};

export async function loadBackdrop(base) {
  const X = new THREE.Vector3().fromArray(REG.e0), Y = new THREE.Vector3().fromArray(REG.normal), Z = new THREE.Vector3().fromArray(REG.f0).negate();
  const c0 = REG.cam0, S = REG.scale, cg = REG.camGame;
  const toGame = (x, y, z, out) => {
    const dx = x - c0[0], dy = y - c0[1], dz = z - c0[2];
    out[0] = (dx * X.x + dy * X.y + dz * X.z) * S + cg[0]; out[1] = (dx * Y.x + dy * Y.y + dz * Y.z) * S + cg[1]; out[2] = (dx * Z.x + dy * Z.y + dz * Z.z) * S + cg[2];
    return out;
  };
  // `base` holds the derived browser tier (assets/backdrop, see verification/tools/make_backdrop.py): the opening-eye
  // sector of place/splats.bin with streaks, oversized, faint and dark-smear splats removed.
  const mesh = await loadSplats(THREE, base);
  // packed -> game: p' = S * R * (p - cam0) + camGame, R rows = (e0, normal, -f0)
  const R = new THREE.Matrix4().set(X.x, X.y, X.z, 0, Y.x, Y.y, Y.z, 0, Z.x, Z.y, Z.z, 0, 0, 0, 0, 1);
  mesh.quaternion.setFromRotationMatrix(R);
  mesh.scale.setScalar(S);
  const off = new THREE.Vector3(c0[0], c0[1], c0[2]).applyMatrix4(R).multiplyScalar(-S).add(new THREE.Vector3(cg[0], cg[1], cg[2]));
  mesh.position.copy(off);
  mesh.updateMatrixWorld(true);
  const m = mesh.material;
  // Drawn straight after the sky and the backing terrain and before everything live: no depth test against the
  // backing relief (it would cut the reconstruction wherever the two disagree), and the ice, actors and effects that
  // follow simply draw over it.
  m.transparent = false; m.depthTest = false; m.depthWrite = false;
  m.uniforms.uGain = { value: new THREE.Vector3(1, 1, 1) };
  m.uniforms.uFade = { value: 1 };
  m.fragmentShader = m.fragmentShader
    .replace('out vec4 o;', 'out vec4 o; uniform vec3 uGain; uniform float uFade;')
    .replace('o = vec4(B * vColour.rgb, B);', `B *= uFade; vec3 cs = clamp((vColour.rgb - 0.62) * 1.42 + 0.62, 0.0, 1.0); vec3 c = pow(cs, vec3(2.2 * 1.85)) * uGain;      // 1.85: the layer was trained over black and is shown over a pale backing
  // undo the scene's output transform (neutral tone mapping) so the baked colours arrive on screen as recorded
  float np = max(c.r, max(c.g, c.b)); if (np > 0.76) { float pk = 0.0576 / max(1.0 - np, 0.004) - 0.24 + 0.76; c *= min(pk, 1.45) / np; }
  c += 0.04; o = vec4(B * c, B);`);
  m.needsUpdate = true;
  m.uniforms.uTrust.value = 1;          // fade whatever is seen from well outside the directions it was filmed from
  mesh.renderOrder = -8; mesh.name = 'backdrop';
  return mesh;
}
