// Everything that is thrown, fired, struck or burnt: the tank's decorations, its orbs, the Pod's shots and beam,
// sparks, sword trails, smoke, the explosion and what it leaves. Drawn from the simulation's state and events.
import * as THREE from 'three';
import { rng } from './util.js';
import { BOSS, POD } from './config.js';

const UP = new THREE.Vector3(0, 1, 0);

// ---- a batch of camera-facing sprites: soft discs, rings, squares, splinters, billows and streaks in one draw ------------------
function spriteBatch(max, blending, order) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  const at = new Float32Array(max * 4), col = new Float32Array(max * 4), aux = new Float32Array(max * 4);
  const aAt = new THREE.InstancedBufferAttribute(at, 4), aCol = new THREE.InstancedBufferAttribute(col, 4), aAux = new THREE.InstancedBufferAttribute(aux, 4);
  for (const a of [aAt, aCol, aAux]) a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('at', aAt); geo.setAttribute('col', aCol); geo.setAttribute('aux', aAux);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending, toneMapped: false,
    vertexShader: `attribute vec4 at; attribute vec4 col; attribute vec4 aux; varying vec4 vCol; varying vec2 vUv; varying float vShape; varying float vSeed;
      void main() { vCol = col; vUv = position.xy; vShape = aux.z; vSeed = aux.w;
        vec4 mv = modelViewMatrix * vec4(at.xyz, 1.); float c = cos(aux.x), s = sin(aux.x); vec2 p = position.xy * vec2(at.w, at.w * aux.y);
        mv.xy += vec2(p.x * c - p.y * s, p.x * s + p.y * c); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec4 vCol; varying vec2 vUv; varying float vShape; varying float vSeed;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() { float r = length(vUv), a; vec3 c = vCol.rgb;
        if (vShape < 0.5) a = smoothstep(1., 0., r); else if (vShape < 1.5) a = exp(-r * r * 4.5);
        else if (vShape < 2.5) a = smoothstep(0.09, 0., abs(r - 0.86)); else if (vShape < 3.5) a = 1.;
        else if (vShape < 4.5) { float v = abs(vUv.x) * 0.62; a = max(smoothstep(0.17, 0.1, abs(vUv.y + 0.6 - v)), smoothstep(0.17, 0.1, abs(vUv.y + 0.05 - v))) * step(abs(vUv.x), 0.92); }
        else if (vShape < 5.5) a = step(abs(vUv.x) + abs(vUv.y), 1.);
        else if (vShape < 6.5) { vec2 q = vUv * 1.6 + vSeed * vec2(31., 17.); float n = n2(q) * 0.65 + n2(q * 2.7 + 5.) * 0.35; a = smoothstep(1., 0.4, r + (n - 0.5)); c *= 0.7 + 0.45 * n + 0.12 * vUv.y; }
        else a = (1. - abs(vUv.y)) * smoothstep(1., 0.2, abs(vUv.x));
        if (a < 0.004) discard; gl_FragColor = vec4(c, vCol.a * a); }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = order;
  let n = 0;
  return {
    mesh, begin() { n = 0; },
    // shape: 0 soft disc, 1 glow, 2 ring, 3 square, 4 double chevron (pointing down), 5 splinter (a diamond), 6 billow, 7 streak
    add(x, y, z, size, r, g, b, a, rot = 0, aspect = 1, shape = 0, seed = 0) { if (n >= max) return; at.set([x, y, z, size], n * 4); col.set([r, g, b, a], n * 4); aux.set([rot, aspect, shape, seed], n * 4); n++; },
    end() { geo.instanceCount = n; aAt.needsUpdate = aCol.needsUpdate = aAux.needsUpdate = true; },
  };
}

export function createFx({ scene, renderer }) {
  const glow = spriteBatch(3000, THREE.AdditiveBlending, 4), haze = spriteBatch(1500, THREE.NormalBlending, 3);
  scene.add(haze.mesh, glow.mesh);
  const R = rng(77);
  // Sparks that keep to a shape: a swarm is so many sparks whose places at a moment are given by one function of the
  // spark and the time since it began, drawn as dashes along the way each is going (so a band's sparks lie along the band).
  //   { n, life, t, place(i, t, out) -> whether it is there, tone(i, t, out) -> alpha (out: r, g, b), dash: [least, most, per m/s] half lengths, wide }
  const fine = spriteBatch(7000, THREE.AdditiveBlending, 4); scene.add(fine.mesh);
  // (sparks seen whole, whatever stands before them: the hoops of the Pod's strike lie half within the hull they burst on, and the footage shows them all round, 47.67 to 47.84 s)
  const over = spriteBatch(3600, THREE.AdditiveBlending, 5); over.mesh.material.depthTest = false; scene.add(over.mesh);
  const swarms = [], curtains = [], _A = [0, 0, 0], _B = [0, 0, 0], _C = [0, 0, 0];
  const HOT = [1, 0.96, 0.82], GOLD = [1, 0.72, 0.26], EMBER = [1, 0.45, 0.12];
  const heat = (age, hot, life, out) => { const k = Math.min(1, age / hot), m = Math.max(0, Math.min(1, (age - life * 0.6) / (life * 0.4))); for (let j = 0; j < 3; j++) out[j] = (HOT[j] + (GOLD[j] - HOT[j]) * k) * (1 - m) + EMBER[j] * m; };
  // An evade made as a blow arrives (boss-fight-1 22.50 to 22.75 s from behind, 27.93 to 28.20 s from above). Over the place
  // she left stands a curtain of some twenty-five thin pale lines, as wide as she is and half as tall again, thick and
  // close in its first frame, thinner and taller in the next, gone after an eighth of a second. In it two narrow fountains
  // of gold sparks, a metre and a half tall. And bands of gold sparks: each a piece of a spiral on a widening funnel, one
  // end on the ground at her feet and the other lifted, drawing itself outward from her and turning as it widens; one runs
  // the way she evades and carries a thin bright line along its middle. Every dash lies along its band.
  function evadeSparks(at, h) {
    curtains.push({ at: at.slice(), t: 0, lines: Array.from({ length: 26 }, () => ({ x: R.range(-0.4, 0.4), z: R.range(-0.28, 0.28), h: R.range(0.7, 1.15), w: R.range(0.6, 1.4), ph: R() * 6.28 })) });
    for (const side of [-1, 1]) {
      const n = 80, P = Array.from({ length: n }, () => [R.range(-0.07, 0.07), R.range(-0.07, 0.07), R.range(0.5, 1.7), R.range(0, 0.14), R.range(0.22, 0.34), R.range(-0.5, 0.5), R.range(-0.5, 0.5)]), x0 = at[0] + Math.cos(h) * side * 0.2, z0 = at[2] + Math.sin(h) * side * 0.2;
      swarms.push({ n, life: 0.5, t: 0, dash: [0.025, 0.07, 0.006], wide: 0.012,
        place(i, t, o) { const q = P[i], tt = t - q[3]; if (tt < 0 || tt > q[4]) return false; o[0] = x0 + q[0] + q[5] * tt; o[1] = at[1] + 0.05 + q[2] * (1 - Math.exp(-tt / 0.07)) - 2.4 * tt * tt; o[2] = z0 + q[1] + q[6] * tt; return true; },
        tone(i, t, o) { const q = P[i], tt = t - q[3]; heat(tt, 0.05, q[4], o); return 0.8 * (1 - (tt / q[4]) * (tt / q[4])); } });
    }
    const band = (a0, span, rise, tiltTo, tilt, n, lined) => {
      const m = lined ? n + 90 : n, P = Array.from({ length: m }, (v, i) => i < n ? [R(), R.range(-0.15, 0.15), R.range(-0.06, 0.06), R.range(0.28, 0.42)] : [(i - n) / 90, 0, 0, 0.32]);
      swarms.push({ n: m, life: 0.55, t: 0, dash: [0.028, 0.075, 0.006], wide: 0.012,
        place(i, t, o) {
          const q = P[i], u = q[0], tt = t - u * 0.1; if (tt < 0 || tt > q[3]) return false;
          const a = a0 + span * u + 1.0 * tt, r = Math.max(0.05, 0.3 + 1.7 * (1 - Math.exp(-tt / 0.12)) * (0.4 + 0.6 * u) + q[1]);
          o[0] = at[0] + Math.sin(a) * r; o[2] = at[2] - Math.cos(a) * r; o[1] = Math.max(0.03, at[1] + 0.05 + rise * Math.pow(u, 1.5) + 0.5 * tt - 2.5 * tt * tt + q[2] + tilt * r * Math.cos(a - tiltTo)); return true;
        },
        tone(i, t, o) { const q = P[i], tt = t - q[0] * 0.1; heat(tt, 0.05, q[3], o); const k = tt / q[3]; return (i < n ? 0.7 : 0.9) * (1 - k * k); } });
    };
    band(h - 1.2, 2.4, 0.9, h, 0.3, 270, true); band(h + 1.9, 2.3, 0.6, h + 2.6, 0.22, 190, false); band(h - 2.6, 1.9, 0.35, h - 2.2, 0.38, 150, false);
  }
  // Where the Pod's beam strikes (boss-fight-1 47.47 to 48.25 s, the Pod two or three metres from the hull): a star of pale
  // cream tongues, brightest low, and a fire on the ground under it for a moment; a ball of grey-brown smoke four metres
  // across; and two or three hoops of gold sparks about the place, tilted against each other like the rings of a gyroscope,
  // each a ribbon on a ball that swells fast and stops (3.5 m out at 0.13 s, 5.5 m at half a second), waved along its axis,
  // bright over half its round, every spark going outward and round at once so that the dashes lie combed one way; from
  // 0.45 s they fall and go out. Among them some forty small pale squares and crosses that stand still a third of a second.
  function beamStrike(hit, from) {
    const ax = unit3([hit[0] - from[0], hit[1] - from[1], hit[2] - from[2]]);
    // (all of this is the strike from near by: with the tank 35 m off, 17.80 to 18.25 s, the footage shows the number at the
    // hit and none of it. `near`: whole within 12 m of the Pod, nothing beyond 26.)
    const near = Math.max(0, Math.min(1, (26 - Math.hypot(hit[0] - from[0], hit[1] - from[1], hit[2] - from[2])) / 14)); if (near < 0.05) return;
    // (the star: soft cream tongues to every side, the lower ones the longest; fire on the ground under it)
    for (let i = 0; i < Math.round(15 * near); i++) { const a = R() * 6.283, u = R() * 1.7 - 1, k = Math.sqrt(Math.max(0, 1 - Math.min(1, u * u))), d = [Math.cos(a) * k, Math.max(-1, Math.min(1, u)), Math.sin(a) * k]; parts.push({ kind: 'tongue', p: hit.slice(), d, len: 2.7 * R.range(0.6, 1) * (1 + 0.4 * Math.max(0, -d[1])), wide: R.range(0.4, 0.75), age: 0, life: R.range(0.2, 0.27) }); }
    for (let i = 0; i < Math.round(8 * near); i++) parts.push({ kind: 'fire', p: [hit[0] + R.range(-0.7, 0.7), hit[1] + R.range(-0.6, 0.6), hit[2] + R.range(-0.7, 0.7)], v: [R.range(-1.5, 1.5), R.range(-0.5, 1.5), R.range(-1.5, 1.5)], age: 0, life: R.range(0.17, 0.25), size: R.range(0.9, 1.4), col: [1, 0.9, 0.68], lift: 1.2, seed: R() });
    flash(hit, 3.0 * near, 0.22, [1, 0.94, 0.76]); spark([hit[0], 0.2, hit[2]], Math.round(26 * near), 5, [1, 0.6, 0.2], 0.014, 0.45, 9);
    for (let i = 0; i < Math.round(11 * near); i++) parts.push({ kind: 'fire', p: [hit[0] + R.range(-1.3, 1.3), 0.2, hit[2] + R.range(-1.3, 1.3)], v: [R.range(-0.4, 0.4), R.range(0.8, 1.8), R.range(-0.4, 0.4)], age: 0, life: R.range(0.3, 0.45), size: R.range(0.45, 0.8), col: [1, R.range(0.5, 0.72), 0.14], lift: 2.2, seed: R() });
    // (the smoke: a round ball of grey-brown billows four metres across, pale at its edge at first; it stands before the
    // plate the beam met, not half within it)
    const fore = [hit[0] - ax[0] * 1.2, hit[1] - ax[1] * 1.2 + 0.3, hit[2] - ax[2] * 1.2];
    puff(fore, Math.round(34 * near), [0.31, 0.27, 0.25], 1.1, 0.82, 0.4, 1.1, 1); puff(fore, Math.round(26 * near), [0.6, 0.54, 0.47], 0.62, 0.76, 0.5, 1.4, 0.95); puff(fore, Math.round(9 * near), [0.86, 0.8, 0.68], 0.8, 0.36, 0.4, 1.7, 0.6);
    for (let k = 0; k < 3; k++) {
      // (its axis: the beam's line turned 25 to 35 degrees, each hoop another way, so that two cross at 40 to 70 degrees)
      const turn = (0.44 + 0.17 * R()) * (k === 1 ? -1 : 1), side = unit3(cross3(ax, [0, 1, 0])), up = cross3(side, ax), lean = k * 2.1 + R(), off = [side[0] * Math.cos(lean) + up[0] * Math.sin(lean), side[1] * Math.cos(lean) + up[1] * Math.sin(lean), side[2] * Math.cos(lean) + up[2] * Math.sin(lean)];
      const nk = unit3([ax[0] * Math.cos(turn) + off[0] * Math.sin(turn), ax[1] * Math.cos(turn) + off[1] * Math.sin(turn), ax[2] * Math.cos(turn) + off[2] * Math.sin(turn)]), pk = unit3(cross3(nk, [0.13, 1, 0.07])), qk = cross3(nk, pk);
      const n = k < 2 ? 1300 : 700, wind = (k % 2 ? -1 : 1) * R.range(0.45, 0.7), fk = R() * 6.28, gk = R() * 6.28, sharp = k < 2 ? 1 : 2.2, RM = 5.5 * (k < 2 ? 1 : 0.92), comb = wind > 0 ? 1 : -1;
      const P = Array.from({ length: n }, () => [R() * 6.283, R.range(-0.25, 0.25), R.range(-0.15, 0.15), R.range(0.8, 1.25)]);
      const ang = (i, t) => P[i][0] + wind * (1 - Math.exp(-t / 0.18)) * 0.9;
      swarms.push({ n, life: 0.82, t: 0, over: true, dash: [0.06, 0.3, 1], wide: 0.011,
        place(i, t, o) {
          if (t < 0) return false;
          const q = P[i], g = 1 - Math.exp(-t / 0.18), Rr = RM * g + q[1] * g, f = ang(i, t), w = (0.4 * Math.sin(2 * f + fk) + q[2]) * g, c = Math.cos(f) * Rr, s2 = Math.sin(f) * Rr, fall = t > 0.45 ? 4.9 * q[3] * (t - 0.45) * (t - 0.45) : 0;
          o[0] = hit[0] + pk[0] * c + qk[0] * s2 + nk[0] * w; o[1] = hit[1] + pk[1] * c + qk[1] * s2 + nk[1] * w - fall; o[2] = hit[2] + pk[2] * c + qk[2] * s2 + nk[2] * w; return o[1] > 0.03;
        },
        // (every dash of a hoop lies the same way: round the hoop and outward at once, like the barbs of a feather; as it falls, down)
        lie(i, t, o) { const f = ang(i, t), c = Math.cos(f), s2 = Math.sin(f), dn = t > 0.45 ? (t - 0.45) * 4 : 0; for (let j = 0; j < 3; j++) o[j] = (-s2 * pk[j] + c * qk[j]) * 0.8 * comb + (c * pk[j] + s2 * qk[j]) * 0.6; o[1] -= dn; },
        long(t) { return 0.24 * Math.exp(-t / 0.3) + 0.07 + (t > 0.45 ? (t - 0.45) * 0.5 : 0); },
        tone(i, t, o) { heat(t, 0.07, 0.95, o); const br = near * (0.4 + 0.6 * Math.pow(Math.max(0, Math.cos(P[i][0] - gk)), sharp)); return br * (k < 2 ? 1 : 0.8) * Math.min(1, t / 0.07) * (t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.27)); } });
    }
    // (the Pod's small square and cross marks through the air about it, each standing still a third of a second)
    for (let i = 0; i < Math.round(42 * near); i++) { const a = R() * 6.283, u = R() * 2 - 1, k = Math.sqrt(1 - u * u), r = 4.5 * Math.cbrt(R()); parts.push({ kind: 'mark', p: [hit[0] + Math.cos(a) * k * r, Math.max(0.2, hit[1] + u * r), hit[2] + Math.sin(a) * k * r], age: -R() * 0.5, life: 0.32, size: R.range(0.045, 0.085), cross: R() < 0.4 }); }
  }
  const parts = [];            // free particles: { kind, p[3], v[3], age, life, size, col[3], ... }

  // ---- the tank's decorations: balloons, streamers, confetti and steam (they hurt nobody) -------------------------------------
  // (figure 8.4 to 13 s, seen from its side at forty metres: at each bang some forty balloons as big as a head leave the whole
  // length of its deck, shoot up and then drift for ten seconds and more, each its own way, some of them low across the plaza;
  // its gun fires some fifteen thin paper streamers ahead of it in a fan, fifteen metres long, that sag and are gone in three
  // seconds, and a cloud of small paper squares, most of them white and pale, that hangs before the gun and sinks; steam stands
  // over its rear and behind its turret all the while. boss-fight-2 0 to 10 s has the same from close by.)
  const BALLS = 320, CONF = 1800, STREAM = 48, SEG = 40;
  const ballMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.0, toneMapped: false }), BALLS);
  ballMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); ballMesh.frustumCulled = false; ballMesh.count = 0; scene.add(ballMesh);
  const confMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), CONF);
  confMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); confMesh.frustumCulled = false; confMesh.count = 0; scene.add(confMesh);
  const streamGeo = new THREE.BufferGeometry(), streamPos = new Float32Array(STREAM * SEG * 6 * 3), streamCol = new Float32Array(STREAM * SEG * 6 * 3);
  streamGeo.setAttribute('position', new THREE.BufferAttribute(streamPos, 3).setUsage(THREE.DynamicDrawUsage)); streamGeo.setAttribute('color', new THREE.BufferAttribute(streamCol, 3).setUsage(THREE.DynamicDrawUsage));
  const streamMesh = new THREE.Mesh(streamGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false })); streamMesh.frustumCulled = false; scene.add(streamMesh);
  const balls = [], confetti = [], streamers = [];
  const BALL_COLOURS = [[0.2, 0.05, 0.32], [0.04, 0.06, 0.3], [0.36, 0.03, 0.07], [0.03, 0.24, 0.09], [0.03, 0.22, 0.23], [0.4, 0.28, 0.04], [0.2, 0.05, 0.32], [0.04, 0.06, 0.3], [0.03, 0.025, 0.045]];
  const CONF_COLOURS = [[0.66, 0.64, 0.68], [0.66, 0.64, 0.68], [0.66, 0.64, 0.68], [0.66, 0.64, 0.68], [0.5, 0.42, 0.68], [0.5, 0.42, 0.68], [0.38, 0.5, 0.7], [0.62, 0.08, 0.36], [0.62, 0.08, 0.36], [0.6, 0.44, 0.06]];
  const STREAM_COLOURS = [[0.42, 0.25, 0.02], [0.025, 0.28, 0.04], [0.025, 0.04, 0.48], [0.48, 0.02, 0.22], [0.12, 0.025, 0.38], [0.5, 0.13, 0.012], [0.012, 0.24, 0.29], [0.46, 0.016, 0.04]];
  const STREAM_WIDE = 0.02, STREAM_EVERY = 0.42;
  // shot up off the deck, each then keeps its own slow way through the air
  const stepBall = (b, dt) => {
    b.age += dt; if (b.age > b.life) return false;
    const k = 1 - Math.exp(-1.1 * dt);
    b.v[1] += (b.rise - b.v[1]) * k; b.v[0] += (b.drift[0] + Math.sin(b.age * 0.9 + b.wob) * 0.25 - b.v[0]) * k * 0.7; b.v[2] += (b.drift[1] + Math.cos(b.age * 0.7 + b.wob) * 0.25 - b.v[2]) * k * 0.7;
    for (let j = 0; j < 3; j++) b.p[j] += b.v[j] * dt; return true;
  };
  // paper squares: the air stops them within a few metres and they sink, turning
  const stepConf = (c, dt) => {
    c.age += dt; if (c.age > c.life) return false;
    const drag = Math.exp(-2.6 * dt); c.v[0] *= drag; c.v[2] *= drag; c.v[1] = c.v[1] * drag - 3.2 * dt; if (c.v[1] < -1.1) c.v[1] = -1.1 + Math.sin(c.age * 5 + c.rot[0]) * 0.4;
    c.v[0] += Math.sin(c.age * 3 + c.rot[1]) * 0.9 * dt; c.v[2] += Math.cos(c.age * 2.6 + c.rot[2]) * 0.9 * dt;
    for (let j = 0; j < 3; j++) { c.p[j] += c.v[j] * dt; c.rot[j] += c.spin[j] * dt; }
    return c.p[1] > 0.03;
  };
  // a streamer is drawn out of the gun behind its head; the air stops the head, and the paper hangs where it went and sinks
  const stepStream = (s, dt) => {
    s.age += dt; if (s.age > s.life) return false;
    const drag = Math.exp(-1.9 * dt), sink = 1 - Math.exp(-1.2 * dt);
    s.v[0] *= drag; s.v[2] *= drag; s.v[1] = Math.max(-2.6, s.v[1] * drag - 4.5 * dt);
    for (let j = 0; j < 3; j++) s.p[j] += s.v[j] * dt;
    for (const q of s.trail) { q[3] *= drag; q[5] *= drag; q[4] += (-1.4 - q[4]) * sink; q[0] += q[3] * dt; q[1] = Math.max(0.04, q[1] + q[4] * dt); q[2] += q[5] * dt; }
    if (Math.hypot(s.p[0] - s.last[0], s.p[1] - s.last[1], s.p[2] - s.last[2]) >= STREAM_EVERY) {
      s.last = s.p.slice(); s.trail.unshift([s.p[0], s.p[1], s.p[2], s.v[0] * 0.2, s.v[1] * 0.2, s.v[2] * 0.2]);
      if (s.trail.length > s.long) s.trail.pop();
    }
    return true;
  };
  // e: where the tank stood (`at`, `facing`) and its gun's mouth and bearing (`muzzle`, `aim`) at the bang
  function decor(e) {
    const r = rng(e.seed), [x, , z] = e.at, age = e.age || 0, from = [balls.length, confetti.length, streamers.length];
    const hx = Math.sin(e.facing), hz = -Math.cos(e.facing), m = e.muzzle || [x + hx * 5.4, 4.5, z + hz * 5.4], aim = e.aim === undefined ? e.facing : e.aim;
    for (let i = 0; i < 40 && balls.length < BALLS; i++) {
      const a = r.range(-6.4, 6.4), s = r.range(-2.6, 2.6), d = r() * Math.PI * 2, w = r.range(0.3, 3.5), low = r() < 0.25;
      balls.push({ p: [x + hx * a - hz * s, r.range(2.6, 5.2), z + hz * a + hx * s], v: [Math.sin(d) * w * 0.4, low ? r.range(0.5, 3) : r.range(6, 11), Math.cos(d) * w * 0.4], drift: [Math.sin(d) * w, Math.cos(d) * w], rise: low ? r.range(-0.1, 0.5) : r.range(1.0, 3.8), size: r.range(0.17, 0.3), col: r.pick(BALL_COLOURS), age: 0, life: r.range(9, 14), wob: r() * 6 });
    }
    if (age < 3.4) for (let i = 0; i < 12 && streamers.length < STREAM; i++) {
      const az = aim + r.range(-0.42, 0.42), el = i < 10 ? r.range(-0.17, 0.44) : r.range(0.44, 0.85), s = r.range(26, 44), k = Math.cos(el);
      streamers.push({ p: m.slice(), v: [Math.sin(az) * k * s, Math.sin(el) * s, -Math.cos(az) * k * s], col: STREAM_COLOURS[i % STREAM_COLOURS.length], age: 0, life: r.range(2.6, 3.4), long: Math.round(r.range(16, 28)), trail: [[m[0], m[1], m[2], 0, 0, 0]], last: m.slice() });
    }
    if (age < 4.6) for (let i = 0; i < 620 && confetti.length < CONF; i++) {
      const az = aim + r.range(-0.9, 0.9), el = r.range(-0.1, 1.35), s = 2 + 19 * Math.pow(r(), 1.6), k = Math.cos(el);
      confetti.push({ p: [m[0] + r.range(-0.4, 0.4), m[1] + r.range(-0.3, 0.5), m[2] + r.range(-0.4, 0.4)], v: [Math.sin(az) * k * s, Math.sin(el) * s, -Math.cos(az) * k * s], size: r.range(0.09, 0.18), col: r.pick(CONF_COLOURS), age: 0, life: r.range(2.6, 4.6), spin: [r.range(-7, 7), r.range(-7, 7), r.range(-7, 7)], rot: [r() * 6, r() * 6, r() * 6] });
    }
    // a burst from before the recording began is this far on already
    if (age) { const run = (list, n0, step) => { for (let i = list.length - 1; i >= n0; i--) for (let t = 0; t < age; t += 1 / 30) if (!step(list[i], 1 / 30)) { list.splice(i, 1); break; } }; run(balls, from[0], stepBall); run(confetti, from[1], stepConf); run(streamers, from[2], stepStream); }
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _t = new THREE.Vector3();
  function stepDecor(dt, camera) {
    let n = 0;
    for (let i = balls.length - 1; i >= 0; i--) if (!stepBall(balls[i], dt)) balls.splice(i, 1);
    for (const b of balls) { const f = Math.min(1, (b.life - b.age) / 0.6), s = b.size * f; _m.makeScale(s, s * 1.12, s).setPosition(b.p[0], b.p[1], b.p[2]); ballMesh.setMatrixAt(n, _m); ballMesh.setColorAt(n, _c.setRGB(b.col[0], b.col[1], b.col[2])); n++; }
    ballMesh.count = n; ballMesh.instanceMatrix.needsUpdate = true; if (ballMesh.instanceColor) ballMesh.instanceColor.needsUpdate = true;
    n = 0;
    for (let i = confetti.length - 1; i >= 0; i--) if (!stepConf(confetti[i], dt)) confetti.splice(i, 1);
    for (const c of confetti) { _e.set(c.rot[0], c.rot[1], c.rot[2]); _q.setFromEuler(_e); const f = Math.min(1, (c.life - c.age) / 0.5); _m.compose(_p.set(c.p[0], c.p[1], c.p[2]), _q, _s.set(c.size * f, c.size * f, 1)); confMesh.setMatrixAt(n, _m); confMesh.setColorAt(n, _c.setRGB(c.col[0], c.col[1], c.col[2])); n++; }
    confMesh.count = n; confMesh.instanceMatrix.needsUpdate = true; if (confMesh.instanceColor) confMesh.instanceColor.needsUpdate = true;
    // the streamers: each a thin flat band along its way, turned to the view, of one plain colour; it thins away at its end
    let v = 0;
    for (let i = streamers.length - 1; i >= 0; i--) if (!stepStream(streamers[i], dt)) streamers.splice(i, 1);
    const pts = [], cam = camera.position;
    for (const s of streamers) {
      const f = Math.min(1, (s.life - s.age) / 0.8); pts.length = 0; pts.push(s.p); for (const q of s.trail) pts.push(q);
      for (let k = 0; k < pts.length && v + 6 <= STREAM * SEG * 6; k++) {
        const p = pts[k], q0 = pts[Math.max(0, k - 1)], q1 = pts[Math.min(pts.length - 1, k + 1)];
        _t.set(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]); _p.set(cam.x - p[0], cam.y - p[1], cam.z - p[2]);
        // (never thinner than a pixel and a bit, or it breaks up far off)
        const half = Math.max(STREAM_WIDE, _p.length() * 0.00042) * f; _b.crossVectors(_t, _p).normalize().multiplyScalar(half);
        if (k > 0) {
          const o = pts[k - 1], P = [[o[0] - _a.x, o[1] - _a.y, o[2] - _a.z], [o[0] + _a.x, o[1] + _a.y, o[2] + _a.z], [p[0] - _b.x, p[1] - _b.y, p[2] - _b.z], [p[0] + _b.x, p[1] + _b.y, p[2] + _b.z]];
          for (const j of [0, 1, 2, 1, 3, 2]) { streamPos.set(P[j], v * 3); streamCol.set(s.col, v * 3); v++; }
        }
        _a.copy(_b);
      }
    }
    streamGeo.setDrawRange(0, v); streamGeo.attributes.position.needsUpdate = true; streamGeo.attributes.color.needsUpdate = true;
  }

  // ---- orbs -----------------------------------------------------------------------------------------------------------------
  const ORBS = 260;
  // (the footage's orbs: a solid dark maroon ball with red turning slowly on it, blue-white lightning over it and a bright
  // pink-red edge; one that fills a quarter of the picture is as solid as one far off)
  const orbMat = new THREE.ShaderMaterial({
    toneMapped: false, uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; attribute vec4 seed; varying vec4 vSeed;
      void main() { vSeed = seed; vP = position; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec4 vSeed;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() { float f = 1. - abs(dot(normalize(vN), normalize(vV)));
        vec2 q = vP.xy * 2.6 + vSeed.xy * 9.; float t = uTime * 1.8 + vSeed.z * 20.;
        float sw = n2(q * 1.2 + vec2(t * 0.45, -t * 0.3) + n2(q * 2.1 - t * 0.25) * 1.6);
        vec3 col = mix(vec3(0.05, 0.0, 0.015), vec3(0.36, 0.015, 0.06), smoothstep(0.36, 0.8, sw));
        float d = abs(n2(q * 1.7 + vec2(t, -t * 0.7)) - n2(q * 2.3 - vec2(t * 0.6, t))), on = smoothstep(0.3, 0.5, n2(q * 0.8 + t * 0.3)) * (1. - smoothstep(0.5, 0.62, f));
        col = mix(col, vec3(0.3, 0.38, 1.0), smoothstep(0.085, 0.02, d) * on * 0.85) + vec3(0.85, 0.9, 1.0) * smoothstep(0.03, 0.0, d) * on;
        col = mix(col, vec3(1.0, 0.24, 0.38), smoothstep(0.6, 0.72, f));
        gl_FragColor = vec4(col, 1.); }`,
  });
  const orbGeo = new THREE.SphereGeometry(1, 24, 16), orbSeed = new THREE.InstancedBufferAttribute(new Float32Array(ORBS * 4), 4).setUsage(THREE.DynamicDrawUsage); orbGeo.setAttribute('seed', orbSeed);
  const orbMesh = new THREE.InstancedMesh(orbGeo, orbMat, ORBS); orbMesh.frustumCulled = false; orbMesh.count = 0; scene.add(orbMesh);
  // its dark rounds (boss-fight-1 35.6, 36.3, 51.6 to 52.4 s; part H, DK1): balls, a full circle from every side. A ball is
  // near black with a maroon cast and a few faint darker-red wisps in its upper half; its outline is a thin band of dark
  // crimson, duller than a hovering orb's rim, soft inward (drawn where its surface turns away from the view, so that it
  // follows the outline from every side). Opaque: a nearer ball hides the one behind, so a volley reads as a string of beads.
  // (The outline, set against the footage at 35.67, 36.30 and 51.80 s: a crimson band over the outer eighth of the radius, fading inward over
  // another twelfth; each ball is drawn at the depth of its nearest point, so the nearer one's whole ring lies over the
  // next one's and nothing inside a ball, such as the glow where a row lands, shows through it.)
  const DISCS = 200, discGeo = new THREE.SphereGeometry(1, 28, 18), discSeed = new THREE.InstancedBufferAttribute(new Float32Array(DISCS), 1).setUsage(THREE.DynamicDrawUsage);
  discGeo.setAttribute('seed', discSeed);
  const darkMesh = new THREE.InstancedMesh(discGeo, new THREE.ShaderMaterial({ toneMapped: false,
    vertexShader: `attribute float seed; varying vec3 vP; varying vec3 vN; varying vec3 vV; varying float vSeed;
      void main() { vP = position; vSeed = seed; mat4 mv = viewMatrix * modelMatrix * instanceMatrix; vec4 p = mv * vec4(position, 1.); vN = mat3(mv) * normal; vV = -p.xyz; gl_Position = projectionMatrix * p;
        vec4 f = mv * vec4(0., 0., 0., 1.); f.z += length(mv[0].xyz); vec4 c = projectionMatrix * f;
        gl_Position.z = (c.w > 0. ? max(c.z / c.w, -0.999) : -0.999) * gl_Position.w; }`,
    fragmentShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV; varying float vSeed;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() { float nv = abs(dot(normalize(vN), normalize(vV))), rho = sqrt(max(0., 1. - nv * nv));
        vec2 q = vec2(atan(vP.x, vP.z) * 1.3, vP.y * 5.) + vSeed * vec2(13., 7.); float m = n2(q + n2(q * 1.7 + 3.) * 1.2);
        vec3 col = mix(vec3(0.05, 0.007, 0.02), vec3(0.13, 0.014, 0.05), smoothstep(0.66, 0.92, m) * smoothstep(-0.1, 0.6, vP.y) * 0.7);
        gl_FragColor = vec4(mix(col, vec3(0.40, 0.02, 0.175), smoothstep(0.79, 0.875, rho)), 1.); }` }), DISCS);
  darkMesh.frustumCulled = false; darkMesh.count = 0; scene.add(darkMesh);

  // ---- the Pod's beam ----------------------------------------------------------------------------------------------------------
  const beamMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, uniforms: { uDark: { value: 1 }, uTime: { value: 0 }, uLen: { value: 10 } },
    // (a strip from the Pod, uv.y 0, to where it strikes, uv.y 1, narrowing to a point while it is dark inside)
    vertexShader: `uniform float uDark; varying vec2 vUv; void main() { vUv = uv; vec3 p = position; p.x *= mix(1., 1. - uv.y * 0.97, step(0.001, uDark)); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform float uDark, uTime, uLen; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() { float x = abs(vUv.x - 0.5) * 2., along = vUv.y * uLen;
        vec3 warm = vec3(1.0, 0.94, 0.74);
        if (uDark <= 0.) { float a = smoothstep(1., 0.35, x); gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.36), warm, a), a); return; }
        // the ragged border of the dark, moving along the beam
        float rag = n2(vec2(along * 1.7 - uTime * 26., uTime * 9.)) * 0.6 + n2(vec2(along * 5.3 - uTime * 40., 3.)) * 0.4;
        float border = (0.7 + 0.14 * uDark) * (0.86 + 0.3 * (rag - 0.5));
        float inside = smoothstep(border + 0.04, border - 0.04, x);
        float crack = smoothstep(0.035, 0., abs(x - 0.12 - 0.2 * n2(vec2(along * 0.9 - uTime * 30., 7.)))) * step(0.35, n2(vec2(along * 0.6, uTime * 14.)));
        vec3 col = mix(warm, vec3(0.05, 0.012, 0.022), inside); col = mix(col, vec3(0.92, 0.84, 0.7), crack * inside * 0.8);
        float a = smoothstep(1., 0.93, x);
        gl_FragColor = vec4(col, a * (inside > 0.5 ? 0.94 : 1.)); }` });
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), beamMat);
  beam.frustumCulled = false; beam.renderOrder = 4; beam.visible = false; scene.add(beam);

  // ---- the tank's main gun (boss-fight-2 54.8 to 56.8 s): a ragged pink-red burst at its mouth as it opens, and from it a
  // broad beam with a pale pink-white core, crimson edges and dark maroon shards streaming along it: at the mouth about as
  // thick as the turret is tall, widening away from the gun, and thinning to a narrow streak as it ends. Before it, for 0.9 s,
  // one hair-thin dark red line from the mouth along the gun's heading, without glow (53.8 to 54.7 s).
  const gunMat = burst => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, uniforms: { uPower: { value: 1 }, uTime: { value: 0 }, uLen: { value: 1 }, uTaper: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform float uPower, uTime, uLen, uTaper; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }
      void main() {
        ${burst ? `vec2 q = vUv * 2. - 1.; float x = length(q), ang = atan(q.y, q.x) * 3.2, run = x * 3. - uTime * 9., tick = floor(uTime * 16.);
        float rim = 0.2 + 0.8 * pow(n(vec2(ang * 1.7, tick * 3.7)), 1.6) * (0.5 + 0.5 * n(vec2(ang * 4.3 + 5., tick)));`
               : `float x = abs(vUv.x - 0.5) * 2., ang = vUv.x * 7., run = vUv.y * uLen * 0.3 - uTime * 16.;
        float rim = (0.5 + 0.5 * pow(n(vec2(run * 3.4, step(0.5, vUv.x) * 7.)), 1.2)) * mix(uTaper, 1., vUv.y);`}
        float a = smoothstep(rim, rim - 0.04, x) * uPower, u = x / rim;
        vec3 col = mix(vec3(1., 0.8, 0.8), vec3(0.96, 0.36, 0.44), smoothstep(0.06, 0.32, u)); col = mix(col, vec3(0.84, 0.08, 0.18), smoothstep(0.34, 0.6, u));
        col = mix(col, vec3(0.4, 0.01, 0.07), smoothstep(0.6, 0.9, u + (n(vec2(run * 2., ang * 2.)) - 0.5) * 0.5));
        col = mix(col, vec3(0.13, 0.0, 0.03), step(0.7, n(vec2(run * 1.7, ang * 5.)) * (0.75 + 0.5 * n(vec2(run * 6., ang * 11.)))) * step(0.1, u));      // (dark maroon shards streaming along it)
        gl_FragColor = vec4(col, a); }` });
  const gunBeamMat = gunMat(false), gunBurstMat = gunMat(true);
  const gunBeam = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), gunBeamMat), gunBeam2 = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), gunBeamMat), gunBurst = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), gunBurstMat);
  for (const m of [gunBeam, gunBeam2, gunBurst]) { m.frustumCulled = false; m.renderOrder = 4; m.visible = false; m.matrixAutoUpdate = false; scene.add(m); }
  const aimLine = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: 0xa8142a, toneMapped: false }));
  aimLine.frustumCulled = false; aimLine.visible = false; aimLine.renderOrder = 4; scene.add(aimLine);
  // ---- what a cut looks like: no colour of its own. Where the blade has just passed, the picture behind is dragged a
  // little along the cut, and nothing is added to it or taken from it: over grey paving the wake is grey, over grass it is
  // grass. It is as wide as the blade is long and as long as the blade came in the last tenth of a second and a little
  // more; a thin line runs along its outer edge, where the point went, and a few fine lines inside it follow the arc like
  // the grooves of a record, each a little lighter or darker than what lies behind it (attack 0.95 to 1.05 s, the first
  // strike; 1.50 to 1.62 s, the second: a broad see-through fan from her upper left over her head down to her right;
  // 11.48 to 11.52 s). Where a thrown blade spins, the picture is turned a little in a small disc with thin arcs in it
  // (attack 2.08 to 2.33 s, 11.55 s on). Drawn after the scene, from a copy of it (warp, below).
  const TRAIL = 80, BAND = 0.14, trailGeo = new THREE.BufferGeometry(), trailPos = new Float32Array(TRAIL * 2 * 3), trailPrev = new Float32Array(TRAIL * 2 * 3), trailA = new Float32Array(TRAIL * 2), trailE = new Float32Array(TRAIL * 2);
  for (let i = 0; i < TRAIL; i++) trailE[i * 2 + 1] = 1;
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3).setUsage(THREE.DynamicDrawUsage)); trailGeo.setAttribute('prev', new THREE.BufferAttribute(trailPrev, 3).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setAttribute('alpha', new THREE.BufferAttribute(trailA, 1).setUsage(THREE.DynamicDrawUsage)); trailGeo.setAttribute('edge', new THREE.BufferAttribute(trailE, 1));
  const idx = []; for (let i = 0; i + 1 < TRAIL; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); trailGeo.setIndex(idx);
  const size = new THREE.Vector2(1, 1); let frameCopy = new THREE.FramebufferTexture(1, 1);
  const warpUniforms = { uFrame: { value: frameCopy }, uSize: { value: size } };
  const trailMesh = new THREE.Mesh(trailGeo, new THREE.ShaderMaterial({ depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false, uniforms: warpUniforms,
    vertexShader: `attribute float alpha; attribute float edge; attribute vec3 prev; varying float vA; varying float vE; varying vec2 vDir;
      void main() { vA = alpha; vE = edge; vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.), b = projectionMatrix * modelViewMatrix * vec4(prev, 1.);
        vec2 d = a.xy / max(a.w, 0.01) - b.xy / max(b.w, 0.01); vDir = length(d) > 1e-5 ? normalize(d) : vec2(0.); gl_Position = a; }`,
    fragmentShader: `uniform sampler2D uFrame; uniform vec2 uSize; varying float vA; varying float vE; varying vec2 vDir;
      float hair(float at, float wide) { return 1. - smoothstep(0., wide, abs(vE - at)); }
      void main() { float a = vA * smoothstep(0., 0.12, vE); vec2 uv = gl_FragCoord.xy / uSize;
        float bent = 13. * a * smoothstep(1., 0.8, vE);      // (how far, in points of the picture; nothing at the rim itself)
        vec3 c = (texture2D(uFrame, uv - vDir * bent / uSize).rgb + texture2D(uFrame, uv - vDir * (bent + 3.) / uSize).rgb + texture2D(uFrame, uv - vDir * (bent + 6.) / uSize).rgb) / 3.;      // (the picture behind, moved back along the cut: nothing added to it and nothing taken)
        float fine = max(fwidth(vE) * 2.2, 0.006), lines = hair(0.22, fine) + 0.7 * hair(0.42, fine) + hair(0.61, fine) + 0.7 * hair(0.8, fine), rim = hair(0.972, fine * 1.3);      // (four hair-lines along the arc, a little lighter or darker than what is behind them, and the rim where the point went)
        gl_FragColor = vec4(c * (1. + (0.16 * lines + 0.3 * rim) * min(1., a * 1.5)), 1.); }`, extensions: { derivatives: true } }));
  trailMesh.frustumCulled = false;
  const swirlGeo = new THREE.PlaneGeometry(2, 2); swirlGeo.rotateX(-Math.PI / 2);
  const swirlMat = () => new THREE.ShaderMaterial({ depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false, uniforms: { ...warpUniforms, uCentre: { value: new THREE.Vector2() }, uA: { value: 0 }, uTime: { value: 0 }, uRing: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform sampler2D uFrame; uniform vec2 uSize, uCentre; uniform float uA, uTime, uRing; varying vec2 vUv;
      void main() { float r = length(vUv); if (r > 1.) discard; float a = uA * mix(smoothstep(1., 0.88, r), smoothstep(1., 0.9, r) * smoothstep(0.5, 0.72, r), uRing);
        vec2 uv = gl_FragCoord.xy / uSize, o = uv - uCentre, t = vec2(-o.y, o.x * uSize.x / uSize.y);
        vec3 c = texture2D(uFrame, uv + t * 0.4 * a).rgb;      // (the picture behind, turned a little about the middle)
        float ang = atan(vUv.y, vUv.x), w = fwidth(r) * 1.6 + 0.004, arcs = 0., rim = 1. - smoothstep(0., w, abs(r - 0.95));
        for (int i = 0; i < 4; i++) { float fi = float(i), ri = mix(0.3 + fi * 0.18, 0.62 + fi * 0.08, uRing);      // (each a part of a circle, going round)
          arcs += (1. - smoothstep(0., w, abs(r - ri))) * smoothstep(0.15, 0.75, sin(ang * (1. + mod(fi, 2.)) + fi * 2.1 - uTime * 30.)); }
        gl_FragColor = vec4(c * (1. + uA * (0.2 * arcs + 0.16 * rim)), 1.); }`, extensions: { derivatives: true } });
  const swirls = [0, 1, 2, 3, 4].map(() => { const m = new THREE.Mesh(swirlGeo, swirlMat()); m.frustumCulled = false; m.visible = false; return m; });      // (0: a ring low round her, 1: where a thrown blade spins, 2 and 3: a column standing over a place, 4: a ring on the ground there)
  let column = null;      // { pos, age, life, high }
  const warpScene = new THREE.Scene(); warpScene.add(trailMesh, ...swirls);
  const trail = []; let lastBlade = null, spun = 0;
  function warp(camera) {
    if (!trailMesh.visible && !swirls.some(m => m.visible)) return;
    renderer.getDrawingBufferSize(size);
    if (frameCopy.image.width !== size.x || frameCopy.image.height !== size.y) { frameCopy.dispose(); frameCopy = new THREE.FramebufferTexture(size.x, size.y); frameCopy.minFilter = frameCopy.magFilter = THREE.LinearFilter; warpUniforms.uFrame.value = frameCopy; for (const m of swirls) m.material.uniforms.uFrame.value = frameCopy; }
    renderer.copyFramebufferToTexture(frameCopy);
    for (const m of swirls) if (m.visible) { _p.copy(m.position).project(camera); m.material.uniforms.uCentre.value.set(_p.x * 0.5 + 0.5, _p.y * 0.5 + 0.5); }
    const keep = renderer.autoClear; renderer.autoClear = false; renderer.render(warpScene, camera); renderer.autoClear = keep;
  }
  // ---- what the tank leaves ---------------------------------------------------------------------------------------------------------
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), new THREE.MeshStandardMaterial({ color: 0x1c1512, roughness: 0.4, metalness: 0.3, toneMapped: false })); core.visible = false; scene.add(core);
  const coreLight = new THREE.PointLight(0xffc060, 0, 3, 1.6); scene.add(coreLight);
  const debris = [];
  let burn = null;             // where its hull burns a moment after a blast, and how long yet
  const scorch = [];           // the ground a limb's pod has struck, red-hot for a while: { from, to, age, life }
  let ringAt = 0;              // how long yet the ring closes on its gun's mouth
  let sweptAt = 0;             // since a sweeping limb last left its heat on the ground
  let lastCut = -1;
  let steam = 0;               // how much of the next puff of its steam is due
  const debrisMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x1a0806, emissive: 0xff3a14, emissiveIntensity: 2.2, roughness: 0.8, toneMapped: false }), 160); debrisMesh.frustumCulled = false; debrisMesh.count = 0; scene.add(debrisMesh);

  const _v = new THREE.Vector3(), _rt = new THREE.Vector3(), _upv = new THREE.Vector3();
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit3 = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const flash = (pos, size, life, col) => parts.push({ kind: 'flash', p: pos.slice(), age: 0, life, size, col });
  // sparks are thin streaks along their way; those thrown far slow in the air and fall as points
  const spark = (pos, n, speed, col, size = 0.014, life = 0.35, grav = 9, drag = 0) => { for (let i = 0; i < n; i++) { const a = R() * Math.PI * 2, u = R() * 2 - 1, s = speed * R.range(0.3, 1), k = Math.sqrt(1 - u * u); parts.push({ kind: 'spark', p: pos.slice(), v: [Math.cos(a) * k * s, u * s + speed * 0.25, Math.sin(a) * k * s], age: 0, life: life * R.range(0.5, 1.2), size, col, grav, drag }); } };
  // a ring of them going up together: it widens as it rises and then sinks
  const shell = pos => {
    const tilt = R.range(-0.8, 0.8), turn = R() * 6.28, sp = R.range(1.1, 1.9), up = R.range(7, 12), dx = R.range(-4, 4), dz = R.range(-4, 4), life = R.range(2.2, 3);
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283, c = Math.cos(a) * sp, q = Math.sin(a) * sp; parts.push({ kind: 'spark', p: pos.slice(), v: [dx + Math.cos(turn) * c - Math.sin(turn) * Math.sin(tilt) * q, up + Math.cos(tilt) * q, dz + Math.sin(turn) * c + Math.cos(turn) * Math.sin(tilt) * q], age: 0, life, size: 0.035, col: [1, 0.72, 0.26], grav: 2.5, drag: 1.3, dot: true }); }
  };
  // splinters of light (or of something dark) flying apart from a point
  const shards = (pos, n, reach, col, life = 0.16, dark = false) => { for (let i = 0; i < n; i++) { const a = R() * Math.PI * 2, u = R() * 2 - 1, k = Math.sqrt(1 - u * u); parts.push({ kind: 'shard', p: pos.slice(), d: [Math.cos(a) * k, u, Math.sin(a) * k], len: reach * R.range(0.45, 1), wide: reach * R.range(0.03, 0.06), age: 0, life: life * R.range(0.7, 1.3), col, dark }); } };
  const puff = (pos, n, col, size, life, rise = 0.6, spread = 0.8, alpha = 0.55) => { for (let i = 0; i < n; i++) parts.push({ kind: 'smoke', p: [pos[0] + R.range(-spread, spread), pos[1] + R.range(-spread, spread) * 0.5, pos[2] + R.range(-spread, spread)], v: [R.range(-0.6, 0.6), rise * R.range(0.6, 1.4), R.range(-0.6, 0.6)], age: 0, life: life * R.range(0.7, 1.3), size: size * R.range(0.7, 1.3), col, alpha, seed: R() }); };

  function handle(ev, G) {
    switch (ev.type) {
      case 'decor': decor(ev); break;
      // (pod 1.05 s: at the Pod a spiky burst about its own size on each shot, yellow-white with orange-pink points)
      case 'podShot': flash(ev.pos, 0.42, 0.07, [1, 0.7, 0.5]); shards(ev.pos, 10, 0.68, [1, 0.6, 0.45], 0.08); shards(ev.pos, 6, 0.4, [1, 0.93, 0.72], 0.065); break;
      case 'diveLand': {
        // her hands strike the ground (attack 25.45 to 25.57 s): sparks fan out from them, a column of the air's distortion
        // stands over the place and sinks to a low swirl, a pale dusty patch lies on the ground, and orange-yellow sparks
        // and tongues are thrown out a metre or two all round; gone by 25.8 s
        const at = [ev.pos[0], 0.08, ev.pos[2]];
        spark(at, 38, 6.5, [1, 0.55, 0.16], 0.012, 0.75, 6, 1.2); spark(at, 14, 3, [1, 0.8, 0.5], 0.01, 0.3, 4, 2);
        puff(at, 5, [0.3, 0.27, 0.27], 0.8, 0.32, 0.2, 0.8, 0.2);
        column = { pos: at, age: 0, life: 0.34, high: 3.2 };
        break;
      }
      case 'bladeReturn': {      // a dense burst of small warm white-gold sparks, thickest at the blade's lower end, spreading half a metre and more as short dashes
        for (let i = 0; i < 9; i++) { const f = i / 8, at = [ev.pos[0] + ev.dir[0] * (f - 0.5) * ev.len, ev.pos[1] + ev.dir[1] * (f - 0.5) * ev.len, ev.pos[2] + ev.dir[2] * (f - 0.5) * ev.len]; spark(at, Math.round(8 + 22 * f * f), 2.4, i % 2 ? [1, 0.88, 0.6] : [1, 0.68, 0.3], 0.014, 0.5, 1.5, 2.5); }      // (well over a hundred fine warm points, thickest at the blade's lower end, still drifting 0.3 s on: attack 4.88 to 5.20 s)
        break;
      }
      case 'bossHit': {
        if (ev.kind === 'melee') {
          // (boss-fight-2 70 s: where the blade meets the plate, a burst of pink-orange splinters about as tall as she is and
          // a spray of thin orange sparks a forearm long; no smoke, and nothing catches fire)
          const p = G.player.pos, d = Math.hypot(p[0] - ev.at[0], p[2] - ev.at[2]) || 1, at = [ev.at[0] + (p[0] - ev.at[0]) / d * 0.3, ev.at[1], ev.at[2] + (p[2] - ev.at[2]) / d * 0.3];
          if (Math.abs(G.time - lastCut) > 0.05) { lastCut = G.time; shards(at, 9, 0.85, [1, 0.5, 0.4]); flash(at, 0.45, 0.09, [1, 0.7, 0.5]); spark(at, 16, 9, [1, 0.6, 0.22], 0.014, 0.45); }
          else spark(at, 3, 9, [1, 0.6, 0.22], 0.014, 0.45);
        }
        else if (ev.kind === 'shot') { spark(ev.at, 3, 4, [1, 0.85, 0.5], 0.012, 0.2); flash(ev.at, 0.28, 0.06, [1, 0.9, 0.6]); }
        else if (ev.kind === 'laser') beamStrike(ev.at, G.pods.pod042.pos);
        break;
      }
      case 'companionStrike': {
        spark(ev.pos, 12, 7, [1, 0.66, 0.26], 0.014, 0.45); shards(ev.pos, 5, 0.5, [1, 0.6, 0.42], 0.12);
        // now and then his strike sets the hull off (boss-fight-2 10 s, 42.4 s): a white burst, a flame about as tall as he is that
        // burns a moment on its side under dark smoke, sparks thrown far that sink slowly, some of them in rings, and a grey
        // cloud that hangs for seconds after (30 s)
        if (ev.blast && G.boss) {
          const b = G.boss, x = ev.pos[0] + (b.pos[0] - ev.pos[0]) * 0.12, z = ev.pos[2] + (b.pos[2] - ev.pos[2]) * 0.12, y = 2.4, at = [x, y, z];
          flash(at, 2.2, 0.2, [1, 0.86, 0.8]); shards(at, 10, 1.5, [1, 0.7, 0.5], 0.2);
          spark(at, 150, 13, [1, 0.62, 0.25], 0.016, 2.6, 2.2, 1.1); shell([x, y + 1, z]); shell([x, y + 1, z]);
          for (let i = 0; i < 8; i++) parts.push({ kind: 'fire', p: [x + R.range(-0.4, 0.4), y + R.range(-0.2, 0.5), z + R.range(-0.4, 0.4)], v: [R.range(-1, 1), R.range(0.5, 2.5), R.range(-1, 1)], age: 0, life: R.range(0.4, 0.8), size: R.range(0.4, 0.85), col: [1, R.range(0.3, 0.55), 0.08], seed: R() });
          puff([x, y + 1.2, z], 4, [0.07, 0.055, 0.06], 1.0, 2.2, 1.5, 0.6, 0.7); puff([x, y + 0.5, z], 9, [0.5, 0.48, 0.52], 1.7, 3.6, 0.5, 2.4, 0.6);
          burn = { left: 1.3, at };
        }
        break;
      }
      // its throwers smoke as they throw, and its gun as it fires (boss-fight-2 40 s, 50 s; 55 s)
      case 'orbVolley': if (R() < 0.3) puff([ev.at[0] + R.range(-0.2, 0.2), ev.at[1], ev.at[2] + R.range(-0.2, 0.2)], 1, [0.6, 0.58, 0.6], 0.8, 2.6, 0.9, 0.3, 0.4); break;
      case 'bossGun': puff(ev.at, 9, [0.5, 0.48, 0.52], 1.5, 3.6, 0.7, 1.6, 0.7); break;
      // a limb's pod comes down (boss-fight-1 37.8 s; both before the camera, 59.65 s; boss-fight-2 60.1 s, thrown out to the
      // side): an orange-white blast along its whole length, sparks and grit from under it, dust after, and the ground it
      // struck left red-hot (boss-fight-2 64.6 to 65.8 s; boss-fight-1 63.8 s)
      case 'slam': {
        const [x0, , z0] = ev.from, [x1, , z1] = ev.to, n = 7;
        if (ev.kind === 'sweep') break;      // (a sweeping limb: what it does to the ground is drawn while it passes, below)
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n, at = [x0 + (x1 - x0) * u, 0.35, z0 + (z1 - z0) * u];
          // (one limb: grey dust and a few pale sparks along it, no flame and no glowing line: boss-fight-1 22.5 to 22.9 s, where the
          // white streaks are 2B's evade; both: a blast of orange dust, 59.6 s)
          if (ev.both) { flash(at, 2.4, 0.2, [1, 0.72, 0.4]); spark(at, 18, 13, [1, 0.62, 0.25], 0.016, 0.7, 14); shards(at, 3, 1.9, [1, 0.62, 0.36], 0.2); }
          else spark(at, 5, 8, [0.95, 0.88, 0.76], 0.014, 0.35, 6);
          puff([at[0], 0.6, at[2]], 2, ev.both ? [0.5, 0.36, 0.26] : [0.52, 0.48, 0.45], ev.both ? 1.5 : 1.1, ev.both ? 1.6 : 0.8, 0.9, 1.0, ev.both ? 0.5 : 0.36);
        }
        if (ev.both) flash([(x0 + x1) / 2, 0.8, (z0 + z1) / 2], 6.5, 0.3, [1, 0.8, 0.55]);
        break;
      }
      case 'perfectEvade': { const d = ev.dir || [0, -1]; evadeSparks(ev.at || G.player.pos, Math.atan2(d[0], -d[1])); break; }
      // the Pod's program is fired: a white-hot flash at the Pod with a level streak of light through it and a thin line down
      // to the ground (boss-fight-1 47.47 s); dark square bits fly off round it and pale wisps curl away (17.80 to 18.0 s)
      case 'laserFire': {
        const q = ev.from; flash(q, 1.5, 0.12, [1, 0.97, 0.88]); parts.push({ kind: 'cross', p: q.slice(), age: 0, life: 0.1 });
        for (let i = 0; i < 26; i++) { const a = R() * 6.283, sp = R.range(1.2, 4.5); parts.push({ kind: 'bit', p: [q[0] + Math.cos(a) * 0.3, q[1] - 0.2 + R.range(-0.3, 0.5), q[2] + Math.sin(a) * 0.3], v: [Math.cos(a) * sp, R.range(-0.5, 2.5), Math.sin(a) * sp], age: 0, life: R.range(0.18, 0.34), size: R.range(0.035, 0.085), col: R() < 0.7 ? [0.07, 0.05, 0.05] : [0.85, 0.8, 0.68] }); }
        puff([q[0], q[1] - 0.3, q[2]], 4, [0.8, 0.77, 0.7], 0.5, 0.45, 0.5, 0.5, 0.35);
        break;
      }
      // a row of its discs leaves the gun (boss-fight-1 35.1 s: a pink ring closes on the gun's mouth before the first; the
      // mouth glows pink-white for a tenth of a second at each); where a row lands a faint red glow lights the ground (51.8 s)
      case 'darkCharge': ringAt = 0.3; break;
      case 'darkVolley': puff(ev.at, 1, [0.3, 0.26, 0.3], 0.9, 1.2, 0.8, 0.4, 0.35); break;
      case 'discLand': { const cx = Math.cos(ev.dir), sx = Math.sin(ev.dir); for (let i = -2; i <= 2; i++) flash([ev.pos[0] + cx * i * 0.85, 0.12, ev.pos[2] + sx * i * 0.85], 1.5, 0.4, [0.42, 0.03, 0.07]); break; }
    }
  }

  function update(G, events, dt, camera, refs) {
    for (const ev of events) handle(ev, G);
    stepDecor(dt, camera);
    glow.begin(); haze.begin(); fine.begin(); over.begin();
    const toView = d => { _v.set(d[0], d[1], d[2]).transformDirection(camera.matrixWorldInverse); return Math.hypot(_v.x, _v.y); };
    const t = G.time, b = G.boss;
    // orbs and shots straight from the simulation
    let no = 0, nd = 0;
    for (const q of G.projectiles) {
      if (q.kind === 'podShot') {
        // Every shot the same glowing oval, its long side along its flight: a pale yellow-white core half again to twice as
        // long as it is wide in a soft warm halo; the newest about half as long as the Pod's box is tall, each one farther on
        // smaller with the distance (pod 1.00 to 1.10 s: 45 by 35 px beside a box 95 px tall, then 22, 14, 10 px toward the tank)
        _p.set(q.vel[0], q.vel[1], q.vel[2]).transformDirection(camera.matrixWorldInverse); const rot = Math.atan2(_p.y, _p.x), born = Math.min(1, q.age / 0.03 + 0.5);
        // (seen along its flight it is round: only what of its length lies across the view shows)
        const long = 1 + 0.56 * Math.hypot(_p.x, _p.y), w = 0.14 * born;
        glow.add(q.pos[0], q.pos[1], q.pos[2], w * long * 1.9, 1, 0.76, 0.38, 0.45, rot, 1.08 / long, 1); glow.add(q.pos[0], q.pos[1], q.pos[2], w * long, 1, 0.97, 0.8, 1, rot, 1 / long, 0); glow.add(q.pos[0], q.pos[1], q.pos[2], w * long * 0.68, 1, 1, 0.92, 1, rot, 1 / long, 0);
      }
      else if (q.kind === 'orb' && no < ORBS) {
        // (one that would fill the lens is not drawn: the footage's pass the camera a body's length off, 22 and 52 s)
        if (Math.hypot(q.pos[0] - camera.position.x, q.pos[1] - camera.position.y, q.pos[2] - camera.position.z) < 1.3) continue;
        const s = q.r * Math.min(1, q.life / 0.3);      // (whole in its first frame, at the mouth it leaves: boss-fight-1 11.53 s)
        _m.makeScale(s, s, s).setPosition(q.pos[0], q.pos[1], q.pos[2]); orbMesh.setMatrixAt(no, _m); orbSeed.setXYZW(no, (q.id * 0.371) % 1, (q.id * 0.713) % 1, (q.id * 0.137) % 1, 1); no++;
        glow.add(q.pos[0], q.pos[1], q.pos[2], s * 1.16, 1, 0.2, 0.32, 0.5, 0, 1, 2);      // (a thin shine just outside its edge, no wider than a tenth of it)
      }
      else if (q.kind === 'darkOrb' && nd < DISCS) { _m.makeRotationY(-(q.face || 0)).scale(_s.set(q.r, q.r, q.r)).setPosition(q.pos[0], q.pos[1], q.pos[2]); darkMesh.setMatrixAt(nd, _m); discSeed.setX(nd, (q.id * 0.371) % 1); nd++; }
    }
    orbMesh.count = no; orbMesh.instanceMatrix.needsUpdate = true; orbSeed.needsUpdate = true; orbMat.uniforms.uTime.value = t;
    darkMesh.count = nd; darkMesh.instanceMatrix.needsUpdate = true; discSeed.needsUpdate = true;
    // the Pod: a muzzle light no bigger than itself while it fires, the charge and the beam of its program
    const pod = G.pods.pod042;
    if (pod.firing) glow.add(pod.pos[0], pod.pos[1] - 0.25, pod.pos[2], 0.2 + (pod.shots % 2) * 0.06, 1, 0.7, 0.3, 0.9, pod.shots * 1.3, 1, 1);
    // Its program (boss-fight-1 17.06 to 18.25 s; times after the press there, stretched here to POD.laserDelay). From 0.2 s
    // three pale bars stand up over it and a pale square mark stands on its point at either side, and thin pale rays shoot
    // out from it across the picture until the beam leaves. From 0.34 to 0.67 s a ball of arcs grows at it from 0.4 to
    // 1.2 m across: bright warm-white bands on great circles of a ball, each wobbling and drawn anew every frame, the rim
    // uneven, the middle see-through. Then one frame bare, and the beam.
    if (pod.skillT != null) {
      const u = pod.skillT / POD.laserDelay * 0.74, cx = pod.pos[0], cy = pod.pos[1] - 0.1, cz = pod.pos[2], rt = _rt.setFromMatrixColumn(camera.matrixWorld, 0), upv = _upv.setFromMatrixColumn(camera.matrixWorld, 1), tick = Math.floor(t * 30);
      const pin = (x, y, half, r, g, b2, a, rot, aspect, batch = haze, shape = 3) => batch.add(cx + rt.x * x + upv.x * y, cy + rt.y * x + upv.y * y, cz + rt.z * x + upv.z * y, half, r, g, b2, a, rot, aspect, shape);
      if (u >= 0.2 && u < 0.52) { const g = Math.min(1, (u - 0.2) / 0.12), fade = u < 0.42 ? 0.8 : 0.8 * (0.52 - u) / 0.1; [[-0.12, 0.7, 0.03], [0, 0.95, 0.042], [0.12, 0.62, 0.03]].forEach(([x, h, w]) => pin(x, 0.3 + h * g * 0.5, h * g * 0.5, 0.9, 0.89, 0.84, fade, Math.PI / 2, w / (h * g * 0.5 + 1e-3))); }
      if (u >= 0.2 && u < 1.2) {
        // (the square marks, on their points: one either side, a second larger pair while the beam is out; gone with it)
        const a = u < 0.3 ? (u - 0.2) / 0.1 * 0.6 : u < 1.05 ? 0.6 : 0.6 * (1.2 - u) / 0.15;
        for (const sx of [-1, 1]) for (const [h, on] of [[0.2, true], [0.3, u > 0.74 && u < 1.12]]) if (on) for (let e = 0; e < 4; e++) { const ex = e < 2 ? 1 : -1, ey = e % 2 ? 1 : -1; pin(sx * 0.42 + ex * h / 2, ey * h / 2, h * 0.7071, 0.88, 0.87, 0.82, a * 0.8, ex * ey > 0 ? -Math.PI / 4 : Math.PI / 4, 0.012 / (h * 0.7071)); }
      }
      // (thin pale rays out of it across the whole picture, new ones every frame)
      if (u >= 0.2 && u < 0.74) { const r1 = rng(tick * 7 + 3); for (let i = 0; i < 9; i++) { const a = r1() * 6.283, l = 4 + r1() * 9, d0 = 0.35 + r1() * 0.6; pin(Math.cos(a) * (d0 + l / 2), Math.sin(a) * (d0 + l / 2), l / 2, 0.95, 0.92, 0.82, 0.6, a, 0.02 / l, fine, 7); } }
      if (u >= 0.34 && u < 0.7) {
        const rad = 0.2 + 0.36 * Math.min(1, (u - 0.34) / 0.33), r2 = rng(Math.floor(tick / 2) * 13 + 5), r3n = rng(tick * 31 + 9);
        for (let k = 0; k < 7; k++) {
          // (a great circle on an axis of its own, its radius uneven round it; drawn twice, a broad warm band under a thin white-hot one)
          const ax = unit3([r2() * 2 - 1, r2() * 2 - 1, r2() * 2 - 1]), e1 = unit3(cross3(ax, [0.3, 1, 0.2])), e2 = cross3(ax, e1), ph = r3n() * 6.283, N = 18, wob = [r3n(), r3n(), r3n()], from = r3n() * 6.283, round = 3.6 + 2.6 * r3n();
          let px = 0, py = 0, pz = 0;
          for (let j = 0; j <= N; j++) {
            const a = from + j / N * round, rr = rad * (1 + 0.16 * (Math.sin(a * 3 + ph) * wob[0] + Math.sin(a * 5 + ph * 2) * wob[1] - 0.5 * wob[2])), x = cx + (e1[0] * Math.cos(a) + e2[0] * Math.sin(a)) * rr, y = cy + (e1[1] * Math.cos(a) + e2[1] * Math.sin(a)) * rr, z = cz + (e1[2] * Math.cos(a) + e2[2] * Math.sin(a)) * rr;
            if (j) {
              const d = [x - px, y - py, z - pz], l = Math.hypot(d[0], d[1], d[2]), half = Math.max(0.03, l * 0.85 * toView(d)), rot = Math.atan2(_v.y, _v.x), w = 0.035 + 0.04 * wob[k % 3], fadeEnd = Math.min(1, j / 3, (N - j + 1) / 3);
              fine.add((x + px) / 2, (y + py) / 2, (z + pz) / 2, half, 1, 0.74, 0.36, 0.6 * fadeEnd, rot, w / half, 7); fine.add((x + px) / 2, (y + py) / 2, (z + pz) / 2, half, 1, 0.95, 0.8, 0.9 * fadeEnd, rot, w * 0.35 / half, 7);
            }
            px = x; py = y; pz = z;
          }
        }
        glow.add(cx, cy, cz, rad * 1.7, 1, 0.78, 0.4, 0.3, 0, 1, 1);
        glow.add(cx, cy, cz, rad * 1.5, 1, 0.8, 0.45, 0.22, 0, 1, 1);
      }
    }
    // The beam (17.80 to 18.25 s). For its first quarter of a second it is a lance, as wide at the Pod as the ball was and
    // narrowing evenly to a point where it strikes: dark inside, near black with a maroon cast, the border between dark
    // and light ragged and moving, a thin pale crack or two along it, and its two edges bright warm-white lines a tenth
    // of its width each. The dark narrows; then there is none: two bright lines closing to one, thinner each frame.
    if (pod.beam > 0 && pod.beamFrom && pod.beamTo) {
      const from = _p.fromArray(pod.beamFrom), to = new THREE.Vector3().fromArray(pod.beamTo), mid = from.clone().add(to).multiplyScalar(0.5), len = from.distanceTo(to), dir = to.clone().sub(from).normalize();
      const D = POD.beamDark, age = POD.beamLasts - pod.beam, dark = Math.max(0, 1 - age / D), thin = age < D ? 1 : Math.max(0.04, 1 - (age - D) / (POD.beamLasts - D)), width = POD.beamWide * (age < D ? 1 : 0.22 * thin);
      const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3().subVectors(camera.position, mid)).normalize();
      beam.visible = true; beam.matrixAutoUpdate = false; beam.matrix.makeBasis(side.clone().multiplyScalar(width), dir.clone().multiplyScalar(len), new THREE.Vector3().crossVectors(side, dir)).setPosition(mid); beam.matrixWorldNeedsUpdate = true;
      beamMat.uniforms.uDark.value = dark; beamMat.uniforms.uTime.value = t; beamMat.uniforms.uLen.value = len;
      if (dark > 0) glow.add(from.x, from.y, from.z, 0.45, 1, 0.95, 0.8, 0.5, 0, 1, 2);      // (a thin pale arc round the Pod)
      glow.add(from.x, from.y, from.z, 0.3 * thin + 0.12, 1, 0.9, 0.6, 0.9 * thin, 0, 1, 1);
    } else beam.visible = false;
    // the tank: the flame a blast leaves on its side for a moment, under black smoke; grey smoke off its back when it is hurt
    if (burn && b && b.present && !b.destroyed && (burn.left -= dt) > 0) {
      const k = Math.min(1, burn.left / 0.5), at = burn.at;
      if (R() < dt * 30 * k) parts.push({ kind: 'fire', p: [at[0] + R.range(-0.35, 0.35), at[1] + R.range(0, 0.3), at[2] + R.range(-0.35, 0.35)], v: [R.range(-0.3, 0.3), R.range(1.6, 2.6), R.range(-0.3, 0.3)], age: 0, life: R.range(0.4, 0.75), size: R.range(0.3, 0.6) * (0.6 + 0.4 * k), col: [1, R.range(0.42, 0.7), 0.1], lift: 2.6, seed: R() });
      if (R() < dt * 6 * k) puff([at[0], at[1] + 1.5, at[2]], 1, [0.05, 0.045, 0.045], 0.8, 2.0, 1.8, 0.3, 0.7);
    } else burn = null;
    if (b && b.present && !b.destroyed && b.smoke > 0 && R() < dt * 5 * b.smoke) { const [fx, fz] = [Math.sin(b.facing), -Math.cos(b.facing)]; puff([b.pos[0] - fx * 3.5 + R.range(-1.5, 1.5), b.height * 0.8, b.pos[2] - fz * 3.5 + R.range(-1.5, 1.5)], 1, [0.55, 0.52, 0.54], 1.3, 3.0, 1.4, 0.5, 0.45); }
    const live = b && b.present && !b.destroyed;
    // steam stands over its rear and behind its turret while it parades (figure 8 to 13 s)
    if (live && !b.hostile) for (steam += dt * 6; steam >= 1; steam -= 1) {
      const hx = Math.sin(b.facing), hz = -Math.cos(b.facing), rear = R() < 0.5, a = rear ? -6.2 : -0.9;
      puff([b.pos[0] + hx * a, rear ? 3.0 : 4.4, b.pos[2] + hz * a], 1, [0.42, 0.4, 0.46], rear ? 1.3 : 0.85, 3.0, 0.7, 0.5, 0.24);
    }
    // orange lightning runs over its hull and limbs while a limb is up and as it comes down (boss-fight-2 58.0 to 60.4 s)
    // (thin crooked lines a metre or three long, just off its plates: over its deck, down its sides and before its nose)
    if (live && b.limbs && Math.max(b.limbs[0].hot, b.limbs[1].hot) > 0.5 && R() < dt * 34) {
      const hx = Math.sin(b.facing), hz = -Math.cos(b.facing), face = R(), run = R() < 0.5 ? -1 : 1, pts = [];
      // in its own frame, [ahead, up, right]: a walk along one of its faces, standing a little off it
      let q = face < 0.4 ? [R.range(-4, 6), 2.95, R.range(-2.6, 2.6)] : face < 0.8 ? [R.range(-5, 7), R.range(0.5, 1.9), (R() < 0.5 ? -1 : 1) * 5.0] : [7.2, R.range(0.6, 2.6), R.range(-2.6, 2.6)];
      for (let i = 0; i < 7; i++) {
        pts.push([b.pos[0] + hx * q[0] - hz * q[2], q[1], b.pos[2] + hz * q[0] + hx * q[2]]);
        q = face < 0.4 ? [q[0] + run * R.range(0.1, 0.7), q[1] + R.range(-0.05, 0.3), q[2] + R.range(-0.5, 0.5)] : face < 0.8 ? [q[0] + run * R.range(0.1, 0.7), Math.max(0.15, q[1] + R.range(-0.45, 0.45)), q[2]] : [q[0] + R.range(0, 0.15), Math.max(0.15, q[1] + R.range(-0.45, 0.45)), q[2] + run * R.range(0.1, 0.7)];
      }
      parts.push({ kind: 'bolt', pts, age: 0, life: R.range(0.07, 0.13) });
    }
    // a limb sweeping along the ground (boss-fight-1 63.7 to 63.9 s, 73.5 to 73.7 s): an orange glow of heat on the ground under
    // it as it passes, gone within a second, and pale streaks of dust thrown up at its foot
    if (live && b.limbs) for (const L of b.limbs) if (L.stage === 'pass' && L.line) {
      const [x0, z0, x1, z1] = L.line; if ((sweptAt += dt) > 0.04) { sweptAt = 0; scorch.push({ from: [x0, 0, z0], to: [x1, 0, z1], age: 0, life: 0.9, faint: 0.3 }); }
      for (let n = R() < dt * 70 ? 2 : 0; n > 0; n--) { const u = R.range(0.15, 1), at = [x0 + (x1 - x0) * u, 0.2, z0 + (z1 - z0) * u]; puff(at, 1, [0.52, 0.48, 0.46], 1.0, 0.7, 1.3, 0.5, 0.3); spark(at, 2, 7, [0.95, 0.9, 0.8], 0.012, 0.3, 5); }
    }
    // the ground its pods have struck: a red-hot streak the length of the pod, flames along it at first, dying away
    for (let i = scorch.length - 1; i >= 0; i--) {
      const q = scorch[i]; q.age += dt; if (q.age >= q.life) { scorch.splice(i, 1); continue; }
      const k = q.age / q.life, f = (1 - k) * (1 - k) * (q.faint || 1), dx = q.to[0] - q.from[0], dz = q.to[2] - q.from[2], len = Math.hypot(dx, dz);
      _v.set(dx, 0, dz).transformDirection(camera.matrixWorldInverse); const flat = Math.max(0.05, Math.hypot(_v.x, _v.y)), rot = Math.atan2(_v.y, _v.x), half = len * 0.5 * flat;
      glow.add(q.from[0] + dx * 0.5, 0.1, q.from[2] + dz * 0.5, half * 1.05, 1, 0.2, 0.05, 0.85 * f, rot, 0.75 / half, 7); glow.add(q.from[0] + dx * 0.5, 0.1, q.from[2] + dz * 0.5, half, 1, 0.62, 0.25, 0.8 * f, rot, 0.26 / half, 7);
      if (!q.faint && k < 0.45 && R() < dt * 22) { const u = R(); parts.push({ kind: 'fire', p: [q.from[0] + dx * u + R.range(-0.4, 0.4), R.range(0.1, 0.4), q.from[2] + dz * u + R.range(-0.4, 0.4)], v: [R.range(-0.5, 0.5), R.range(1, 2.4), R.range(-0.5, 0.5)], age: 0, life: R.range(0.3, 0.6), size: R.range(0.35, 0.7), col: [1, R.range(0.45, 0.7), 0.15], lift: 2.6, seed: R() }); }
    }
    if (ringAt > 0 && live) { ringAt -= dt; const m = b.muzzle(), k = Math.max(0, ringAt / 0.3); glow.add(m[0], m[1], m[2], 0.5 + 1.9 * k, 1, 0.4, 0.6, 0.9 * (1 - k * 0.5), 0, 1, 2); glow.add(m[0], m[1], m[2], 0.5 + 0.6 * (1 - k), 1, 0.3, 0.45, 0.7 * (1 - k), 0, 1, 1); }
    const g = live ? b.gun : null;
    for (const m of [gunBeam, gunBeam2, gunBurst]) m.visible = !!g && g.power > 0;
    aimLine.visible = !!g && !!g.line && !!g.from;
    if (aimLine.visible) { const a = aimLine.geometry.attributes.position; a.setXYZ(0, g.from[0], g.from[1], g.from[2]); a.setXYZ(1, g.to[0], g.to[1], g.to[2]); a.needsUpdate = true; }
    // (its mouth glows pink-white for a tenth of a second as a row of discs leaves it)
    if (live && b.fired > 0) { const m = b.muzzle(), k = Math.min(1, b.fired / 0.1); glow.add(m[0], m[1], m[2], 0.5 + 0.7 * k, 1, 0.55, 0.72, 0.9 * k, 0, 1, 1); glow.add(m[0], m[1], m[2], 0.5, 1, 0.92, 0.95, k, 0, 1, 0); }
    if (g && g.power > 0) {
      const from = _p.fromArray(g.from), to = new THREE.Vector3().fromArray(g.to), mid = from.clone().add(to).multiplyScalar(0.5), len = from.distanceTo(to), dir = to.clone().sub(from).normalize();
      // (as thick at the mouth as the turret is tall, and wider by a fifth of every metre it goes)
      const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3().subVectors(camera.position, mid)).normalize(), near = 1.9, wide = (near + 0.22 * len) * g.thin * (0.94 + 0.06 * Math.sin(t * 70));
      for (const [m, x] of [[gunBeam, side], [gunBeam2, new THREE.Vector3().crossVectors(dir, side)]]) { m.matrix.makeBasis(x.clone().multiplyScalar(wide), dir.clone().multiplyScalar(len), new THREE.Vector3().crossVectors(x, dir)).setPosition(mid); m.matrixWorldNeedsUpdate = true; }
      const burst = g.time < 0.14 ? 6.4 : 3.4 * g.thin; gunBurst.matrix.compose(from.clone().addScaledVector(dir, 0.4), camera.quaternion, new THREE.Vector3(burst, burst, 1)); gunBurst.matrixWorldNeedsUpdate = true;
      for (const m of [gunBeamMat, gunBurstMat]) { m.uniforms.uPower.value = g.power; m.uniforms.uTime.value = t; m.uniforms.uLen.value = len; m.uniforms.uTaper.value = near / (near + 0.22 * len); }
      if (R() < dt * 45) shards([from.x + dir.x * 0.8, from.y + dir.y * 0.8, from.z + dir.z * 0.8], 1, 2.2, [0.16, 0.0, 0.04], 0.3, true);
      // where it meets the ground: thrown grit and sparks (nothing that lights the view: only the beam's own body is bright)
      glow.add(to.x, 0.6, to.z, 1.8 * g.thin, 1, 0.5, 0.4, 0.4, 0, 1, 1);
      if (R() < dt * 40) spark([to.x, 0.3, to.z], 3, 9, [1, 0.6, 0.35], 0.016, 0.5);
      if (R() < dt * 6) puff([to.x, 0.5, to.z], 1, [0.4, 0.3, 0.3], 1.2, 1.0, 1.4, 0.8, 0.3);
    }
    // free particles
    for (let s = swarms.length - 1; s >= 0; s--) {
      const W = swarms[s]; W.t += dt; if (W.t >= W.life) { swarms.splice(s, 1); continue; }
      for (let i = 0; i < W.n; i++) {
        if (!W.place(i, W.t, _A)) continue; const al = W.tone(i, W.t, _C); if (al < 0.02) continue;
        if (W.lie) W.lie(i, W.t, _B); else if (!W.place(i, W.t - 0.012, _B)) { _B[0] = _A[0]; _B[1] = _A[1] - 1e-3; _B[2] = _A[2]; }
        const d = W.lie ? _B : [_A[0] - _B[0], _A[1] - _B[1], _A[2] - _B[2]], sp = W.lie ? W.long(W.t) / W.dash[2] : Math.hypot(d[0], d[1], d[2]) / 0.012, half = Math.max(W.wide, Math.min(W.dash[1], Math.max(W.dash[0], sp * W.dash[2])) * Math.max(0.25, toView(d)));
        (W.over ? over : fine).add(_A[0], _A[1], _A[2], half, _C[0], _C[1], _C[2], al, Math.atan2(_v.y, _v.x), W.wide / half, 7);
      }
    }
    for (let s = curtains.length - 1; s >= 0; s--) {
      const C = curtains[s]; C.t += dt; if (C.t >= 0.14) { curtains.splice(s, 1); continue; }
      // (thick and close at first, thinner, fewer and taller after; each line wavers, drawn in eight pieces end to end)
      const k = C.t / 0.14, tall = 2.5 + 1.5 * k, keep = 1 - 0.7 * k, cr = _rt.setFromMatrixColumn(camera.matrixWorld, 0);
      C.lines.forEach((L, j) => {
        if (j / C.lines.length > keep) return;
        const hgt = tall * L.h, thick = 0.011 * L.w * (1 - 0.55 * k), seg = hgt / 8, wave = m => Math.sin(L.ph + m * 1.1 + C.t * 25) * 0.045 * (0.4 + m / 8);
        for (let m = 0; m < 8; m++) { const a = wave(m), b2 = wave(m + 1), w = (a + b2) / 2; haze.add(C.at[0] + L.x + cr.x * w, C.at[1] + seg * (m + 0.5), C.at[2] + L.z + cr.z * w, seg * 0.52, 0.84, 0.83, 0.79, 0.8 * (1 - 0.55 * k) * (m > 5 ? (8 - m) / 3 : 1), Math.PI / 2 - Math.atan2(b2 - a, seg), thick / (seg * 0.52), 3); }
      });
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i]; q.age += dt; if (q.age >= q.life) { parts.splice(i, 1); continue; }
      const k = q.age / q.life;
      if (q.kind === 'spark') {
        q.v[1] -= q.grav * dt; if (q.drag) { const f = 1 - q.drag * dt; q.v[0] *= f; q.v[1] *= f; q.v[2] *= f; } for (let j = 0; j < 3; j++) q.p[j] += q.v[j] * dt;
        if (q.dot) { glow.add(q.p[0], q.p[1], q.p[2], q.size, q.col[0], q.col[1], q.col[2], Math.min(1, (1 - k) * 3), 0, 1, 0); continue; }
        const flat = toView(q.v), len = Math.max(q.size, Math.min(0.16, Math.hypot(q.v[0], q.v[1], q.v[2]) * 0.02) * flat);
        glow.add(q.p[0], q.p[1], q.p[2], len, q.col[0], q.col[1], q.col[2], Math.min(1, (1 - k) * 2.5), Math.atan2(_v.y, _v.x), q.size / len, 7);
      }
      else if (q.kind === 'mark') { if (q.age < 0) continue; const a = 0.85 * (k < 0.7 ? 1 : (1 - k) / 0.3); if (q.cross) { haze.add(q.p[0], q.p[1], q.p[2], q.size, 0.93, 0.91, 0.84, a, 0, 0.28, 3); haze.add(q.p[0], q.p[1], q.p[2], q.size, 0.93, 0.91, 0.84, a, Math.PI / 2, 0.28, 3); } else haze.add(q.p[0], q.p[1], q.p[2], q.size * 0.7, 0.93, 0.91, 0.84, a, 0, 1, 3); }
      else if (q.kind === 'tongue') {
        // (a soft tongue of flame: out to its length in a third of its life, then thinning away)
        const grow = Math.min(1, k / 0.35), flat = Math.max(0.3, toView(q.d)), half = q.len * 0.5 * grow * flat, c = q.len * 0.5 * grow, rot = Math.atan2(_v.y, _v.x), a = k < 0.5 ? 1 : (1 - k) / 0.5, w = q.wide * (1 - 0.5 * k);
        glow.add(q.p[0] + q.d[0] * c, q.p[1] + q.d[1] * c, q.p[2] + q.d[2] * c, half, 1, 0.9, 0.66, 0.75 * a, rot, w / half, 7); glow.add(q.p[0] + q.d[0] * c * 0.8, q.p[1] + q.d[1] * c * 0.8, q.p[2] + q.d[2] * c * 0.8, half * 0.8, 1, 0.98, 0.9, a, rot, w * 0.45 / (half * 0.8), 7);
      }
      else if (q.kind === 'bit') { for (let j = 0; j < 3; j++) q.p[j] += q.v[j] * dt; q.v[1] -= 6 * dt; haze.add(q.p[0], q.p[1], q.p[2], q.size, q.col[0], q.col[1], q.col[2], 0.92 * (1 - k * k), 0.4, 1, 3); }
      else if (q.kind === 'cross') { glow.add(q.p[0], q.p[1], q.p[2], 2.0, 1, 0.97, 0.9, 1 - k, 0, 0.02, 7); glow.add(q.p[0], q.p[1] - q.p[1] / 2, q.p[2], q.p[1] / 2, 1, 0.97, 0.9, 0.7 * (1 - k), Math.PI / 2, 0.012 / (q.p[1] / 2 + 1e-3), 7); }
      else if (q.kind === 'shard') {
        const flat = Math.max(0.25, toView(q.d)), half = q.len * 0.5 * (0.5 + 0.5 * k), out = half * 1.15, len = half * flat;
        (q.dark ? haze : glow).add(q.p[0] + q.d[0] * out, q.p[1] + q.d[1] * out, q.p[2] + q.d[2] * out, len, q.col[0], q.col[1], q.col[2], q.dark ? 1 - k * k : 1 - k, Math.atan2(_v.y, _v.x), q.wide / len, 5);
      }
      else if (q.kind === 'bolt') {
        // a crooked line of light, there for a few frames
        for (let j = 0; j + 1 < q.pts.length; j++) {
          const a = q.pts[j], c = q.pts[j + 1], d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], len = Math.max(0.03, Math.hypot(d[0], d[1], d[2]) * 0.56 * toView(d)), rot = Math.atan2(_v.y, _v.x), x = (a[0] + c[0]) / 2, y = (a[1] + c[1]) / 2, z = (a[2] + c[2]) / 2;
          glow.add(x, y, z, len, 1, 0.5, 0.12, 0.9 * (1 - k * 0.5), rot, 0.085 / len, 7); glow.add(x, y, z, len, 1, 0.9, 0.7, 1 - k * 0.5, rot, 0.03 / len, 7);
        }
      }
      else if (q.kind === 'flash') glow.add(q.p[0], q.p[1], q.p[2], q.size * (0.6 + k * 0.6), q.col[0], q.col[1], q.col[2], 1 - k, 0, 1, 1);
      else if (q.kind === 'smoke') { for (let j = 0; j < 3; j++) q.p[j] += q.v[j] * dt; q.v[0] *= 1 - dt; q.v[2] *= 1 - dt; haze.add(q.p[0], q.p[1], q.p[2], q.size * (0.6 + k * 1.2), q.col[0], q.col[1], q.col[2], q.alpha * Math.sin(Math.PI * Math.min(1, k * 1.2 + 0.08)), 0, 1, 6, q.seed); }
      else if (q.kind === 'fire') {
        for (let j = 0; j < 3; j++) q.p[j] += q.v[j] * dt; q.v[0] *= 1 - 2.4 * dt; q.v[2] *= 1 - 2.4 * dt; q.v[1] += ((q.lift || 2.5) - q.v[1]) * 2 * dt;
        const size = q.size * (q.lift ? 1.25 - k * 0.6 : 0.5 + k);
        glow.add(q.p[0], q.p[1], q.p[2], size, q.col[0], q.col[1] * (1 - k * 0.6), q.col[2], (1 - k) * 0.9, 0, 1, 6, q.seed); glow.add(q.p[0], q.p[1], q.p[2], size * 0.55, 1, 0.8, 0.4, (1 - k) * (1 - k) * 0.7, 0, 1, 6, q.seed + 0.37);
        if (k > 0.3 && !q.lift) haze.add(q.p[0], q.p[1], q.p[2], q.size * (0.5 + k), 0.12, 0.07, 0.07, (k - 0.3) * (1 - k) * 1.6, 0, 1, 6, q.seed);
      }
    }
    // debris of the explosion
    let nb = 0;
    for (let i = debris.length - 1; i >= 0; i--) { const d = debris[i]; d.age += dt; if (d.age > d.life) { debris.splice(i, 1); continue; } d.v[1] -= 20 * dt; for (let j = 0; j < 3; j++) { d.p[j] += d.v[j] * dt; d.rot[j] += d.spin[j] * dt; } if (d.p[1] < d.size * 0.5) { d.p[1] = d.size * 0.5; d.v[1] = -d.v[1] * 0.3; d.v[0] *= 0.6; d.v[2] *= 0.6; } }
    for (const d of debris) { _e.set(d.rot[0], d.rot[1], d.rot[2]); _q.setFromEuler(_e); const f = Math.min(1, (d.life - d.age) / 0.4) * d.size; _m.compose(_p.set(d.p[0], d.p[1], d.p[2]), _q, _s.set(f, f * 0.6, f * 0.8)); debrisMesh.setMatrixAt(nb++, _m); glow.add(d.p[0], d.p[1], d.p[2], d.size * 1.6, 1, 0.25, 0.08, 0.5 * Math.min(1, (d.life - d.age) / 0.4), 0, 1, 1); }
    debrisMesh.count = nb; debrisMesh.instanceMatrix.needsUpdate = true;
    // the core fragment it leaves: a dark ball hanging at hip height with a glowing patch on it, a loose column of small bright
    // squares rising over it, and (while the game is hers to play) a mark over it; it throws no light on the ground
    if (G.core) {
      const [cx, cz] = [G.core.pos[0], G.core.pos[2]], cy = 0.85 + Math.sin(t * 1.7) * 0.03;
      core.visible = true; core.position.set(cx, cy, cz); coreLight.position.set(cx, cy + 0.3, cz); coreLight.intensity = 1.2;
      glow.add(cx, cy + 0.08, cz, 0.15 + Math.sin(t * 5) * 0.012, 1, 0.5, 0.12, 0.95, 0, 1, 1); glow.add(cx, cy + 0.08, cz, 0.07, 1, 0.85, 0.5, 1, 0, 1, 0);
      for (let i = 0; i < 16; i++) { const ph = (t * 0.4 + i * 0.6180339) % 1, a = i * 2.39996, r = (0.04 + (i % 5) * 0.035) * (0.6 + ph * 1.6); glow.add(cx + Math.cos(a) * r, cy + 0.15 + ph * 0.75, cz + Math.sin(a) * r, 0.02 + (i % 3) * 0.007, 1, 0.82, 0.3, Math.min(1, Math.sin(Math.PI * ph) * 1.6), 0, 1, 3); }
      if (!(G.hud.bands > 0.5)) haze.add(cx, cy + 0.52 + Math.sin(t * 3.2) * 0.03, cz, 0.13, 0.95, 0.94, 0.9, 0.95, 0, 1, 4);
    }
    else { core.visible = false; coreLight.intensity = 0; }
    // the blade's wake while it cuts in her hand, and the swirl where it spins low and round her wind-up
    const p = G.player, at = p.attack, want = refs.b2.swordWant, cutting = at && refs.blade && want && want.cut;      // (a pose says while its blade cuts)
    if (cutting) {
      if (!lastBlade) trail.length = 0;      // (a new stroke is not joined to what is left of the last)
      // (the blade goes a quarter turn and more between two pictures: view.js reads the strike at moments between them)
      const L = refs.b2.swordObj.userData.length, bp = refs.blade.pos, d = refs.blade.dir, w = at.def.wake ?? 1;
      const put = (x, y, z, dd, f, near, far) => trail.unshift({ a: [x + dd.x * near, y + dd.y * near, z + dd.z * near], b: [x + dd.x * far, y + dd.y * far, z + dd.z * far], age: -dt * f, w });
      if (want.on === 'air') {      // thrown and on its way: the band it sweeps stands out from her, as wide as the blade is long
        _v.set(bp.x - p.pos[0], bp.y - p.pos[1] - 1, bp.z - p.pos[2]).normalize(); put(bp.x, bp.y, bp.z, _v, 1, -L * 0.5, L * 0.5);
      } else {      // in the hand: from the guard to the point (the blade's middle is 0.3 of its length beyond the hand)
        if (lastBlade && refs.b2.sweep) for (const q of refs.b2.sweep) put(q.hand.x, q.hand.y, q.hand.z, q.dir, q.f, L * 0.15, L * 0.8);
        put(bp.x, bp.y, bp.z, d, 1, -L * 0.15, L * 0.5);
      }
      lastBlade = true;
    } else if (refs.b2.kick) {      // a kick: the band its leg sweeps, a little beyond the foot
      const k = refs.b2.kick; if (!lastBlade) trail.length = 0;
      trail.unshift({ a: [k.a.x, k.a.y, k.a.z], b: [k.b.x + (k.b.x - k.a.x) * 0.25, k.b.y + (k.b.y - k.a.y) * 0.25, k.b.z + (k.b.z - k.a.z) * 0.25], age: 0, w: 1 }); lastBlade = true;
    } else lastBlade = null;
    for (const s of trail) s.age += dt; while (trail.length && (trail[trail.length - 1].age > BAND || trail.length > TRAIL)) trail.pop();
    for (let i = 0; i < TRAIL; i++) {
      const s = trail[Math.min(i, trail.length - 1)]; if (!s) { trailA[i * 2] = trailA[i * 2 + 1] = 0; continue; }
      const o = trail[Math.min(i + 1, trail.length - 1)];
      trailPos.set(s.a, i * 6); trailPos.set(s.b, i * 6 + 3); trailPrev.set(o.a, i * 6); trailPrev.set(o.b, i * 6 + 3);
      // (the wake begins a little behind the blade, so the blade itself stays sharp)
      trailA[i * 2] = trailA[i * 2 + 1] = i < trail.length ? Math.sqrt(Math.max(0, 1 - s.age / BAND)) * Math.min(1, Math.max(0, s.age) / 0.012) * s.w : 0;
    }
    for (const n of ['position', 'prev', 'alpha']) trailGeo.attributes[n].needsUpdate = true; trailMesh.visible = trail.length > 1;
    const w4 = at && at.name === 'light4' ? at.t : -1, up = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
    const ringA = w4 < 0 ? 0 : up(w4, 0.52, 0.56) * (1 - up(w4, 0.62, 0.74)), lowA = w4 < 0 ? 0 : up(w4, 0.26, 0.3) * (1 - up(w4, 0.33, 0.4)), thrown = refs.blade && refs.b2.swordWant.on === 'air', spinA = thrown ? Math.min(1, spun + dt / 0.04) : 0; spun = spinA;      // (the thrown blade, wherever it spins)
    swirls[0].visible = ringA > 0.01 || lowA > 0.01; if (swirls[0].visible) { const cf = Math.cos(p.facing), sf = Math.sin(p.facing), low = lowA > 0.01, u = swirls[0].material.uniforms; swirls[0].position.set(p.pos[0] + (low ? 0 : -sf * 0.8 - cf * 0.8), 0.06, p.pos[2] + (low ? 0 : cf * 0.8 - sf * 0.8)); swirls[0].scale.setScalar(low ? 1.3 : 0.6); u.uA.value = low ? lowA * 0.7 : ringA * 0.9; u.uTime.value = t; u.uRing.value = low ? 1 : 0; }      // (attack 3.20 s, 11.45 s: a patch of smeared picture on the ground at her left front, a body's width)
    swirls[1].visible = spinA > 0.01; if (swirls[1].visible) { swirls[1].position.set(refs.blade.pos.x, Math.max(0.06, refs.blade.pos.y), refs.blade.pos.z); swirls[1].scale.setScalar(0.7); const u = swirls[1].material.uniforms; u.uA.value = spinA; u.uTime.value = t; u.uRing.value = 0; }
    // a column of the distortion: two tall narrow loops of fine lines that sink into a low swirl on the ground
    if (at && at.name === 'launcher' && at.t >= 0.44 && at.t - dt < 0.44) column = { pos: [p.pos[0], 0.08, p.pos[2]], age: 0, life: 0.2, high: 3.4, bare: true };      // (and over the launching kick: attack 33.20 to 33.27 s)
    if (column) { column.age += dt; if (column.age >= column.life) column = null; }
    for (const i of [2, 3, 4]) swirls[i].visible = !!column && (i < 4 || !column.bare);
    if (column) {
      const k = column.age / column.life, sink = 1 - k * k, face = Math.atan2(camera.position.x - column.pos[0], camera.position.z - column.pos[2]);
      for (const i of [2, 3]) { const m = swirls[i], h = column.high * (0.25 + 0.75 * sink) * (i === 2 ? 1 : 0.8), wide = 0.34 + 0.2 * k;
        m.position.set(column.pos[0] + Math.cos(face) * (i === 2 ? -0.22 : 0.26), h / 2, column.pos[2] - Math.sin(face) * (i === 2 ? -0.22 : 0.26)); m.rotation.set(-Math.PI / 2, face, 0, 'YXZ'); m.scale.set(wide, 1, h / 2);
        const u = m.material.uniforms; u.uA.value = 0.9 * (1 - k); u.uTime.value = t; u.uRing.value = 1; }
      const g = swirls[4]; g.position.set(column.pos[0], 0.06, column.pos[2]); g.rotation.set(0, 0, 0); g.scale.setScalar(0.6 + 1.0 * k); const u = g.material.uniforms; u.uA.value = 0.9 * (1 - k * 0.6); u.uTime.value = t; u.uRing.value = 1;
    }
    // the thrown blade come back to her back: the whole of it glowing warm white-gold for a moment (attack 4.85 to 5.15 s)
    const back = refs.b2.returned;
    if (back !== undefined && back < 0.35) {
      const o = refs.b2.swordObj, L = o.userData.length, k = back < 0.1 ? 1 : 1 - (back - 0.1) / 0.25; _p.set(0, 0, -1).applyQuaternion(o.quaternion);
      // (no longer than the katana; core and halo together two thirds of her upper arm's width: attack 4.88 to 5.04 s)
      for (let i = 0; i <= 40; i++) { const f = (i / 40 - 0.5) * L * 0.94, x = o.position.x + _p.x * f, y = o.position.y + _p.y * f, z = o.position.z + _p.z * f; glow.add(x, y, z, 0.085, 1, 0.6, 0.22, 0.55 * k, 0, 1, 1); glow.add(x, y, z, 0.04, 1, 0.94, 0.75, k, 0, 1, 1); }
      const fl = Math.max(0, 1 - Math.abs(back - 0.09) / 0.09), f = L * 0.45; if (fl > 0) glow.add(o.position.x + _p.x * f, o.position.y + _p.y * f, o.position.z + _p.z * f, 0.26, 1, 0.7, 0.3, 0.8 * fl, 0, 1, 1);      // (a flare at its lower end at 4.96 s)
    }
    glow.end(); haze.end(); fine.end(); over.end();
  }
  return { update, warp };
}
