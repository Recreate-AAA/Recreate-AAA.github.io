// The blades of the two swords, built here as the footage shows them.
import * as THREE from 'three';

const std = (color, o = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...o }); m.toneMapped = false; return m; };

// The blade of 9S's sword (figure 15.0 s from behind, at an arm's length): long, narrow and curved like a sabre,
// orange-brown with a darker line down its middle, a short gold collar where it leaves the guard; its edge runs up to
// the back at the point. In the shade it is a dark red-brown (10.0 s): it has no glow of its own. It runs from the guard at z = 0 along -z, flat to x, its back toward +y.
export function createBlade(length = 1.1) {
  const g = new THREE.Group(), half = 0.019, bend = 0.13, N = 18;      // (3.8 cm wide: figure 5.0 s, a third of his wrist's cuff)
  const mid = u => bend * u * u, top = u => mid(u) + half, low = u => { const k = Math.max(0, (u - 0.9) / 0.1); return mid(u) - half * (1 - 2 * k * k); };
  const strip = (f0, f1, thick, mat) => {
    const at = f => { const out = []; for (let i = 0; i <= N; i++) { const u = i / N; out.push(new THREE.Vector2(length * u, low(u) + (top(u) - low(u)) * f)); } return out; };
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(at(f0).concat(at(f1).reverse())), { depth: thick, bevelEnabled: false }); geo.translate(0, 0, -thick / 2); geo.rotateY(Math.PI / 2);
    g.add(new THREE.Mesh(geo, mat));
  };
  // (a dull amber under this light, not a bright orange: figure 5.0 and 15.0 s)
  strip(0, 1, 0.007, std(0x7e4a22, { roughness: 0.55, metalness: 0.2 }));
  strip(0.56, 0.66, 0.0086, std(0x56300f, { roughness: 0.55, metalness: 0.2 })); strip(0.9, 1, 0.009, std(0x6b3d18, { roughness: 0.55, metalness: 0.2 }));
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.013, half * 2 + 0.006, 0.034), std(0xc49a45, { roughness: 0.35, metalness: 0.6 })); collar.position.z = -0.017; g.add(collar);
  // (its guard from behind is a thin gold bar across his back, as wide as his head: figure 15.0 s)
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.17, 0.012), std(0xc49a45, { roughness: 0.35, metalness: 0.6 })); bar.position.z = 0.004; g.add(bar);
  g.userData = { length };
  return g;
}

// The blade of 2B's sword (figure 5.0 s beside her, 15.0 s from behind; in her hand attack 10.0 s, a pale silver-lilac band as wide as her wrist's half and a little curved): a thin strip of bright steel
// twice as long as its hilt, and where the two meet a small guard, a thin dull-gold disc as wide as a palm (5.0 s: the blade a
// third as wide as her wrist).
// Like 9S's it runs from the guard at z = 0 along -z, flat to x.
export function createDarkBlade(length = 1.03) {
  const g = new THREE.Group(), half = 0.015, bend = 0.05, N = 14, steel = std(0xb6b0c2, { roughness: 0.4, metalness: 0.25 });
  const mid = u => bend * u * u, pts = [];
  for (let i = 0; i <= N; i++) { const u = i / N; pts.push(new THREE.Vector2(length * u, mid(u) + half)); }
  for (let i = N; i >= 0; i--) { const u = i / N, k = Math.max(0, (u - 0.94) / 0.06); pts.push(new THREE.Vector2(length * u, mid(u) - half * (1 - 2 * k * k))); }
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.008, bevelEnabled: false }); geo.translate(0, 0, -0.004); geo.rotateY(Math.PI / 2);
  g.add(new THREE.Mesh(geo, steel));
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.008, 28), std(0x8a7446, { roughness: 0.4, metalness: 0.7 })); disc.rotation.x = Math.PI / 2; disc.position.z = 0.004; g.add(disc);
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.014, half * 2 + 0.006, 0.04), std(0x8a7446, { roughness: 0.4, metalness: 0.6 })); collar.position.z = -0.02; g.add(collar);
  g.userData = { length };
  return g;
}
