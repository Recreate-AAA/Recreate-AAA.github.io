// The Amusement Park Goliath Tank, put together from parts that were generated from the footage (assets/tripo/gtank-*;
// boss-fight-2: its side at 10, 40 and 63.4 s, its front at 58.8 and 61.3 s; boss-fight-1: its front at 20.9 and 58.5 s; boss
// 31.0 s: a limb from the side). Every solid of it is one of those parts: this file sets where each sits, at one scale, how
// it moves, and what burns on it. The slab-sided hull and, over its rear two thirds, its rear end (the rear plate with the
// hooded box of slats and an opening either side, the grating deck, the rails); on each side a track pod lying by its rear
// half, and a limb: an arm (a slab with a chevron) that lies over the limb's own body and slides forward to the hull's nose
// corner, where it pitches up on a red-banded shoulder, and that body, a second pod whose front bends up as a prow, one
// piece, with the dark drum on an axle at the prow's upper end. Drawn in, the body lies under the arm, tip to tip with the
// rear pod; thrust out it lies ahead of the nose (64 s), stands on its rear end (58.8 s; boss-fight-1 58.5 s, both, the hull
// up on its four rams) or lies out to the side, turned a quarter about its own length (61.3 s; boss-fight-1 71.5 s): boss.js
// says which, each side for itself. The drum opens: its plates swing out round the hub and it turns. Then the turret with
// its gun and its four speakers, the jester's head on it, the clown machines and the boom on the rear deck, the ball in its
// pen under the boom's end.
// What is made here is light and line: the strings of five-sided bulbs with their small halos (every second one round a
// rear pod's plate dark), the speakers' glow, the red lights at the rear, the ball's lamps, the bulbs' light on the floor,
// and the cable from the boom to the ball.
// Its own frame: ahead is -z, its right +x.
import * as THREE from 'three';
import { LIMB, BOSS } from './config.js';

const DEG = Math.PI / 180, T = 'assets/tripo/';
export const TANK_FILES = {
  tankHull: T + 'gtank-hull2/model.web.glb', tankPod: T + 'gtank-pod2/model.web.glb', tankArm: T + 'gtank-arm/model.web.glb', tankDrum: T + 'gtank-drum/model.web.glb',
  tankTurret: T + 'gtank-turret/model.web.glb', tankJester: T + 'gtank-jester/model.web.glb', tankTub: T + 'gtank-tub/model.web.glb', tankBarrel: T + 'gtank-barrel/model.web.glb', tankBoom: T + 'gtank-boom/model.web.glb',
  tankLimb: T + 'gtank-limb/model.web.glb', tankPlate: T + 'gtank-plate/model.web.glb', tankRear: T + 'gtank-rear/model.web.glb', tankBall: T + 'gtank-ball/model.web.glb',
  tankRam: T + 'gtank-ram/model.web.glb', tankShoulder: T + 'gtank-shoulder/model.web.glb',
};

