// A rigged figure (Mixamo bone names) that plays clips and takes poses written in the figure's own terms.
// Directions are [right, up, forward] of the figure, whatever axes its model file was made in; places are metres from
// the point it stands on; angles are degrees (pitch leans forward, yaw turns right, roll leans to the right).
// A pose names what it sets, and a joint it does not name keeps what the clip gives it:
//   hips, chest, head: [pitch, yaw, roll]       the pelvis, the top of the spine, the head
//   spine: [[p, y, r], [p, y, r]]               the two lower spine joints by themselves (else spread between hips and chest)
//   neck: [p, y, r]                             (else midway between chest and head)
//   hipsAt: [r, u, f]                           the hips, from where they are at rest
//   clavR, clavL: [up, forward]                 the shoulder raised and brought forward
//   armR, armL: [upperDir, foreDir, twist, foreTwist]
//   handR, handL: [dir or null, twist, spread, curl]      the wrist (null: along the forearm); the fingers spread and curled, each 0 to 1
//   legR, legL: [thighDir, shinDir, footTurn or toeDir]   the leg as two directions, the foot level
//   footR, footL: { at: [r, f], turn, pitch, toe, lift, knee }      the foot held in its place and the leg solved to reach it:
//                                               the ankle's place over the floor, the foot's turn, the heel raised over the ball
//                                               (which stays where it is), the toes' own bend, the whole foot off the floor,
//                                               and where the knee points (a turn or a direction; else as the foot)
//   reachR, reachL: { at: [r, u, f] } or { from: 'RightHand', off: [r, u, f] }, with pole: where the elbow points
//                                               the hand held in a place, or by another joint (two hands on one hilt);
//                                               wrist: true lays a hand given no line of its own along the forearm as solved
//   plant: true                                 the hips as high as keeps the feet on the floor (held feet: as high as both reach);
//                                               a number between 0 and 1 is how far toward that from where hipsAt alone puts them
//   turn: degrees                               the whole figure turned to its right of the way it faces (the rig leaves this to whoever places the figure)
import * as THREE from 'three';

const PREFIX = 'mixamorig';
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const _q1 = Q(), _q2 = Q(), _q3 = Q(), _q4 = Q(), _v1 = V(), _v2 = V(), _v3 = V(), _v4 = V(), _v5 = V(), _v6 = V(), _m = new THREE.Matrix4(), _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4();
const D2R = Math.PI / 180;
const SIDES = { R: 'Right', L: 'Left' };
const FINGERS = { Thumb: [28, 12, 22, 22], Index: [12, 70, 90, 60], Middle: [0, 70, 90, 60], Ring: [9, 70, 90, 60], Pinky: [20, 70, 90, 60] };      // degrees at full spread, and at full curl for each joint
const STRAIGHT = 0.9985;      // a held leg or arm is never quite one line

