import { standingRearSpine, rememberStandingRearFinal } from './standing-rear-spine.js';
import { createOpeningHistory, hasOpeningHistory, OPENING_INITIAL_ARC } from './opening-initial-arc.js';
import { closestLegSurface } from './leg-query.js';
// Kang-Jin Loong simulation: spine (trail-following body), head controller, planted legs, whiskers,
// authored choreography (script.js) with hit volumes resolved against the player's real position.
import * as THREE from 'three';
import { CausalPathPlan, sampleLegacyPath } from './path-plan-v2.js';
import { DR, radiusAt, head3SocketFrame, head3GroundConstraint } from './dragon.js';
import { clamp, lerp, smoothstep, damp, mulberry32 } from './rng.js';
import { SCRIPT, FINALE, LOOP_FROM, LOOP_TO, TRACK_DEFAULTS, GATES } from './script.js';
import { SOURCE_CORE_HASH, SOURCE_CORE_ARC, SOURCE_CORE_FLOOR, sampleSourceCore } from './source-core-rest.js';
import { LEG_LENGTHS, PAW_WRIST_HEIGHT, legBodyFrames, legSocket, solveLegPose } from './leg-pose.js';

const DEG = Math.PI / 180;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _x = new THREE.Vector3();
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const NECK_AXIS = new THREE.Vector3(0, -0.7071, -0.7071);     // neck leaves the skull back and down (head-local, +Z = snout)

export function azDir(azDeg, out = new THREE.Vector3()) { const a = azDeg * DEG; return out.set(Math.sin(a), 0, -Math.cos(a)); }

// Standing height profile (metres) used when the dragon walks on the ice: shoulders and hips carried, belly sagging,
// tail lowering to the surface.
function standHeight(u) {
  if (u < DR.FORE_U) return lerp(3.7, 3.3, u / DR.FORE_U);
  if (u < DR.HIND_U) { const t = (u - DR.FORE_U) / (DR.HIND_U - DR.FORE_U); return 3.3 - 0.8 * Math.sin(t * Math.PI) + 0.1 * t; }
  const t = (u - DR.HIND_U) / (1 - DR.HIND_U);
  return lerp(3.4, 0.35, smoothstep(0.0, 0.55, t));
}

