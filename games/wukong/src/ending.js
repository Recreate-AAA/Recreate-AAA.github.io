// Victory presentation and the closing cinematic: the dragon's last lunge, her climb into the sun, the dive through the
// ice, the hero thrown into the water and the dim descent. Triggered only by a real kill (game.onBossDefeated).
import * as THREE from 'three';
import { clamp, lerp, damp, smoothstep, mulberry32 } from './rng.js';
import { DR } from './dragon.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const VICTORY_SECONDS = 5.2;

// Path through keys [s, d, r, h] (seconds; metres toward the sun, to its right, up), Catmull-Rom in time, extended
// straight beyond both ends. place(d, r, h, out) maps the sequence frame to the world.
function catmull(K, place) {
  const n = K.length;
  return (sv, out) => {
    if (sv <= K[0][0]) { const a = K[0], b = K[1], f = (sv - a[0]) / (b[0] - a[0]); return place(a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f, out); }
    if (sv >= K[n - 1][0]) { const a = K[n - 2], b = K[n - 1], f = (sv - a[0]) / (b[0] - a[0]); return place(a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f, out); }
    let i = 0; while (i < n - 2 && K[i + 1][0] <= sv) i++;
    const p0 = K[Math.max(0, i - 1)], p1 = K[i], p2 = K[i + 1], p3 = K[Math.min(n - 1, i + 2)];
    const dt = p2[0] - p1[0], t = (sv - p1[0]) / dt, t2 = t * t, t3 = t2 * t; const v = [0, 0, 0];
    for (let c = 1; c <= 3; c++) {
      const m1 = (p2[c] - p0[c]) / Math.max(1e-4, p2[0] - p0[0]) * dt, m2 = (p3[c] - p1[c]) / Math.max(1e-4, p3[0] - p1[0]) * dt;
      v[c - 1] = (2 * t3 - 3 * t2 + 1) * p1[c] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[c] + (t3 - t2) * m2;
    }
    return place(v[0], v[1], v[2], out);
  };
}