export class Rig {
  // `forward` is the model-space direction the figure faces in its file, `right` its right hand side; `legs`, `waist`
  // and `arms` are the figure's build where it is not the model's (see below)
  constructor(object, { forward = [1, 0, 0], right = [0, 0, 1], legs = 1, waist = null, arms = null } = {}) {
    this.object = object; this.bones = {}; this.order = []; this.unit = 1;      // unit: the model's own lengths in a metre (set by whoever scales the model)
    object.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(object.matrixWorld).invert(), m = new THREE.Matrix4();
    object.traverse(o => {
      if (!o.isBone) return;
      const name = o.name.startsWith(PREFIX) ? o.name.slice(PREFIX.length) : o.name;
      m.multiplyMatrices(inv, o.matrixWorld);
      const b = { name, bone: o, restQ: o.quaternion.clone(), restP: o.position.clone(), restWorldQ: Q(), restWorldP: V(), worldQ: Q(), parent: null, child: null, restDir: null };
      m.decompose(b.restWorldP, b.restWorldQ, _v1);
      this.bones[name] = b; this.order.push(b);
    });
    for (const b of this.order) {
      const p = b.bone.parent; b.parent = p && p.isBone ? this.bones[p.name.startsWith(PREFIX) ? p.name.slice(PREFIX.length) : p.name] : null;
      if (!b.parent) { m.multiplyMatrices(inv, b.bone.parent.matrixWorld); b.baseQ = Q(); m.decompose(_v1, b.baseQ, _v2); b.baseM = m.clone(); }
    }
    // model space from figure space: columns right, up, forward
    const r = new THREE.Vector3(...right), f = new THREE.Vector3(...forward), u = new THREE.Vector3().crossVectors(r, f).normalize();
    if (u.y < 0) u.negate();
    this.basis = new THREE.Matrix4().makeBasis(r, u, f);
    // the axes a lean forward, a turn to the right and a lean to the right go round (whichever hand the model's axes are)
    this.axPitch = new THREE.Vector3().crossVectors(u, f).normalize(); this.axYaw = new THREE.Vector3().crossVectors(f, r).normalize(); this.axRoll = new THREE.Vector3().crossVectors(u, r).normalize();
    // each limb bone: the line it lies along at rest, and the side of it that a bend opens away from (knees forward, elbows back)
    const aim = (name, to, side) => {
      const a = this.bones[name], c = this.bones[to]; if (!a || !c) return;
      a.child = c; a.restDir = c.restWorldP.clone().sub(a.restWorldP).normalize(); a.len = c.restWorldP.distanceTo(a.restWorldP);
      if (side) { a.restSide = side.clone().addScaledVector(a.restDir, -side.dot(a.restDir)).normalize(); }
    };
    const back = f.clone().negate();
    for (const s of ['Left', 'Right']) {
      aim(s + 'Shoulder', s + 'Arm'); aim(s + 'Arm', s + 'ForeArm', back); aim(s + 'ForeArm', s + 'Hand', back); aim(s + 'UpLeg', s + 'Leg', f); aim(s + 'Leg', s + 'Foot', f);
      aim(s + 'Foot', s + 'ToeBase'); aim(s + 'Hand', s + 'HandMiddle1');
      // the fingers: each joint's hinge, and the first joint's fan in the palm, as axes in its parent's rest frame
      const hand = this.bones[s + 'Hand'], mid = this.bones[s + 'HandMiddle1'], ix = this.bones[s + 'HandIndex1'], pk = this.bones[s + 'HandPinky1'];
      if (!hand || !mid || !ix || !pk) continue;
      const along = mid.restWorldP.clone().sub(hand.restWorldP).normalize(), across = ix.restWorldP.clone().sub(pk.restWorldP).normalize();
      const palm = new THREE.Vector3().crossVectors(along, across).normalize(); if (palm.dot(u) > 0) palm.negate();      // the palm faces down as the model was made
      for (const F in FINGERS) for (let i = 1; i <= 3; i++) {
        const b = this.bones[s + 'Hand' + F + i], next = this.bones[s + 'Hand' + F + (i + 1)]; if (!b || !next || !b.parent) continue;
        const d = next.restWorldP.clone().sub(b.restWorldP).normalize(), toParent = b.parent.restWorldQ.clone().invert();
        // a thumb closes across the palm, a finger into it
        const into = F === 'Thumb' ? palm.clone().multiplyScalar(0.5).addScaledVector(pk.restWorldP.clone().sub(b.restWorldP).normalize(), 0.8).normalize() : palm;
        b.finger = { side: s === 'Right' ? 'R' : 'L', curl: FINGERS[F][i], curlAx: new THREE.Vector3().crossVectors(d, into).normalize().applyQuaternion(toParent), spread: 0, spreadAx: null };
        if (i === 1 && FINGERS[F][0]) {
          const first = this.bones[s + 'Hand' + F + 1], off = first.restWorldP.clone().sub(mid.restWorldP); off.addScaledVector(d, -off.dot(d)).normalize();
          b.finger.spread = FINGERS[F][0]; b.finger.spreadAx = new THREE.Vector3().crossVectors(d, off).normalize().applyQuaternion(toParent);
        }
      }
    }
    this.footY = Math.min(this.bones.LeftFoot.restWorldP.y, this.bones.RightFoot.restWorldP.y);
    this.hipsY = this.bones.Hips.restWorldP.y; this.height = (this.bones.HeadTop_End || this.bones.Head).restWorldP.y;
    this.mixer = new THREE.AnimationMixer(object); this.actions = {}; this.current = null;
    // A model's build is not always its figure's: thigh and shin can be drawn at `legs` of the model's own length, and
    // the stretch from hips to waist at `waist[0]` (the lowest spine joint that much nearer the hips) and `waist[1]`
    // (the spine from there to the next joint), upper arm and forearm at `arms[0]` and `arms[1]`. The hips come down by
    // what the legs lose; `height` stays the model's own.
    this.drop = null;
    const short = [];      // [bone, how much of its own length it keeps]
    if (legs !== 1) for (const s of ['Left', 'Right']) short.push([this.bones[s + 'UpLeg'], legs], [this.bones[s + 'Leg'], legs]);
    if (arms) for (const s of ['Left', 'Right']) short.push([this.bones[s + 'Arm'], arms[0]], [this.bones[s + 'ForeArm'], arms[1]]);
    if (waist && this.bones.Spine && this.bones.Spine1) {
      const S = this.bones.Spine; aim('Spine', 'Spine1');
      S.near = waist[0]; S.bone.position.multiplyScalar(waist[0]); S.restP.copy(S.bone.position);
      if (waist[1] !== 1) short.push([S, waist[1]]);
    }
    if (legs !== 1) {
      const H = this.bones.Hips, up = this.bones.RightUpLeg, lo = this.bones.RightLeg, fall = (1 - legs) * (up.len * Math.abs(up.restDir.y) + lo.len * Math.abs(lo.restDir.y));
      const back = new THREE.Matrix4().copy(H.baseM).invert(); this.drop = new THREE.Vector3(0, -fall, 0).applyMatrix4(back).sub(new THREE.Vector3().applyMatrix4(back));      // the hips' fall, in their parent's terms
      H.bone.position.add(this.drop); H.restP.add(this.drop); this.hipsY -= fall;
    }
    // A bone made shorter along its own line draws its own stretch, and each bone under it undoes that before its own
    // turn, so that a bent joint is not sheared: thigh T R S, shin T S(thigh)^-1 R S, foot T S(shin)^-1 R.
    const along = (b, k) => { const a = b.child.bone.position.clone().normalize(), q = k - 1; return new THREE.Matrix4().set(1 + q * a.x * a.x, q * a.x * a.y, q * a.x * a.z, 0, q * a.y * a.x, 1 + q * a.y * a.y, q * a.y * a.z, 0, q * a.z * a.x, q * a.z * a.y, 1 + q * a.z * a.z, 0, 0, 0, 0, 1); };
    const own = new Map(), undo = new Map();
    for (const [b, k] of short) { b.len *= k; b.stretch = k; own.set(b, along(b, k)); const back = along(b, 1 / k); for (const c of this.order) if (c.parent === b) undo.set(c, back); }
    for (const b of this.order) {
      const o = own.get(b), u = undo.get(b); if (!o && !u) continue;
      const t = new THREE.Matrix4(), r = new THREE.Matrix4();
      b.bone.updateMatrix = function () { t.makeTranslation(this.position.x, this.position.y, this.position.z); r.makeRotationFromQuaternion(this.quaternion); this.matrix.copy(t); if (u) this.matrix.multiply(u); this.matrix.multiply(r); if (o) this.matrix.multiply(o); if (this.scale.x !== 1) this.matrix.scale(this.scale); this.matrixWorldNeedsUpdate = true; };
    }
  }

