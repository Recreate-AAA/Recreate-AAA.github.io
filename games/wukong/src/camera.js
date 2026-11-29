// Third-person camera. Lock-on (default at the encounter, as in the recording): the boom sits behind the hero on the
// line away from the boss, its length/elevation reframe with the boss's current action, the view pitches up to follow
// a target overhead. Free look (mouse / G to toggle): ordinary orbit camera.
import * as THREE from 'three';
import { clamp, lerp, damp, dampAngle, angDiff, smoothstep, mulberry32 } from './rng.js';

const DEG = Math.PI / 180;
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
// Lens calibration against the recording's masked structure-from-motion solve (hfov 64.9 deg, boom 10.9 m, eye 2.04 m
// above the ice in the opening sprint). The framing tracks in script.js were written for a 55 deg vertical lens and a
// 6.3 m boom: the same framing of the hero is kept, seen through the measured longer lens from further back.
export const LENS = { dist: 1.73, tan: 0.688 };
export function lensFov(fovDeg) { return 2 * Math.atan(Math.tan(fovDeg * DEG / 2) * LENS.tan) / DEG; }
function lensBeta(betaDeg) { const k = 0.70 + 0.30 * smoothstep(16, 45, betaDeg); return Math.asin(clamp(Math.sin(betaDeg * DEG) * k, -1, 1)); }

const _cameraClearancePoint = new THREE.Vector3();
const _cameraHeadA = new THREE.Vector3(), _cameraHeadB = new THREE.Vector3();
const _cameraSafe = new THREE.Vector3(), _cameraDesired = new THREE.Vector3();

// Rendered tube rings can differ from the simulation trail after visual smoothing/waves.
// 1.30 is the largest egg-section multiplier in Dragon.update, so the capsules contain the visible tube.
export function renderedSpineClearance(dragon, point) {
  const P = dragon?.fp, R = dragon?.fr, n = dragon?.rings || 0;
  if (!P || !R || n < 2 || P.length < n * 3 || R.length < n) return Infinity;
  let best = Infinity;
  for (let i = 0; i < n - 1; i++) {
    const j = i * 3, ax = P[j], ay = P[j + 1], az = P[j + 2];
    const dx = P[j + 3] - ax, dy = P[j + 4] - ay, dz = P[j + 5] - az;
    const t = clamp(((point.x - ax) * dx + (point.y - ay) * dy + (point.z - az) * dz) / (dx * dx + dy * dy + dz * dz + 1e-9), 0, 1);
    const distance = Math.hypot(point.x - ax - dx * t, point.y - ay - dy * t, point.z - az - dz * t) - Math.max(R[i], R[i + 1]) * 1.30;
    best = Math.min(best, distance);
  }
  return best;
}

// Conservative head3 facial capsule fitted to actual headInner-space vertices (z >= 0, y < 3.2).
// The antlers stay out of this core face volume. Use the rendered socket/nod matrix, never the seed-head pose.
const _cameraHeadLocal = new THREE.Vector3(), _cameraHeadInverse = new THREE.Matrix4();
export function renderedHeadClearance(dragon, point) {
  if (!dragon?.head3 || !dragon.headInner) return Infinity;
  const inner = dragon.headInner; inner.updateWorldMatrix(true, false);
  _cameraHeadInverse.copy(inner.matrixWorld).invert();
  _cameraHeadLocal.copy(point).applyMatrix4(_cameraHeadInverse);
  const capsule = dragon.head3Attachment?.cameraCapsule;
  if (capsule) {
    const a = capsule.a, b = capsule.b;
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const t = clamp(((_cameraHeadLocal.x - a[0]) * dx + (_cameraHeadLocal.y - a[1]) * dy + (_cameraHeadLocal.z - a[2]) * dz)
      / (dx * dx + dy * dy + dz * dz + 1e-12), 0, 1);
    return (Math.hypot(_cameraHeadLocal.x - a[0] - t * dx, _cameraHeadLocal.y - a[1] - t * dy,
      _cameraHeadLocal.z - a[2] - t * dz) - capsule.radius) * inner.matrixWorld.getMaxScaleOnAxis();
  }
  const z = clamp(_cameraHeadLocal.z, 0.6, 2.2);
  return (Math.hypot(_cameraHeadLocal.x, _cameraHeadLocal.y - 1.6, _cameraHeadLocal.z - z) - 2.1314660155160423) * inner.matrixWorld.getMaxScaleOnAxis();
}

