// What stands behind the place: the dusk sky, the ruined tower far off behind the gap in the square's south side,
// the dark of the far arcade's gateway, and the body of the castle tower to the north. All of it is drawn first, and the place and everything else over it.
import * as THREE from 'three';
import { rng } from './util.js';

// The sky's colours by direction as the recordings have them (assets/sky/dusk.json, measured by tools/skyfit.py:
// cells of az_step by el_step degrees, rows from el_from upward, heading 0 along -z). The footage's picture darkens
// toward its corners, and so does this sky. (sky.jpg, which was drawn here before, holds dark and tinted blocks where
// the reconstruction saw no sky; it still lights the models.)
// How much brighter than made the finished scene is drawn (exposure.js). The sky is as the footage filmed it, so it is
// drawn that much dimmer and comes out as measured.
export const skyGain = { value: new THREE.Vector3(1, 1, 1) };

function dome(table) {
  const na = Math.round(360 / table.az_step), ne = table.rows.length, data = new Uint8Array(na * ne * 4);
  for (let e = 0; e < ne; e++) for (let a = 0; a < na; a++) {
    const i = (e * na + a) * 4, j = a * 3, row = table.rows[e];
    data[i] = row[j]; data[i + 1] = row[j + 1]; data[i + 2] = row[j + 2]; data[i + 3] = 255;
  }
  const map = new THREE.DataTexture(data, na, ne); map.magFilter = map.minFilter = THREE.LinearFilter; map.wrapS = THREE.RepeatWrapping; map.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, grid: { value: new THREE.Vector3(table.el_from, table.el_step * ne, 0.5 / ne) }, gain: skyGain },
    side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
    vertexShader: `varying vec3 vDir, vView; void main() { vDir = position; vView = mat3(viewMatrix) * position; gl_Position = (projectionMatrix * vec4(vView, 1.0)).xyww; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 grid; uniform vec3 gain; varying vec3 vDir, vView;
      void main() {
        vec3 d = normalize(vDir);
        vec2 uv = vec2(atan(d.x, -d.z) / 6.2831853, clamp((degrees(asin(d.y)) - grid.x) / grid.y, grid.z, 1.0 - grid.z));
        float off = degrees(acos(clamp(-normalize(vView).z, 0.0, 1.0))) / 36.0;      // (figure 10 s: a fifth darker 36 degrees off the middle)
        gl_FragColor = vec4(texture2D(map, uv).rgb * (1.0 - 0.2 * off * off * sqrt(off)) / gain, 1.0); }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat); mesh.frustumCulled = false; mesh.renderOrder = -1000;
  return mesh;
}

// The ruined high-rise behind the gap in the square's south side: a flat-fronted slab of some fifty metres' width with
// pale belts every third floor and pale columns, a low pitched roof with a stub at its left end, a narrower block on it
// with two spires, a broken parapet to the right and a few aerials. It is measured in the figure recording's first
// frame (and its width at 20 s) and laid out here in metres on a card 356 m from the square's south-west corner along
// heading 161 (u to the right as the square sees it, v up); the reconstruction has it there as a burst of dark points
// (left out in main.js). From anywhere in the square it looks the same, so a card holds it.
function tower() {
  const U0 = -32, V1 = 266, K = 4, c = document.createElement('canvas'); c.width = 256; c.height = 1024;
  const g = c.getContext('2d'), rand = rng(11), X = u => (u - U0) * K, Y = v => (V1 - v) * K;
  const path = pts => { g.beginPath(); pts.forEach(([u, v], i) => i ? g.lineTo(X(u), Y(v)) : g.moveTo(X(u), Y(v))); g.closePath(); };
  const box = (u0, v0, u1, v1) => g.fillRect(X(u0), Y(v1), (u1 - u0) * K, (v1 - v0) * K);
  const WALL = 'rgb(110,93,98)', PALE = 'rgb(138,118,114)', PANE = 'rgb(97,82,92)', HOLE = 'rgb(84,71,85)', ROOF = 'rgb(132,112,107)', BLOCK = 'rgb(117,97,98)';
  const block = [[-8.1, 224.2], [-7, 237.5], [-5.8, 246.2], [-2.7, 247], [-1.9, 262], [0.3, 262], [-0.4, 247.4], [2.7, 247.3], [3.5, 254.8], [4.3, 254.6], [3.8, 247.3], [5.4, 247.2], [5.3, 237.6], [6.5, 235], [5.4, 227.8], [4.8, 223.1]];
  const outline = [[-26.5, 10], [-25, 218.6], [-24.4, 218.5], [-23.8, 229.3], [-18.9, 228.8], [-19.2, 219.6], ...block,
    [7.3, 220.8], [8.9, 223.7], [10.4, 225.6], [12.4, 226.4], [14, 223.4], [15.7, 224.9], [17, 223.3], [18.5, 226], [20, 222.5], [21.5, 225], [23.5, 221], [23.5, 10]];
  path(outline); g.save(); g.clip();
  g.fillStyle = WALL; g.fillRect(0, 0, 256, 1024);
  for (let v = 218.7; v > 10; v -= 10.6) {                  // three floors of panes under every belt, some fallen in and some blind
    for (let k = 0; k < 3; k++) {
      const top = v - 2.2 - k * 3.1;
      g.fillStyle = PANE; box(-26, top - 2, 23.5, top);
      for (let u = -26; u < 23.5; u += 2.75) { const q = rand(); if (q < 0.14) { g.fillStyle = WALL; box(u, top - 2, u + 2.75, top); } else if (q > 0.88) { g.fillStyle = HOLE; box(u, top - (q > 0.96 ? 5 : 2.4), u + (q > 0.96 ? 5.5 : 2.75), top + 0.4); } }
    }
    g.fillStyle = PALE; box(-26.5, v - 0.7, 23.5, v + 0.7);
  }
  g.fillStyle = 'rgb(126,108,107)'; for (const [u0, u1] of [[-25.8, -23.4], [-17, -14.5], [-5.3, -2.3], [6.4, 8.5], [17.4, 19.6], [22, 23.5]]) box(u0, 10, u1, 198);      // the frame's columns
  g.fillStyle = ROOF; path([[-24.4, 219.6], [-19.2, 219.6], [-8.1, 224.2], [4.8, 223.1], [8.5, 219.6]]); g.fill();      // the low roof
  g.fillStyle = 'rgb(104,88,94)'; box(-25, 213, 23.5, 217.6);                                            // and the deep shade under its edge
  g.fillStyle = BLOCK; path(block); g.fill(); box(-24.4, 219.6, -18.9, 229.3);
  g.fillStyle = PANE; for (let v = 226; v < 247; v += 3.2) box(-8, v, 6.5, v + 0.5);
  g.fillStyle = HOLE; box(-5.5, 229, -3.3, 236); box(0.6, 232, 2.8, 240);
  const haze = g.createLinearGradient(0, Y(195), 0, Y(130)); haze.addColorStop(0, 'rgba(176,158,152,0)'); haze.addColorStop(1, 'rgba(176,158,152,0.45)');
  g.fillStyle = haze; g.fillRect(0, Y(195), 256, 1024);                                                  // the dusk's haze lies thicker before its lower floors
  g.restore();
  g.fillStyle = BLOCK;
  for (const [u, v0, v1] of [[-27.8, 209.5, 228.4], [-20.1, 229, 234.7], [-13.7, 221.7, 238.4], [7.2, 222.5, 229.6], [9.6, 223.6, 234.8], [14.3, 224, 229.4]]) box(u - 0.3, v0, u + 0.3, v1);      // aerials and bare rods
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(64, 256), new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  mesh.position.set(99.9, 138, 348.1); mesh.rotation.y = Math.atan2(-0.326, -0.946); mesh.renderOrder = -999;
  return mesh;
}

// The far arcade's gateway (x -17.5 to -8, 3 to 11 m up, z -76.5) is an opening in the reconstruction, with nothing
// behind it but the sky; in the footage it is as dark as the wall about it (figure 10 s).
function gateway() {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(15, 11.5), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(36 / 255, 25 / 255, 40 / 255, THREE.SRGBColorSpace), depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  mesh.position.set(-12.5, 5.75, -80); mesh.renderOrder = -998;
  return mesh;
}

// The park's dark red castle tower north of the square, some 230 m off between the big tree and the wheel: the
// reconstruction holds its top and its right edge and has a gap through its body where the sky shows (figure 12.5 s
// and, at the upper right, 15 s). Measured in the figure recording's frame at 12.5 s and laid out in metres on a card
// 228 m from that camera along heading -14.3 (u to the right from the axis of its tall windows, v up), kept a little
// inside the outline the place has, so that the place's own pieces stand before it wherever there are any.
function castle() {
  const U0 = -42, V1 = 125.3, K = 6, c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'), X = u => (u - U0) * K, Y = v => (V1 - v) * K;
  const box = (u0, v0, u1, v1) => g.fillRect(X(u0), Y(v1), (u1 - u0) * K, (v1 - v0) * K);
  const wall = g.createLinearGradient(0, Y(112), 0, Y(45)); wall.addColorStop(0, 'rgb(67,38,57)'); wall.addColorStop(1, 'rgb(76,49,63)');      // (the haze lifts its lower floors)
  g.fillStyle = wall; g.beginPath();
  [[-41.1, 125.3], [6.6, 125.3], [6.6, 108.6], [19.3, 109], [19.3, 99.8], [21.2, 97.1], [22, 93.4], [22.3, 89.8], [22.7, 86.1], [23.8, 82.5], [24.8, 78.9], [26.1, 74.7], [34, 66.6], [34.6, 60.8], [42.7, 60.9], [42.6, 41], [-40.4, 40.2]]
    .forEach(([u, v], i) => i ? g.lineTo(X(u), Y(v)) : g.moveTo(X(u), Y(v)));
  g.closePath(); g.fill();
  for (const [u0, v0, u1, v1] of [[10, 108.6, 12.2, 113.3], [14.9, 108.7, 16.7, 112], [17.5, 108.8, 19.3, 111.3]]) box(u0, v0, u1, v1);      // the parapet's posts
  g.fillStyle = 'rgb(240,203,128)';                                                                        // lit windows: the tall pair right of the axis, and the small ones
  for (const [u0, v0, u1, v1] of [[1.4, 73.4, 3.9, 89.8], [5.2, 73.4, 7.5, 89.8], [-5.7, 89.6, -3.6, 91.4], [3.6, 90.7, 5.7, 92.5], [3, 106.2, 4.1, 107.7], [4.6, 106.2, 5.7, 107.7], [6.3, 106.3, 7.2, 107.7],
    [-14.4, 111.8, -13.2, 115.5], [-12.6, 111.8, -11.6, 115.5], [12, 74.6, 13.3, 77.2], [14, 74.7, 15.3, 77.2], [-1.4, 63.2, -0.7, 64.8], [-0.3, 63.2, 0.4, 64.9], [5.4, 63.7, 6.1, 65.3], [6.5, 63.7, 7.2, 65.3]]) box(u0, v0, u1, v1);
  for (const [u0, u1] of [[-7.3, -5.2], [-3.9, -1.8]]) { g.fillStyle = 'rgb(112,72,55)'; box(u0, 72.9, u1, 88.7); g.fillStyle = 'rgb(214,170,100)'; box(u0, 82.5, u1, 88.7); }      // the left pair is lit only at its head
  g.fillStyle = 'rgb(118,72,52)'; for (const v of [77.5, 81.6, 85.7]) box(-7.3, v, 7.5, v + 0.35);          // their bars
  g.fillStyle = 'rgb(67,39,57)'; box(-5.2, 72.9, -3.9, 89), box(-1.8, 72.9, 1.4, 90), box(3.9, 73.4, 5.2, 90);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(512 / K, 512 / K), new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  mesh.position.set(-69.8, V1 - 256 / K, -202.5); mesh.rotation.y = 0.2503; mesh.renderOrder = -997;
  return mesh;
}

// A flat face whose colour is the footage's as filmed, like the sky's, is drawn dimmer by the scene's gain as the sky is.
function asFilmed(mat) {
  mat.onBeforeCompile = sh => { sh.uniforms.gain = skyGain; sh.fragmentShader = `uniform vec3 gain;\n${sh.fragmentShader.replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\n gl_FragColor.rgb /= gain;')}`; };
  return mat;
}