  addClip(name, clip, { loop = true, noHipsXZ = true } = {}) {
    // clips keep the figure where it is: the game moves it
    if (noHipsXZ) for (const t of clip.tracks) if (t.name.endsWith('Hips.position')) { const v = t.values, x0 = v[0], z0 = v[2]; for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; } }
    if (this.drop) for (const t of clip.tracks) if (t.name.endsWith('Hips.position')) { const v = t.values; for (let i = 0; i < v.length; i += 3) { v[i] += this.drop.x; v[i + 1] += this.drop.y; v[i + 2] += this.drop.z; } }
    const a = this.mixer.clipAction(clip); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = !loop;
    this.actions[name] = a; a.enabled = true; a.setEffectiveWeight(0); a.play();
    return a;
  }

  // weights: { clipName: weight }; the weights given are approached, the rest fade out
  setClips(weights, dt, rate = 10) {
    const k = 1 - Math.exp(-rate * dt); let sum = 0;
    for (const name in this.actions) {
      const a = this.actions[name], want = weights[name] || 0, w = a.getEffectiveWeight() + (want - a.getEffectiveWeight()) * k;
      a.setEffectiveWeight(w < 0.001 && want === 0 ? 0 : w); sum += w;
    }
    return sum;
  }

  toModel(d, out) { return out.set(d[0], d[1], d[2]).applyMatrix4(this.basis).normalize(); }
  figureQ(pitch, yaw, roll, out) {      // a turn given in the figure's own terms, as a model-space quaternion
    out.setFromAxisAngle(this.axYaw, yaw * D2R);
    if (pitch) out.multiply(_q3.setFromAxisAngle(this.axPitch, pitch * D2R));
    if (roll) out.multiply(_q3.setFromAxisAngle(this.axRoll, roll * D2R));
    return out;
  }

  // after the mixer has posed the bones: lay a pose over them with weight w (0 leaves the clip, 1 is the pose)
  applyPose(pose, w) {
    if (!pose || w <= 0) return;
    const B = this.bones, U = this.unit;
    // current model-space orientation of every bone, parents first
    const world = b => { if (b.parent) b.worldQ.multiplyQuaternions(b.parent.worldQ, b.bone.quaternion); else b.worldQ.multiplyQuaternions(b.baseQ, b.bone.quaternion); };
    const setWorld = (b, wq, k = w) => {       // put bone b at model-space orientation wq, blended by k
      const pq = b.parent ? b.parent.worldQ : b.baseQ;
      _q2.copy(pq).invert().multiply(wq);
      b.bone.quaternion.slerp(_q2, k); world(b);
    };
    const turned = (b, pyr, out) => this.figureQ(pyr[0], pyr[1], pyr[2], out).multiply(b.restWorldQ);      // (figureQ uses _q3 only)
    const aimModel = (b, v, twist = 0) => {       // b's own line along model-space v, by the shortest turn from rest, then twisted about it
      _q1.setFromUnitVectors(b.restDir, v);
      if (twist) _q1.multiply(_q3.setFromAxisAngle(b.restDir, twist * D2R));
      setWorld(b, _q1.multiply(b.restWorldQ));
    };
    const aimAt = (b, dir, twist = 0) => { if (b && b.restDir) aimModel(b, this.toModel(dir, _v1), twist); };
    const moved = (b, out) => out.copy(b.worldQ).multiply(_q4.copy(b.restWorldQ).invert());      // how far b is turned from rest, in model space
    const hips = pose.hips || [0, 0, 0], chest = pose.chest || hips, head = pose.head || chest;
    const mid = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    for (const b of this.order) {
      const n = b.name, side = n.startsWith('Right') ? 'R' : n.startsWith('Left') ? 'L' : '', part = side ? n.slice(side === 'R' ? 5 : 4) : n;
      const arm = side && pose['arm' + side], leg = side && pose['leg' + side], hand = side && pose['hand' + side];
      if (n === 'Hips') setWorld(b, turned(b, hips, _q1));
      else if (n === 'Spine') setWorld(b, turned(b, pose.spine ? pose.spine[0] : mid(hips, chest, 0.34), _q1));
      else if (n === 'Spine1') setWorld(b, turned(b, pose.spine ? pose.spine[1] : mid(hips, chest, 0.67), _q1));
      else if (n === 'Spine2') setWorld(b, turned(b, chest, _q1));
      else if (n === 'Neck') setWorld(b, turned(b, pose.neck || mid(chest, head, 0.5), _q1));
      else if (n === 'Head') setWorld(b, turned(b, head, _q1));
      else if (part === 'Shoulder' && pose['clav' + side] && b.parent) {
        // the shoulder's own turn, on top of wherever the chest is
        const c = pose['clav' + side], s = side === 'R' ? 1 : -1, up = c[0] * D2R, fw = c[1] * D2R;
        this.toModel([s, 0, 0], _v1); this.toModel([s * Math.cos(up) * Math.cos(fw), Math.sin(up), Math.sin(fw)], _v2);
        _q1.setFromUnitVectors(_v1, _v2); moved(b.parent, _q2);
        setWorld(b, _q1.premultiply(_q2).multiply(b.restWorldQ));
      }
      else if (part === 'Arm' && arm) aimAt(b, arm[0], arm[2] || 0);
      else if (part === 'ForeArm' && arm) aimAt(b, arm[1], arm[3] || 0);
      else if (part === 'Hand' && hand) {
        if (hand[0]) aimAt(b, hand[0], hand[1] || 0);
        else { const fore = b.parent; _v2.copy(fore.restDir).applyQuaternion(moved(fore, _q2)); aimModel(b, _v2, hand[1] || 0); }
      }
      else if (b.finger && pose['hand' + b.finger.side]) {
        const h = pose['hand' + b.finger.side], g = b.finger;
        _q1.setFromAxisAngle(g.curlAx, (h[3] || 0) * g.curl * D2R);
        if (g.spreadAx) _q1.premultiply(_q2.setFromAxisAngle(g.spreadAx, (h[2] || 0) * g.spread * D2R));
        b.bone.quaternion.slerp(_q1.multiply(b.restQ), w); world(b);
      }
      else if (part === 'UpLeg' && leg) aimAt(b, leg[0]);
      else if (part === 'Leg' && leg) aimAt(b, leg[1]);
      else if (part === 'Foot' && leg) {
        // feet keep level, turned with the hips, unless the pose turns them (degrees to the right) or points the toes
        if (Array.isArray(leg[2])) aimAt(b, leg[2]); else setWorld(b, turned(b, [0, typeof leg[2] === 'number' ? leg[2] : hips[1], 0], _q1));
      } else world(b);
    }
    const H = B.Hips;
    // a held foot: where its ankle is in model space
    const held = { R: pose.footR ? (pose.footRw ?? 1) : 0, L: pose.footL ? (pose.footLw ?? 1) : 0 }, ankle = { R: V(), L: V() };
    for (const s in SIDES) if (held[s]) {
      const ft = pose['foot' + s], foot = B[SIDES[s] + 'Foot'], toe = B[SIDES[s] + 'ToeBase'], turn = ft.turn || 0;
      _v1.copy(toe.restWorldP).sub(foot.restWorldP);                                     // ankle to ball, at rest
      _v2.set(ft.at[0] * U, 0, ft.at[1] * U).applyMatrix4(this.basis); _v2.y = foot.restWorldP.y + (ft.lift || 0) * U;
      _v3.copy(_v1).applyQuaternion(this.figureQ(0, turn, 0, _q1)); _v4.copy(_v1).applyQuaternion(this.figureQ(ft.pitch || 0, turn, 0, _q1));
      ankle[s].copy(_v2).add(_v3).sub(_v4);
    }
    const anyHeld = Math.max(held.R, held.L);
    // the hips: where the pose puts them, or as high as keeps the feet on the floor
    if (pose.hipsAt || pose.plant) {
      const at = pose.hipsAt || [0, 0, 0];
      _v1.set(at[0] * U, at[1] * U, at[2] * U).applyMatrix4(this.basis);
      const x = H.restWorldP.x + _v1.x, z = H.restWorldP.z + _v1.z; let y = this.hipsY + _v1.y;
      if (pose.plant) {
        // free legs: the lower foot touches, with the legs as posed
        const drop = s => { const up = B[s + 'UpLeg'], lo = B[s + 'Leg']; _v2.copy(up.restDir).applyQuaternion(moved(up, _q1)); _v3.copy(lo.restDir).applyQuaternion(moved(lo, _q1)); return -(_v2.y * up.len + _v3.y * lo.len); };
        const hipDrop = H.restWorldP.y - B.LeftUpLeg.restWorldP.y;
        const free = this.footY + Math.max(drop('Left'), drop('Right')) + hipDrop + (pose.lift || 0) * U + _v1.y;
        // held feet: as high as both legs reach
        let high = Infinity; moved(H, _q1);
        for (const s in SIDES) if (held[s]) {
          const up = B[SIDES[s] + 'UpLeg'], lo = B[SIDES[s] + 'Leg'], L = (up.len + lo.len) * STRAIGHT;
          _v2.copy(up.restWorldP).sub(H.restWorldP).applyQuaternion(_q1);              // hips to the leg's joint, as the pelvis is turned
          const far = Math.hypot(ankle[s].x - x - _v2.x, ankle[s].z - z - _v2.z);
          high = Math.min(high, ankle[s].y + Math.sqrt(Math.max(0, L * L - far * far)) - _v2.y);
        }
        const planted = anyHeld ? free + (high + _v1.y - free) * anyHeld : free, pw = pose.plant === true ? 1 : pose.plant;
        y += (planted - y) * pw;
      }
      // model space -> the hips' parent space
      _v2.set(x, y, z);
      const local = _v2.applyMatrix4(_m.copy(H.baseM).invert());
      H.bone.position.lerp(local, w);
    }
    if (!anyHeld && !pose.reachR && !pose.reachL) return;
    // where a joint is in model space, with everything above it as posed
    const hipsAt = V().copy(H.bone.position).applyMatrix4(H.baseM), chain = [];
    const place = (b, out) => {
      chain.length = 0; for (let c = b; c.parent; c = c.parent) chain.push(c);
      out.copy(hipsAt);
      for (let i = chain.length - 1; i >= 0; i--) { const c = chain[i]; out.add(_v6.copy(c.restWorldP).sub(c.parent.restWorldP).multiplyScalar((c.parent.child === c && c.parent.stretch || 1) * (c.near || 1)).applyQuaternion(moved(c.parent, _q1))); }
      return out;
    };
    // a two-bone chain from where `up` starts to model-space `goal`, the middle joint toward `pole`
    const reach = (up, lo, goal, pole, k) => {
      const from = place(up, _v1), n = _v2.copy(goal).sub(from), L1 = up.len, L2 = lo.len;
      const d = Math.min(Math.max(n.length(), Math.abs(L1 - L2) + 1e-4), (L1 + L2) * STRAIGHT); n.normalize();
      const cos = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), sin = Math.sqrt(Math.max(0, 1 - cos * cos));
      const p = _v3.copy(pole).addScaledVector(n, -pole.dot(n)); if (p.lengthSq() < 1e-8) p.copy(up.restSide).addScaledVector(n, -up.restSide.dot(n)); p.normalize();
      const a = _v4.copy(n).multiplyScalar(cos).addScaledVector(p, sin);                                           // the upper bone's line
      const c = _v5.copy(n).multiplyScalar(d).addScaledVector(a, -L1).normalize();                                 // the lower bone's line
      const face = (b, line) => {      // b along `line`, its bending side toward the pole
        const s0 = b.restSide, s1 = _v6.copy(p).addScaledVector(line, -p.dot(line)).normalize();
        _m0.makeBasis(b.restDir, s0, V().crossVectors(b.restDir, s0)); _m1.makeBasis(line, s1, V().crossVectors(line, s1));
        setWorld(b, _q1.setFromRotationMatrix(_m1.multiply(_m0.transpose())).multiply(b.restWorldQ), k);
      };
      face(up, a); face(lo, c);
    };
    for (const s in SIDES) if (held[s]) {
      const ft = pose['foot' + s], S = SIDES[s], turn = ft.turn || 0, k = w * held[s];
      const knee = Array.isArray(ft.knee) ? this.toModel(ft.knee, V()) : this.toModel([Math.sin((ft.knee ?? turn) * D2R), 0, Math.cos((ft.knee ?? turn) * D2R)], V());
      reach(B[S + 'UpLeg'], B[S + 'Leg'], ankle[s], knee, k);
      setWorld(B[S + 'Foot'], turned(B[S + 'Foot'], [ft.pitch || 0, turn, 0], _q1), k);
      if (B[S + 'ToeBase']) setWorld(B[S + 'ToeBase'], turned(B[S + 'ToeBase'], [ft.toe || 0, turn, 0], _q1), k);
    }
    for (const s in SIDES) {
      const rc = pose['reach' + s]; if (!rc) continue;
      const S = SIDES[s], k = w * (pose['reach' + s + 'w'] ?? 1), goal = V();
      if (rc.from) { place(B[rc.from], goal); if (rc.off) goal.add(_v2.set(rc.off[0] * U, rc.off[1] * U, rc.off[2] * U).applyMatrix4(this.basis)); }
      else goal.set(rc.at[0] * U, rc.at[1] * U, rc.at[2] * U).applyMatrix4(this.basis);
      const lo = B[S + 'ForeArm'], hand = B[S + 'Hand'], was = Q().copy(hand.worldQ);
      reach(B[S + 'Arm'], lo, goal, this.toModel(rc.pole || [s === 'R' ? 0.5 : -0.5, -0.6, -0.6], V()), k);
      const hd = pose['hand' + s];
      if (rc.wrist && !(hd && hd[0])) { _v2.copy(lo.restDir).applyQuaternion(moved(lo, _q2)); _q1.setFromUnitVectors(hand.restDir, _v2); if (hd && hd[1]) _q1.multiply(_q3.setFromAxisAngle(hand.restDir, hd[1] * D2R)); setWorld(hand, _q1.multiply(hand.restWorldQ), k); }
      else setWorld(hand, was, k);                              // the hand keeps the way it was turned
      for (const b of this.order) if (b.finger && b.finger.side === s) world(b);
    }
  }

  // model-space position of a bone as posed now (after the object's matrices are updated)
  bonePos(name, out) { const b = this.bones[name]; return out.setFromMatrixPosition(b.bone.matrixWorld); }
}