// closestBody covers every spine capsule plus the legs. The camera needs a larger cheek volume than weapon hits.
export function cameraBodyClearance(boss, point) {
  let distance = boss.closestBody ? boss.closestBody(point, _cameraClearancePoint).dist : Infinity;
  distance = Math.min(distance, renderedSpineClearance(boss.game?.dragon, point));
  if (boss.game?.dragon?.head3) return Math.min(distance, renderedHeadClearance(boss.game.dragon, point));
  if (!boss.seat) return distance;
  const headY = 1.2 - 1.3 * clamp(boss.tracks?.lie || 0, 0, 1);
  _cameraHeadA.set(0, headY, 0.2); _cameraHeadB.set(0, headY, 3.4);
  const q = boss.state?.head?.quat;
  if (q) { _cameraHeadA.applyQuaternion(q); _cameraHeadB.applyQuaternion(q); }
  else if (boss.fwd) {
    _cameraHeadA.set(boss.fwd.x * 0.2, headY + boss.fwd.y * 0.2, boss.fwd.z * 0.2);
    _cameraHeadB.set(boss.fwd.x * 3.4, headY + boss.fwd.y * 3.4, boss.fwd.z * 3.4);
  }
  _cameraHeadA.add(boss.seat); _cameraHeadB.add(boss.seat);
  const ax = _cameraHeadB.x - _cameraHeadA.x, ay = _cameraHeadB.y - _cameraHeadA.y, az = _cameraHeadB.z - _cameraHeadA.z;
  const t = clamp(((point.x - _cameraHeadA.x) * ax + (point.y - _cameraHeadA.y) * ay + (point.z - _cameraHeadA.z) * az) / (ax * ax + ay * ay + az * az + 1e-9), 0, 1);
  return Math.min(distance, Math.hypot(point.x - _cameraHeadA.x - ax * t, point.y - _cameraHeadA.y - ay * t, point.z - _cameraHeadA.z - az * t) - 1.65);
}

// Resolve an intersecting lens at the nearest safe point along the same boom axis.
// A modest outward extension can preserve close-up scale when the inward exit is beside the hero.
// Clear lenses and permitted boss occlusion remain untouched.
export function resolveCameraVolume(boss, pivot, desired, out, margin = 0.35, maxExtension = 3) {
  out.copy(desired);
  let clearance = cameraBodyClearance(boss, out);
  if (clearance >= margin) return { scale: 1, lift: 0, clearance, solved: true };
  const dx = pivot.x - desired.x, dy = pivot.y - desired.y, dz = pivot.z - desired.z;
  const length = Math.hypot(dx, dy, dz);
  const nearestExit = (sign, maxTravel) => {
    if (length < 1e-6 || maxTravel <= 0) return null;
    let blocked = 0;
    for (let travel = Math.min(0.25, maxTravel); travel > 0 && travel <= maxTravel + 1e-6; travel = Math.min(travel + 0.25, maxTravel)) {
      const t = sign * travel / length;
      out.set(desired.x + dx * t, desired.y + dy * t, desired.z + dz * t);
      if (cameraBodyClearance(boss, out) >= margin) {
        let safe = travel;
        for (let i = 0; i < 8; i++) {
          const mid = (blocked + safe) * 0.5, f = sign * mid / length;
          out.set(desired.x + dx * f, desired.y + dy * f, desired.z + dz * f);
          if (cameraBodyClearance(boss, out) >= margin) safe = mid; else blocked = mid;
        }
        return { travel: safe, scale: 1 - sign * safe / length };
      }
      blocked = travel;
      if (travel === maxTravel) break;
    }
    return null;
  };
  const inward = nearestExit(1, Math.max(0, length - 2.2));
  // An outward exit farther away than the safe inward exit cannot be the closest correction.
  const outward = nearestExit(-1, Math.min(maxExtension, inward?.travel ?? maxExtension));
  const chosen = outward && (!inward || outward.travel < inward.travel) ? outward : inward;
  if (chosen) {
    out.set(pivot.x + (desired.x - pivot.x) * chosen.scale,
      pivot.y + (desired.y - pivot.y) * chosen.scale, pivot.z + (desired.z - pivot.z) * chosen.scale);
    return { scale: chosen.scale, lift: 0, clearance: cameraBodyClearance(boss, out), solved: true };
  }
  for (let lift = 0.25; lift <= 8; lift += 0.25) {
    out.copy(desired); out.y += lift;
    clearance = cameraBodyClearance(boss, out);
    if (clearance >= margin) return { scale: 1, lift, clearance, solved: true };
  }
  out.copy(desired); out.y += 8;
  return { scale: 1, lift: 8, clearance: cameraBodyClearance(boss, out), solved: false };
}