// Sizes (boss-fight-2 10, 40 and 63.4 s, against 2B beside it; boss 31 s): 14.4 m long over its pods and its drums, 8.3 m
// over their plates, its deck 3.1 m up (boss 31.0 s from the side: the deck's line of bulbs two plate-depths over a pod's foot;
// it stood at 2.6 here, which left the hull squat against its pods and the turret's top at 5.1 m for 5.6); a pod 6.6 m by
// 1.75 m, its plate 6.1 m by 1.5 m; the turret 4.6 m across its speakers, its gun's axis 4.5 m up and its mouth 3.4 m ahead of
// its pivot, which is 2 m ahead of the tank's middle (boss.js has the same numbers).
const DECK = 3.1, TURRET_AT = -2.0, PLATE_X = 4.15, ROLL = 1;      // (ROLL: which way a limb's body turns at the knuckle, so that its track's run comes to face the way it will sweep)
// The older parts' files are about a unit long with the side their picture showed along +x, and are brought to a `size`
// (metres along x, y, z) each axis for itself; the parts made since 2026-11-27 are set at one scale (`scaled`).
const HULL = { size: [5.4, DECK - 0.3, 10.8], mid: 0.8, foot: 0.3 };      // 63.4 s: the tank from 4.6 m ahead of its middle to 6.6 m behind it, as wide as the pods leave between them; the hull's own file ends 0.4 m short of that, inside its rear end (whose openings and slats are hollow)
const POD = { size: [1.45, 1.75, 6.6], mid: 0.875, rear: 3.5, hub: 0.9 };      // (a limb's body turns about a point 0.9 m from its rear end)
// A limb's body (gtank-limb; boss 31.0 s, verification/crops/ts/ts1-measure.jpg): the pod and its upturned front, one piece.
// In its file (prow toward +z, 2.32 long, 1 high, 0.57 across): its rear point `rear` behind the middle and its foot `foot`
// under it, the pod's top at `top`, the corner where the prow's lower edge leaves the pod's foot at `corner` [z, y], the
// sockets of its bulbs on either flank at `sockets` [z, y]. One scale, 3.2 (its plate 0.468 deep in the file, 1.5 m here),
// and a tenth less across; `in`: how far its middle sits inside the limb's line, so that its outer plate stands where the
// rear pod's does. The drum's axle is at `axle` [z, y]: in the footage the drum's middle is 0.85 of a plate's depth ahead of
// that corner and 1.26 above it, its front 1.54 ahead, its top at the height of the deck's line of bulbs. (The file's prow
// ends in a tongue, which the drum must hide: the axle is set a hand further on and up, so that the tongue's end lies within
// the drum's round; the footage's prow is a plate over each of the drum's faces.)
const LIMBM = {
  scale: [2.9, 3.2, 3.2], rear: 1.153, foot: 0.5, top: 0.038, corner: [0.437, -0.43], axle: [0.86, 0.165], in: 0.095,
  sockets: [[-1.087, -0.199], [-1.027, -0.292], [-1.023, -0.105], [-0.963, -0.395], [-0.961, -0.008], [-0.844, -0.391], [-0.823, -0.002], [-0.733, -0.385], [-0.683, -0.003], [-0.603, -0.391], [-0.542, -0.003],
    [-0.439, -0.387], [-0.404, -0.002], [-0.337, -0.397], [-0.264, -0.006], [-0.209, -0.392], [-0.119, -0.001], [-0.088, -0.396], [-0.019, 0], [0.044, -0.387], [0.166, -0.001], [0.171, -0.394], [0.271, -0.08],
    [0.28, -0.394], [0.336, -0.153], [0.408, -0.395], [0.422, -0.235], [0.504, -0.316], [0.865, 0.443], [0.927, 0.374], [0.974, 0.304], [1.044, 0.237], [1.089, 0.161]],
};
// The drum (58.8 and 61.3 s; boss 31.0 s: 1.38 of a plate's depth across): a dark cylinder of track on its axle, a ring of
// holes in its faces. It opens (boss-fight-1 21.0 to 21.5 s): its plates (gtank-plate, `plates` of them at scale `plate`:
// 1.27 m long, 0.71 wide, 0.225 thick, a border and an X on each) swing out round the hub, from lying on the skin (`lie`
// degrees, as shingles) to standing `stand` degrees off it, hinged by one long edge on the hub (the drum's own model, at
// `hub` of its closed size: whole, since it hides the prow's end). Shut, the drum is shown and the plates are not. Seen from
// the front it is 0.57 as wide as it is high (boss-fight-1 57.2 s), which its file is not: the one older part still squeezed.
const DRUM = { size: [1.7, 2.07, 2.07], plates: 12, plate: 4.5, wide: 0.711, thick: 0.225, hub: 1, lie: 14, stand: 48 };
const ARM = { size: [1.15, 1.25, 4.6], level: -19 * DEG, rest: [-3.5, 2.3], fore: [0, 2.0] };      // 40 s: a slab 4.6 m long over the limb's body (its file has it sloping up); 64 s: its rear end at the nose corner
// Its rear (boss-fight-2 43.6 to 44.8 s). The boom leans back from the deck behind the turret, its end over the ball
// (`up` degrees from the deck, its foot `foot` behind the tank's middle: boss 31.0 s from the side and boss-fight-2 44.2 s
// from behind have it low and long, its end a metre over the ball's cap; it stood at 52 degrees). The rear end (gtank-rear: 4.2 long, 1.5 high and 2.86 across in its file, the rear plate at
// its +x end `end` from the middle (its rails reach 0.2 further), its foot `foot` under it, its deck `deck` over it): its rear plate `at` behind the tank's middle; at `scale` it is as wide as the hull,
// and a tenth more in height brings its deck to the hull's. The ball (gtank-ball: the ball 1.1 across in its file, in its
// pen on a base, `foot` under the middle) at `scale`, in the pen of rails at the deck's rear, `at` [across, behind the middle].
const BOOM = { up: 32, foot: 0.6 }, REARM = { scale: 1.92, tall: 1.1, end: 1.88, foot: 0.749, deck: 0.52, at: 6.64 }, BALL = { at: [0, 5.4], scale: 1.45, foot: 0.75 };
// The rams (gtank-ram: 0.8 long in its file, the foot at -y, `half` from the middle): the four the hull stands its nose up on
// at scale `leg`, and two to a limb's strut at scale `strut`, foot to pod and foot to arm, sliding one along the other. The
// shoulder (gtank-shoulder: a turntable with a red band and a post, 0.2 high in its file) at `scale`, its foot `at` up.
const RAM = { leg: 2.3, strut: 2.75, half: 0.4 }, SHOULDER = { scale: 4.4, foot: 0.1, at: 1.0 };
const TURRET = { scale: [5.0, 4.3, 5.0], pivot: [-0.14, -0.3, 0], turn: Math.PI / 2, base: DECK - 0.05 };
const JESTER = { scale: [5.2, 5.2, 5.2], pivot: [0, -0.125, 0], turn: Math.PI / 2 }, NOSEY = { scale: [3.4, 3.4, 3.4], at: [0, 2.0, -4.5], lean: -0.2 };
// The secondary turrets (boss-fight-1 27.0 to 28.0 s from before its left front corner, 31.0 s from its side): a round riveted
// tub with a clown sitting in it (gtank-tub: 0.288 across in its file, 1.65 m here, its socket toward the file's +x and
// `port` to that side of its middle) and one short dark barrel on a ball in that socket (gtank-barrel: its mouth toward the
// file's +z, `long` from the back of its ball to its mouth, the ball's middle `ball` of half that behind its own middle).
// BOSS.orbs has where each stands, where its socket is and how long its barrel; boss.js aims each: the tub turns about the
// upright, the barrel pitches in the socket, and the hovering orbs leave its mouth along it.
const TUB = { scale: 5.7, mid: 0.855, port: 0.24 }, BARREL = { long: 0.93, ball: 0.49 };

function fit(gltf, { scale, pivot = [0, 0, 0], turn = 0 }) {
  const holder = new THREE.Group(), inner = new THREE.Group(); inner.add(gltf.scene.clone(true)); holder.add(inner);
  inner.scale.set(...scale); inner.position.set(-pivot[0] * scale[0], -pivot[1] * scale[1], -pivot[2] * scale[2]); holder.rotation.y = turn;
  return holder;
}
// a part brought to a size: its file turned about y and levelled about x, then what it fills made `size` metres and centred
// (`mirror` for the one on the tank's left)
function sized(gltf, size, { turn = 0, level = 0, mirror = false } = {}) {
  const holder = new THREE.Group(), inner = new THREE.Group(); inner.add(gltf.scene.clone(true)); inner.rotation.set(level, turn, 0); holder.add(inner);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner, true), s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  inner.position.copy(c).negate(); holder.scale.set((mirror ? -1 : 1) * size[0] / s.x, size[1] / s.y, size[2] / s.z);
  return holder;
}

// a part at one scale (or [x, y, z] where one axis takes up to a tenth more or less to meet its neighbour): its file turned
// about y, then what it fills centred
function scaled(gltf, scale, { turn = 0 } = {}) {
  const holder = new THREE.Group(), inner = new THREE.Group(); inner.add(gltf.scene.clone(true)); inner.rotation.y = turn; holder.add(inner);
  holder.updateMatrixWorld(true);
  inner.position.copy(new THREE.Box3().setFromObject(inner, true).getCenter(new THREE.Vector3())).negate(); holder.scale.set(...(Array.isArray(scale) ? scale : [scale, scale, scale]));
  return holder;
}