// The tall brick house in the south-east row (figure 0 to 7 s and 17 to 24 s): the reconstruction has its front, and of
// its top and of the flank beside the lamp-strung roof only dark smears that hang out over the sky (those are left out:
// assets/sky/strays.json). Behind them stand the house's own outline, flat and as dark as the footage has it: the front
// from corner to corner under its cornice 16 m up and the parapet block over it, and the flank that runs back from the
// right corner (both sighted at 0 and 5 s; the front lies where the place's splats put it, 11.5, 14.5 to 4.4, 22.6).
function brickHouse() {
  const L = [11.5, 14.5], C = [4.4, 22.6], len = Math.hypot(C[0] - L[0], C[1] - L[1]), e = [(C[0] - L[0]) / len, (C[1] - L[1]) / len], n = [e[1], -e[0]];      // along the front, and into the house
  const face = (pts, rgb) => {
    const g = new THREE.BufferGeometry(), v = []; for (const p of pts) v.push(p[0], p[1], p[2]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(pts.length === 4 ? [0, 1, 2, 0, 2, 3] : Array.from({ length: pts.length - 2 }, (_, i) => [0, i + 1, i + 2]).flat());
    const m = new THREE.Mesh(g, asFilmed(new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace), side: THREE.DoubleSide, fog: false, toneMapped: false })));
    m.frustumCulled = false; return m;      // (it stands in the place: what the place has before it hides it, and it hides the far sky pieces behind it)
  };
  const at = (s, y, back = 0.6) => [L[0] + e[0] * s + n[0] * back, y, L[1] + e[1] * s + n[1] * back], group = new THREE.Group();
  group.add(face([at(0, 14.6), at(len, 14.6), at(len, 16), at(0, 16)], [46, 33, 42]));                       // the front's top, under the cornice
  group.add(face([at(2.6, 15.9), at(10, 15.9), at(10, 17.3), at(2.6, 17.3)], [58, 45, 53]));               // the parapet block
  group.add(face([at(len, 8, 0), at(len, 8, 9), at(len, 16, 9), at(len, 16, 0)], [44, 36, 48]));           // the flank
  return group;
}

// is a point of the place one of the burst the reconstruction made of the far tower?
export function towerBurst(x, y, z) {
  const dx = x + 16, dz = z - 11.5, range = Math.hypot(dx, dz);
  if (range < 120) return false;
  const az = Math.atan2(dx, -dz) * 180 / Math.PI, el = Math.atan2(y - 1, range) * 180 / Math.PI;
  return az > 153 && az < 169 && el > 6 && el < 48;
}

export function createSky(table) {
  const group = new THREE.Group(); group.add(dome(table), tower(), gateway(), castle(), brickHouse());
  return group;
}