// During an ordinary tail pin, frame the actual nearby distal contact from the
// approach side of its physical tangent. Small contact-point offsets behind the
// hero must not turn a lock camera around to stare along the pinned fin.
export function pinnedTailFraming(boss, hero, approach, out = {}) {
  const P = boss.state.pos, count = P.length / 3, eye = hero.clone(); eye.y += 1.1;
  let travelled = 0, best = null;
  for (let i = count - 2; i >= 0 && travelled < 12; i--) {
    const a = new THREE.Vector3().fromArray(P, i * 3), b = new THREE.Vector3().fromArray(P, (i + 1) * 3), edge = a.clone().sub(b), length = edge.length();
    const t = clamp(eye.clone().sub(b).dot(edge) / Math.max(1e-9, length * length), 0, 1), point = b.clone().addScaledVector(edge, t), distance = point.distanceTo(eye);
    if (!best || distance < best.distance) best = { i, point, distance, arc: travelled + t * length };
    travelled += length;
  }
  if (!best) return null;
  const lo = Math.max(0, best.i - 3), hi = Math.min(count - 1, best.i + 4);
  out.contact ||= new THREE.Vector3(); out.tangent ||= new THREE.Vector3(); out.normal ||= new THREE.Vector3(); out.focus ||= new THREE.Vector3();
  out.contact.copy(best.point); out.tangent.fromArray(P, lo * 3).sub(new THREE.Vector3().fromArray(P, hi * 3)).setY(0).normalize();
  if (out.tangent.lengthSq() < .5) return null;
  out.normal.set(out.tangent.z, 0, -out.tangent.x);
  if (out.normal.dot(approach) < 0) out.normal.negate();
  out.focus.copy(hero).addScaledVector(out.normal, 9); out.focus.y = out.contact.y;
  out.distance = best.distance; out.arcFromTip = best.arc;
  return out;
}

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'lock';
    this.yaw = 0;            // azimuth the camera looks along (0 = north, +east)
    this.pitch = 0;          // look elevation (rad, + up)
    this.dist = 6.3 * LENS.dist; this.beta = lensBeta(16);
    this.userYaw = 0; this.userPitch = 0; this.userIdle = 0;
    this.freeYaw = 0; this.freePitch = -0.12; this.freeDist = 6.3 * LENS.dist;
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3();
    this.anchor = new THREE.Vector3();          // smoothed hero position the boom hangs from
    this.trauma = 0; this.shakeT = 0;
    this.rnd = mulberry32(555);
    this.pinApproach = null; this.pinFraming = null;
    this.cut = null;                             // cinematic override {pos, look, fov}
    this.fov = 55;
    this.initialized = false;
  }

  reset() {
    this.mode = 'lock'; this.initialized = false; this.cut = null; this.pinApproach = null; this.pinFraming = null;
    this.yaw = this.viewYaw = this.userYaw = this.userPitch = this.userIdle = 0;
    this.pitch = 0; this.fov = 55; this.dist = 6.3 * LENS.dist; this.beta = lensBeta(16);
    this.freeYaw = 0; this.freePitch = -0.12; this.freeDist = 6.3 * LENS.dist;
    this.followW = this.lift = this.collisionLift = this.framingPitch = 0;
    this.collisionScale = 1; this.lensClearance = null;
    this.trauma = this.shakeT = 0;
  }

  addShake(a) { this.trauma = Math.min(1, this.trauma + a); }
  toggleLock() { this.mode = this.mode === 'lock' ? 'free' : 'lock'; if (this.mode === 'free') { this.freeYaw = this.viewYaw ?? this.yaw; this.freePitch = clamp(this.pitch - 0.1, -1.0, 0.8); this.freeDist = clamp(this.dist, 8, 15); } }

  // flat forward of the camera (used for camera-relative movement)
  forward(out) { const y = this.mode === 'free' ? this.freeYaw : this.yaw + this.userYaw; return out.set(Math.sin(y), 0, -Math.cos(y)); }

  step(dt, game) {
    const pl = game.player, boss = game.boss, input = game.input;
    this.framingPitch = 0;
    if (!(boss.tracks.tailPin > .001 && boss.pinPoint)) { this.pinApproach = null; this.pinFraming = null; }
    // --- user camera input ---
    const [mdx, mdy] = input.takeMouse();
    const lv = input.lookVector();
    const hasMouse = Math.abs(mdx) + Math.abs(mdy) > 0;
    if (hasMouse && this.mode === 'lock') { this.mode = 'free'; this.freeYaw = (this.viewYaw ?? this.yaw) + this.userYaw; this.freePitch = clamp(this.pitch + this.userPitch - this.beta * 0.5, -1.0, 0.8); this.freeDist = clamp(this.dist, 8, 15); }
    if (this.mode === 'free') {
      this.freeYaw += mdx * 0.0026 + lv[0] * 2.4 * dt;
      this.freePitch = clamp(this.freePitch - mdy * 0.0022 + lv[1] * 1.6 * dt, -1.05, 0.9);
    } else {
      // While locked on, the right stick only nudges the framing (the lock decides where the camera looks).
      if (lv[0] !== 0 || lv[1] !== 0) { this.userYaw = clamp(this.userYaw + lv[0] * 0.7 * dt, -0.22, 0.22); this.userPitch = clamp(this.userPitch + lv[1] * 0.4 * dt, -0.09, 0.09); this.userIdle = 0; }
      else { this.userIdle += dt; if (this.userIdle > 0.2) { this.userYaw = damp(this.userYaw, 0, 4, dt); this.userPitch = damp(this.userPitch, 0, 4, dt); } }
    }
    // --- anchor follows the hero (vertical motion is followed lazily so jumps read against the ground) ---
    if (!this.initialized) { this.anchor.copy(pl.pos); }
    this.anchor.x = damp(this.anchor.x, pl.pos.x, 14, dt); this.anchor.z = damp(this.anchor.z, pl.pos.z, 14, dt);
    // The Hero hop is an actual model-root presentation offset owned by the
    // live action. Physical jumps already live in pl.pos.y; add only this
    // distinct visual displacement, with the SAME existing vertical filter.
    const heroHop = pl.model === pl.heroModel && Number.isFinite(pl.model?.hop) ? pl.model.hop : 0;
    this.anchor.y = damp(this.anchor.y, pl.pos.y + heroHop, 4, dt);

    if (this.mode === 'free') {
      const cp = Math.cos(this.freePitch), sp = Math.sin(this.freePitch);
      const dir = _v.set(Math.sin(this.freeYaw) * cp, sp, -Math.cos(this.freeYaw) * cp);
      const pivot = _w.copy(this.anchor); pivot.y += 1.55;
      this.pos.copy(pivot).addScaledVector(dir, -this.freeDist);
      if (this.pos.y < 0.3) this.pos.y = 0.3;
      this.look.copy(pivot).addScaledVector(dir, 4);
      this.yaw = this.freeYaw; this.viewYaw = this.freeYaw; this.pitch = this.freePitch;
      this.fov = damp(this.fov, 55, 4, dt);
    } else {
      const tr = boss.tracks;
      let focus = game.cameraFocus ? game.cameraFocus() : boss.focus;
      const pinWeight = clamp(tr.tailPin || 0, 0, 1); let pinFramingWeight = 0;
      if (pinWeight > .001 && boss.pinPoint) {
        this.pinApproach ||= new THREE.Vector3(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        const frame = pinnedTailFraming(boss, pl.pos, this.pinApproach, this.pinFraming || {});
        if (frame) {
          this.pinFraming = frame;
          this.pinFocus ||= new THREE.Vector3();
          const weight = pinWeight * smoothstep(12, 5, frame.distance); pinFramingWeight = weight;
          this.pinFocus.copy(focus).lerp(frame.focus, weight); focus = this.pinFocus;
        }
      }
      const dx = focus.x - pl.pos.x, dz = focus.z - pl.pos.z;
      const flat = Math.hypot(dx, dz);
      let yawT = this.yaw;
      if (flat > 1.5) yawT = Math.atan2(dx, -dz) + (tr.camYawOff || 0) * DEG;
      // soft lock: limit strafe-induced yaw feedback while sprinting at a far-off target, the view leans into the hero's own line of travel (measured: the
      // recorded camera swings up to 14 deg off the distant dragon during the opening run and returns as she closes)
      { const far = smoothstep(40, 100, flat) * smoothstep(5.5, 8, pl.speed || 0);
        this.followW = damp(this.followW || 0, far, 1.2, dt);
        if (this.followW > 0.01 && pl.vel && Math.hypot(pl.vel.x, pl.vel.z) > 1) { const hv = Math.atan2(pl.vel.x, -pl.vel.z); yawT += clamp(angDiff(yawT, hv), -0.34, 0.34) * this.followW * 0.28; } }
      const lag = tr.camLag || 5;
      if (!this.initialized) { this.yaw = flat > 70 ? pl.heading : yawT; this.dist = tr.camDist * 0.9 * LENS.dist; this.beta = lensBeta(tr.camBeta); }
      { // smooth, rate-limited swing toward the boss (the recorded camera never whips)
        const want = angDiff(this.yaw, yawT) * (1 - Math.exp(-lag * clamp(flat / 8, 0.2, 1) * dt));
        const maxStep = (tr.camMaxYaw || 75) * DEG * dt; this.yaw += clamp(want, -maxStep, maxStep); }
      this.viewYaw = this.yaw;      // (a separate, slower view yaw was tried and measured worse against the recording: pan agreement 0.60 -> 0.47)
      this.dist = damp(this.dist, tr.camDist * 0.9 * LENS.dist * (pl.camDistScale || 1), 1.8, dt);      // 0.9: the recorded camera rides closer than the tracks were first written for
      const nearBody = boss.closestBody ? boss.closestBody(new THREE.Vector3(pl.pos.x, 1.2, pl.pos.z), new THREE.Vector3()) : null;
      { let bT = lensBeta(tr.camBeta * (pl.camBetaScale ?? 1));
        if (nearBody && nearBody.dist < 11) bT = Math.max(bT, 17 * DEG * smoothstep(11, 7, nearBody.dist) + bT * (1 - smoothstep(11, 7, nearBody.dist)));
        // Nearby pinned tail: look over the contact area rather than along the ice. No clock or yaw override.
        const tailNear = clamp(tr.tailPin || 0, 0, 1) * (nearBody ? smoothstep(10, 4, nearBody.dist) : 0);
        bT = Math.max(bT, lerp(bT, lensBeta(tr.pinCamBeta ?? 36), tailNear));
        if (tr.lie > 0) bT = lerp(bT, lensBeta(36), tr.lie);
        this.beta = damp(this.beta, bT, 2.2, dt); }
      const yaw = this.viewYaw + this.userYaw;
      const cb = Math.cos(this.beta), sb = Math.sin(this.beta);
      this.pos.set(this.anchor.x - Math.sin(yaw) * cb * this.dist, this.anchor.y + sb * this.dist - 0.05, this.anchor.z + Math.cos(yaw) * cb * this.dist);
      if (this.pos.y < 0.5) this.pos.y = 0.5;
      // Only a real lens intersection changes boom length. Full body tests include overhead geometry.
      _cameraDesired.copy(this.pos);
      const pivot = _v.set(this.anchor.x, this.anchor.y + 1.5, this.anchor.z);
      const hit = resolveCameraVolume(boss, pivot, _cameraDesired, _cameraSafe);
      const boomLength = Math.max(1e-6, pivot.distanceTo(_cameraDesired));
      const recovery = clamp(damp(this.collisionScale ?? 1, 1, 2.5, dt), Math.min(1, 2.2 / boomLength), 1 + 3 / boomLength);
      this.collisionScale = hit.scale < 1 ? Math.min(hit.scale, recovery) : hit.scale > 1 ? Math.max(hit.scale, recovery) : recovery;
      this.collisionLift = Math.max(hit.lift, damp(this.collisionLift || 0, 0, 2.5, dt));
      this.pos.lerpVectors(pivot, _cameraDesired, this.collisionScale); this.pos.y += this.collisionLift;
      // Recovery can cross another segment. Use the original safe result instead of extending a second time.
      if (cameraBodyClearance(boss, this.pos) < 0.35) {
        this.pos.copy(_cameraSafe); this.collisionScale = hit.scale; this.collisionLift = hit.lift;
      }
      this.lift = this.pos.y - _cameraDesired.y;
      this.lensClearance = cameraBodyClearance(boss, this.pos);
      // look pitch: level when the boss is ahead, tilting up toward a target overhead, down along a raised boom
      const fy = focus.y - this.pos.y; const fd = Math.hypot(focus.x - this.pos.x, focus.z - this.pos.z);
      const elev = Math.atan2(fy, Math.max(fd, 0.5));
      let pitchT = Math.max(0, elev - 12 * DEG) * (tr.camPitchGain ?? 1);
      pitchT -= Math.max(0, this.beta - 10.6 * DEG);         // a raised boom looks down along itself
      pitchT += (tr.camPitchOff || 0) * DEG - Math.atan2(this.lift || 0, Math.max(this.dist, 3));
      if (pinFramingWeight > 0) {
        // Use the same stable shoulder-height hero pivot as free orbit while
        // viewing a grounded strike. The raised-boom heuristic otherwise aims
        // below the contact and can put the hero behind a foreground tail.
        const planar = Math.hypot(this.pos.x - this.anchor.x, this.pos.z - this.anchor.z);
        const anchorPitch = Math.atan2(this.anchor.y + 1.55 - this.pos.y, Math.max(.5, planar));
        pitchT = lerp(pitchT, anchorPitch, pinFramingWeight);
      }
      pitchT -= 4 * DEG * (tr.lie || 0);
      if (tr.camPitchAuto < 0.5) pitchT = tr.camPitch * DEG;
      pitchT = clamp(pitchT, -46 * DEG, 62 * DEG);
      if (!this.initialized) this.pitch = pitchT;
      this.pitch = damp(this.pitch, pitchT, 2.0, dt);
      const p = this.pitch + this.userPitch;
      this.look.set(this.pos.x + Math.sin(yaw) * Math.cos(p) * 10, this.pos.y + Math.sin(p) * 10, this.pos.z - Math.cos(yaw) * Math.cos(p) * 10);
      this.fov = damp(this.fov, tr.camFov || 55, 4, dt);
    }
    this.initialized = true;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.shakeT += dt;
  }

  apply() {
    const cam = this.camera;
    if (this.cut) {
      cam.position.copy(this.cut.pos); cam.up.set(0, 1, 0);
      if (this.cut.roll) cam.up.set(Math.sin(this.cut.roll), Math.cos(this.cut.roll), 0);
      cam.lookAt(this.cut.look);
      { const f = lensFov(this.cut.fov); if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); } }
    } else {
      cam.position.copy(this.pos); cam.up.set(0, 1, 0); cam.lookAt(this.look);
      { const f = lensFov(this.fov); if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); } }
    }
    if (this.trauma > 0.001) {
      const s = this.trauma * this.trauma, t = this.shakeT * 31;
      cam.position.x += (Math.sin(t * 1.3) + Math.sin(t * 2.9 + 1.7)) * 0.06 * s;
      cam.position.y += (Math.sin(t * 1.7 + 0.4) + Math.sin(t * 3.3 + 2.1)) * 0.06 * s;
      // (no roll: shake is positional only)
      cam.rotateX((Math.sin(t * 2.6 + 2.2)) * 0.008 * s);
    }
    cam.updateMatrixWorld(true);
  }
}