// The generated plates came out mustard yellow; the footage's are a pale rusty tan under this light (10 s: 205,160,135 by a
// bulb, 170,120,105 away from one): their own colours are drawn part of the way to grey and tinted. (Set again on
// 2026-11-27 under the tank's new light, view.js keepLight, by its lit side at boss 31.0 s: hull 112,79,75, the slab over a
// limb 125,83,75, a limb's plate 129,83,77.)
// (how far to grey, and the tint, for each family of parts)
const PAINT = { turret: [0.5, [2.6, 2.5, 3.0]], pod: [0.7, [3.07, 2.44, 2.7]], hull: [0.1, [0.47, 0.5, 0.6]], arm: [0.1, [0.91, 1.1, 1.54]], limb: [0.5, [1.62, 1.63, 1.65]], rear: [0.5, [1.62, 1.63, 1.65]], drum: [0.3, [0.5, 0.48, 0.55]] };
function pale(gltf, grey, tint) {
  gltf.scene.traverse(o => {
    if (!o.isMesh || o.material.userData.pale) return;
    o.material.userData.pale = true;
    o.material.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
 diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), ${grey.toFixed(2)}) * vec3(${tint.map(v => v.toFixed(2)).join(', ')});`); };
    o.material.customProgramCacheKey = () => 'pale' + grey + ',' + tint.join();      // (each tint is a program of its own)
  });
}

function texture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// places `spacing` apart along a line of corners
function walk(pts, closed, spacing) {
  const P = closed ? pts.concat([pts[0]]) : pts, seg = []; let L = 0;
  for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); seg.push(l); L += l; }
  let n = Math.max(1, Math.round(L / spacing)); if (closed && n % 2) n++;
  const out = [];
  for (let k = 0; k < (closed ? n : n + 1); k++) {
    let s = k * L / n, i = 0; while (i < seg.length - 1 && s > seg[i]) { s -= seg[i]; i++; }
    const u = seg[i] > 0 ? Math.min(1, s / seg[i]) : 0; out.push([P[i][0] + (P[i + 1][0] - P[i][0]) * u, P[i][1] + (P[i + 1][1] - P[i][1]) * u]);
  }
  return out;
}

const ray = new THREE.Raycaster(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

// A part's surface for the lines below. three.js tries every triangle of a mesh against a line, and the bulbs are some
// hundreds of lines against parts of some eighty thousand triangles each: seconds of the page's load. Here each triangle
// is kept with the box it lies in, and a line is given to three.js's own test with only the triangles whose box, a
// little widened, it passes through: every triangle it meets is among them, in the mesh's order, on the same vertices,
// so the nearest meeting is the one three.js finds over the whole mesh, to the last bit.
class Surface {
  static WIDEN = 1e-3;                                         // (in the mesh's own units, where a part spans about 2)
  static inverse = new THREE.Matrix4();
  static line = new THREE.Ray();
  static corner = new THREE.Vector3();

  /**
   * Keep every triangle's box.
   * @param geometry: an indexed geometry, its triangles three numbers of the index each
   */
  constructor(geometry) {
    const index = geometry.index, position = geometry.attributes.position, v = Surface.corner;
    this.count = index.count / 3; this.vertices = new Uint32Array(index.count); this.box = new Float64Array(6 * this.count);
    for (let t = 0; t < this.count; t++) {
      const b = 6 * t; this.box.fill(Infinity, b, b + 3); this.box.fill(-Infinity, b + 3, b + 6);
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(position, this.vertices[3 * t + k] = index.getX(3 * t + k));
        if (v.x < this.box[b]) this.box[b] = v.x; if (v.y < this.box[b + 1]) this.box[b + 1] = v.y; if (v.z < this.box[b + 2]) this.box[b + 2] = v.z;
        if (v.x > this.box[b + 3]) this.box[b + 3] = v.x; if (v.y > this.box[b + 4]) this.box[b + 4] = v.y; if (v.z > this.box[b + 5]) this.box[b + 5] = v.z;
      }
    }
    // the mesh three.js is given: the part's own vertices, and for its triangles the few a line may meet
    const few = new THREE.BufferGeometry(); few.setAttribute('position', position); few.setIndex(new THREE.BufferAttribute(new Uint32Array(index.count), 1));
    this.few = new THREE.Mesh(few); this.few.matrixAutoUpdate = false;
  }

  /**
   * Where a line meets a mesh of this surface, as three.js's Mesh.raycast adds it.
   * @param mesh: the mesh (its place, material and bounds are the ones used)
   * @param raycaster: the line
   * @param hits: the list the meetings are added to
   */
  raycast(mesh, raycaster, hits) {
    const geometry = mesh.geometry, few = this.few, out = few.geometry.index.array, box = this.box, from = this.vertices, w = Surface.WIDEN;
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    few.geometry.boundingSphere = geometry.boundingSphere; few.geometry.boundingBox = geometry.boundingBox;
    few.material = mesh.material; few.matrixWorld.copy(mesh.matrixWorld);
    const line = Surface.line.copy(raycaster.ray).applyMatrix4(Surface.inverse.copy(mesh.matrixWorld).invert());
    const o = [line.origin.x, line.origin.y, line.origin.z], d = [line.direction.x, line.direction.y, line.direction.z];
    let n = 0;
    for (let t = 0; t < this.count; t++) {
      let near = -Infinity, far = Infinity, b = 6 * t, through = true;
      for (let k = 0; k < 3 && through; k++) {                 // the stretch of the line inside the box, side by side
        const lo = box[b + k] - w, hi = box[b + 3 + k] + w;
        if (Math.abs(d[k]) < 1e-12) through = o[k] >= lo && o[k] <= hi;
        else { const p = (lo - o[k]) / d[k], q = (hi - o[k]) / d[k]; near = Math.max(near, Math.min(p, q)); far = Math.min(far, Math.max(p, q)); through = near <= far; }
      }
      if (through) { out[n++] = from[3 * t]; out[n++] = from[3 * t + 1]; out[n++] = from[3 * t + 2]; }
    }
    few.geometry.setDrawRange(0, n);
    if (n) few.raycast(raycaster, hits);
  }
}
const surfaces = new WeakMap();
// what Raycaster.intersectObjects(parts, true) gathers: every object asked in turn and then its children, the plain meshes by their surface
function meet(object, hits) {
  if (object.layers.test(ray.layers)) {
    const g = object.geometry;
    if (object.isMesh && !object.isSkinnedMesh && !object.isInstancedMesh && !object.isBatchedMesh && g.index && !Array.isArray(object.material) && !g.morphAttributes.position && !g.groups.length) {
      if (!surfaces.has(g)) surfaces.set(g, new Surface(g));
      surfaces.get(g).raycast(object, ray, hits);
    } else if (object.raycast(ray, hits) === false) return;
  }
  for (const child of object.children) meet(child, hits);
}
// where the straight line from `from` to `to` (both in `parent`'s frame) first meets `part`'s surface (the nearest of several parts'): a bulb's place there and
// the way it faces (back along the line), as [x, y, z, nx, ny, nz]; nothing when the line misses
function touch(parent, part, from, to, out = 0.01) {
  _a.set(...from).applyMatrix4(parent.matrixWorld); _b.set(...to).applyMatrix4(parent.matrixWorld);
  ray.set(_a, _b.sub(_a).normalize()); ray.far = 40;
  const hits = []; for (const one of Array.isArray(part) ? part : [part]) meet(one, hits);
  const hit = hits.sort((a, b) => a.distance - b.distance)[0]; if (!hit) return null;
  const d = [from[0] - to[0], from[1] - to[1], from[2] - to[2]], l = Math.hypot(...d), p = parent.worldToLocal(hit.point.clone());
  return [p.x + d[0] / l * out, p.y + d[1] / l * out, p.z + d[2] / l * out, d[0] / l, d[1] / l, d[2] / l];
}

export function createTank({ renderer, assets }) {
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const flat = (o) => { const m = new THREE.MeshBasicMaterial(o); m.toneMapped = false; return m; };

  // ---- the parts --------------------------------------------------------------------------------------------------------------
  for (const k of ['tankTurret', 'tankBoom']) pale(assets[k], ...PAINT.turret);
  pale(assets.tankPod, ...PAINT.pod);
  pale(assets.tankHull, ...PAINT.hull); pale(assets.tankArm, ...PAINT.arm);
  pale(assets.tankLimb, ...PAINT.limb); pale(assets.tankRear, ...PAINT.rear);
  const hull = sized(assets.tankHull, HULL.size, { turn: Math.PI / 2 }); hull.position.set(0, (DECK + HULL.foot) / 2, HULL.mid); body.add(hull);
  // its rear end, over the hull's rear two thirds: its rear plate just proud of the hull's, its deck just over the hull's
  const rs = REARM.scale, rear = scaled(assets.tankRear, [rs, rs * REARM.tall, rs], { turn: -Math.PI / 2 });
  rear.position.set(0, HULL.foot + 0.16 + REARM.foot * rs * REARM.tall, REARM.at - REARM.end * rs); body.add(rear);
  const deckTop = rear.position.y + REARM.deck * rs * REARM.tall, shell = [hull, rear];
  // the four rams it stands its nose up on to bring both limbs down (boss-fight-1 58.5 and 59.1 s): drawn up inside the hull
  // until then, their feet at its foot
  const rams = [-2.05, -0.72, 0.72, 2.05].map(x => { const r = scaled(assets.tankRam, RAM.leg); r.position.set(x, 0, -3.7); body.add(r); return r; });
  // a limb: `swing` turns the whole of it out about the hull's nose corner; `arm` is the slab, from its rear end; `pod` the
  // limb's body (its turning point at the group's origin, the body running from there along -z, its prow and the drum
  // before it) and `link` the strut from there up to the arm's end when the limb is out
  const pods = [], limbs = [];
  const lying = (side) => { const wrap = new THREE.Group(), holder = sized(assets.tankPod, POD.size); wrap.add(holder); pods.push({ wrap, holder, side }); return wrap; };
  for (const side of [-1, 1]) {
    const rearPod = lying(side); rearPod.position.set(side * LIMB.x, POD.mid, POD.rear); group.add(rearPod);
    const swing = new THREE.Group(); swing.position.set(side * LIMB.x, 0, -LIMB.ahead); group.add(swing);
    // the shoulder the arm's rear end sits on: a turntable with a red band, and its post
    const shoulder = scaled(assets.tankShoulder, SHOULDER.scale); shoulder.position.y = SHOULDER.at + SHOULDER.foot * SHOULDER.scale; swing.add(shoulder);
    const arm = new THREE.Group(); swing.add(arm);
    const slab = sized(assets.tankArm, ARM.size, { level: ARM.level, mirror: side < 0 }); slab.position.set(0, 0, -ARM.size[2] / 2); arm.add(slab);
    // (`roll` turns the body about its own length at the knuckle; `gear` is the drum on its axle, with its plates)
    const pod = new THREE.Group(); pod.rotation.order = 'ZXY'; swing.add(pod);
    const roll = new THREE.Group(); pod.add(roll);
    const [, sy, sz] = LIMBM.scale, shape = scaled(assets.tankLimb, LIMBM.scale, { turn: Math.PI });
    shape.position.set(-side * LIMBM.in, LIMBM.foot * sy - LIMB.rest[2], POD.hub - LIMBM.rear * sz); roll.add(shape);
    const gear = new THREE.Group(); gear.position.set(shape.position.x, shape.position.y + LIMBM.axle[1] * sy, shape.position.z - LIMBM.axle[0] * sz); roll.add(gear);
    const drum = sized(assets.tankDrum, DRUM.size, { turn: Math.PI / 2 }); drum.userData.full = drum.scale.clone(); gear.add(drum);
    // (a plate: `spoke` is its place round the axle, `hinge` its long edge on the hub; it lies along the hub from there and swings out about that edge)
    const plates = Array.from({ length: DRUM.plates }, (v, i) => {
      const spoke = new THREE.Group(), hinge = new THREE.Group(), plate = scaled(assets.tankPlate, DRUM.plate, { turn: Math.PI / 2 });
      spoke.rotation.x = i / DRUM.plates * Math.PI * 2; plate.position.set(0, DRUM.thick / 2, DRUM.wide / 2); hinge.add(plate); spoke.add(hinge); gear.add(spoke);
      return { spoke, hinge };
    });
    const link = new THREE.Group(), ramA = scaled(assets.tankRam, RAM.strut), ramB = scaled(assets.tankRam, RAM.strut);
    ramA.rotation.x = -Math.PI / 2; ramA.position.z = -RAM.half * RAM.strut; ramB.rotation.x = Math.PI / 2; link.add(ramA, ramB); swing.add(link);
    limbs.push({ side, swing, arm, slab, pod, roll, shape, gear, drum, plates, link, ramB });
  }
  const turret = new THREE.Group(); turret.position.set(0, 0, TURRET_AT); body.add(turret);
  const drum = fit(assets.tankTurret, TURRET); drum.position.y = TURRET.base; turret.add(drum);
  const top = TURRET.base + 0.6 * TURRET.scale[1];
  const jester = fit(assets.tankJester, JESTER); jester.position.set(0, top - 0.12, 0.45); turret.add(jester);
  // (and a jester's head on the nose, in the middle of its slope between the two round ports: boss-fight-1 22.85 s, 27.0 s)
  const nosey = fit(assets.tankJester, { ...JESTER, scale: NOSEY.scale }); nosey.position.set(...NOSEY.at); nosey.rotation.x = NOSEY.lean; body.add(nosey);
  // the secondary turrets along the deck's sides, each on its own aim (update)
  const O = BOSS.orbs, long = new THREE.Box3().setFromObject(assets.tankBarrel.scene, true).getSize(new THREE.Vector3()).z;
  const guns = O.guns.map(([x, z]) => {
    const tub = new THREE.Group(), tubM = scaled(assets.tankTub, TUB.scale), hinge = new THREE.Group(), barrel = scaled(assets.tankBarrel, BARREL.long / long, { turn: Math.PI / 2 });
    tubM.position.set(0, TUB.mid, -TUB.port); hinge.position.set(O.pivot[0], O.pivot[1], 0); hinge.add(barrel); tub.add(tubM, hinge); tub.position.set(x, O.foot, z); body.add(tub);
    return { tub, hinge, barrel };
  });
  // the boom: from the deck behind the turret up and back over the tail (10 s)
  let boomBox = null;
  {
    const src = assets.tankBoom.scene, box = new THREE.Box3().setFromObject(src), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const boom = fit(assets.tankBoom, { scale: [5.6 / size.x, 5.6 / size.x, 5.6 / size.x], pivot: [box.min.x, mid.y, mid.z], turn: -Math.PI / 2 });
    const lean = new THREE.Group(); lean.position.set(0, DECK + 0.3, BOOM.foot); lean.add(boom); body.add(lean); body.updateMatrixWorld(true);
    // (its file has it sloping already: it is turned on from there until it leans back BOOM.up degrees from the deck)
    const own = new THREE.Box3().setFromObject(lean), slope = Math.atan2(own.max.y - own.min.y, own.max.z - own.min.z);
    lean.rotation.x = -(BOOM.up * DEG - slope); body.updateMatrixWorld(true); boomBox = new THREE.Box3().setFromObject(lean);
  }
  // the ball (boss-fight-2 44.2 s): dark iron studded with short cones, five-sided lamps all over it, in its pen at the
  // deck's rear, under the boom's end. Its lamps burn: wherever its own paint is red it gives light, as bright as `lamp`.
  const lamp = { value: 1 }, ball = scaled(assets.tankBall, BALL.scale); ball.position.set(BALL.at[0], deckTop + BALL.foot * BALL.scale, BALL.at[1]); body.add(ball);
  ball.traverse(o => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.onBeforeCompile = sh => {
      sh.uniforms.uLamp = lamp;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLamp;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
 totalEmissiveRadiance += vec3(1.0, 0.17, 0.2) * smoothstep(0.16, 0.36, diffuseColor.r - max(diffuseColor.g, diffuseColor.b)) * uLamp;`);
    };
    o.material.customProgramCacheKey = () => 'lamp';
  });
  // the cable from the boom's end down to the ball's tip: one thin dark line
  {
    const A = new THREE.Vector3(0, boomBox.max.y - 0.3, boomBox.max.z - 0.35), B = new THREE.Vector3(BALL.at[0], ball.position.y + BALL.foot * BALL.scale - 0.06, BALL.at[1]);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, A.distanceTo(B), 6), new THREE.MeshStandardMaterial({ color: 0x241c1c, roughness: 0.6, metalness: 0.6 }));
    cable.position.copy(A).add(B).multiplyScalar(0.5); cable.quaternion.setFromUnitVectors(_up, B.clone().sub(A).normalize()); body.add(cable);
  }
  group.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.material.toneMapped = false; } });
  // a limb as boss.js has it: [its arm's pitch, how far ahead of the nose corner and how high its body's turning point is, the
  // body's own direction (0 ahead, 90 up), its swing out to the side, how far it is drawn in, the body's lean outward, how far
  // its drum stands open, the body's roll about its own length]; `spin`: how far its drum has turned
  function pose(L, P, hot, level, spin = 0) {
    const a = P[0] * DEG, fold = P[5], af = ARM.fore[0] + (ARM.rest[0] - ARM.fore[0]) * fold, ah = ARM.fore[1] + (ARM.rest[1] - ARM.fore[1]) * fold;
    const ef = af + (ARM.size[2] - 0.5) * Math.cos(a), eh = ah + (ARM.size[2] - 0.5) * Math.sin(a) - 0.3, far = Math.hypot(ef - P[1], eh - P[2]), aim = Math.atan2(eh - P[2], ef - P[1]);
    L.swing.rotation.y = -L.side * P[4] * DEG; L.arm.position.set(0, ah, -af); L.arm.rotation.x = a;
    L.pod.position.set(0, P[2], -P[1]); L.pod.rotation.set(P[3] * DEG, 0, -L.side * (P[6] || 0) * DEG);
    L.roll.rotation.z = ROLL * L.side * (P[8] || 0) * DEG; L.gear.rotation.x = spin;
    // the drum: shut it is whole; opening, its plates swing out from the skin about their hinges while the hub draws in
    const open = P[7] || 0, hub = 1 - (1 - DRUM.hub) * open, stand = (DRUM.lie + (DRUM.stand - DRUM.lie) * open) * DEG;
    L.drum.scale.copy(L.drum.userData.full).multiplyScalar(hub);
    for (const p of L.plates) { p.spoke.visible = open > 0.03; p.hinge.position.set(0, DRUM.size[1] / 2 * hub, -DRUM.wide / 2); p.hinge.rotation.x = -stand; }
    // the strut: from the body's turning point to the arm's end, its two rams sliding one along the other; gone inside the hull when the limb is drawn in
    L.link.position.copy(L.pod.position); L.link.rotation.x = aim; L.ramB.position.z = -far + RAM.half * RAM.strut; L.link.visible = fold < 0.6;
    if (L.hot) { L.hot.opacity = hot * (0.35 + 0.65 * level); L.lamp.intensity = 5 * hot; L.heat.opacity = Math.min(1, Math.max(0, (hot - 0.14) / 0.22)) * 0.85; }
  }
  for (const L of limbs) pose(L, LIMB.rest, 0, 1);
  group.updateMatrixWorld(true);

  // ---- the bulbs: A burn, D are the dark ones between them, R the red lights at the rear ----------------------------------------
  const halo = (size, tint) => new THREE.ShaderMaterial({
    uniforms: { uHalf: { value: 600 }, uSize: { value: size }, uLevel: { value: 1 }, uTint: { value: new THREE.Vector3(...tint) } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    // (drawn a little nearer than the bulb, so that the plate it sits on does not cut its glow in half)
    // (and fainter the farther off: from forty metres the bulbs are dim points with next to no glow round them, figure 10 s)
    vertexShader: `uniform float uHalf, uSize; varying float vNear; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); float far = length(mv.xyz); vNear = min(1.0, 18.0 / far); vNear *= vNear * vNear; mv.xyz *= 1.0 - min(0.5, 0.15 / far); gl_Position = projectionMatrix * mv; gl_PointSize = uSize * projectionMatrix[1][1] * uHalf / max(0.1, -mv.z); }`,
    fragmentShader: `uniform float uLevel; uniform vec3 uTint; varying float vNear; void main() { float d = length(gl_PointCoord * 2.0 - 1.0); if (d > 1.0) discard; gl_FragColor = vec4(uTint * pow(1.0 - d, 2.0) * uLevel * vNear, 1.0); }`,
  });
  // the pool of light a burning bulb throws on the plate it sits on (10 s: the plate a fifth lighter within a hand of a bulb)
  const pool = (tint) => new THREE.ShaderMaterial({
    uniforms: { uLevel: { value: 1 }, uTint: { value: new THREE.Vector3(...tint) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `varying vec2 vUv; varying float vNear; void main() { vUv = uv; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vNear = min(1.0, 18.0 / length(mv.xyz)); vNear = 0.08 + 0.92 * vNear * vNear * vNear; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uLevel; uniform vec3 uTint; varying vec2 vUv; varying float vNear; void main() { float d = length(vUv * 2.0 - 1.0); gl_FragColor = vec4(uTint * pow(max(0.0, 1.0 - d), 1.6) * uLevel * vNear, 1.0); }`,
  });
  const pools = { A: pool([0.2, 0.15, 0.06]), R: pool([0.24, 0.035, 0.035]), M: pool([0.2, 0.15, 0.06]), B: pool([0, 0, 0]) }, poolGeo = new THREE.PlaneGeometry(0.7, 0.7), _z = new THREE.Vector3(0, 0, 1);
  // a bulb is a low five-sided stud 0.18 m across; its halo reaches half as far again (67.2 s, from two metres) and is
  // faint: from forty metres a bulb is a dim warm point with next to none (figure 10 s)
  const bulbGeo = new THREE.CylinderGeometry(0.045, 0.092, 0.05, 5), bulbs = { A: flat({ color: 0xffffff }), D: flat({ color: 0x241815 }), R: flat({ color: 0xffffff }), M: flat({ color: 0xffffff }) };
  const halos = { A: halo(0.46, [0.5, 0.29, 0.04]), R: halo(0.46, [0.7, 0.07, 0.07]), M: halo(0.46, [0.5, 0.29, 0.04]), B: halo(0.34, [0.6, 0.05, 0.06]) };      // (B: the ball's lamps)
  // a string of bulbs of one kind, each [x, y, z, nx, ny, nz] in `parent`'s frame
  function string(parent, pts, kind = 'A') {
    pts = pts.filter(Boolean); if (!pts.length) return [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), im = new THREE.InstancedMesh(bulbGeo, bulbs[kind], pts.length);
    pts.forEach((p, i) => im.setMatrixAt(i, m.compose(_a.set(p[0], p[1], p[2]), q.setFromUnitVectors(_up, _b.set(p[3], p[4], p[5])), one)));
    im.frustumCulled = false; parent.add(im);
    if (!halos[kind]) return [im];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(p => [p[0] + p[3] * 0.03, p[1] + p[4] * 0.03, p[2] + p[5] * 0.03]), 3));
    const h = new THREE.Points(g, halos[kind]); h.frustumCulled = false; h.renderOrder = 4; parent.add(h);
    const pm = new THREE.InstancedMesh(poolGeo, pools[kind], pts.length);
    pts.forEach((p, i) => pm.setMatrixAt(i, m.compose(_a.set(p[0], p[1], p[2]), q.setFromUnitVectors(_z, _b.set(p[3], p[4], p[5])), one)));
    pm.frustumCulled = false; pm.renderOrder = 3; parent.add(pm);
    return [im, h, pm];
  }
  const alternate = (parent, pts) => { string(parent, pts.filter((p, i) => i % 2 === 0), 'A'); string(parent, pts.filter((p, i) => i % 2 === 1), 'D'); };

  // round each rear pod's plate, a six-cornered outline just inside its edge: one burning, one dark, in turn (10 s)
  const outline = [[-2.95, 0], [-2.6, 0.55], [2.6, 0.55], [2.95, 0], [2.6, -0.55], [-2.6, -0.55]];
  for (const pod of pods) alternate(pod.wrap, walk(outline, true, 0.42).map(p => touch(pod.wrap, pod.holder, [pod.side * 3, p[1], p[0]], [0, p[1], p[0]], 0.012)));
  // an arm has them round its plate, just inside its edge (40 s); a limb's body one in each socket of its outer flank that
  // the drum does not cover (boss 31.0 s: round the pod's plate and on along the prow's end)
  for (const { arm, slab, roll, shape, side } of limbs) {
    const L = ARM.size[2], h = ARM.size[1] / 2 - 0.13, z0 = -L / 2, [, sy, sz] = LIMBM.scale;
    string(arm, walk([[-L / 2 + 0.2, 0], [-L / 2 + 0.55, h], [L / 2 - 0.55, h], [L / 2 - 0.2, 0], [L / 2 - 0.55, -h], [-L / 2 + 0.55, -h]], true, 0.36).map(p => touch(arm, slab, [side * 3, p[1], z0 + p[0]], [0, p[1], z0 + p[0]], 0.012)));
    // (in turn round the plate, one burning and one dark: 6.9 s)
    const round = ([z, y]) => Math.atan2(y + 0.2, z + 0.3);
    alternate(roll, LIMBM.sockets.filter(([z, y]) => Math.hypot((z - LIMBM.axle[0]) * sz, (y - LIMBM.axle[1]) * sy) > DRUM.size[1] / 2 + 0.05).sort((a, b) => round(a) - round(b))
      .map(([z, y]) => touch(roll, shape, [side * 3, shape.position.y + y * sy, shape.position.z - z * sz], [0, shape.position.y + y * sy, shape.position.z - z * sz], 0.012)));
  }
  // along the deck's edge on both sides, small and close (63.4 s: some thirty-five to a side), and across the tail under the red lights
  for (const s of [-1, 1]) string(body, Array.from({ length: 35 }, (v, i) => touch(body, shell, [s * 7, DECK - 0.08, -4.3 + i * 0.32], [0, DECK - 0.08, -4.3 + i * 0.32])));
  string(body, Array.from({ length: 9 }, (v, i) => touch(body, shell, [(i - 4) * 0.46, DECK - 0.22, 12], [(i - 4) * 0.46, DECK - 0.22, 0])));
  // the nose's band: three rows round the bow, the middle one's every second bulb dark (8 and 60 s); that row burns red
  // while a limb is up or coming down (58.4 to 61.3 s; boss-fight-1 59.1 s) and yellow like the others after (61.9 s)
  for (let r = 0; r < 3; r++) {
    const row = Array.from({ length: 13 - (r % 2) }, (v, i) => { const x = (i - 6 + (r % 2) * 0.5) * 0.42, y = 1.42 + r * 0.36; return touch(body, hull, [x * 1.5, y, -12], [x, y, -2]); });
    if (r === 1) { string(body, row.filter((p, i) => i % 2 === 0), 'M'); string(body, row.filter((p, i) => i % 2 === 1), 'D'); } else string(body, row);
  }
  // along the rear deck's two edges, on whatever stands highest there
  string(body, [-1, 1].flatMap(sx => Array.from({ length: 7 }, (v, i) => touch(body, rear, [sx * 2.56, 8, 3.5 + i * 0.47], [sx * 2.56, 0, 3.5 + i * 0.47]))));
  // down the rear plate's two edges, two abreast, and along its foot (44.2 s: yellow lamps round its border)
  string(body, [-2.45, -2.12, 2.12, 2.45].flatMap(x => Array.from({ length: 5 }, (v, i) => touch(body, shell, [x, 0.82 + i * 0.4, 12], [x, 0.82 + i * 0.4, 0]))));
  string(body, Array.from({ length: 9 }, (v, i) => touch(body, shell, [(i - 4) * 0.5, 0.62, 12], [(i - 4) * 0.5, 0.62, 0])));
  // the tail's red lights: two rows of five (41.5 s)
  string(body, [-1, 1].flatMap(s => Array.from({ length: 5 }, (v, i) => touch(body, shell, [s * (0.75 + i * 0.27), DECK - 0.5, 12], [s * (0.75 + i * 0.27), DECK - 0.5, 0]))), 'R');
  // the turret: a ring round the drum's foot, and a column either side of the gun between it and the speakers (20 and 64.8 s)
  string(turret, Array.from({ length: 30 }, (v, i) => { const a = (i + 0.5) / 30 * Math.PI * 2, y = TURRET.base + 0.62; return touch(turret, drum, [Math.sin(a) * 6, y, Math.cos(a) * 6], [0, y, 0]); }));
  for (const s of [-1, 1]) string(turret, Array.from({ length: 5 }, (v, i) => { const y = TURRET.base + 0.95 + i * 0.3; return touch(turret, drum, [s * 1.06, y, -9], [s * 1.06, y, 0]); }));

  // ---- the speakers' glow: four red cones, two either side of the gun ---------------------------------------------------------
  const cone = flat({ map: texture(128, 128, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(120,10,24,1)'); gr.addColorStop(0.3, 'rgba(70,4,12,1)'); gr.addColorStop(0.5, 'rgba(255,70,90,1)'); gr.addColorStop(0.8, 'rgba(255,40,64,0.9)'); gr.addColorStop(1, 'rgba(255,30,50,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  }), transparent: true, depthWrite: false, fog: false });      // (they burn as red through the haze: figure 10 s)
  for (const s of [-1, 1]) for (const y of [0.1, -0.04]) {
    const at = touch(turret, drum, [s * 0.345 * TURRET.scale[2], TURRET.base + (y + 0.3) * TURRET.scale[1], -9], [s * 0.345 * TURRET.scale[2], TURRET.base + (y + 0.3) * TURRET.scale[1], 0], 0.02); if (!at) continue;
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.27, 24), cone); d.position.set(at[0], at[1], at[2]); d.rotation.y = Math.PI; d.renderOrder = 3; turret.add(d);
  }

  // ---- a thrown pod's track faces burn red-orange between their cleats, each limb's by itself (boss-fight-2 58.3 and 65.2 s) -------
  const hotMap = texture(64, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) { const y = (i + 0.5) / 6 * h, gr = g.createLinearGradient(0, y - 13, 0, y + 13); gr.addColorStop(0, 'rgba(255,60,10,0)'); gr.addColorStop(0.5, 'rgba(255,150,60,1)'); gr.addColorStop(1, 'rgba(255,60,10,0)'); g.fillStyle = gr; g.fillRect(w * 0.12, y - 13, w * 0.76, 26); }
  });
  const heatMap = texture(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,170,120,1)'); gr.addColorStop(0.55, 'rgba(255,110,60,0.75)'); gr.addColorStop(1, 'rgba(255,60,20,0)');
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  for (const L of limbs) {
    L.hot = flat({ map: hotMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, side: THREE.DoubleSide });
    const [, sy, sz] = LIMBM.scale, q = L.shape.position, mid = q.z + (LIMBM.rear - LIMBM.corner[0]) / 2 * sz, len = (LIMBM.rear + LIMBM.corner[0]) * sz - 0.5;
    for (const y of [q.y - LIMBM.foot * sy - 0.02, q.y + LIMBM.top * sy + 0.02]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.2, len), L.hot); p.rotation.x = Math.PI / 2; p.position.set(q.x, y, mid); p.renderOrder = 3; L.roll.add(p); }
    L.lamp = new THREE.PointLight(0xff6a28, 0, 12, 1.6); L.lamp.position.set(q.x, 0, mid); L.roll.add(L.lamp);
    // (and as it passes, the arm over it glows salmon along its upper side: boss-fight-1 63.75 to 63.95 s)
    L.heat = flat({ map: heatMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, side: THREE.DoubleSide });
    const over = new THREE.Mesh(new THREE.PlaneGeometry(ARM.size[0] * 0.9, ARM.size[2] - 0.7), L.heat); over.rotation.x = Math.PI / 2; over.position.set(0, ARM.size[1] / 2 + 0.03, -ARM.size[2] / 2); over.renderOrder = 3; L.arm.add(over);
    const flank = new THREE.Mesh(new THREE.PlaneGeometry(ARM.size[2] - 0.7, ARM.size[1] * 0.6), L.heat); flank.rotation.y = Math.PI / 2; flank.position.set(L.side * (ARM.size[0] / 2 + 0.03), ARM.size[1] * 0.18, -ARM.size[2] / 2); flank.renderOrder = 3; L.arm.add(flank);
  }

  // ---- its bulbs' light: on its own plates, on whoever stands by it, and a warm band on the floor round it ------------------------
  // (its long shadow on the floor is the sun's, set up with the others' in view.js)
  const lamps = new THREE.Group(), lampAt = [[-5.9, -3.5], [5.9, -3.5], [-5.9, 2.5], [5.9, 2.5], [0, 8.6]];
  for (const [x, a] of lampAt) { const l = new THREE.PointLight(0xffac5c, 0, 9, 1.6); l.position.set(x, 1.4, -a); lamps.add(l); }
  group.add(lamps);
  const data = (w, h, span, fn) => texture(w, h, (g) => {
    const img = g.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = fn((i + 0.5) / w * span[0] - span[0] / 2, (j + 0.5) / h * span[1] - span[1] / 2), k = (j * w + i) * 4; img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = c[3]; }
    g.putImageData(img, 0, 0);
  });
  const glowTex = data(128, 256, [16, 22], (x, z) => {
    const dx = Math.abs(x) - PLATE_X, dz = Math.abs(z) - 6.5, d = dx > 0 || dz > 0 ? Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) : Math.max(dx, dz), v = d > 0 ? Math.exp(-d / 1.15) : Math.exp(d / 0.7);
    return [255 * v, 118 * v, 34 * v, 255];
  });
  const shadeTex = data(64, 128, [14, 20], (x, z) => { const d = Math.hypot(Math.max(Math.abs(x) - 3.5, 0), Math.max(Math.abs(z) - 5.8, 0)); return [8, 5, 12, 255 * Math.exp(-d * d / 2.2)]; });
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(14, 20), flat({ map: shadeTex, transparent: true, depthWrite: false, opacity: 0.5 }));
  shade.rotation.x = -Math.PI / 2; shade.position.y = 0.04; shade.renderOrder = 2; shade.frustumCulled = false; group.add(shade);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(16, 22), flat({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.22 }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.05; glow.renderOrder = 2; glow.frustumCulled = false; group.add(glow);

  let size = new THREE.Vector2();
  const _eye = new THREE.Vector3();
  // b: the simulation's tank
  function update(b, dt, camera) {
    group.visible = !!(b && b.present && !b.destroyed);
    const level = group.visible ? (b.bulbs === undefined ? 1 : b.bulbs) : 0;
    if (!group.visible) { for (const l of lamps.children) l.intensity = 0; return; }
    // (its bulbs' light on its own plates and on the floor tells from near by only: from forty metres its shaded side is as
    // dark as the wall behind it, figure 10 s)
    const far = camera ? _eye.set(b.pos[0], 2, b.pos[2]).distanceTo(camera.position) : 0, near = 0.08 + 0.92 * Math.pow(Math.min(1, 18 / Math.max(far, 1)), 3);
    for (const l of lamps.children) l.intensity = 1.6 * level * near;
    // (blown up, it goes over on its side as it lifts)
    const blown = b.blown || 0;
    // (a limb held high tips the whole of it toward its other side: boss-fight-1 21.6 to 22.2 s)
    const tip = b.tip || 0;
    group.position.set(b.pos[0], b.pos[1] + blown * 2.2 + Math.abs(tip) * 0.35, b.pos[2]); group.rotation.y = -b.facing; group.rotation.z = blown * 0.6 + tip * 0.17;
    // (a secondary turret: its tub turned to its heading, its barrel pitched in the socket and knocked back a hand as an orb leaves)
    (b.guns || []).forEach((g, i) => { const T = guns[i]; if (!T) return; T.tub.rotation.y = Math.PI / 2 - g.yaw; T.hinge.rotation.z = g.pitch; T.barrel.position.x = BARREL.ball * BARREL.long / 2 - (g.kick || 0); });
    turret.rotation.y = -b.turret; drum.position.z = 0.22 * Math.sin(Math.PI * Math.min(1, (b.fired || 0) / 0.14));      // (the gun kicks back as a row of discs leaves it: boss-fight-1 50.58 s)
    // (only a sweeping limb's track glows, and the ground under it: boss-fight-1 63.7 to 63.9 s; one raised to strike shows a dark
    // cleated run: 22.2 s, 58.6 s)
    limbs.forEach((L, i) => { const s = b.limbs && b.limbs[i]; pose(L, s ? s.pose : LIMB.rest, s && s.kind === 'sweep' ? s.hot : 0, level, s ? s.spin : 0); });
    // (its hull up on its legs, nose first, while both limbs stand over it)
    const lift = b.lift || 0; body.position.y = lift * 0.8; body.rotation.x = lift * 0.12;      // (boss-fight-1 58.6 to 59.0 s: its nose a metre and more up on the four pillars)
    // (its rams come out of its foot as far as the nose has risen, and stand on the ground)
    const out = Math.min(1, lift * 6) * (HULL.foot + 0.05) + body.position.y + 3.7 * Math.sin(body.rotation.x);
    for (const r of rams) r.position.y = HULL.foot + 0.05 + RAM.half * RAM.leg - out;
    const red = Math.min(1, Math.max(0, ...(b.limbs || []).map(l => l.hot)) * 2), mix = (a, c) => (a + (c - a) * red) * level;
    bulbs.M.color.setRGB(mix(1.0, 1.0), mix(0.84, 0.3), mix(0.2, 0.28)); halos.M.uniforms.uTint.value.set(mix(0.5, 0.75), mix(0.29, 0.1), mix(0.04, 0.1)); pools.M.uniforms.uTint.value.set(mix(0.3, 0.36), mix(0.24, 0.06), mix(0.12, 0.06));
    const lit = (a, c) => (c + (a - c) * near) * level;      // (yellow-white from near by, a dim amber point far off)
    bulbs.A.color.setRGB(lit(1.0, 0.45), lit(0.84, 0.27), lit(0.2, 0.03)); bulbs.R.color.setRGB(0.05 + 0.95 * level, 0.02 + 0.1 * level, 0.02 + 0.12 * level);
    cone.color.setScalar(0.35 + 0.65 * level); glow.material.opacity = 0.22 * level * near; lamp.value = 0.12 + 0.88 * level;
    renderer.getDrawingBufferSize(size); for (const k in halos) { halos[k].uniforms.uLevel.value = pools[k].uniforms.uLevel.value = level; halos[k].uniforms.uHalf.value = size.y / 2; }
  }
  return { group, update, turret, limbs };
}