export class Ending {
  constructor(game) {
    this.game = game; this.rnd = mulberry32(8088);
    this.reset();
    // underwater set: backdrop sphere, light shafts
    this.under = new THREE.Group(); this.under.visible = false; game.scene.add(this.under);
    const bg = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uDim: { value: 1 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vD; uniform float uDim; void main(){ float h = vD.y * 0.5 + 0.5; vec3 c = mix(vec3(0.004,0.016,0.03), vec3(0.03,0.16,0.24), smoothstep(0.35, 1.0, h)); c += vec3(0.05,0.22,0.28) * pow(max(vD.y,0.0), 6.0); gl_FragColor = vec4(c * uDim, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    this.underBg = bg; this.under.add(bg);
    const shaftMat = new THREE.MeshBasicMaterial({ color: 0x4fb0c8, transparent: true, opacity: 0.012, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.shafts = [];
    for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(3 + this.rnd() * 5, 90), shaftMat); m.position.set((this.rnd() - 0.5) * 60, 20, -20 - this.rnd() * 40); m.rotation.z = (this.rnd() - 0.5) * 0.5; this.under.add(m); this.shafts.push(m); }
    this.flare = 0; this.flarePos = new THREE.Vector2(0.5, 0.2);
  }

  reset() { this.t = -1; this.vt = -1; this.shot = -1; this.fade = 0; this.look = { sat: 1, con: 1, exp: 1, vig: 0.18, under: 0, blur: 0, tint: [1, 1, 1] }; this.active = false; this.flare = 0; if (this.under) this.under.visible = false; this.fireT = -1; this.origin = null; }
  hideHud() { return this.active; }

  // ---- victory (still in the arena) ----
  beginVictory(point) {
    const g = this.game; this.vt = 0; this.fireT = 0; this.kill = point.clone();
    g.fx.hitSpark(point.clone(), 'fire', 3); g.cam.addShake(0.8); g.flashScreen(0.42, [1.0, 0.93, 0.78]);
    // one great burst of fire in front of the lens (between the blow and the viewer), flung tongues and sparks around it
    const c = g.camera.position, vd = g.camera.getWorldDirection(new THREE.Vector3());
    const D = clamp(point.distanceTo(c) * 0.72, 5, 16);
    const q = c.clone().addScaledVector(vd, D); q.y -= D * 0.10; if (q.y < 1.2) q.y = 1.2;      // centred in view, a little low, at the depth of the blow
    g.fx.burstFire(q, D * 2.5, 1.4, { D, drop: D * 0.12 });
    for (let i = 0; i < 22; i++) { const a = g.fx.r() * 6.283, e = g.fx.rs(1.0), sp = 5 + g.fx.r() * 13;
      g.fx.alpha.emit(q.x + Math.cos(a) * 1.2, q.y + e, q.z + Math.sin(a) * 1.2, Math.cos(a) * sp, 2 + e * 6 + g.fx.r() * 5, Math.sin(a) * sp, 0.5 + g.fx.r() * 0.6, 1.6 + g.fx.r() * 1.6, 0.9, 0.9 + g.fx.r() * 0.3, 0, 0, 0.95, 2, 1.2, 1);
      for (let k = 0; k < 3; k++) g.fx.add.emit(q.x, q.y, q.z, Math.cos(a + k) * sp * 1.8, 3 + g.fx.r() * 12, Math.sin(a + k) * sp * 1.8, 0.6 + g.fx.r() * 0.9, 0.09, 0.02, 1.0, 0.55, 0.12, 1.0, 6, 0.8); }
  }
  victoryStep(dt) {
    const g = this.game; this.vt += dt;
    const pl = g.player;
    // the burst feeds on itself for a moment, then only scattered fires and embers remain in the grey air
    if (this.vt < 0.7) for (let i = 0; i < 4; i++) g.fx.flame(_v.copy(this.kill).add(_w.set(g.fx.rs(4), g.fx.r() * 2, g.fx.rs(4))), 1, 2.0);
    else if (this.vt < 2.6 && g.fx.r() < 0.6) g.fx.flame(_v.copy(this.kill).add(_w.set(g.fx.rs(5), 0, g.fx.rs(5))).setY(0.1), 1, 0.9);
    for (let i = 0; i < 2; i++) g.fx.ember(_v.copy(pl.pos).add(_w.set(g.fx.rs(9), 0, g.fx.rs(9))), 1);
    if (this.vt >= VICTORY_SECONDS) this.startCinematic();
  }

  // ---- cinematic ----
  startCinematic() {
    const g = this.game; g.state = 'cinematic'; this.active = true; this.t = 0; this.shot = -1;
    this.origin = g.player.pos.clone(); this.origin.y = 0;
    // the hero is himself again when the lake gives way
    const pl = g.player; if (pl.transformed) { pl.transformed = false; pl.model.setVisible(false); pl.model = pl.heroModel; }
    pl.heroModel.setVisible(false); if (pl.wolfModel) pl.wolfModel.setVisible(false);
    for (const c of g.clones) g.scene.remove(c.model.root); g.clones.length = 0;
    g.fx.telegraphs.length = 0; g.fx.alpha.n = 0; g.fx.add.n = 0;          // the fires of the last blow are out
    g.log('cinematic', {});
  }

  // Lay the dragon along a path function p(s) (s = seconds along the path), ending at time s1.
  _fly(pathFn, s1, opts = {}) {
    const boss = this.game.boss, dt = 1 / 60;
    boss.tracks.ground = 0; boss.tracks.lie = 0; boss.tracks.pose = 0; boss.tracks.hang = 0; boss.tracks.look = 'vel'; boss.tracks.undulate = 0; boss.tracks.headRoll = 0; boss.tracks.jaw = opts.jaw || 0; boss.tracks.headPitch = opts.headPitch || 0; boss.tracks.turn = 12; boss.tracks.contact = null;
    return (s) => { // advance to s
      const p = pathFn(s, _v);
      boss.prevSeat.copy(boss.seat); boss.seat.copy(p);
      boss.state.vel.copy(boss.seat).sub(boss.prevSeat).multiplyScalar(1 / dt);
      const last = boss.trail[0]; const dx = p.x - last.x, dy = p.y - last.y, dz = p.z - last.z; const dd = Math.hypot(dx, dy, dz);
      if (dd > 0.08) { const n = Math.min(200, Math.floor(dd / 0.08)); for (let i = n; i >= 1; i--) { const f = 1 - (i - 1) / n; boss.trail.unshift({ x: last.x + dx * f, y: last.y + dy * f, z: last.z + dz * f }); } if (boss.trail.length > 760) boss.trail.length = 760; }
      boss._headOrient(dt); boss._layoutBody(dt, false);
    };
  }
  _prime(pathFn, s0) { // rebuild the trail so the body already lies along the path at s0
    const boss = this.game.boss; boss.trail.length = 0;
    const p = new THREE.Vector3();
    for (let i = 0; i < 700; i++) { pathFn(s0 - i * 0.012, p); if (i > 0) { const l = boss.trail[boss.trail.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y, p.z - l.z) < 0.06) continue; } boss.trail.push({ x: p.x, y: p.y, z: p.z }); }
    pathFn(s0, p); boss.seat.copy(p); boss.prevSeat.copy(pathFn(s0 - 0.02, new THREE.Vector3()));
    boss.fwd.copy(boss.seat).sub(boss.prevSeat).normalize();
    boss._headOrient(1); boss._layoutBody(1 / 60, true);
  }

  step(dt) {
    const g = this.game, boss = g.boss, O = this.origin, pl = g.player;
    this.t += dt; const t = this.t;
    const cut = g.cam.cut || (g.cam.cut = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, roll: 0 });
    // The footage runs three takes: (0) one low-angle take that follows her up past the sun and back down into the
    // lens, (1) one take at ice level while she smashes through the lake and the hero is thrown, (2) under water.
    const shotOf = (t) => (t < 3.42 ? 0 : t < 6.75 ? 1 : t < 11.2 ? 2 : 3);
    const shot = shotOf(t); const enter = shot !== this.shot; this.shot = shot;
    const L = this.look;
    if (enter) g.log('shot', { shot });
    // frame of the sequence: D = flat direction toward the sun, R = to its right, tanE = the sun's climb
    const sun = g.sun.position.clone().sub(g.sun.target.position).normalize();
    const hl = Math.hypot(sun.x, sun.z) || 1, Dx = sun.x / hl, Dz = sun.z / hl, Rx = -Dz, Rz = Dx, tanE = sun.y / hl;
    const P = (d, r, h, o) => o.set(O.x + Dx * d + Rx * r, h, O.z + Dz * d + Rz * r);
    switch (shot) {
      case 0: { // head past the lens, the spiral up across the sun, the turn, the dive straight back at the viewer
        if (enter) {
          const K = [[-0.7, -3, 15, 5.5], [0.0, 5, 4.5, 4.4], [0.28, 6.5, -5, 6.5], [0.7, 14, -10, 17], [1.15, 27, 4, 27 * tanE + 5], [1.55, 38, 8, 38 * tanE + 4],
            [1.8, 40, -4, 40 * tanE + 5], [2.05, 31, -6, 31 * tanE - 1], [2.3, 17, -3, 17 * tanE - 1], [2.55, 7.5, -0.8, 7.2], [2.85, 3.4, 0.6, 3.6], [3.2, 1.6, 1.4, 2.7], [3.5, -5, 2.4, 2.4], [4.2, -30, 6, 4]];
          this.pathA = catmull(K, P);
          this._prime(this.pathA, 0.0); this.drive = this._fly(this.pathA, 0, { jaw: 1, headPitch: 4 }); this.s = 0; this._sceneSky();
          this.lookS = boss.seat.clone();
        }
        this.s += dt; this.drive(this.s);
        boss.tracks.jaw = this.s < 0.5 ? 1 : this.s < 2.3 ? 0.25 : 1;
        const head = boss.seat, mid = boss._nodePos(0.16, _w);
        const tgt = _v.copy(head).lerp(mid, this.s < 0.6 || this.s > 2.6 ? 0.1 : 0.45);
        this.lookS.lerp(tgt, 1 - Math.exp(-(this.s < 0.5 || this.s > 2.6 ? 14 : 7) * dt));
        P(-2.2, -1.2, 1.5, cut.pos);
        const dist = cut.pos.distanceTo(head);
        cut.look.copy(this.lookS); cut.fov = clamp(57 - dist * 0.13, 45, 57); cut.roll = 0.08 * Math.sin(this.s * 1.3);
        // how close she is to the sun's line decides the glare
        const toH = _w.copy(head).sub(cut.pos).normalize();
        this.flare = damp(this.flare, smoothstep(0.80, 0.985, toH.dot(sun)), 5, dt);
        if (this.rnd() < 0.35) { const a = boss._nodePos(this.rnd() * 0.7, new THREE.Vector3()); g.fx.bolt(a, a.clone().add(V(g.fx.rs(3), g.fx.rs(3), g.fx.rs(3))), 0.14, 0.07, 1, 2.6); }
        if (this.s > 3.0) g.cam.addShake(0.12);
        L.sat = 0.86; L.exp = lerp(1.06, 0.94, this.flare); L.vig = 0.16 + 0.12 * this.flare; L.con = 1.0; break;
      }
      case 1: { // ice level: she comes down through the lake, bursts back out beside it, and the ice goes from under the hero
        const hm = pl.heroModel;
        if (enter) {
          this.flare = 0;
          const K = [[2.4, 30, 20, 60], [3.0, 17, 13, 28], [3.45, 12.5, 8, 12], [3.72, 10.5, 5.2, 1.4], [4.05, 9.5, 2.2, -5.5], [4.4, 9, -0.8, -4.5], [4.78, 8.6, -3, 3.6], [5.3, 8.2, -7, 3.0], [5.8, 8.5, -11, -3.5], [6.9, 11, -17, -15]];
          this.pathB = catmull(K, P);
          this._prime(this.pathB, 3.42); this.drive = this._fly(this.pathB, 0, { jaw: 0.3 }); this.s = 3.42; this.broke = 0; this.heroT = -1;
          this.hitB = P(10.2, 3.5, 0, new THREE.Vector3());
        }
        this.s += dt; this.drive(this.s);
        boss.tracks.jaw = this.s > 4.5 && this.s < 5.6 ? 1 : 0.3;
        if (this.broke < 1 && boss.seat.y < 2.2) { this.broke = 1; this._breakIce(this.hitB, 1.35); }
        if (this.broke >= 1) { this._spray(this.hitB, this.s < 4.3 ? 9 : 3); if (boss.seat.y > -1.5 && boss.seat.y < 5) this._spray(_v.set(boss.seat.x, 0, boss.seat.z), 8); }
        if (this.broke < 2 && this.s > 5.38) { // the sheet under the hero gives way
          this.broke = 2; this.breakH = P(10.5, 1.5, 0, new THREE.Vector3()); this._breakIce(this.breakH, 2.0); g.cam.addShake(1);      // the wall of spray stands behind him
          hm.setVisible(true); this.heroT = 0; this.heroPos = P(3.0, 1.8, 0.4, new THREE.Vector3());
        }
        if (this.broke >= 2) {
          this.heroT += dt; const k = this.heroT;
          P(3.0 + k * 0.5, 1.8 - k * 1.4, 0.4 + k * 7.4 - k * k * 6.0, this.heroPos);        // flung up against the spray, then down toward the gap
          hm.root.position.copy(this.heroPos); hm.setHeading(2.2 + k * 2.6); hm.play('fall', { fade: 0.05, loop: false, at: this.heroT <= dt ? 1.15 : null, timeScale: 0.6 }); hm.armIK = 0; hm.roll = k * 1.7; hm.lean = -0.6 + k * 1.2; hm.update(dt);
          this._spray(this.breakH, 44, 1.8); if (this.rnd() < 0.4) g.fx.mist(this.breakH, 2, 6, 4.0, 0.3, 1.2);
        }
        P(-3.2, -1.6, 0.5, cut.pos); P(8.5, 0.4, 3.4, cut.look); cut.fov = 50; cut.roll = 0.03;
        L.exp = this.broke >= 2 ? 1.14 : 1.02; L.sat = 0.62; L.vig = 0.26; L.con = 1.0; break;
      }
      case 2: { // under the ice: dim teal water, bubbles, sinking shapes
        const hm = pl.heroModel;
        const C = V(O.x, -40, O.z);
        const path = (s, o) => { const a = s * 0.5; return o.set(C.x + 9 + Math.cos(a) * 7, C.y + 9 - s * 2.1, C.z - 14 + Math.sin(a) * 5); };
        if (enter) { this._sceneUnder(C); this._prime(path, 2.0); this.drive = this._fly(path, 0, {}); this.s = 2.0; this.uT = 0; hm.setVisible(true); }
        this.uT += dt; this.s += dt * 0.45; this.drive(this.s);
        const k = this.uT;
        hm.root.position.set(C.x - 3 + Math.sin(k * 0.6) * 0.6, C.y + 5.5 - k * 1.5, C.z - 6); hm.setHeading(1.2 + k * 0.35); hm.play('fall', { fade: 0.3, loop: false, timeScale: 0.12 }); hm.armIK = 0; hm.roll = 0.9 + k * 0.22; hm.lean = 0.5; hm.update(dt);
        for (let i = 0; i < 9; i++) g.fx.add.emit(C.x + g.fx.rs(16), C.y - 6 + g.fx.r() * 18, C.z - 6 + g.fx.rs(12), g.fx.rs(0.3), 1.2 + g.fx.r() * 2.2, g.fx.rs(0.3), 1.5 + g.fx.r() * 2, 0.10 + g.fx.r() * 0.25, 0.2, 0.55, 0.85, 0.95, 0.28, 0, 0.2);
        if (k < 1.2) for (let i = 0; i < 10; i++) g.fx.add.emit(C.x + g.fx.rs(7), C.y + 8 + g.fx.r() * 10, C.z - 8 + g.fx.rs(6), g.fx.rs(1.5), -2 - g.fx.r() * 4, g.fx.rs(1.5), 1.0 + g.fx.r(), 0.5, 0.2, 0.7, 0.92, 1.0, 0.3, -1.5, 0.8);
        cut.pos.set(C.x - 1 + Math.sin(k * 0.3) * 1.0, C.y + 2.5 - k * 0.5, C.z + 3.5); cut.look.set(C.x + 0.5, C.y + 4.2 - k * 1.1, C.z - 8); cut.fov = 50; cut.roll = Math.sin(k * 0.4) * 0.06;
        const dim = smoothstep(0.1, 1.1, k) * (1 - smoothstep(2.3, 4.2, k));
        this.underBg.material.uniforms.uDim.value = 0.08 + 0.92 * dim;
        L.under = 1; L.exp = 0.08 + 0.70 * dim; L.sat = 0.85; L.vig = 0.6; L.tint = [0.50, 0.82, 1.0];
        this.fade = smoothstep(3.7, 4.5, k);
        break;
      }
      default: this.fade = 1; break;
    }
  }

  _sceneSky() { const g = this.game; g.snow.material.uniforms.uAmount.value = 0.25; }
  _sceneUnder(C) {
    const g = this.game; g.ice.visible = false; g.terrain.visible = false; g.sky.visible = false; g.snow.visible = false; g.fx.shardMesh.visible = false;
    this.under.visible = true; this.under.position.set(C.x, C.y, C.z);
    g.scene.fog.color.set(0x06202c); g.scene.fog.density = 0.028; g.hemi.intensity = 0.35; g.sun.intensity = 0.5; g.scene.environmentIntensity = 0.15;
    g.fx.alpha.n = 0; g.fx.add.n = 0;
  }
  _breakIce(p, amount) {
    const g = this.game; const u = g.ice.material.userData.uniforms.uBreak.value;
    u.set(p.x, p.z, 9 * amount, 1);
    g.fx.impact(p.clone(), 2.2 * Math.min(1.5, amount)); g.fx.spawnShards(p, 14, 7 * amount, 13, 1.25);
    g.cam.addShake(0.9);
  }
  _spray(p, n, sc = 1) {
    const fx = this.game.fx;
    for (let i = 0; i < n; i++) { const a = fx.r() * 6.283, sp = 3 + fx.r() * 10 * sc; fx.alpha.emit(p.x + fx.rs(2.5), 0.3, p.z + fx.rs(2.5), Math.cos(a) * sp, 6 + fx.r() * 18 * sc, Math.sin(a) * sp, 0.8 + fx.r() * 1.0, 0.9, 3.4 * sc, 0.95, 0.97, 1.0, 0.55, 12, 0.5); }
  }

  // post look (called every rendered frame)
  applyLook(u, dt) {
    const g = this.game, L = this.look;
    let sat = 0.80, con = 1.09, exp = 0.82, vig = 0.2, under = 0, tint = [1.025, 1.0, 0.965], fade = 0;      // fitted against the recording (grade_match): less saturated, shadows toward yellow
    if (g.state === 'victory') { const a = smoothstep(0, 0.5, this.vt), b2 = smoothstep(1.3, 2.4, this.vt); sat = lerp(sat, lerp(1.05, 0.45, b2), a); con = lerp(con, 1.15, a); exp = lerp(exp, lerp(0.8, 0.62, b2), a); vig = lerp(vig, lerp(1.0, 0.72, b2), a); }
    else if (g.state === 'fight') { exp *= 1 - 0.15 * (g.stormDim || 0); }       // the storm overhead takes the glare off the snow
    else if (g.state === 'cinematic') { sat = L.sat; con = L.con; exp = L.exp; vig = L.vig; under = L.under; tint = L.tint; fade = this.fade; }
    u.uSaturation.value = sat; u.uContrast.value = con; u.uExposure.value = exp; u.uVignette.value = vig; u.uUnder.value = under;
    u.uTint.value.set(tint[0], tint[1], tint[2]); u.uFade.value.set(0, 0, 0, fade);
    g.post.bloom.strength = g.state === 'cinematic' ? 0.22 + this.flare * 0.9 : 0.22;
    g.post.bloom.threshold = g.state === 'cinematic' && this.flare > 0.05 ? 1.0 : 1.6;
  }
}