// ---- poses: blend, mirror -------------------------------------------------------------------------------------------
const lerp = (a, b, k) => a + (b - a) * k;
const mixDir = (a, b, k) => { const x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k, z = a[2] + (b[2] - a[2]) * k, l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const mixVec = (a, b, k) => a.map((v, i) => v + ((b[i] ?? 0) - v) * k);
const kneeDir = ft => Array.isArray(ft.knee) ? ft.knee : [Math.sin((ft.knee ?? ft.turn ?? 0) * D2R), 0, Math.cos((ft.knee ?? ft.turn ?? 0) * D2R)];
const mixFoot = (x, y, k) => ({ at: mixVec(x.at, y.at, k), turn: lerp(x.turn || 0, y.turn || 0, k), pitch: lerp(x.pitch || 0, y.pitch || 0, k), toe: lerp(x.toe || 0, y.toe || 0, k), lift: lerp(x.lift || 0, y.lift || 0, k), knee: mixDir(kneeDir(x), kneeDir(y), k) });
const LIMBS = ['armR', 'armL', 'legR', 'legL'];
export function mixPose(a, b, k) { return k <= 0 ? a : k >= 1 ? b : mixFree(a, b, k); }
// (the same with k taken as it comes: below 0 and above 1 it runs on past the two)
function mixFree(a, b, k) {
  const pa = a.plant === true ? 1 : a.plant || 0, pb = b.plant === true ? 1 : b.plant || 0, o = { plant: pa === pb ? a.plant : pa + (pb - pa) * k };
  for (const key of ['hips', 'chest', 'head', 'hipsAt']) { const x = a[key] || (key === 'chest' ? a.hips : key === 'head' ? (a.chest || a.hips) : null), y = b[key] || (key === 'chest' ? b.hips : key === 'head' ? (b.chest || b.hips) : null); if (x || y) o[key] = mixVec(x || [0, 0, 0], y || [0, 0, 0], k); }
  // what only one of the two names is made of what the other leaves it to be
  const between = (p, i) => { const h = p.hips || [0, 0, 0], c = p.chest || h; return p.spine ? p.spine[i] : mixVec(h, c, i ? 0.67 : 0.34); };
  if (a.spine || b.spine) o.spine = [mixVec(between(a, 0), between(b, 0), k), mixVec(between(a, 1), between(b, 1), k)];
  if (a.neck || b.neck) { const nk = p => p.neck || mixVec(p.chest || p.hips || [0, 0, 0], p.head || p.chest || p.hips || [0, 0, 0], 0.5); o.neck = mixVec(nk(a), nk(b), k); }
  for (const key of ['clavR', 'clavL']) if (a[key] || b[key]) o[key] = mixVec(a[key] || [0, 0], b[key] || [0, 0], k);
  for (const key of LIMBS) {
    const x = a[key], y = b[key]; if (!x && !y) continue; if (!x || !y) { o[key] = x || y; continue; }
    o[key] = [mixDir(x[0], y[0], k), mixDir(x[1], y[1], k)];
    if (key.startsWith('arm')) { o[key][2] = lerp(x[2] || 0, y[2] || 0, k); o[key][3] = lerp(x[3] || 0, y[3] || 0, k); }
    else if (Array.isArray(x[2]) && Array.isArray(y[2])) o[key][2] = mixDir(x[2], y[2], k);
    else if (typeof x[2] === 'number' || typeof y[2] === 'number') {      // a foot's turn, from or to one that turns with the hips
      const turn = (p, l) => typeof l[2] === 'number' ? l[2] : Array.isArray(l[2]) ? null : p.hips ? p.hips[1] : 0, fx = turn(a, x), fy = turn(b, y);
      if (fx !== null && fy !== null) o[key][2] = fx + (fy - fx) * k;
    }
  }
  for (const key of ['handR', 'handL']) {
    const x = a[key], y = b[key]; if (!x && !y) continue; if (!x || !y) { o[key] = x || y; continue; }
    o[key] = [x[0] && y[0] ? mixDir(x[0], y[0], k) : (k < 0.5 ? x[0] : y[0]) || null, lerp(x[1] || 0, y[1] || 0, k), lerp(x[2] || 0, y[2] || 0, k), lerp(x[3] || 0, y[3] || 0, k)];
  }
  // a held foot or hand comes in and goes out by its weight, beside whatever the free limb does meanwhile
  for (const key of ['footR', 'footL', 'reachR', 'reachL']) {
    const x = a[key], y = b[key]; if (!x && !y) continue;
    const wx = x ? (a[key + 'w'] ?? 1) : 0, wy = y ? (b[key + 'w'] ?? 1) : 0;
    if (key.startsWith('foot')) o[key] = x && y ? mixFoot(x, y, k) : x || y;
    else o[key] = x && y && x.from === y.from ? { from: x.from, [x.from ? 'off' : 'at']: mixVec(x.from ? x.off || [0, 0, 0] : x.at, y.from ? y.off || [0, 0, 0] : y.at, k), pole: x.pole && y.pole ? mixDir(x.pole, y.pole, k) : x.pole || y.pole } : (k < 0.5 ? x || y : y || x);
    o[key + 'w'] = Math.min(1, Math.max(0, lerp(wx, wy, k)));
  }
  o.lift = (a.lift || 0) + ((b.lift || 0) - (a.lift || 0)) * k;
  if (a.turn || b.turn) o.turn = lerp(a.turn || 0, b.turn || 0, k);
  if (a.sword && b.sword && a.sword.on === 'air' && b.sword.on === 'air') { o.sword = { on: 'air' }; for (const f of ['spin', 'radius', 'height', 'ahead', 'tilt', 'side']) o.sword[f] = lerp(a.sword[f] || 0, b.sword[f] || 0, k); }
  else if (a.sword && b.sword && a.sword.on === 'hand' && b.sword.on === 'hand' && !a.sword.left === !b.sword.left) o.sword = { on: 'hand', left: a.sword.left, dir: mixDir(a.sword.dir, b.sword.dir, k) };      // (a blade in the hand swings from one key to the next)
  else if (a.sword || b.sword) o.sword = k < 0.5 ? (a.sword || b.sword) : (b.sword || a.sword);
  return o;
}
const flipDir = d => [-d[0], d[1], d[2]];
const flipName = n => n.startsWith('Right') ? 'Left' + n.slice(5) : n.startsWith('Left') ? 'Right' + n.slice(4) : n;
export function mirrorPose(p) {
  const o = { ...p };
  for (const key of ['hips', 'chest', 'head', 'neck']) if (p[key]) o[key] = [p[key][0], -p[key][1], -p[key][2]];
  if (p.spine) o.spine = p.spine.map(s => [s[0], -s[1], -s[2]]);
  if (p.hipsAt) o.hipsAt = [-p.hipsAt[0], p.hipsAt[1], p.hipsAt[2]];
  if (p.turn) o.turn = -p.turn;
  const sw = (a, b, how) => { if (p[a]) o[b] = how(p[a]); else delete o[b]; if (p[a + 'w'] !== undefined) o[b + 'w'] = p[a + 'w']; else delete o[b + 'w']; };
  const limb = l => l.map(d => Array.isArray(d) ? flipDir(d) : -d), same = c => c.slice();
  const hand = h => [h[0] ? flipDir(h[0]) : null, -(h[1] || 0), h[2] || 0, h[3] || 0];
  const foot = f => ({ ...f, at: [-f.at[0], f.at[1]], turn: -(f.turn || 0), knee: Array.isArray(f.knee) ? flipDir(f.knee) : f.knee === undefined ? undefined : -f.knee });
  const reach = r => ({ ...r, ...(r.from ? { from: flipName(r.from) } : {}), ...(r.at ? { at: flipDir(r.at) } : {}), ...(r.off ? { off: flipDir(r.off) } : {}), ...(r.pole ? { pole: flipDir(r.pole) } : {}) });
  for (const [a, b] of [['R', 'L'], ['L', 'R']]) { sw('arm' + a, 'arm' + b, limb); sw('leg' + a, 'leg' + b, limb); sw('clav' + a, 'clav' + b, same); sw('hand' + a, 'hand' + b, hand); sw('foot' + a, 'foot' + b, foot); sw('reach' + a, 'reach' + b, reach); }
  return o;
}
// a pose from keys [[time, pose], ...] at time t (smooth in and out of each key)
export function keyed(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) { const k = (t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]); return mixPose(keys[i - 1][1], keys[i][1], k * k * (3 - 2 * k)); }
  return keys[keys.length - 1][1];
}
// The same keys as one flowing move: through every key without a halt at it (a key marked [time, pose, 1] is come to
// rest at). Each stretch is a cubic that leaves a key as the keys either side of it lie, so nothing changes speed
// sharply; the first and the last key are rests.
const slopes = (keys, i) => {      // the weights of the four keys round the stretch i-1 .. i at time t
  const n = keys.length, t0 = keys[Math.max(0, i - 2)][0], t1 = keys[i - 1][0], t2 = keys[i][0], t3 = keys[Math.min(n - 1, i + 1)][0];
  return { h: t2 - t1, in: i - 1 === 0 || keys[i - 1][2] ? 0 : 1 / (t2 - t0), out: i === n - 1 || keys[i][2] ? 0 : 1 / (t3 - t1) };
};
const hermite = (keys, t) => {
  for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) {
    const { h, in: m1, out: m2 } = slopes(keys, i), s = (t - keys[i - 1][0]) / h, s2 = s * s, s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1, h10 = (s3 - 2 * s2 + s) * h, h01 = -2 * s3 + 3 * s2, h11 = (s3 - s2) * h;
    return { i, w: [-h10 * m1, h00 - h11 * m2, h01 + h10 * m1, h11 * m2] };      // for keys i-2, i-1, i, i+1
  }
  return null;
};
export function flow(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  const q = hermite(keys, t); if (!q) return keys[keys.length - 1][1];
  const { i, w } = q, A = w[1] + w[2], B = w[0] + w[3], inner = mixFree(keys[i - 1][1], keys[i][1], w[2] / A);
  if (Math.abs(B) < 1e-6) return inner;
  return mixFree(inner, mixFree(keys[Math.max(0, i - 2)][1], keys[Math.min(keys.length - 1, i + 1)][1], w[3] / B), B);
}
// a number or a list of numbers along keys [[time, value, rest?], ...] in the same way
export function curve(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  const q = hermite(keys, t); if (!q) return keys[keys.length - 1][1];
  const { i, w } = q, a = keys[Math.max(0, i - 2)][1], b = keys[i - 1][1], c = keys[i][1], d = keys[Math.min(keys.length - 1, i + 1)][1];
  return Array.isArray(b) ? b.map((_, j) => w[0] * a[j] + w[1] * b[j] + w[2] * c[j] + w[3] * d[j]) : w[0] * a + w[1] * b + w[2] * c + w[3] * d;
}
// a value that goes round: keys [[x, v], ...] with x rising within 0 to 1 and v a number or a list of numbers, read at
// any x; smooth through every key, and the last key runs on into the first
export function loop(keys, x) {
  const n = keys.length; x -= Math.floor(x);
  let i = n - 1; for (let j = 0; j < n; j++) if (x < keys[j][0]) { i = j - 1; break; }
  const K = j => { const w = Math.floor(j / n), q = keys[j - w * n]; return [q[0] + w, q[1]]; };
  const [x0, v0] = K(i - 1), [x1, v1] = K(i), [x2, v2] = K(i + 1), [x3, v3] = K(i + 2);
  const t = (x - x1) / (x2 - x1), h = x2 - x1, t2 = t * t, t3 = t2 * t;
  const at = (a, b, c, d) => { const m1 = (c - a) / (x2 - x0) * h, m2 = (d - b) / (x3 - x1) * h; return (2 * t3 - 3 * t2 + 1) * b + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * c + (t3 - t2) * m2; };
  return Array.isArray(v1) ? v1.map((_, j) => at(v0[j], v1[j], v2[j], v3[j])) : at(v0, v1, v2, v3);
}