export class Boss {
  constructor(game) {
    this.game = game;
    this.maxHp = 6652; this.hp = this.maxHp; this.hpLag = this.maxHp;      // hpLag: the red "recent damage" segment
    this.lagTimer = 0;
    this.alive = true; this.dying = false; this.deadTime = -1;
    this.brink = false;                       // on the brink: only a finishing blow can end the fight
    this.immobilized = 0;                     // seconds left frozen by Immobilize
    this.rng = mulberry32(98761);
    const N = DR.N;
    this.state = {
      pos: new Float32Array(N * 3), roll: new Float32Array(N),
      head: { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), nod: 0, jaw: 0 },
      legs: [0, 1, 2, 3].map(() => ({ foot: new THREE.Vector3(), planted: 0, grip: 0.3, stepT: 1, from: new THREE.Vector3(), to: new THREE.Vector3() })),
      whisk: [0, 1].map(() => ({ n: 16, p: new Float32Array(16 * 3), o: new Float32Array(16 * 3) })),
      vel: new THREE.Vector3(),
    };
    this.seat = new THREE.Vector3(0, 40, -300);
    this.fwd = new THREE.Vector3(0, 0, 1);
    this.prevSeat = this.seat.clone();
    this.trail = [];              // newest first: {x,y,z}
    this.trailLen = 0;
    this.clock = 0;               // fight clock (s) that the script is authored against
    this.scriptTime = 0;          // position in the script (differs from clock while looping / immobilized)
    this.keys = [];               // resolved head-path keys {t, p:Vector3}
    this.keyCursor = 0;
    this.script = SCRIPT;
    this.loopOffset = 0;
    this.tracks = Object.assign({}, TRACK_DEFAULTS);
    this.events = [];
    this.eventCursor = 0;
    this.hitVolumes = [];         // active this step: {type, a:Vector3, b:Vector3, r, dmg, knock, id}
    this.focus = new THREE.Vector3();
    this.finale = null;
    this.hitFlash = 0;
    this.flags = {}; this.gateCursor = 0;
    this.seatOffset = new THREE.Vector3(); this.seatOffsetTarget = new THREE.Vector3();
    this.activeTracks = this._filterTracks(this.script.tracks);
    // The checkpoint must use the same authored pose and camera hints as its first simulation step.
    // Leaving defaults here makes the held opening frame reframe as soon as input starts.
    this._updateTracks(0);
    this._initBody();
    this._updateFocus();
  }

  _initBody() {
    // resolve the first keys and lay the body out straight behind the head along the incoming direction
    this._resolveUpTo(0, true);
    const p0 = this._pathPos(0, new THREE.Vector3());
    const p1 = this._pathPos(0.5, new THREE.Vector3());
    const dir = p1.clone().sub(p0); if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0); dir.normalize();
    this.seat.copy(p0); this.prevSeat.copy(p0); this.fwd.copy(dir);
    this.trail.length = 0;
    this.trail.push(...createOpeningHistory(p0, dir, DR.L));
    this.state.head.pos.copy(this.seat);
    this._headOrient(1);
    for (let i = 0; i < 4; i++) this.state.legs[i].foot.copy(this.seat);
    this.openingInitialPose={...OPENING_INITIAL_ARC,staticAuthoredInitialCondition:true,clockAdvanced:false};
    this._layoutBody(1 / 60, true);
    this._rememberPhysicalSpine();
    for(const point of this.trail)point.openingInitialHistory=true;
    for (const w of this.state.whisk) for (let i = 0; i < w.n; i++) { w.p[i * 3] = this.seat.x; w.p[i * 3 + 1] = this.seat.y; w.p[i * 3 + 2] = this.seat.z - i * 0.3; w.o.set(w.p); }
  }

  // ---- head path ------------------------------------------------------------------------------------
  // Script keys are resolved to world positions a little ahead of time from the player's position at that moment
  // (the anchor snapshot), so attacks aim where the player was during the wind-up and can be avoided.
  _resolveKey(k, ref) {
    const pl = this.game.player.pos;
    const base = new THREE.Vector3();
    if (k.anchor === 'A') base.set(0, 0, 0);
    else if (k.anchor === 'K' && ref) base.copy(ref);                 // relative to the previous resolved key (ground projected)
    else { base.set(pl.x, 0, pl.z); if (k.pred) { const v = this.game.player.vel; const lead = Math.min(k.lead ?? 1.2, 2.5); base.x += v.x * lead * k.pred; base.z += v.z * lead * k.pred; } }
    let az = k.az || 0;
    if (k.rel === 'cam' && this.game.cam) { const f = this.game.cam.forward(_w); az += Math.atan2(f.x, -f.z) / DEG; }   // measured from where the player is looking
    const d = azDir(az, _v).multiplyScalar(k.d || 0);
    const p = new THREE.Vector3(base.x + d.x, (k.h !== undefined ? k.h : 10), base.z + d.z);
    if (k.anchor === 'K' && ref) { /* height stays absolute */ }
    return p;
  }
  _resolveUpTo(time, init = false) {
    const S = this.script;
    if (this.pathPlanKeys && this.pathPlanKeys !== this.keys) {
      this.pathPlan = null; this.pathPlanKeys = null; this.pathPlanReleaseAt = null;
    }
    // An unmarked next action receives one continuous handoff. Return to the
    // legacy recipe only where both paths actually agree in position/velocity.
    if (this.pathPlan && this.pathPlanReleaseAt !== null && time >= this.pathPlanReleaseAt) {
      const held = this.pathPlan.sample(time), legacy = sampleLegacyPath(this.keys, time);
      if (Math.hypot(...held.p.map((v,i)=>v-legacy.p[i])) < 1e-8 && Math.hypot(...held.v.map((v,i)=>v-legacy.v[i])) < 1e-8) {
        this.pathPlan = null; this.pathPlanKeys = null; this.pathPlanReleaseAt = null;
      }
    }
    const previousLastKey = this.keys[this.keys.length - 1];
    const previousSample = this.pathPlan ? this.pathPlan.sample(time) : sampleLegacyPath(this.keys, time);
    let appendedContinuity = null;
    while (this.keyCursor < S.keys.length && (init ? this.keys.length < 4 : S.keys[this.keyCursor].t + this.loopOffset - (S.keys[this.keyCursor].lead ?? 1.2) <= time)) {
      const k = S.keys[this.keyCursor];
      this.keyCursor++;
      if (!this._ok(k)) continue;
      const prev = this.keys.length ? this.keys[this.keys.length - 1].p : null;
      const tk = k.t + this.loopOffset;
      if (this.keys.length && tk <= this.keys[this.keys.length - 1].t) continue;
      this.keys.push({ t: tk, p: this._resolveKey(k, prev) });
      appendedContinuity = k.continuity === 'c1';
    }
    // looping: when the script runs out, replay the loop slice with fresh anchors
    if (this.keyCursor >= S.keys.length && !this.finale && S === SCRIPT) {
      const span = LOOP_TO - LOOP_FROM;
      this.loopOffset += span;
      this.keyCursor = S.keys.findIndex((k) => k.t >= LOOP_FROM);
      this.eventLoopPending = true;
    }
    if (this.keys.length > 40) this.keys.splice(0, this.keys.length - 40);
    if (appendedContinuity !== null && (appendedContinuity || this.pathPlan)) {
      if (!this.pathPlan) {
        this.pathPlan = new CausalPathPlan(this.keys, { time, p: previousSample.p, v: previousSample.v });
        this.pathPlanKeys = this.keys;
      }
      this.pathPlan.retarget(time, this.keys, previousLastKey?.t ?? null);
      if (appendedContinuity) this.pathPlanReleaseAt = null;
      else if (this.pathPlanReleaseAt === null) this.pathPlanReleaseAt = this.keys.find(k=>k.t>time)?.t ?? time;
    }
  }
  _pathPos(time, out) {
    if (this.pathPlan) return out.fromArray(this.pathPlan.sample(time).p);
    const K = this.keys; const n = K.length;
    if (n === 0) return out.copy(this.seat);
    if (time <= K[0].t) return out.copy(K[0].p);
    if (time >= K[n - 1].t) return out.copy(K[n - 1].p);
    let i = 0; while (i < n - 2 && K[i + 1].t <= time) i++;
    const a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], d = K[Math.min(n - 1, i + 2)];
    const t = (time - b.t) / Math.max(1e-4, c.t - b.t);
    // Catmull-Rom with non-uniform time (finite-difference tangents)
    const t2 = t * t, t3 = t2 * t;
    for (let ax = 0; ax < 3; ax++) {
      const pa = a.p.getComponent(ax), pb = b.p.getComponent(ax), pc = c.p.getComponent(ax), pd = d.p.getComponent(ax);
      const dt = c.t - b.t;
      const m1 = (pc - pa) / Math.max(1e-4, c.t - a.t) * dt, m2 = (pd - pb) / Math.max(1e-4, d.t - b.t) * dt;
      out.setComponent(ax, (2 * t3 - 3 * t2 + 1) * pb + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * pc + (t3 - t2) * m2);
    }
    return out;
  }

  _ok(o) { return !o || ((!o.flag || this.flags[o.flag] === true) && (!o.notFlag || this.flags[o.notFlag] === false)); }
  _filterTracks(T) {
    const out = {};
    for (const name in T) out[name] = T[name].filter((e) => typeof e[2] !== 'object' || e[2] === null || this._ok(e[2]));
    return out;
  }
  _gates(time) {
    while (this.script === SCRIPT && this.gateCursor < GATES.length && GATES[this.gateCursor].at + this.gateOffset() <= time) {
      const g = GATES[this.gateCursor++];
      this.flags[g.name] = !!g.test(this);
      this.activeTracks = this._filterTracks(this.script.tracks);
      this.game.log('gate', { name: g.name, value: this.flags[g.name], hp: this.hp / this.maxHp });
    }
  }
  gateOffset() { return this.loopOffset; }
  _updateTracks(time) {
    const T = this.activeTracks;
    for (const name in T) {
      const arr = T[name]; if (!arr.length) continue;
      const tt = time - this.loopOffset;
      let v;
      if (tt <= arr[0][0]) v = arr[0][1];
      else if (tt >= arr[arr.length - 1][0]) v = arr[arr.length - 1][1];
      else { let i = 0; while (arr[i + 1][0] <= tt) i++; const a = arr[i], b = arr[i + 1]; if (typeof a[1] !== 'number' || typeof b[1] !== 'number' || a[2] === 'step') v = a[1]; else { const t = (tt - a[0]) / (b[0] - a[0]); v = lerp(a[1], b[1], t * t * (3 - 2 * t)); } }
      this.tracks[name] = v;
    }
  }

  // ---- per step -------------------------------------------------------------------------------------
  step(dt) {
    const g = this.game;
    this.hitVolumes.length = 0;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4);
    // red lag segment on the health bar drains after a short hold
    if (this.hpLag > this.hp) { this.lagTimer -= dt; if (this.lagTimer <= 0) this.hpLag = Math.max(this.hp, this.hpLag - this.maxHp * 0.35 * dt); } else this.hpLag = this.hp;
    if (this.immobilized > 0) {
      this.immobilized -= dt;
      this.state.vel.set(0, 0, 0);
      this.frozen = true; this._layoutBody(dt, false); this.frozen = false;          // body held exactly as it was, legs/whiskers settle
      this._updateFocus();
      return;
    }
    this.clock += dt;
    const time = this.clock;
    this._gates(time);
    this._resolveUpTo(time);
    this._updateTracks(time);
    this._pathPos(time, _v);
    // undulation of the flight path (travelling wave) and immobile idle sway
    const und = this.tracks.undulate;
    if (und > 0.001) {
      const sp = this.state.vel.length();
      const ph = time * 2.1;
      _w.copy(this.fwd).cross(UP).normalize();
      _v.addScaledVector(_w, Math.sin(ph) * und * 1.3).addScaledVector(UP, Math.sin(ph * 0.83 + 1.3) * und * 0.9);
    }
    // settle offset: while she is grounded her whole body may have shuffled toward the hero (see settleNear)
    if ((this.tracks.pose || 0) < 0.5) this.seatOffsetTarget.multiplyScalar(Math.exp(-1.2 * dt));
    this.seatOffset.lerp(this.seatOffsetTarget, 1 - Math.exp(-3.5 * dt));
    _v.add(this.seatOffset);
    const minY = this.tracks.lie > 0.5 ? 0.75 : 0.9;
    if (_v.y < minY) _v.y = minY;
    this._limitPinnedHead(_v, dt);
    this.prevSeat.copy(this.seat);
    this.seat.copy(_v);
    this.state.vel.copy(this.seat).sub(this.prevSeat).multiplyScalar(1 / dt);
    // trail
    const last = this.trail[0];
    const dx = this.seat.x - last.x, dy = this.seat.y - last.y, dz = this.seat.z - last.z;
    const dd = Math.hypot(dx, dy, dz);
    if (dd > 0.08) {
      const n = Math.min(40, Math.floor(dd / 0.08));
      for (let i = n; i >= 1; i--) { const f = 1 - (i - 1) / n; this.trail.unshift({ x: last.x + dx * f, y: last.y + dy * f, z: last.z + dz * f }); }
      const maxPts = Math.ceil((DR.L + 14) / 0.08);
      if (this.trail.length > maxPts) this.trail.length = maxPts;
    }
    this._headOrient(dt);
    this._layoutBody(dt, false);
    this._updateFocus();
    this._runEvents(time);
    this._contactVolumes();
  }

  _headOrient(dt) {
    const g = this.game, st = this.state;
    // desired forward: along the motion, or at the player while attacking / roaring
    const look = this.tracks.look;      // 'vel' | 'player' | number (azimuth deg)
    const sp = this.state.vel.length();
    const want = _w;
    if (look === 'player' && g.player) { want.copy(g.player.pos).setY(1.2).sub(this.seat); }
    else if (look === 'camera' && g.cam) { want.copy(g.cam.pos).sub(this.seat); const hl = Math.hypot(want.x, want.z) || 1; want.y = hl * Math.tan((this.tracks.lookPitch || 0) * DEG); }   // roars past the hero, out toward the viewer
    else if (typeof look === 'number') { azDir(look, want); want.y = Math.tan((this.tracks.lookPitch || 0) * DEG); }
    else if (sp > 0.8) want.copy(this.state.vel);
    else want.copy(this.fwd);
    if (want.lengthSq() < 1e-6) want.copy(this.fwd);
    const flatLook = clamp(this.tracks.flatLook || 0, 0, 1);
    if (look === 'vel' && flatLook > 0) want.y *= 1 - flatLook;
    const sweep = clamp(this.tracks.lowSweep || 0, 0, 1);
    if (sweep > 0 && look === 'vel') {
      const pl = g.player.pos, tx = pl.x - this.seat.x, tz = pl.z - this.seat.z, tl = Math.hypot(tx, tz) || 1;
      const tangent = _u.set(-tz / tl, 0, tx / tl);
      want.normalize().lerp(tangent, sweep).normalize();
    }
    if (this.tracks.headYaw) { const a = (this.tracks.headYaw || 0) * DEG, x = want.x, z = want.z; want.x = x * Math.cos(a) - z * Math.sin(a); want.z = x * Math.sin(a) + z * Math.cos(a); }
    want.normalize();
    const pitchBias = (this.tracks.headPitch || 0) * DEG;
    if (pitchBias) { const hl = Math.hypot(want.x, want.z) || 1e-4; const pit = Math.atan2(want.y, hl) + pitchBias; want.set(want.x / hl * Math.cos(pit), Math.sin(pit), want.z / hl * Math.cos(pit)); }
    const k = 1 - Math.exp(-(this.tracks.turn || 5) * dt);
    this.fwd.lerp(want, k).normalize();
    // orientation: +Z = snout, +Y = up (with optional roll when lying on the side)
    const z = this.fwd;
    const upRef = _u.copy(UP); if (Math.abs(z.y) > 0.97) upRef.set(0, 0, z.y > 0 ? 1 : -1);
    const xAxis = _x.crossVectors(upRef, z).normalize();
    const yAxis = _v.crossVectors(z, xAxis).normalize();
    const hr = (this.tracks.headRoll || 0) * DEG;
    if (hr) { const c = Math.cos(hr), s = Math.sin(hr); const nx = xAxis.clone().multiplyScalar(c).addScaledVector(yAxis, s); const ny = yAxis.clone().multiplyScalar(c).addScaledVector(xAxis, -s); xAxis.copy(nx); yAxis.copy(ny); }
    _m.makeBasis(xAxis, yAxis, z);
    st.head.quat.setFromRotationMatrix(_m);
    st.head.pos.copy(this.seat);
    st.head.jaw = this.tracks.jaw || 0;
    st.head.nod = 0;
  }

  // Lay the spine nodes along the trail at fixed arc spacing, then apply the grounded profiles and the neck curve.
  _layoutBody(dt, snap) {
    const N = DR.N, ds = DR.DS, P = this.state.pos, tr = this.trail;
    const ground = clamp(this.tracks.ground, 0, 1), lie = clamp(this.tracks.lie, 0, 1);
    let ti = 0, acc = 0, need = 0;
    let px = this.seat.x, py = this.seat.y, pz = this.seat.z;
    let cx = px, cy = py, cz = pz;
    for (let i = 0; i < N; i++) {
      need = i * ds;
      while (ti < tr.length - 1) {
        const a = tr[ti], b = tr[ti + 1];
        const seg = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        if (acc + seg >= need) { const f = seg > 1e-6 ? (need - acc) / seg : 0; cx = a.x + (b.x - a.x) * f; cy = a.y + (b.y - a.y) * f; cz = a.z + (b.z - a.z) * f; break; }
        acc += seg; ti++;
        cx = b.x; cy = b.y; cz = b.z;
      }
      const u = i / (N - 1), r = radiusAt(u);
      let y = cy;
      if (ground > 0) y = lerp(y, standHeight(u) + Math.sin(this.clock * 1.4 + u * 9) * 0.06, ground * smoothstep(0.0, 0.10, u) * (1 - lie));
      if (lie > 0) y = lerp(y, r * 0.92, lie * smoothstep(0.0, 0.07, u));
      if (y < r * 0.9) y = r * 0.9;
      P[i * 3] = cx; P[i * 3 + 1] = y; P[i * 3 + 2] = cz;
      this.state.roll[i] = lie * (0.9 * Math.sin(u * 7.0 + 0.6) + 0.5) * smoothstep(0.02, 0.12, u) * (this.tracks.lieRoll ?? 1);
    }
    // Pose mode (grounded): the body is laid out behind the head as a serpentine curve instead of following the trail,
    // so she stands, crouches and lies in compact S-curves the way the footage shows.
    const poseW = clamp(this.tracks.pose || 0, 0, 1);
    if (poseW > 0.001) {
      const hy = Math.atan2(this.fwd.x, -this.fwd.z), lowSweep = clamp(this.tracks.lowSweep || 0, 0, 1);
      const wantBack = hy + Math.PI + lerp(this.tracks.bodyYawOff || 0, 0, lowSweep) * DEG;
      if (this.bodyYaw === undefined || this.poseWPrev < 0.001) { // start from the direction the body already has
        const dxb = P[24] - P[0], dzb = P[26] - P[2]; this.bodyYaw = (dxb * dxb + dzb * dzb > 0.01) ? Math.atan2(dxb, -dzb) : wantBack;
        this.posePhase = 0;
      }
      if (!this.frozen) { // (Immobilize holds the whole body, not just the head)
        this.bodyYaw += ((((wantBack - this.bodyYaw) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI) * (1 - Math.exp(-(this.tracks.bodyTurn ?? 1.6) * dt));
        this.posePhase += dt * 0.25; }
      const A = lerp(this.tracks.poseA ?? 55, 24, lowSweep) * DEG, lam = lerp(this.tracks.poseLam ?? 20, 34, lowSweep), ph = (this.tracks.posePh ?? 0) + Math.sin(this.posePhase) * 0.12, drift = (this.tracks.poseDrift ?? 0) * DEG;
      let x = this.seat.x, z = this.seat.z, yPrev = this.seat.y;
      const neckU = lerp(0.09, 0.15, smoothstep(5.0, 8.0, this.seat.y));     // a head carried high rises from the shoulders
      for (let i = 0; i < N; i++) {
        const sArc = i * ds, u = i / (N - 1);
        const r = radiusAt(u);
        let y = lerp(standHeight(u) + Math.sin(this.clock * 1.4 + u * 9) * 0.06, r * 0.92, lie);
        y = lerp(y, this.seat.y, 1 - smoothstep(0, neckU, u));
        if (y < r * 0.9) y = r * 0.9;
        if (i > 0) {
          const sm = sArc - ds * 0.5;
          const th = this.bodyYaw + A * Math.sin(Math.PI * 2 * sm / lam + ph) * smoothstep(1.0, 6.0, sm) + drift * sm;
          const dy = y - yPrev, hs = Math.sqrt(Math.max(ds * ds - dy * dy, ds * ds * 0.06));   // keep the spine's length when it climbs
          x += Math.sin(th) * hs; z += -Math.cos(th) * hs;
        }
        yPrev = y;
        P[i * 3] = lerp(P[i * 3], x, poseW); P[i * 3 + 1] = lerp(P[i * 3 + 1], y, poseW); P[i * 3 + 2] = lerp(P[i * 3 + 2], z, poseW);
      }
      if (poseW > 0.98) { // keep the trail identical to the posed body so flight resumes from this shape
        const tr2 = this.trail; tr2.length = 0;
        for (let i = 0; i < N; i++) tr2.push({ x: P[i * 3], y: P[i * 3 + 1], z: P[i * 3 + 2] });
        const lx = P[(N - 1) * 3] - P[(N - 2) * 3], ly = P[(N - 1) * 3 + 1] - P[(N - 2) * 3 + 1], lz = P[(N - 1) * 3 + 2] - P[(N - 2) * 3 + 2];
        for (let k = 1; k < 30; k++) tr2.push({ x: P[(N - 1) * 3] + lx * k, y: P[(N - 1) * 3 + 1] + ly * k, z: P[(N - 1) * 3 + 2] + lz * k });
        tr2[0] = { x: this.seat.x, y: this.seat.y, z: this.seat.z };
      }
    }
    this.poseWPrev = poseW;
    // Hang mode (airborne, upright): the body hangs below the head in a tight vertical meander that faces the hero,
    // the tail trailing onto the ice - the reared "S" and the coiled ball she holds between attacks.
    const hangW = clamp(this.tracks.hang || 0, 0, 1);
    if (hangW > 0.001) {
      const pl = this.game.player.pos;
      let tx = pl.x - this.seat.x, tz = pl.z - this.seat.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      if (!this.hangAx || !(this.hangWPrev > 0.001)) this.hangAx = new THREE.Vector3(-tz, 0, tx);
      else if (!this.frozen) this.hangAx.lerp(_x.set(-tz, 0, tx), 1 - Math.exp(-1.2 * dt)).normalize();
      const ax = this.hangAx;
      const A = (this.tracks.hangA ?? 105) * DEG, lam = this.tracks.hangLam ?? 21, ph = (this.tracks.hangPh ?? 0.4) + Math.sin(this.clock * 0.8) * 0.22;
      let x = this.seat.x, y = this.seat.y, z = this.seat.z;
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1), r = radiusAt(u);
        if (i > 0) {
          const sm = (i - 0.5) * ds;
          const th = A * Math.sin(Math.PI * 2 * sm / lam + ph) * smoothstep(0.5, 5.0, sm);
          const c = Math.cos(th), sn = Math.sin(th);
          x += (ax.x * sn - tx * 0.16) * ds; z += (ax.z * sn - tz * 0.16) * ds; y -= c * ds * 0.985;
          const fl = r * 0.9; if (y < fl) { const lost = fl - y; y = fl; x -= tx * lost; z -= tz * lost; }   // what reaches the ice lies away from him
        }
        P[i * 3] = lerp(P[i * 3], x, hangW); P[i * 3 + 1] = lerp(P[i * 3 + 1], y, hangW); P[i * 3 + 2] = lerp(P[i * 3 + 2], z, hangW);
      }
      if (hangW > 0.98) { // flight resumes from this shape
        const tr2 = this.trail; tr2.length = 0;
        for (let i = 0; i < N; i++) tr2.push({ x: P[i * 3], y: P[i * 3 + 1], z: P[i * 3 + 2] });
        const lx = P[(N - 1) * 3] - P[(N - 2) * 3], ly = P[(N - 1) * 3 + 1] - P[(N - 2) * 3 + 1], lz = P[(N - 1) * 3 + 2] - P[(N - 2) * 3 + 2];
        for (let k = 1; k < 30; k++) tr2.push({ x: P[(N - 1) * 3] + lx * k, y: P[(N - 1) * 3 + 1] + ly * k, z: P[(N - 1) * 3 + 2] + lz * k });
        tr2[0] = { x: this.seat.x, y: this.seat.y, z: this.seat.z };
      }
    }
    this.hangWPrev = hangW;
    // Tail pinned in the ice (after a tail slam): the last metres lie where they struck, the rest of the chain hangs
    // between that anchor and the head.
    const pin = clamp(this.tracks.tailPin || 0, 0, 1);
    const physicalPin = pin > .001 && this.pinPoint && this.pinShape;
    if (physicalPin) P.set(this.pinShape.nodes);
    const rise = clamp(this.tracks.rise || 0, 0, 1), rear = clamp(this.tracks.rear || 0, 0, 1);
    // One static opaque-core rest shape owns the physical nodes, hurtboxes and limbs.
    // It is selected by ordinary pose state, never source clock or controller trace.
    this.sourceRestPose = null;
    if (lie > .001 && pin <= .01 && rise <= .001 && rear <= .001 && hangW <= .001) this._sourceCoreRest(lie);
    // Repair the local neck before its grounded directions morph into the reared pose.
    // Interpolate directions and edge lengths; blending point positions can collapse
    // two opposed arcs into a cusp midway through the rise.
    this.neckBridge = null;
    if (!physicalPin) this._boundedNeck();
    if (rear > .001) standingRearSpine(this, rear, dt);
    else if (rise > .001) this._risingSpine(rise, dt);
    else this.socketConstraints = null;
    if (poseW > .98 || rise > .98 || rear > .98 || physicalPin || this.sourceRestPose?.weight > .98) this._rememberPhysicalSpine();
    if (this.tracks.headSocket) {
      const h = this.state.head, socket = h.socket || (h.socket = {});
      socket.pitch = 0; socket.groundWeight = 0; socket.noseHeight = .25;
      socket.normal ||= new THREE.Vector3(); socket.normal.set(P[3] - P[0], P[4] - P[1], P[5] - P[2]).normalize();
      // React the real head joint before collider/focus evaluation.
      if (physicalPin) this._resolvePinnedHeadJoint(socket.normal);
      else this.pinHeadJoint = null;
      this.headGround = head3GroundConstraint(h, socket.normal, this.headGround || {});
      this.groundNeckBridge = null;
      if (this.headGround.socketNormalCorrectionDegrees > 5.00001) {
        this._rebuildGroundedNeck(this.headGround.requiredSocketNormal);
        socket.normal.set(P[3] - P[0], P[4] - P[1], P[5] - P[2]).normalize();
      }
      this.socketFrame = head3SocketFrame(h, socket, this.socketFrame || {});
    } else { delete this.state.head.socket; this.socketFrame = null; }
    // Preserve the actual fixed-link contract while the newly authored static
    // history remains inside the body. The old Bezier neck resamples total/M
    // and can otherwise shorten this upper bow. This uses the existing bounded
    // socket construction, not a live pose table or a new rate/height limit.
    if(this.openingInitialPose && !physicalPin && this.socketFrame && hasOpeningHistory(this.trail,DR.L)){
      this._socketSpine(this.socketFrame);
      this.state.head.socket.normal.set(P[3]-P[0],P[4]-P[1],P[5]-P[2]).normalize();
      this.socketFrame=head3SocketFrame(this.state.head,this.state.head.socket,this.socketFrame);
      this.openingInitialPose.linkConstructionActive=true;
    }else if(this.openingInitialPose)this.openingInitialPose.linkConstructionActive=false;
    if (physicalPin) this._pinDorsalOrientation(pin, this.state.roll.slice());
    else this.pinTorsion = null;
    if (this.sourceRestPose) this._sourceRestSupport(this.sourceRestPose.weight);
    rememberStandingRearFinal(this);
    this._legs(dt, snap, ground, lie);
    this._whiskers(dt, snap);
  }

  // Source-constrained core, not a rendered offset. The first visible source
  // control lies under the mane, not at the cap: put the static core over its
  // fitted ice plane, and leave the existing bounded anatomical neck solver to
  // connect the unchanged physical head/collar to that core. Distal links use
  // spherical direction blending at their actual DS, so opposed curves do not
  // collapse during the ordinary lie transition.
  _sourceCoreRest(weight) {
    const P = this.state.pos, base = P.slice(), N = DR.N, ds = DR.DS;
    const join = Math.min(N - 2, 26), scale = DR.L / SOURCE_CORE_ARC;
    const yaw = this.bodyYaw ?? (Math.atan2(this.fwd.x, -this.fwd.z) + Math.PI);
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
    const right = new THREE.Vector3(forward.z, 0, -forward.x);
    const target = new Float64Array(P.length), local = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      sampleSourceCore(i / (N - 1), local);
      target[i * 3] = this.seat.x + (right.x * local.x + forward.x * local.z) * scale;
      target[i * 3 + 1] = (local.y - SOURCE_CORE_FLOOR) * scale;
      target[i * 3 + 2] = this.seat.z + (right.z * local.x + forward.z * local.z) * scale;
      this.state.roll[i] *= 1 - weight; // source flank/fin crest stays dorsal; no arbitrary rest corkscrew
    }
    for (let i = 1; i <= join; i++) for (let c = 0; c < 3; c++) P[i * 3 + c] = lerp(base[i * 3 + c], target[i * 3 + c], weight);
    P[0] = this.seat.x; P[1] = this.seat.y; P[2] = this.seat.z;
    const from = new THREE.Vector3(), toward = new THREE.Vector3(), direction = new THREE.Vector3();
    const rotation = new THREE.Quaternion(), part = new THREE.Quaternion(), previous = new THREE.Vector3().fromArray(P, join * 3).sub(new THREE.Vector3().fromArray(P, (join - 1) * 3)).normalize();
    let maxLinkError = 0;
    for (let i = join + 1; i < N; i++) {
      const a = (i - 1) * 3, b = i * 3;
      from.set(base[b] - base[a], base[b + 1] - base[a + 1], base[b + 2] - base[a + 2]).normalize();
      toward.set(target[b] - target[a], target[b + 1] - target[a + 1], target[b + 2] - target[a + 2]).normalize();
      if (from.lengthSq() < .5) from.copy(toward);
      rotation.setFromUnitVectors(from, toward); part.identity().slerp(rotation, weight);
      direction.copy(from).applyQuaternion(part).normalize();
      // Keep the actual swept tube nonsingular through an opposed-arc morph.
      // This is a physical curvature bound, also used by the existing rise pose.
      const angle = previous.angleTo(direction), limit = ds / Math.max(1.25, 1.6 * radiusAt(i / (N - 1)));
      if (angle > limit) {
        rotation.setFromUnitVectors(previous, direction); part.identity().slerp(rotation, limit / angle);
        direction.copy(previous).applyQuaternion(part).normalize();
      }
      P[b] = P[a] + direction.x * ds; P[b + 1] = P[a + 1] + direction.y * ds; P[b + 2] = P[a + 2] + direction.z * ds;
      previous.copy(direction);
      maxLinkError = Math.max(maxLinkError, Math.abs(Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]) - ds));
    }
    this.sourceRestPose = { weight, provisionalJoin: join, positionScale: scale, nominalArcOverRadius: SOURCE_CORE_ARC, maxDistalLinkError: maxLinkError, assetHash: SOURCE_CORE_HASH };
  }

  // "No biological roll" is world-up dorsal on the resting core. A literal
  // zero texture-frame angle still inherits the skull roll and transported
  // frame twist. Store the compensating orientation in physical state.roll,
  // shared by the tube/fin/leg frame; no UV roll or separate mesh transform.
  _sourceRestDorsal(weight, baseRoll) {
    const P = this.state.pos, sub = 2, count = (DR.N - 1) * sub + 1;
    const points = this._sourceFrameSamples ||= new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      const f = k / sub, i = Math.min(DR.N - 2, Math.floor(f)), t = f - i, t2 = t * t, t3 = t2 * t;
      for (let c = 0; c < 3; c++) {
        const a = P[Math.max(0, i - 1) * 3 + c], b = P[i * 3 + c], d = P[(i + 1) * 3 + c], e = P[Math.min(DR.N - 1, i + 2) * 3 + c];
        points[k * 3 + c] = .5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (-a + 3 * b - 3 * d + e) * t3);
      }
    }
    const normal = this.state.head.socket?.normal, frame = this.socketFrame;
    if (!normal || !frame) return;
    const tangent = new THREE.Vector3(), priorT = new THREE.Vector3(), dorsal = new THREE.Vector3(), binormal = new THREE.Vector3(), up = new THREE.Vector3(), rotation = new THREE.Quaternion();
    let priorAngle = 0, maxCoreDorsalError = 0;
    for (let k = 0; k < count; k++) {
      const a = Math.max(0, k - 1) * 3, b = Math.min(count - 1, k + 1) * 3;
      tangent.set(points[a] - points[b], points[a + 1] - points[b + 1], points[a + 2] - points[b + 2]).normalize();
      if (!k) { tangent.copy(normal).negate(); dorsal.copy(frame.dorsal).addScaledVector(tangent, -frame.dorsal.dot(tangent)); }
      else {
        if (priorT.dot(tangent) < -1 + 1e-6) rotation.setFromAxisAngle(dorsal, Math.PI); else rotation.setFromUnitVectors(priorT, tangent);
        dorsal.applyQuaternion(rotation);
      }
      dorsal.addScaledVector(tangent, -dorsal.dot(tangent)).normalize(); priorT.copy(tangent);
      if (k % sub) continue;
      const i = k / sub, fade = smoothstep(1.6, 5, i * DR.DS);
      up.copy(UP).addScaledVector(tangent, -tangent.y);
      if (up.lengthSq() < .01) continue; // the cap/near-vertical neck keeps its anatomical seed
      up.normalize(); binormal.crossVectors(tangent, dorsal).normalize();
      let angle = Math.atan2(up.dot(binormal), up.dot(dorsal));
      while (angle - priorAngle > Math.PI) angle -= Math.PI * 2;
      while (angle - priorAngle < -Math.PI) angle += Math.PI * 2;
      priorAngle = angle; this.state.roll[i] = baseRoll[i] + angle * weight * fade;
      if (fade > .999) maxCoreDorsalError = Math.max(maxCoreDorsalError, Math.abs(angle * (1 - weight)));
    }
    this.sourceRestPose.worldUpDorsal = true; this.sourceRestPose.maxCoreDorsalResidualRadians = maxCoreDorsalError;
  }

  // Unilateral ice contact on the actual physical core. Use the same sampled
  // centreline, transported orientation and egg section as Dragon, then correct
  // bone Y positions; the renderer, limbs and collision queries share the result.
  // The validated head/first3m are retained. This is not a rendered mesh lift.
  _sourceRestSupport(weight) {
    const baseRoll = this.state.roll.slice(), P = this.state.pos;
    let maximumLift = 0, passes = 0;
    for (; passes < 5; passes++) {
      this._sourceRestDorsal(weight, baseRoll);
      const samples = this._sourceFrameSamples, sub = 2, count = samples.length / 3;
      const lift = new Float64Array(DR.N), tangent = new THREE.Vector3(), priorT = new THREE.Vector3(), dorsal = new THREE.Vector3(), binormal = new THREE.Vector3(), rolled = new THREE.Vector3(), rotation = new THREE.Quaternion();
      const frame = this.socketFrame, normal = this.state.head.socket.normal;
      let correction = 0;
      for (let k = 0; k < count; k++) {
        const a = Math.max(0, k - 1) * 3, b = Math.min(count - 1, k + 1) * 3;
        tangent.set(samples[a] - samples[b], samples[a + 1] - samples[b + 1], samples[a + 2] - samples[b + 2]).normalize();
        if (!k) { tangent.copy(normal).negate(); dorsal.copy(frame.dorsal).addScaledVector(tangent, -frame.dorsal.dot(tangent)); }
        else { if (priorT.dot(tangent) < -1 + 1e-6) rotation.setFromAxisAngle(dorsal, Math.PI); else rotation.setFromUnitVectors(priorT, tangent); dorsal.applyQuaternion(rotation); }
        dorsal.addScaledVector(tangent, -dorsal.dot(tangent)).normalize(); priorT.copy(tangent);
        const arc = k * DR.DS / sub;
        if (arc < 3) continue;
        const roll = this.state.roll[Math.min(DR.N - 1, Math.round(k / sub))];
        binormal.crossVectors(tangent, dorsal); rolled.copy(dorsal).multiplyScalar(Math.cos(roll)).addScaledVector(binormal, Math.sin(roll)); binormal.crossVectors(tangent, rolled).normalize();
        const ny = Math.fround(rolled.y), by = Math.fround(binormal.y), r = Math.fround(radiusAt(k / (count - 1)));
        let minimum = Infinity;
        for (const radial of [12, 26]) for (let j = 0; j < radial; j++) {
          const ca = Math.cos(j / radial * Math.PI * 2), sa = Math.sin(j / radial * Math.PI * 2), ca2 = ca * ca;
          const rr = r * (ca > 0 ? 1.1 + .2 * ca2 ** 4 : .8 + .06 * (1 - ca2));
          const rs = r * (.94 + .12 * (ca < .2 ? Math.min(1, (.2 - ca) / .7) : 0));
          minimum = Math.min(minimum, samples[k * 3 + 1] + ny * ca * rr + by * sa * rs);
        }
        const needed = Math.max(0, .025 - minimum);
        const i = Math.floor(k / sub), j = Math.min(DR.N - 1, i + 1);
        lift[i] = Math.max(lift[i], needed); lift[j] = Math.max(lift[j], needed); correction = Math.max(correction, needed);
      }
      if (correction < .00005) break;
      for (let i = Math.ceil(3 / DR.DS); i < DR.N; i++) {
        const amount = Math.max(lift[i], (lift[i - 1] || 0) * .5, (lift[i + 1] || 0) * .5);
        P[i * 3 + 1] += amount; maximumLift = Math.max(maximumLift, amount);
      }
    }
    this._sourceRestDorsal(weight, baseRoll);
    this.sourceRestPose.supportPasses = passes;
    this.sourceRestPose.maximumSinglePhysicalSupportCorrection = maximumLift;
  }

  // A pinned tip limits the real head target before velocity, pose, collision and focus.
  // Only a short distal segment rests on the ice; the remaining chain spans both anchors.
  _limitPinnedHead(wanted, dt) {
    const strength = clamp(this.tracks.tailPin || 0, 0, 1);
    this.pinShape = null;
    if (!(strength > .001 && this.pinPoint)) {
      if (this.pinWasActive) {
        this.pinWasActive = false;
        this.pinReleaseOffset = (this.pinCorrection || new THREE.Vector3()).clone();
        this.pinAttachTip = null; this.pinFullyAttached = false;
      }
      if (this.pinReleaseOffset) {
        this.pinReleaseOffset.multiplyScalar(Math.exp(-3.5 * dt));
        wanted.add(this.pinReleaseOffset);
      }
      this.pinConstraints = null;
      return;
    }
    if (!this.pinWasActive) {
      this.pinWasActive = true; this.pinFullyAttached = false;
      this.pinAttachTip = new THREE.Vector3().fromArray(this.state.pos, (DR.N - 1) * 3);
      this.pinBowSide = null; this.pinLastShape = null; this.pinLastConstraints = null;
    }
    if (strength >= .999) this.pinFullyAttached = true;
    const tip = this.pinPoint.clone(); tip.y += 1.3 * radiusAt(1) + .02;
    if (!this.pinFullyAttached) tip.lerpVectors(this.pinAttachTip, tip, strength);
    const axis = new THREE.Vector3(wanted.x - tip.x, 0, wanted.z - tip.z);
    if (axis.lengthSq() < 1e-8) axis.copy(this.pinDir || new THREE.Vector3(0, 0, 1)); else axis.normalize();
    const groundLinks = Math.round(3 / DR.DS), joinIndex = DR.N - 1 - groundLinks, P = new Float64Array(DR.N * 3);
    tip.toArray(P, (DR.N - 1) * 3);
    for (let i = DR.N - 2; i >= joinIndex; i--) {
      const previous = (i + 1) * 3, arc = (DR.N - 1 - i) * DR.DS;
      // During attachment the short tail descends with its tip. After contact,
      // the conservative egg-section bound gives the physical centre's support.
      const floor = 1.3 * radiusAt(i / (DR.N - 1)) + .02;
      const y = Math.max(floor, tip.y), dy = y - P[previous + 1];
      const horizontal = Math.sqrt(Math.max(1e-8, DR.DS * DR.DS - dy * dy));
      P[i * 3] = P[previous] + axis.x * horizontal;
      P[i * 3 + 1] = y; P[i * 3 + 2] = P[previous + 2] + axis.z * horizontal;
    }
    const join = new THREE.Vector3().fromArray(P, joinIndex * 3), original = wanted.clone();
    const frontLength = joinIndex * DR.DS, maxDistance = frontLength - 1.2;
    const delta = wanted.clone().sub(join), distance = delta.length();
    if (distance > maxDistance) wanted.copy(join).addScaledVector(delta, maxDistance / distance);
    if (wanted.y < .9) {
      wanted.y = .9;
      const horizontalLimit = Math.sqrt(Math.max(0, maxDistance * maxDistance - (wanted.y - join.y) ** 2));
      const horizontal = Math.hypot(wanted.x - join.x, wanted.z - join.z);
      if (horizontal > horizontalLimit) { wanted.x = join.x + (wanted.x - join.x) * horizontalLimit / horizontal; wanted.z = join.z + (wanted.z - join.z) * horizontalLimit / horizontal; }
    }
    this.pinCorrection ||= new THREE.Vector3(); this.pinCorrection.copy(wanted).sub(original);
    const side = new THREE.Vector3(-axis.z, 0, axis.x);
    if (this.pinBowSide === null) {
      const pl = this.game.player.pos;
      this.pinBowSide = side.x * (pl.x - tip.x) + side.z * (pl.z - tip.z) >= 0 ? 1 : -1;
    }
    side.multiplyScalar(this.pinBowSide);
    const endDirection = new THREE.Vector3().fromArray(P, (joinIndex + 1) * 3).sub(join).normalize();
    const fit = this._fitPinnedArc(wanted, join, endDirection, side, frontLength, joinIndex);
    if (!fit) {
      const previousTip = this.pinLastConstraints?.tipCenter;
      if (this.pinLastShape && previousTip && tip.distanceTo(new THREE.Vector3().fromArray(previousTip)) < 1e-6) {
        // A real pinned creature can resist an infeasible head command. Keep the
        // last valid anchored chain rather than stretch or detach its collider.
        this.pinShape = this.pinLastShape; wanted.fromArray(this.pinShape.nodes, 0);
        this.pinCorrection.copy(wanted).sub(original);
        this.pinConstraints = { ...this.pinLastConstraints, heldFeasiblePose: true, headClamp: wanted.distanceTo(original) };
      } else this.pinConstraints = { valid: false, reason: 'No curvature/ground-valid anchored arc', headClamp: wanted.distanceTo(original), bestFit: this.pinFitFailure };
      return;
    }
    for (let i = 0; i <= joinIndex; i++) {
      const arc = i * DR.DS; let k = 1;
      while (k < fit.lengths.length - 1 && fit.lengths[k] < arc) k++;
      const f = (arc - fit.lengths[k - 1]) / Math.max(1e-9, fit.lengths[k] - fit.lengths[k - 1]);
      const a = fit.points[k - 1], b = fit.points[k];
      P[i * 3] = lerp(a[0], b[0], f); P[i * 3 + 1] = lerp(a[1], b[1], f); P[i * 3 + 2] = lerp(a[2], b[2], f);
    }
    // The polyline chord is slightly shorter than its smooth arc. An anchored
    // length projection corrects that submillimetre sampling loss, not the pose.
    for (let iteration = 0; iteration < 96; iteration++) {
      wanted.toArray(P, 0);
      for (let i = 1; i <= joinIndex; i++) {
        const a = (i - 1) * 3, b = i * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2];
        const scale = DR.DS / Math.max(1e-9, Math.hypot(dx, dy, dz));
        P[b] = P[a] + dx * scale; P[b + 1] = P[a + 1] + dy * scale; P[b + 2] = P[a + 2] + dz * scale;
      }
      join.toArray(P, joinIndex * 3);
      for (let i = joinIndex - 1; i >= 0; i--) {
        const a = (i + 1) * 3, b = i * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2];
        const scale = DR.DS / Math.max(1e-9, Math.hypot(dx, dy, dz));
        P[b] = P[a] + dx * scale; P[b + 1] = P[a + 1] + dy * scale; P[b + 2] = P[a + 2] + dz * scale;
      }
      if (Math.hypot(P[0] - wanted.x, P[1] - wanted.y, P[2] - wanted.z) < 1e-7) break;
    }
    wanted.toArray(P, 0);
    let actualLength = 0, maxLinkError = 0;
    for (let i = 1; i < DR.N; i++) {
      const j = i * 3, a = j - 3, length = Math.hypot(P[j] - P[a], P[j + 1] - P[a + 1], P[j + 2] - P[a + 2]);
      actualLength += length; maxLinkError = Math.max(maxLinkError, Math.abs(length - DR.DS));
    }
    this.pinShape = { nodes: P };
    this.pinConstraints = { valid: true, actualLength, maxLinkError, groundLength: groundLinks * DR.DS,
      headClamp: wanted.distanceTo(original), frontMaxNormalizedBend: fit.maxBend, frontGroundGap: fit.minGround,
      tipCenter: tip.toArray(), bowSide: this.pinBowSide };
    this.pinLastShape = this.pinShape; this.pinLastConstraints = this.pinConstraints;
  }

  // "No biological roll" is world-up dorsal on the pinned core. A literal
  // zero texture-frame angle still inherits the skull roll and transported
  // frame twist. Store the compensating orientation in physical state.roll,
  // shared by the tube/fin/leg frame; no UV roll or separate mesh transform.
  _pinDorsalOrientation(weight, baseRoll) {
    const P = this.state.pos, sub = 2, count = (DR.N - 1) * sub + 1;
    const points = this._pinDorsalSamples ||= new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      const f = k / sub, i = Math.min(DR.N - 2, Math.floor(f)), t = f - i, t2 = t * t, t3 = t2 * t;
      for (let c = 0; c < 3; c++) {
        const a = P[Math.max(0, i - 1) * 3 + c], b = P[i * 3 + c], d = P[(i + 1) * 3 + c], e = P[Math.min(DR.N - 1, i + 2) * 3 + c];
        points[k * 3 + c] = .5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (-a + 3 * b - 3 * d + e) * t3);
      }
    }
    const normal = this.state.head.socket?.normal, frame = this.socketFrame;
    if (!normal || !frame) return;
    const tangent = new THREE.Vector3(), priorT = new THREE.Vector3(), dorsal = new THREE.Vector3(), binormal = new THREE.Vector3(), up = new THREE.Vector3(), rotation = new THREE.Quaternion();
    let priorAngle = 0, maxCoreDorsalError = 0;
    for (let k = 0; k < count; k++) {
      const a = Math.max(0, k - 1) * 3, b = Math.min(count - 1, k + 1) * 3;
      tangent.set(points[a] - points[b], points[a + 1] - points[b + 1], points[a + 2] - points[b + 2]).normalize();
      if (!k) { tangent.copy(normal).negate(); dorsal.copy(frame.dorsal).addScaledVector(tangent, -frame.dorsal.dot(tangent)); }
      else {
        if (priorT.dot(tangent) < -1 + 1e-6) rotation.setFromAxisAngle(dorsal, Math.PI); else rotation.setFromUnitVectors(priorT, tangent);
        dorsal.applyQuaternion(rotation);
      }
      dorsal.addScaledVector(tangent, -dorsal.dot(tangent)).normalize(); priorT.copy(tangent);
      if (k % sub) continue;
      const i = k / sub, fade = smoothstep(1.6, 5, i * DR.DS);
      up.copy(UP).addScaledVector(tangent, -tangent.y);
      if (up.lengthSq() < .01) continue; // the cap/near-vertical neck keeps its anatomical seed
      up.normalize(); binormal.crossVectors(tangent, dorsal).normalize();
      let angle = Math.atan2(up.dot(binormal), up.dot(dorsal));
      while (angle - priorAngle > Math.PI) angle -= Math.PI * 2;
      while (angle - priorAngle < -Math.PI) angle += Math.PI * 2;
      priorAngle = angle; this.state.roll[i] = baseRoll[i] + angle * weight * fade;
      if (fade > .999) maxCoreDorsalError = Math.max(maxCoreDorsalError, Math.abs(angle * (1 - weight)));
    }
    this.pinTorsion = { weight, worldUpDorsal: true, maxCoreDorsalResidualRadians: maxCoreDorsalError };
  }

  _resolvePinnedHeadJoint(normal) {
    const head=this.state.head, frame=head3SocketFrame(head,{normal},this.pinJointFrame ||= {});
    const angle=frame.correctionDegrees*Math.PI/180, limit=35*Math.PI/180;
    this.pinHeadJoint={requestedBendDegrees:frame.correctionDegrees,reactionDegrees:0};
    if(angle<=limit)return;
    const correction=frame.capQuaternion.clone().multiply(frame.quaternion.clone().invert());
    const reaction=new THREE.Quaternion().slerp(correction,(angle-limit)/angle);
    head.quat.copy(reaction.multiply(frame.quaternion));
    this.fwd.set(0,0,1).applyQuaternion(head.quat);
    const resolved=head3SocketFrame(head,{normal},this.pinJointResolved ||= {});
    this.pinHeadJoint.reactionDegrees=(angle-limit)*180/Math.PI;
    this.pinHeadJoint.resolvedBendDegrees=resolved.correctionDegrees;
    this.pinHeadJoint.faceFloorFeasible=resolved.feasible;
  }

  _fitPinnedArc(head, end, endDirection, side, targetLength, joinIndex) {
    const samples = 128;
    // The head's actual modeled rear socket owns the first tangent. A nose-down
    // face can require an upward neck, so aiming straight at the tail is invalid.
    const starter = head3GroundConstraint({pos:head,quat:this.state.head.quat}, end.clone().sub(head).normalize(), this.pinStarterFrame ||= {}).requiredSocketNormal.clone();
    this.pinBasis ||= Array.from({ length: samples + 1 }, (_, k) => {
      const t = k / samples, u = 1 - t;
      return [[u ** 5, 5 * u ** 4 * t, 10 * u ** 3 * t * t, 10 * u * u * t ** 3, 5 * u * t ** 4, t ** 5],
        [u ** 4, 4 * u ** 3 * t, 6 * u * u * t * t, 4 * u * t ** 3, t ** 4], [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3]];
    });
    const sample = (handle, arch, amplitude, measure = false) => {
      // A broad fifth-degree bow keeps independent head and ground tangents.
      // Unlike a four-point curve, it need not tighten into a corner when the
      // pinned head dips while the long body still has slack behind it.
      const Q = [head.clone(), head.clone().addScaledVector(starter, handle),
        head.clone().lerp(end, .25).addScaledVector(side, amplitude),
        head.clone().lerp(end, .75).addScaledVector(side, amplitude),
        end.clone().addScaledVector(endDirection, -handle), end.clone()];
      Q[2].y += arch; Q[3].y += arch * .5;
      const points = [], lengths = [0];
      for (let k = 0; k <= samples; k++) {
        const weights = this.pinBasis[k][0], p = [0, 0, 0];
        for (let i = 0; i < 6; i++) { p[0] += Q[i].x * weights[i]; p[1] += Q[i].y * weights[i]; p[2] += Q[i].z * weights[i]; }
        if (k) lengths.push(lengths[k - 1] + Math.hypot(p[0] - points[k - 1][0], p[1] - points[k - 1][1], p[2] - points[k - 1][2]));
        points.push(p);
      }
      const length = lengths[samples]; if (!measure) return { length };
      let maxBend = 0, maxBendArc = 0, minGround = Infinity;
      for (let k = 1; k <= samples; k++) {
        const velocity = [0, 0, 0], acceleration = [0, 0, 0], b4 = this.pinBasis[k][1], b3 = this.pinBasis[k][2];
        for (let i = 0; i < 5; i++) for (let c = 0; c < 3; c++) velocity[c] += 5 * (Q[i + 1].getComponent(c) - Q[i].getComponent(c)) * b4[i];
        for (let i = 0; i < 4; i++) for (let c = 0; c < 3; c++) acceleration[c] += 20 * (Q[i + 2].getComponent(c) - 2 * Q[i + 1].getComponent(c) + Q[i].getComponent(c)) * b3[i];
        const [vx, vy, vz] = velocity, [ax, ay, az] = acceleration;
        const curvature = Math.hypot(vy * az - vz * ay, vz * ax - vx * az, vx * ay - vy * ax) / Math.max(1e-9, Math.hypot(vx, vy, vz) ** 3);
        const radius = radiusAt(lengths[k] / length * joinIndex / (DR.N - 1));
        if(curvature * 1.3 * radius > maxBend){maxBend = curvature * 1.3 * radius; maxBendArc = lengths[k];} minGround = Math.min(minGround, points[k][1] - 1.3 * radius);
      }
      return { length, points, lengths, maxBend, maxBendArc, minGround };
    };
    let best = null; this.pinFitOptions=[];
    const search=[[3.5,0],[5,0],[2,0],[3.5,2],[5,4],[7,6]];
    for(let h=3;h<=6;h+=.5)for(let a=0;a<=6;a+=1)search.push([h,a]);
    for (const [handle, arch] of search) {
      let lo = 0, hi = 16;
      if (sample(handle, arch, lo).length > targetLength) continue;
      if (sample(handle, arch, hi).length < targetLength) hi = 32;
      if (sample(handle, arch, hi).length < targetLength) continue;
      for (let iteration = 0; iteration < 20; iteration++) {
        const mid = (lo + hi) * .5;
        if (sample(handle, arch, mid).length < targetLength) lo = mid; else hi = mid;
      }
      const fit = sample(handle, arch, (lo + hi) * .5, true);
      this.pinFitOptions.push({handle,arch,maxBend:fit.maxBend,maxBendArc:fit.maxBendArc,minGround:fit.minGround});
      const score = Math.max(0, fit.maxBend - .8) * 1000 + Math.max(0, .0199 - fit.minGround) * 1000 + fit.maxBend;
      if (!best || score < best.score) best = { ...fit, score };
      if (fit.maxBend <= .8 && fit.minGround >= .0199) return fit;
    }
    this.pinFitFailure = best ? { maxBend: best.maxBend, minGround: best.minGround, score: best.score, maxBendArc:best.maxBendArc, options:this.pinFitOptions } : null;
    return best && best.maxBend <= .85 && best.minGround >= .015 ? best : null;
  }

  // A circular anatomical starter and a tangent-matched cubic join the unchanged body.
  // Search only a bounded6–8m neck region; pins and all downstream nodes remain exact.
  _boundedNeck() {
    const P = this.state.pos, ds = DR.DS, origin = this.seat.clone(), lie = clamp(this.tracks.lie || 0, 0, 1);
    const angleFromDown = lerp(lerp(45, 35, clamp(this.tracks.lowSweep || 0, 0, 1)), 0, clamp(this.tracks.rise || 0, 0, 1)) * DEG;
    const normal = new THREE.Vector3(0, -Math.cos(angleFromDown), -Math.sin(angleFromDown)).applyQuaternion(this.state.head.quat).normalize();
    let best = null;
    for (const M of [22, 26, 30, 34]) {
      const end = new THREE.Vector3().fromArray(P, M * 3), chord = end.clone().sub(origin), distance = chord.length();
      if (distance < 1e-5) continue;
      chord.multiplyScalar(1 / distance);
      const axis = new THREE.Vector3().crossVectors(normal, chord), angle = Math.acos(clamp(normal.dot(chord), -1, 1));
      if (axis.lengthSq() < 1e-8) axis.crossVectors(normal, new THREE.Vector3(0, 1, 0));
      if (axis.lengthSq() < 1e-8) axis.crossVectors(normal, new THREE.Vector3(1, 0, 0));
      axis.normalize();
      const perpendicular = new THREE.Vector3().crossVectors(axis, normal), radius = lerp(1.35, 1.1, lie);
      const starter = [origin.clone()], segments = Math.max(8, Math.ceil(angle * radius / (ds * .2)));
      for (let k = 1; k <= segments; k++) {
        const t = angle * k / segments;
        starter.push(origin.clone().addScaledVector(normal, radius * Math.sin(t)).addScaledVector(perpendicular, radius * (1 - Math.cos(t))));
      }
      const q0 = starter[starter.length - 1], endTangent = new THREE.Vector3().fromArray(P, (M + 1) * 3).sub(new THREE.Vector3().fromArray(P, (M - 1) * 3)).normalize();
      const span = q0.distanceTo(end);
      for (const fa of [.25, .4, .6]) for (const fb of [.25, .4, .6]) {
        const points = starter.slice(), q1 = q0.clone().addScaledVector(chord, clamp(span * fa, .5, 3.5)), q2 = end.clone().addScaledVector(endTangent, -clamp(span * fb, .5, 3.5));
        for (let k = 1; k <= 48; k++) {
          const t = k / 48, u = 1 - t;
          points.push(q0.clone().multiplyScalar(u * u * u).addScaledVector(q1, 3 * u * u * t).addScaledVector(q2, 3 * u * t * t).addScaledVector(end, t * t * t));
        }
        const lengths = [0]; for (let k = 1; k < points.length; k++) lengths.push(lengths[k - 1] + points[k].distanceTo(points[k - 1]));
        const total = lengths[lengths.length - 1], stretch = total / (M * ds); let maxBend = 0, minGround = Infinity;
        for (let k = 1; k < points.length - 1; k++) {
          const d0 = points[k].clone().sub(points[k - 1]), d1 = points[k + 1].clone().sub(points[k]), l0 = d0.length(), l1 = d1.length();
          const curvature = Math.acos(clamp(d0.multiplyScalar(1 / Math.max(l0, 1e-9)).dot(d1.multiplyScalar(1 / Math.max(l1, 1e-9))), -1, 1)) / Math.max(1e-6, (l0 + l1) * .5);
          const u = lengths[k] / total * M / (DR.N - 1), arc = u * DR.L, body = radiusAt(u);
          const bound = lerp(.41714514, 1.3 * body, smoothstep(0, 1.6, arc));
          maxBend = Math.max(maxBend, curvature * bound);
          minGround = Math.min(minGround, points[k].y - lerp(.41714514, lerp(1.3, .8, lie) * body, smoothstep(0, 1.6, arc)));
        }
        const score = Math.max(0, maxBend - .85) * 1000 + Math.max(0, -minGround - .025) * 1000 + Math.max(0, stretch - 1.4) * 1000
          + Math.abs(stretch - 1) * 2 + (M - 22) * .01 + maxBend * .02;
        if (!best || score < best.score) best = { score, M, points, lengths, total, stretch, maxBend, minGround };
      }
      if (best && best.maxBend <= .85 && best.minGround >= -.025 && best.stretch <= 1.4) break;
    }
    if (!best) return;
    let cursor = 1;
    for (let i = 0; i < best.M; i++) {
      const arc = best.total * i / best.M;
      while (cursor < best.lengths.length - 1 && best.lengths[cursor] < arc) cursor++;
      const t = (arc - best.lengths[cursor - 1]) / Math.max(1e-9, best.lengths[cursor] - best.lengths[cursor - 1]);
      best.points[cursor - 1].clone().lerp(best.points[cursor], t).toArray(P, i * 3);
    }
    this.neckBridge = { join: best.M, arcLength: best.total, nominalLength: best.M * ds, stretch: best.stretch, maxNormalizedBend: best.maxBend, minGround: best.minGround, endError: 0 };
  }

  // Refit only the bounded physical neck prefix after unilateral face-ground rotation.
  // Its first edge and downstream anchor stay exact; an analytic quintic supplies
  // continuous endpoint tangents, then a distance projection restores the existing
  // physical link lengths. No rendered-head translation or distal-chain rewrite.
  _rebuildGroundedNeck(normal) {
    const P = this.state.pos, old = P.slice(), ds = DR.DS;
    const origin = new THREE.Vector3().fromArray(P), lengths = new Float64Array(DR.N);
    for (let i = 1; i < DR.N; i++) lengths[i] = new THREE.Vector3().fromArray(P, i * 3).distanceTo(new THREE.Vector3().fromArray(P, (i - 1) * 3));
    const first = origin.clone().addScaledVector(normal, lengths[1]);
    const sample = (start, end, tangent, a, b, arch, detail = false) => {
      const Q = [start, start.clone().addScaledVector(normal, a), start.clone().addScaledVector(normal, 2 * a), end.clone().addScaledVector(tangent, -2 * b), end.clone().addScaledVector(tangent, -b), end];
      Q[2].y += arch; Q[3].y += arch;
      const points = [], arc = [0]; let total = 0;
      for (let k = 0; k <= 96; k++) {
        const t = k / 96, u = 1 - t, weights = [u ** 5, 5 * u ** 4 * t, 10 * u ** 3 * t ** 2, 10 * u ** 2 * t ** 3, 5 * u * t ** 4, t ** 5], p = new THREE.Vector3();
        for (let j = 0; j < 6; j++) p.addScaledVector(Q[j], weights[j]);
        if (k) { total += p.distanceTo(points[k - 1]); arc.push(total); }
        points.push(p);
      }
      return detail ? { points, arc, total } : total;
    };
    let best = null;
    for (const M of [12, 18, 22, 26, 30, 34]) {
      const end = new THREE.Vector3().fromArray(old, M * 3);
      const tangent = new THREE.Vector3().fromArray(old, (M + 1) * 3).sub(end).normalize();
      const available = lengths.slice(2, M + 1).reduce((a, b) => a + b, 0);
      if (first.distanceTo(end) >= available - .0001) continue;
      for (const arch of [0, .25, .5, .75, 1, 1.5, 2]) for (const ratio of [.125, .25, .5, 1, 2, 4, 8]) {
        let low = .001, high = available * .5;
        if (sample(first, end, tangent, low * ratio, low, arch) > available || sample(first, end, tangent, high * ratio, high, arch) < available) continue;
        for (let iteration = 0; iteration < 24; iteration++) {
          const mid = (low + high) * .5;
          if (sample(first, end, tangent, mid * ratio, mid, arch) < available) low = mid; else high = mid;
        }
        const fit = sample(first, end, tangent, high * ratio, high, arch, true), Q = new Float64Array(old);
        first.toArray(Q, 3); let distance = 0, cursor = 1;
        for (let i = 2; i < M; i++) {
          distance += lengths[i];
          while (cursor < fit.arc.length - 1 && fit.arc[cursor] < distance) cursor++;
          const f = (distance - fit.arc[cursor - 1]) / Math.max(1e-9, fit.arc[cursor] - fit.arc[cursor - 1]);
          fit.points[cursor - 1].clone().lerp(fit.points[cursor], f).toArray(Q, i * 3);
        }
        const direction = new THREE.Vector3();
        for (let iteration = 0; iteration < 256; iteration++) {
          first.toArray(Q, 3);
          for (let i = 2; i <= M; i++) {
            const a = (i - 1) * 3, b = i * 3;
            direction.set(Q[b] - Q[a], Q[b + 1] - Q[a + 1], Q[b + 2] - Q[a + 2]).setLength(lengths[i]);
            Q[b] = Q[a] + direction.x; Q[b + 1] = Q[a + 1] + direction.y; Q[b + 2] = Q[a + 2] + direction.z;
          }
          end.toArray(Q, M * 3);
          for (let i = M - 1; i >= 2; i--) {
            const a = (i + 1) * 3, b = i * 3;
            direction.set(Q[b] - Q[a], Q[b + 1] - Q[a + 1], Q[b + 2] - Q[a + 2]).setLength(lengths[i + 1]);
            Q[b] = Q[a] + direction.x; Q[b + 1] = Q[a + 1] + direction.y; Q[b + 2] = Q[a + 2] + direction.z;
          }
        }
        let maxLinkError = 0, maxBend = 0, maxBendArc = 0, minNeckSupport = Infinity, displacement = 0;
        for (let i = 1; i <= M; i++) {
          const a = (i - 1) * 3, b = i * 3, before = new THREE.Vector3(Q[b] - Q[a], Q[b + 1] - Q[a + 1], Q[b + 2] - Q[a + 2]);
          maxLinkError = Math.max(maxLinkError, Math.abs(before.length() - lengths[i]));
          
          displacement += (Q[b] - old[b]) ** 2 + (Q[b + 1] - old[b + 1]) ** 2 + (Q[b + 2] - old[b + 2]) ** 2;
          const c = (i + 1) * 3, after = new THREE.Vector3(Q[c] - Q[b], Q[c + 1] - Q[b + 1], Q[c + 2] - Q[b + 2]);
          const bend = before.angleTo(after) * 1.3 * radiusAt(i / (DR.N - 1)) / Math.max(1e-6, (before.length() + after.length()) * .5);
          if (bend > maxBend) { maxBend = bend; maxBendArc = i * ds; }
        }
        minNeckSupport = this._neckSupportMinimum(Q, normal, 3);
        const valid = maxLinkError < .0005 && maxBend < .72 && minNeckSupport >= .02;
        const score = displacement + M * .0001 + Math.max(0, maxBend - .72) * 1000 + maxLinkError * 1000 + Math.max(0, .02 - minNeckSupport) * 1000;
        const result = { nodes: Q, join: M, maxLinkError, maxNormalizedBend: maxBend, maxBendArc, minNeckSupport, arch, displacement, valid, score };
        if (!best || (valid && !best.valid) || (valid === best.valid && score < best.score)) best = result;
      }
      if (best?.valid) break;
    }
    this.groundNeckBridge = best ? { valid: best.valid, join: best.join, maxLinkError: best.maxLinkError, maxNormalizedBend: best.maxNormalizedBend, maxBendArc: best.maxBendArc, minNeckSupport:best.minNeckSupport, arch:best.arch, squaredDisplacement: best.displacement } : { valid: false, reason: 'No bounded anchored prefix has available physical length' };
    if (best?.valid) { P.set(best.nodes); this._rememberPhysicalSpine(); }
  }

  // Physical unilateral support from the same Catmull section and transported
  // dorsal/roll frame as the actual tube. Both supported radial sample counts
  // are checked; this constrains collider nodes rather than lifting a mesh.
  _neckSupportMinimum(nodes, normal, maxArc = 3) {
    const sub = 2, end = Math.min((DR.N - 1) * sub, Math.ceil(maxArc / DR.DS * sub));
    const points = new Float32Array((end + 2) * 3);
    for (let k = 0; k <= end + 1; k++) {
      const f = k / sub, i = Math.min(DR.N - 2, Math.floor(f)), t = f - i, t2 = t * t, t3 = t2 * t;
      for (let c = 0; c < 3; c++) {
        const a = nodes[Math.max(0, i - 1) * 3 + c], b = nodes[i * 3 + c], d = nodes[(i + 1) * 3 + c], e = nodes[Math.min(DR.N - 1, i + 2) * 3 + c];
        points[k * 3 + c] = .5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (-a + 3 * b - 3 * d + e) * t3);
      }
    }
    const frame = head3SocketFrame(this.state.head, { normal }, {});
    const tangent = new THREE.Vector3(), previousTangent = new THREE.Vector3(), dorsal = new THREE.Vector3(), rolled = new THREE.Vector3(), binormal = new THREE.Vector3(), rotation = new THREE.Quaternion();
    let minimum = Infinity;
    for (let k = 0; k <= end; k++) {
      const a = Math.max(0, k - 1) * 3, b = (k + 1) * 3;
      tangent.set(points[a] - points[b], points[a + 1] - points[b + 1], points[a + 2] - points[b + 2]).normalize();
      if (!k) { tangent.copy(normal).negate(); dorsal.copy(frame.dorsal).addScaledVector(tangent, -frame.dorsal.dot(tangent)); }
      else dorsal.applyQuaternion(rotation.setFromUnitVectors(previousTangent, tangent));
      dorsal.addScaledVector(tangent, -dorsal.dot(tangent)).normalize(); previousTangent.copy(tangent);
      const roll = this.state.roll[Math.min(DR.N - 1, Math.round(k / sub))] * smoothstep(0, 1.6, k * DR.DS / sub);
      binormal.crossVectors(tangent, dorsal); rolled.copy(dorsal).multiplyScalar(Math.cos(roll)).addScaledVector(binormal, Math.sin(roll)); binormal.crossVectors(tangent, rolled).normalize();
      const ny = Math.fround(rolled.y), by = Math.fround(binormal.y), radius = Math.fround(radiusAt(k / ((DR.N - 1) * sub)));
      for (const radial of [12, 26]) for (let j = 0; j < radial; j++) {
        const ca = Math.cos(j / radial * Math.PI * 2), sa = Math.sin(j / radial * Math.PI * 2), ca2 = ca * ca;
        const rr = radius * (ca > 0 ? 1.10 + .20 * ca2 ** 4 : .80 + .06 * (1 - ca2));
        const rs = radius * (.94 + .12 * (ca < .2 ? Math.min(1, (.2 - ca) / .7) : 0));
        minimum = Math.min(minimum, points[k * 3 + 1] + ny * ca * rr + by * sa * rs);
      }
    }
    return minimum;
  }

  // A live player-relative upright S. Begin along the actual cut normal, turn upward
  // on a1.25m anatomical arc, then open into a broad vertical meander behind the head.
  _risingSpine(weight, dt) {
    const P = this.state.pos, ds = DR.DS, pl = this.game.player.pos;
    const base = P.slice(), toward = new THREE.Vector3(pl.x - this.seat.x, 0, pl.z - this.seat.z).normalize();
    if (toward.lengthSq() < .5) toward.set(0, 0, 1);
    const side = new THREE.Vector3(-toward.z, 0, toward.x);
    if (!this.riseSide) this.riseSide = side.clone();
    if (!this.frozen) this.riseSide.lerp(side, 1 - Math.exp(-1.2 * dt)).normalize();
    const normal = new THREE.Vector3(0, -1, 0).applyQuaternion(this.state.head.quat).normalize();
    const startPlane = new THREE.Vector3(normal.x, 0, normal.z);
    if (startPlane.length() < .1) startPlane.copy(this.riseSide); else startPlane.normalize();
    const startAngle = Math.acos(clamp(normal.y, -1, 1)), turnRadius = 1.25, turnLength = startAngle * turnRadius;
    const original = new THREE.Vector3(), previousOriginal = new THREE.Vector3(), target = new THREE.Vector3(), direction = new THREE.Vector3(), previous = new THREE.Vector3();
    const axis = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const rotateToward = (from, to, angle, out) => {
      axis.crossVectors(from, to);
      if (axis.lengthSq() < 1e-12) axis.crossVectors(from, this.riseSide);
      if (axis.lengthSq() < 1e-12) axis.crossVectors(from, up);
      if (axis.lengthSq() < 1e-12) axis.crossVectors(from, new THREE.Vector3(1, 0, 0));
      return out.copy(from).applyQuaternion(q.setFromAxisAngle(axis.normalize(), angle)).normalize();
    };
    let groundFailures = 0, minGroundGap = Infinity, maxNormalizedBend = 0;
    for (let i = 1; i < DR.N; i++) {
      const j = i * 3, a = j - 3, arc = (i - .5) * ds;
      original.set(base[j] - base[a], base[j + 1] - base[a + 1], base[j + 2] - base[a + 2]);
      const originalLength = original.length();
      if (originalLength > 1e-8) original.multiplyScalar(1 / originalLength); else original.copy(i > 1 ? previousOriginal : normal);
      if (arc < turnLength) {
        const theta = startAngle - arc / turnRadius;
        target.set(startPlane.x * Math.sin(theta), Math.cos(theta), startPlane.z * Math.sin(theta));
      } else {
        const after = arc - turnLength, theta = 95 * DEG * Math.sin(after * Math.PI * 2 / 21) * smoothstep(0, 3, after);
        const away = .12 * smoothstep(0, 2, after);
        target.set(this.riseSide.x * Math.sin(theta) - toward.x * away, Math.cos(theta), this.riseSide.z * Math.sin(theta) - toward.z * away).normalize();
      }
      const length = lerp(originalLength, ds, weight), between = Math.acos(clamp(original.dot(target), -1, 1));
      if (between < 1e-8) direction.copy(original); else rotateToward(original, target, between * weight, direction);
      const bodyRadius = radiusAt(i / (DR.N - 1)), bound = lerp(.41714514, 1.3 * bodyRadius, smoothstep(0, 1.6, i * ds));
      const targetLimit = length / Math.max(1.25, 1.6 * bodyRadius);
      const oldTurn = i > 1 ? Math.acos(clamp(previousOriginal.dot(original), -1, 1)) : 0;
      const limit = lerp(Math.max(oldTurn, targetLimit), targetLimit, weight);
      if (i > 1) {
        const angle = Math.acos(clamp(previous.dot(direction), -1, 1));
        if (angle > limit) rotateToward(previous, direction, limit, direction);
      }
      // Respect the existing resting support at weight zero, then raise the same
      // conservative tube bound continuously as the body leaves the ice.
      const floor = lerp(Math.min(base[j + 1], bound), bound, weight), minY = (floor - P[a + 1]) / Math.max(length, 1e-8);
      if (direction.y < minY && i > 1) {
        const bendUp = up.clone().addScaledVector(previous, -previous.dot(up));
        if (bendUp.lengthSq() < 1e-12) bendUp.copy(this.riseSide).addScaledVector(previous, -previous.dot(this.riseSide));
        bendUp.normalize().multiplyScalar(Math.sin(limit)).addScaledVector(previous, Math.cos(limit)).normalize();
        if (bendUp.y >= minY) {
          let lo = 0, hi = 1;
          for (let k = 0; k < 14; k++) { const t = (lo + hi) / 2; if (direction.clone().lerp(bendUp, t).normalize().y < minY) lo = t; else hi = t; }
          direction.lerp(bendUp, hi).normalize();
        } else { groundFailures++; direction.copy(bendUp); }
      } else if (direction.y < minY) groundFailures++;
      P[j] = P[a] + direction.x * length; P[j + 1] = P[a + 1] + direction.y * length; P[j + 2] = P[a + 2] + direction.z * length;
      if (i > 1) maxNormalizedBend = Math.max(maxNormalizedBend, Math.acos(clamp(previous.dot(direction), -1, 1)) * bound / Math.max(length, 1e-8));
      previous.copy(direction); previousOriginal.copy(original); minGroundGap = Math.min(minGroundGap, P[j + 1] - floor);
    }
    this.socketConstraints = { groundFailures, minGroundGap, maxNormalizedBend, morph: 'directions-and-lengths' };
  }

  // Rebuild physical nodes, not only the mesh. The exact cut normal anchors the first edge;
  // a bounded turn keeps the neck wider than its cross-section and all collisions use these same nodes.
  _socketSpine(frame) {
    const P = this.state.pos, ds = DR.DS;
    const target = this._socketTarget || (this._socketTarget = new Float32Array(P.length)); target.set(P);
    P[0] = this.seat.x; P[1] = this.seat.y; P[2] = this.seat.z;
    let direction = frame.normal.clone().normalize(), groundFailures = 0, minGroundGap = Infinity;
    const up = new THREE.Vector3(0, 1, 0), desired = new THREE.Vector3(), axis = new THREE.Vector3(), q = new THREE.Quaternion();
    for (let i = 1; i < DR.N; i++) {
      const j = i * 3, a = j - 3, look = Math.min(DR.N - 1, i + 2) * 3;
      desired.set(target[look] - P[a], target[look + 1] - P[a + 1], target[look + 2] - P[a + 2]);
      if (desired.lengthSq() < 1e-10) desired.copy(direction); else desired.normalize();
      const angle = Math.acos(clamp(direction.dot(desired), -1, 1)), limit = ds / Math.max(1.25, radiusAt(i / (DR.N - 1)) * 1.6);
      if (i === 1) desired.copy(direction);
      else if (angle > limit) {
        axis.crossVectors(direction, desired);
        if (axis.lengthSq() < 1e-10) axis.crossVectors(direction, frame.dorsal);
        if (axis.lengthSq() < 1e-10) axis.crossVectors(direction, new THREE.Vector3(1, 0, 0));
        q.setFromAxisAngle(axis.normalize(), limit); desired.copy(direction).applyQuaternion(q).normalize();
      }
      const arc = i * ds, bodyRadius = radiusAt(i / (DR.N - 1));
      const phase = Math.max(this.tracks.lowSweep || 0, this.tracks.rise || 0);
      const floor = arc < 3 ? lerp(.41714514, 1.3 * bodyRadius, smoothstep(0, 1.6, arc)) : bodyRadius * lerp(.9, 1.3, phase);
      const minY = (floor - P[a + 1]) / ds;
      if (desired.y < minY && i > 1) {
        const bendUp = up.clone().addScaledVector(direction, -direction.dot(up));
        if (bendUp.lengthSq() < 1e-10) bendUp.copy(frame.dorsal).addScaledVector(direction, -direction.dot(frame.dorsal));
        bendUp.normalize().multiplyScalar(Math.sin(limit)).addScaledVector(direction, Math.cos(limit)).normalize();
        if (bendUp.y >= minY) {
          let lo = 0, hi = 1;
          for (let it = 0; it < 12; it++) { const t = (lo + hi) / 2, y = desired.clone().lerp(bendUp, t).normalize().y; if (y < minY) lo = t; else hi = t; }
          desired.lerp(bendUp, hi).normalize();
        } else { groundFailures++; desired.copy(bendUp); }
      } else if (desired.y < minY) groundFailures++;
      P[j] = P[a] + desired.x * ds; P[j + 1] = P[a + 1] + desired.y * ds; P[j + 2] = P[a + 2] + desired.z * ds;
      direction.copy(desired); minGroundGap = Math.min(minGroundGap, P[j + 1] - floor);
    }
    this.socketConstraints = { groundFailures, minGroundGap };
  }

  _rememberPhysicalSpine() {
    const P = this.state.pos, trail = this.trail; trail.length = 0;
    for (let i = 0; i < DR.N; i++) trail.push({ x: P[i * 3], y: P[i * 3 + 1], z: P[i * 3 + 2] });
    const a = (DR.N - 2) * 3, b = (DR.N - 1) * 3;
    for (let k = 1; k < 30; k++) trail.push({ x: P[b] + (P[b] - P[a]) * k, y: P[b + 1] + (P[b + 1] - P[a + 1]) * k, z: P[b + 2] + (P[b + 2] - P[a + 2]) * k });
  }

  _nodePos(u, out) { const i = clamp(Math.round(u * (DR.N - 1)), 0, DR.N - 1) * 3; return out.set(this.state.pos[i], this.state.pos[i + 1], this.state.pos[i + 2]); }
  _nodeDir(u, out) {
    const i = clamp(Math.round(u * (DR.N - 1)), 1, DR.N - 2), P = this.state.pos;
    return out.set(P[(i - 1) * 3] - P[(i + 1) * 3], P[(i - 1) * 3 + 1] - P[(i + 1) * 3 + 1], P[(i - 1) * 3 + 2] - P[(i + 1) * 3 + 2]).normalize();
  }

  _legs(dt, snap, ground, lie) {
    const frames = legBodyFrames(this.state, this.socketFrame, DR.DS, this._physicalLegFrames ||= {});
    for (let i = 0; i < 4; i++) {
      const L = this.state.legs[i]; const fore = i < 2; const side = i % 2 === 0 ? -1 : 1;
      const u = fore ? DR.FORE_U : DR.HIND_U;
      const r = radiusAt(u);
      const socket = legSocket(frames, u, r, side, L.socket ||= {});
      const hip = socket.hip, t = socket.t;
      // Fix the indexed-side convention: Dragon uses +side*(tangent x dorsal).
      const sideV = _u.copy(socket.b).multiplyScalar(side);
      // Airborne limbs are carried by their physical shoulder/hip. World-space
      // lag during a fast torso fall used to leave a paw above its own hip.
      if (L.lastHip && L.planted < .5) L.foot.add(_v.copy(hip).sub(L.lastHip));
      (L.lastHip ||= new THREE.Vector3()).copy(hip);
      const reach = lerp(1.75, 1.7, lie), lead = lerp(fore ? .7 : .2, -.5, lie);
      const lengths = fore ? LEG_LENGTHS.fore : LEG_LENGTHS.hind, supportedReach = (lengths[0] + lengths[1]) * .95;
      const supportHeight = PAW_WRIST_HEIGHT + Math.sqrt(Math.max(0, supportedReach * supportedReach - reach * reach - lead * lead));
      const canPlant = hip.y < Math.min(4.5, supportHeight) && ground > 0.35;
      if (canPlant) {
        // home position on the ice below/beside the socket, a little ahead for forelegs
        const home = _x.set(hip.x + sideV.x * reach + t.x * lead, 0.0, hip.z + sideV.z * reach + t.z * lead);
        if (L.planted < 0.5) { L.planted = 1; L.from.copy(L.foot); L.to.copy(home); L.stepT = snap ? 1 : 0; }
        if (L.stepT >= 1) {
          const dist = Math.hypot(L.to.x - home.x, L.to.z - home.z);
          const other = this.state.legs[i ^ 1];
          if (dist > 1.9 && other.stepT >= 1) { L.from.copy(L.foot); L.to.copy(home).addScaledVector(t, 0.9); L.to.y = 0; L.stepT = 0; }
        }
        if (L.stepT < 1) {
          L.stepT = Math.min(1, L.stepT + dt / 0.28);
          const s = L.stepT * L.stepT * (3 - 2 * L.stepT);
          L.foot.lerpVectors(L.from, L.to, s); L.foot.y += Math.sin(s * Math.PI) * 0.7;
        } else { L.foot.copy(L.to); L.foot.y = 0.0; }
        // Relaxed downed paws follow the same physical socket/contact point;
        // they do not keep a walking-world plant while a visual override slides.
        if (lie > .001) { L.foot.lerp(home, (snap ? 1 : 1 - Math.exp(-10 * dt)) * lie); L.foot.y *= 1 - lie; L.to.lerp(home, lie); }
        L.grip = damp(L.grip, 0, 8, dt);
      } else {
        // airborne: legs trail under the body, claws spread, a slow paddling motion
        L.planted = 0; L.stepT = 1;
        const ph = this.clock * 1.6 + i * 1.7;
        const tgt = _x.copy(hip).addScaledVector(sideV, r * 0.9 + 0.9).addScaledVector(t, (fore ? 0.3 : -0.9) + Math.sin(ph) * 0.35);
        tgt.y -= 2.5 + Math.cos(ph) * 0.25;
        const reachPl = this.tracks.claw || 0;         // claw swipe: forelegs reach toward the player
        if (reachPl > 0 && fore) { const pp = this.game.player.pos; tgt.lerp(_w.set(pp.x, 1.0, pp.z), reachPl * 0.8); }
        if (snap) L.foot.copy(tgt); else L.foot.lerp(tgt, 1 - Math.exp(-7 * dt));
        if (L.foot.y < 0.15) L.foot.y = 0.15;
        L.grip = damp(L.grip, 0.35, 5, dt);
        L.to.copy(L.foot); L.from.copy(L.foot);
      }
      L.pose = solveLegPose(L, socket, { fore, side, lie, dt, snap }, L.pose || {});
      if (!L.pose.valid) throw new Error('Physical dragon leg pose is not finite/reachable');
      // Reach support invalidates a stale world plant; do not keep interpolating
      // toward an unreachable old target on the next step.
      if (L.pose.reachCorrection > .001) {
        L.from.copy(L.foot);
        if (L.planted > .5 && L.foot.y > .025) { L.to.y = 0; L.stepT = 0; }
        else { L.to.copy(L.foot); L.stepT = 1; }
      }
    }
  }

  _whiskers(dt, snap) {
    const hq = this.state.head.quat, S = DR.HEAD_SCALE;
    for (let w = 0; w < 2; w++) {
      const W = this.state.whisk[w]; const sgn = w === 0 ? -1 : 1;
      // root: side of the upper lip (raw head coords relative to the seat)
      const root = _v.set(sgn * 0.055 * S, (0.117 - 0.105) * S, (0.253 + 0.33) * S).applyQuaternion(hq).add(this.seat);
      const p = W.p, o = W.o, seg = 0.62;        // ~9 m: the recorded barbels arc high over the head before curling back down
      for (let i = 0; i < W.n; i++) {
        const k = i * 3;
        if (i === 0 || snap) { p[k] = root.x + (snap ? -this.fwd.x * i * seg : 0); p[k + 1] = root.y; p[k + 2] = root.z + (snap ? -this.fwd.z * i * seg : 0); o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2]; continue; }
        const vx = (p[k] - o[k]) * 0.94, vy = (p[k + 1] - o[k + 1]) * 0.94, vz = (p[k + 2] - o[k + 2]) * 0.94;
        o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2];
        const sway = Math.sin(this.clock * 2.3 + i * 0.5 + w * 2.0) * 0.004 * i;
        p[k] += vx + (-0.25 * dt * dt * 6) + sgn * sway; p[k + 1] += vy + (i < 10 ? 1.5 - i * 0.12 : -0.9) * dt * dt * 6; p[k + 2] += vz;
      }
      for (let it = 0; it < 3; it++) for (let i = 1; i < W.n; i++) {
        const k = i * 3, j = k - 3;
        let dx = p[k] - p[j], dy = p[k + 1] - p[j + 1], dz = p[k + 2] - p[j + 2]; const d = Math.hypot(dx, dy, dz) || 1e-5;
        const f = seg / d; p[k] = p[j] + dx * f; p[k + 1] = Math.max(0.04, p[j + 1] + dy * f); p[k + 2] = p[j + 2] + dz * f;
      }
    }
  }

  _updateFocus() {
    const fu = this.tracks.focus ?? 0.08;
    if (fu !== 'near') { this.nearF = null; this.nearDir = null; this.nearSign = 0; }
    if (fu === 'near') { // side-on framing while she is down: look square across the stretch of body beside the hero
      const pl = this.game.player.pos, P = this.state.pos, N = DR.N;
      let bi = 1, bd = 1e9;
      for (let i = 1; i < N - 1; i++) { const d = Math.hypot(P[i * 3] - pl.x, P[i * 3 + 2] - pl.z); if (d < bd) { bd = d; bi = i; } }
      const i0 = Math.max(0, bi - 4), i1 = Math.min(N - 1, bi + 4);
      let tx = P[i1 * 3] - P[i0 * 3], tz = P[i1 * 3 + 2] - P[i0 * 3 + 2]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      let nx = -tz, nz = tx;                                   // perpendicular to the body, pointing away from the hero's side
      const side = nx * (P[bi * 3] - pl.x) + nz * (P[bi * 3 + 2] - pl.z);
      if (this.nearSign === undefined || this.nearSign === 0) this.nearSign = side >= 0 ? 1 : -1;
      else if (Math.abs(side) > 2.0) this.nearSign = side >= 0 ? 1 : -1;
      nx *= this.nearSign; nz *= this.nearSign;
      if (!this.nearDir) this.nearDir = new THREE.Vector3(nx, 0, nz);
      this.nearDir.lerp(_v.set(nx, 0, nz), 0.05).normalize();
      this.focus.set(pl.x + this.nearDir.x * 9, 1.2, pl.z + this.nearDir.z * 9);
    } else if (fu < 0) { // the head itself (snout side of the seat)
      this.focus.copy(this.seat).addScaledVector(this.fwd, 1.6);
    } else this._nodePos(fu, this.focus);
    const headFocus = clamp(this.tracks.headFocus || 0, 0, 1);
    if (headFocus > 0) this.focus.lerp(this.socketFrame ? this.socketFrame.nosePosition : _v.copy(this.seat).addScaledVector(this.fwd, 1.6), headFocus);
    // Locked tail attacks frame the grounded strike region, measured from the actual pinned tip.
    // A normalized u authored for the former 13m ground tail now points into the rising body.
    const tailFocus = this.pinPoint ? clamp(this.tracks.tailPin || 0, 0, 1) : 0;
    if (tailFocus > 0) {
      _w.set(0, 0, 0);
      for (const [metres, weight] of [[3, 0.25], [4, 0.5], [5, 0.25]]) {
        this._nodePos(1 - metres / DR.L, _v); _w.addScaledVector(_v, weight);
      }
      this.focus.lerp(_w, tailFocus);
    }
  }

  // ---- events & hit volumes ----------------------------------------------------------------------------
  _runEvents(time) {
    const E = this.script.events;
    if (this.eventLoopPending) { this.eventCursor = E.findIndex((e) => e.t >= LOOP_FROM); if (this.eventCursor < 0) this.eventCursor = E.length; this.eventLoopPending = false; }
    while (this.eventCursor < E.length && E[this.eventCursor].t + this.loopOffset <= time) {
      const e = E[this.eventCursor++];
      if (!this._ok(e)) continue;
      this.game.bossEvent(e, this);
    }
  }

  // Body contact: while a move is flagged dangerous, the moving parts of the body are hit volumes.
  _contactVolumes() {
    const c = this.tracks.contact;
    if (!c || !this._ok(c)) return;
    const P = this.state.pos, N = DR.N;
    const u0 = c.u0 ?? 0, u1 = c.u1 ?? 1;
    const i0 = Math.round(u0 * (N - 1)), i1 = Math.round(u1 * (N - 1));
    for (let i = i0; i < i1; i += 3) {
      const j = Math.min(N - 1, i + 3);
      this.hitVolumes.push({ type: c.type || 'body', a: new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), b: new THREE.Vector3(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]), r: radiusAt(i / (N - 1)) + (c.pad ?? 0.25), dmg: c.dmg, knock: c.knock ?? 1, id: c.id });
    }
    if (c.head) { // snout capsule
      const a = this.socketFrame ? new THREE.Vector3(0, 1.0, .6).applyQuaternion(this.socketFrame.quaternion).add(this.seat) : this.seat.clone().addScaledVector(this.fwd, 0.6);
      const b = this.socketFrame ? this.socketFrame.nosePosition.clone() : this.seat.clone().addScaledVector(this.fwd, 3.5);
      this.hitVolumes.push({ type: 'bite', a, b, r: 1.0, dmg: c.dmg, knock: c.knock ?? 1, id: c.id });
    }
  }

  // When she comes to rest (landing, collapse) she ends up within reach of the hero: shuffle the resting body so that
  // its nearest stretch (optionally a given part) lies about `want` metres from him. Not an attack: it only decides
  // where the vulnerable body rests.
  settleNear(want = 3.0, max = 14, u = null) {
    const pl = this.game.player.pos;
    let px, pz, d;
    if (u !== null) { const n = this._nodePos(u, new THREE.Vector3()); px = n.x; pz = n.z; d = Math.hypot(pl.x - px, pl.z - pz) - radiusAt(u); }
    else { const cp = this.closestBody(new THREE.Vector3(pl.x, 1.2, pl.z), new THREE.Vector3()); px = cp.point.x; pz = cp.point.z; d = cp.dist; }
    if (d <= want) return 0;
    const dx = pl.x - px, dz = pl.z - pz, fl = Math.hypot(dx, dz) || 1; const move = Math.min(max, d - want);
    this.seatOffsetTarget.x += dx / fl * move; this.seatOffsetTarget.z += dz / fl * move;
    return move;
  }

  // Closest point on the body to a world point (for player/clone attacks). Returns {dist, u, point}
  closestBody(p, out = new THREE.Vector3()) {
    const P = this.state.pos, N = DR.N; let best = 1e9, bu = 0;
    for (let i = 0; i < N - 1; i++) {
      const ax = P[i * 3], ay = P[i * 3 + 1], az = P[i * 3 + 2], bx = P[i * 3 + 3], by = P[i * 3 + 4], bz = P[i * 3 + 5];
      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const t = clamp(((p.x - ax) * abx + (p.y - ay) * aby + (p.z - az) * abz) / (abx * abx + aby * aby + abz * abz + 1e-9), 0, 1);
      const cx = ax + abx * t, cy = ay + aby * t, cz = az + abz * t;
      const d = Math.hypot(p.x - cx, p.y - cy, p.z - cz) - radiusAt((i + t) / (N - 1));
      if (d < best) { best = d; bu = (i + t) / (N - 1); out.set(cx, cy, cz); }
    }
    // head (skull) as a sphere ahead of the seat
    const hc = this.socketFrame?.skullCenter ? _v.copy(this.socketFrame.skullCenter) : _v.copy(this.seat).addScaledVector(this.fwd, 1.9).addScaledVector(UP, 0.4);
    const dh = Math.hypot(p.x - hc.x, p.y - hc.y, p.z - hc.z) - 1.25;
    if (dh < best) { best = dh; bu = -1; out.copy(hc); }
    // Physical articulated limbs and their posed paw bounds share the same
    // joints used by Dragon. Preserve the original coarse fallback at startup.
    for (let i = 0; i < 4; i++) {
      const fore = i < 2, leg = this.state.legs[i];
      if (leg.pose?.valid) {
        const query = closestLegSurface(p, leg.pose, fore, this._closestLegQuery ||= {});
        if (query.distance < best) { best = query.distance; bu = fore ? DR.FORE_U : DR.HIND_U; out.copy(query.point); }
        continue;
      }
      const hip = this._nodePos(fore ? DR.FORE_U : DR.HIND_U, _w); const f = leg.foot;
      const abx = f.x - hip.x, aby = f.y - hip.y, abz = f.z - hip.z;
      const t = clamp(((p.x - hip.x) * abx + (p.y - hip.y) * aby + (p.z - hip.z) * abz) / (abx * abx + aby * aby + abz * abz + 1e-9), 0, 1);
      const cx = hip.x + abx * t, cy = hip.y + aby * t, cz = hip.z + abz * t;
      const d = Math.hypot(p.x - cx, p.y - cy, p.z - cz) - 0.42;
      if (d < best) { best = d; bu = fore ? DR.FORE_U : DR.HIND_U; out.set(cx, cy, cz); }
    }
    return { dist: best, u: bu, point: out };
  }

  // Damage from the player. kind: 'light' | 'heavy' | 'spirit' | 'clone' | 'fire' | 'unveil'
  damage(amount, kind, point) {
    if (!this.alive || this.dying) return 0;
    const floor = Math.round(this.maxHp * 0.003);
    let hp = this.hp - amount;
    const finisher = kind === 'heavy' || kind === 'spirit';
    if (hp <= floor) {
      if (this.hp > floor && !finisher) { hp = floor; }           // chip damage brings her to the brink
      else if (!finisher) { hp = Math.max(1, Math.min(this.hp, floor)); }
      this.brink = hp > 0;
    }
    if (hp <= 0) { hp = 0; }
    const dealt = this.hp - hp;
    if (dealt > 0) { if (this.hpLag <= this.hp + 0.5) this.lagTimer = 0.55; this.hpLag = Math.max(this.hpLag, this.hp); this.hp = hp; this.hitFlash = 1; }
    if (this.hp <= 0 && !this.dying) { this.dying = true; this.deadTime = this.game.time; this.game.onBossDefeated(point); }
    return dealt;
  }

  // Replace the running script with the finale (used for the defeat sequence).
  startFinale() {
    this.tracks.tailPin = 0; this.pinShape = null; this.pinWasActive = false; this.pinReleaseOffset = null; this.pinCorrection = null;
    this.tracks.lowSweep = this.tracks.rise = this.tracks.flatLook = this.tracks.headFocus = this.tracks.headYaw = 0;
    this.finale = FINALE; this.script = FINALE; this.keyCursor = 0; this.eventCursor = 0; this.loopOffset = this.clock;
    // whatever posture she held at the blow is released smoothly into the recoil
    this.activeTracks = this._filterTracks(Object.assign({}, FINALE.tracks, {
      pose: [[0, this.tracks.pose || 0], [0.9, 0]], hang: [[0, this.tracks.hang || 0], [1.5, 0]] }));
    // keep continuity: first finale key is the current seat
    this.keys = [{ t: this.clock - 0.4, p: this.prevSeat.clone() }, { t: this.clock, p: this.seat.clone() }];
  }
}
