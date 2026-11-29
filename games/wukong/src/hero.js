// Hero visual: rigged Tripo model + clips, procedural staff, two-handed staff posing via arm IK.
import * as THREE from 'three';
import { clone as skeletonClone } from '../lib/jsm/utils/SkeletonUtils.js';
import { clamp, lerp, smoothstep } from './rng.js';
import { buildSourceStaff } from './staff-source.js';
import { buildSourceGourd } from './gourd-source.js';
import {restoreStaffArmOwner,resetStaffArmOwner,composeStaffArmOwner,ownsStaffArmAim} from './staff-arm-owner.js';

const B = (n) => 'mixamorig' + n;   // GLTFLoader strips the ':' from "mixamorig:Hips"
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _m1 = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

// ---- staff ------------------------------------------------------------------------------------------
// Local frame: +Y along the shaft toward the "head" end, origin at the centre. Length ~1.95 m.
export function buildStaff() {
  return buildSourceStaff();
}
export function buildLegacyStaff() {
  const g = new THREE.Group(); g.name = 'staff';
  const bronze = new THREE.MeshStandardMaterial({ color: 0x2a2118, roughness: 0.55, metalness: 0.45 });       // dark bronze shaft
  const gold = new THREE.MeshStandardMaterial({ color: 0x8a6c2c, roughness: 0.42, metalness: 0.9 });
  const L = 2.25, R = 0.027;                        // about 1.3 times his height
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L * 0.86, 10), bronze); g.add(shaft);
  for (const s of [1, -1]) { const cap = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.9, R * 1.15, L * 0.12, 12), gold); cap.position.y = s * L * 0.44; if (s < 0) cap.rotation.x = Math.PI; g.add(cap);
    for (const k of [0.385, 0.44, 0.495]) { const band = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.55, R * 1.55, 0.02, 12), gold); band.position.y = s * L * k; g.add(band); } }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  g.userData.length = L;
  return g;
}

// Flattened jade vessel with a short neck, as seen in the clearer rear outfit footage.
export function buildGourd() { return buildSourceGourd(); }
export function buildLegacyGourd() {
  const g = new THREE.Group(); g.name = 'gourd';
  const glaze = new THREE.MeshStandardMaterial({ color: 0x78b9ad, roughness: 0.31, metalness: 0.0, envMapIntensity: 0.8 });
  const prof = [[0,0],[0.04,0.006],[0.075,0.025],[0.10,0.06],[0.112,0.105],[0.104,0.15],[0.075,0.195],[0.035,0.215],[0.020,0.226],[0.019,0.245],[0,0.25]];
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([x,y]) => new THREE.Vector2(x,y)),48),glaze);
  body.scale.x = 0.48; body.position.y = -0.125; g.add(body);
  // Low relief on the outward (-X) face; the precise engraved motif remains an approximation.
  const relief = new THREE.MeshStandardMaterial({color:0x639f94,roughness:0.36,metalness:0});
  for(let petal=0;petal<6;petal++) {
    const a=petal*Math.PI/3,points=[];
    for(let i=0;i<=24;i++) {
      const t=i*Math.PI/12;
      const yy=-0.02+Math.sin(a)*0.035+Math.cos(a)*Math.sin(t)*0.017+Math.sin(a)*Math.cos(t)*0.028;
      const zz=Math.cos(a)*0.035-Math.sin(a)*Math.sin(t)*0.017+Math.cos(a)*Math.cos(t)*0.028;
      const xx=-0.052*Math.sqrt(Math.max(0.1,1-zz*zz/0.0125-(yy+0.02)*(yy+0.02)/0.0132))-0.001;
      points.push(new THREE.Vector3(xx,yy,zz));
    }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),24,0.0014,4,false),relief));
  }
  const cord = new THREE.Mesh(new THREE.TorusGeometry(0.021,0.004,6,24),new THREE.MeshStandardMaterial({color:0x963b28,roughness:0.8}));
  cord.rotation.x=Math.PI/2;cord.position.y=0.105;g.add(cord);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}


// Binding-time accessory correction. Source rear views show the vessel at the
// left waist; retain its existing distance from the model's sagittal plane.
// This changes only a procedural attachment, never the mesh, rig or animation.
export function placeGourdOnLeftWaist(scene, bones, gourd) {
  if (gourd?.userData?.leftWaistBinding) return gourd.userData.leftWaistBinding;
  if (!scene?.isObject3D || !bones.LeftUpLeg || !bones.RightUpLeg || gourd?.parent !== scene)
    throw new Error('Left-waist binding requires the actual rest rig and scene-owned vessel');
  scene.updateWorldMatrix(true, true);
  const left = scene.worldToLocal(bones.LeftUpLeg.getWorldPosition(new THREE.Vector3()));
  const right = scene.worldToLocal(bones.RightUpLeg.getWorldPosition(new THREE.Vector3()));
  const normal = right.clone().sub(left).normalize(), centre = left.clone().add(right).multiplyScalar(.5);
  if (![...normal.toArray(), ...centre.toArray(), ...gourd.position.toArray()].every(Number.isFinite) || normal.lengthSq() < .99)
    throw new Error('Invalid anatomical waist frame');
  const before = gourd.position.clone(), beforeQuaternion = gourd.quaternion.clone();
  const toSpine = new THREE.Matrix4().copy(bones.Spine.matrixWorld).invert().multiply(scene.matrixWorld);
  const originalLocalMatrix = toSpine.multiply(new THREE.Matrix4().compose(before,beforeQuaternion,gourd.scale));
  const originalLocalPosition=new THREE.Vector3(), originalLocalQuaternion=new THREE.Quaternion(), originalLocalScale=new THREE.Vector3();
  originalLocalMatrix.decompose(originalLocalPosition,originalLocalQuaternion,originalLocalScale);
  const signed = before.clone().sub(centre).dot(normal);
  if (signed > 0) {
    gourd.position.addScaledVector(normal, -2 * signed);
    // Conjugating by the sagittal reflection mirrors the existing tilt with a
    // proper rotation (determinant+1). No negative scale or reversed winding.
    const n = normal, reflection = new THREE.Matrix4().set(
      1-2*n.x*n.x, -2*n.x*n.y, -2*n.x*n.z, 0,
      -2*n.y*n.x, 1-2*n.y*n.y, -2*n.y*n.z, 0,
      -2*n.z*n.x, -2*n.z*n.y, 1-2*n.z*n.z, 0,
      0, 0, 0, 1);
    const rotation = new THREE.Matrix4().makeRotationFromQuaternion(gourd.quaternion);
    rotation.premultiply(reflection).multiply(reflection);
    gourd.quaternion.setFromRotationMatrix(rotation).normalize();
  }
  gourd.updateMatrix();
  return gourd.userData.leftWaistBinding = {
    version: 1, modelOwnedRestFrame: true, before: before.toArray(), after: gourd.position.toArray(),
    originalLocalPosition: originalLocalPosition.toArray(), originalLocalQuaternion: originalLocalQuaternion.toArray(), originalLocalScale:originalLocalScale.toArray(),
    sagittalNormal: normal.toArray(), sagittalCentre: centre.toArray(), beforeSide: signed,
    afterSide: gourd.position.clone().sub(centre).dot(normal),
    geometryAndMaterialUnchanged: true, sourcePlacementIsInferred: true
  };
}

// ---- clip preparation -------------------------------------------------------------------------------
function stripRootMotion(clip, keepY = true, restXZ = null) {
  for (const tr of clip.tracks) {
    if (tr.name.endsWith('Hips.position')) {
      const v = tr.values;
      const x = restXZ ? restXZ.x : v[0], z = restXZ ? restXZ.z : v[2];
      for (let i = 0; i < v.length; i += 3) { v[i] = x; v[i + 2] = z; if (!keepY) v[i + 1] = v[1]; }
    }
  }
  return clip;
}

export function prepareClips(raw, referenceRig = null) {
  let restXZ = null;
  if (referenceRig) {
    const hips = referenceRig.getObjectByName(B('Hips')) || referenceRig.getObjectByName('mixamorig:Hips') || referenceRig.getObjectByName('Hips');
    if (!hips || !Number.isFinite(hips.position.x) || !Number.isFinite(hips.position.z)) throw new Error('Clip rebasing needs the reference rig rest Hips position');
    // Clip translations are local bone coordinates. Keep all locomotion clips on the same rest anchor,
    // rather than freezing an unrelated initial offset from each exported animation; retain the Y bob.
    restXZ = { x: hips.position.x, z: hips.position.z };
  }
  const clips = {};
  for (const name in raw) {
    const c = raw[name].clone(); c.name = name;
    stripRootMotion(c, true, restXZ);
    clips[name] = c;
  }
  return clips;
}

// Staff pose keyframes are written in the hero frame: r = right, u = up, f = forward (metres from the feet),
// yaw/pitch in degrees for the direction of the staff's head end (yaw 0 = forward, +90 = right; pitch + = up).
function staffDir(yawDeg, pitchDeg, out) {
  const y = yawDeg * Math.PI / 180, p = pitchDeg * Math.PI / 180;
  return out.set(Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));   // local: x right, y up, -z forward
}

export class HeroModel {
  constructor(gltfScene, clips, { scale = 0.97, staff = true, shadow = true, faceRot = -Math.PI / 2, gourd = false } = {}) {
    this.root = new THREE.Group(); this.root.name = 'hero';
    this.tilt = new THREE.Group(); this.root.add(this.tilt);              // lean / roll / hop layer
    this.inner = new THREE.Group(); this.tilt.add(this.inner);
    this.inner.rotation.y = faceRot;                                       // Tripo rigs face -X (hero) or +X (wolf); game forward is -Z
    this.inner.scale.setScalar(scale);
    this.scene = gltfScene; this.inner.add(gltfScene);
    this.meshes = [];
    this.bones = {};
    gltfScene.traverse((o) => { if (o.isBone) this.bones[o.name.replace(/^mixamorig:?/, '')] = o; });
    if (gourd && this.bones.Spine && !gltfScene.getObjectByName('gourd')) {
      // the pale turquoise vessel slung at the small of the back (a separate accessory riding the spine bone)
      const gd = buildGourd(); gd.position.set(-0.165, 1.03, 0.07); gd.rotation.set(0.25, 0, 0.35);       // rig space: +X is the chest side
      gltfScene.add(gd); gltfScene.updateMatrixWorld(true); placeGourdOnLeftWaist(gltfScene, this.bones, gd); this.bones.Spine.attach(gd);
    }
    // Collect after adding accessories so Cloud Step and clone material passes include the vessel too.
    gltfScene.traverse((o) => {
      if (o.isMesh) { o.frustumCulled = false; o.castShadow = shadow; o.receiveShadow = false; this.meshes.push(o); }
    });
    this.mixer = new THREE.AnimationMixer(gltfScene);
    this.actions = {};
    for (const name in clips) {
      const a = this.mixer.clipAction(clips[name]); a.enabled = true; a.setEffectiveWeight(0); a.play(); a.paused = false;
      this.actions[name] = a;
    }
    this.weights = {}; this.targets = {}; this.fadeRate = 10;
    for (const n in this.actions) { this.weights[n] = 0; this.targets[n] = 0; }
    this.current = null;
    this.heading = 0;
    // staff
    this.staff = staff ? buildStaff() : null;
    if (this.staff) this.root.add(this.staff);
    const poseLengthScale=this.staff ? (this.staff.userData.poseReferenceLength ?? this.staff.userData.length)/this.staff.userData.length : 1;
    this.staffPose = { grip: new THREE.Vector3(0.32, 0.95, 0.1), dir: new THREE.Vector3(0, 1, 0), gripT: 0.0, twoHand: 0, leftT: -0.45*poseLengthScale, rightHand: 1 };
    this.staffTarget = { grip: new THREE.Vector3(), dir: new THREE.Vector3(), gripT: 0, twoHand: 0, leftT: -0.45, rightHand: 1 };
    this.staffBlend = 14;         // how quickly the staff follows its target pose
    this.armIK = 1;               // 0 = arms from the clip, 1 = hands on the staff
    this.lean = 0; this.roll = 0; this.hop = 0; this.spin = 0; this.crouch = 0;
    this.tmpHandR = new THREE.Vector3(); this.tmpHandL = new THREE.Vector3();
    this.staffTip = new THREE.Vector3(); this.staffTail = new THREE.Vector3();
    this.armLen = null;
    this.bodyPose = null; this._bodyRestore = null; this._bodyPlant = null;
  }

  static cloneFrom(src, clips, opts) {
    const scene = skeletonClone(src.scene);
    return new HeroModel(scene, clips, opts);
  }

  setHeading(phi) { this.heading = phi; this.root.rotation.y = -phi; }

  // Cross-fade the base clip. opts: {fade, timeScale, loop, at (restart time)}
  play(name, { fade = 0.15, timeScale = 1, loop = true, at = null, clamp = true } = {}) {
    const a = this.actions[name]; if (!a) return;
    if (this.current !== name || at !== null) {
      a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      a.clampWhenFinished = clamp;
      if (at !== null) { a.time = at; a.paused = false; a.enabled = true; }
      else if (!loop) { a.reset(); }
      this.current = name;
    }
    a.timeScale = timeScale;
    this.fadeRate = fade > 0 ? 1 / fade : 1000;
    for (const n in this.targets) this.targets[n] = n === name ? 1 : 0;
  }
  // Sample the authored pose on the gameplay state's clock; mixer dt must not move it past the hit phase.
  sampleClip(name, time, { fade = 0.06 } = {}) {
    const clip = this.actions[name]?.getClip();
    if (!clip || !Number.isFinite(time)) return;
    this.play(name, { fade, loop: false, timeScale: 0, at: clamp(time, 0, clip.duration) });
  }
  clipTime(name) { return this.actions[name] ? this.actions[name].time : 0; }
  clipDuration(name) { return this.actions[name] ? this.actions[name].getClip().duration : 0; }

  setStaffPose(r, u, f, yaw, pitch, { gripT = 0, twoHand = 0, leftT = -0.45, rightHand = null, blend = 14 } = {}) {
    this.staffTarget.grip.set(r, u, -f);
    staffDir(yaw, pitch, this.staffTarget.dir);
    const poseLengthScale=(this.staff?.userData.poseReferenceLength ?? this.staff?.userData.length ?? 1)/(this.staff?.userData.length ?? 1);
    this.staffTarget.gripT = gripT*poseLengthScale; this.staffTarget.twoHand = twoHand; this.staffTarget.leftT = leftT*poseLengthScale; this.staffTarget.rightHand = rightHand ?? 1; if (rightHand === null) this.staffPose.rightHand = 1;
    this.staffBlend = blend;
  }
  snapStaff() { const p = this.staffPose, t = this.staffTarget; p.grip.copy(t.grip); p.dir.copy(t.dir); p.gripT = t.gripT; p.twoHand = t.twoHand; p.leftT = t.leftT; p.rightHand = t.rightHand; }

  resetStaffArmOwner() { resetStaffArmOwner(this); this._restoreArmClipPose(); }

  _restoreArmClipPose() {
    if (this._armClipRestore) for (const [bone, quaternion] of this._armClipRestore) bone.quaternion.copy(quaternion);
    this._armClipRestore = null;
  }

  _captureArmClipPose() {
    this._armClipRestore = ['LeftArm','LeftForeArm','LeftHand','RightArm','RightForeArm','RightHand']
      .filter(name => this.bones[name]).map(name => [this.bones[name], this.bones[name].quaternion.clone()]);
  }

  update(dt) {
    restoreStaffArmOwner(this);
    this._restoreArmClipPose();
    this._restoreBodyPose();
    // base clips
    let sum = 0;
    for (const n in this.weights) {
      const w = this.weights[n], t = this.targets[n];
      const nw = w + clamp(t - w, -this.fadeRate * dt, this.fadeRate * dt);
      this.weights[n] = nw; sum += nw;
    }
    for (const n in this.weights) this.actions[n].setEffectiveWeight(sum > 0 ? this.weights[n] / sum : 0);
    this.mixer.update(dt);
    // whole-body procedural layer
    this.tilt.rotation.set(this.lean, this.spin, this.roll, 'YXZ');
    this.tilt.position.y = this.hop - this.crouch * 0.25;
    this.root.updateMatrixWorld(true);
    this._applyBodyPose();
    if (this.staff) { this._captureArmClipPose(); this._updateStaff(dt); }
    if (this.staffArmOwnerEnabled) composeStaffArmOwner(this, dt, this.staffArmToken);
  }

  _restoreBodyPose() {
    // Mixer tracks need not animate every bone. Remove our previous local
    // overlay before sampling the next authored clip, including dt=0/reset.
    if (this._bodyRestore) for (const row of this._bodyRestore) {
      row.bone.position.copy(row.position); row.bone.quaternion.copy(row.quaternion);
    }
    this._bodyRestore = null;
  }

  _stanceSoles() {
    if (!this._stanceSamples) {
      this._stanceSamples = {};
      for (const side of ['Left', 'Right']) {
        const rows = [];
        for (const mesh of this.meshes) {
          if (!mesh.isSkinnedMesh) continue;
          const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
          const joints = new Set(mesh.skeleton.bones.flatMap((b, i) => new RegExp(side + '(Foot|Toe)').test(b.name) ? [i] : []));
          const indices = [];
          for (let i = 0; i < si.count; i++) {
            let w = 0; for (let j = 0; j < 4; j++) if (joints.has(si.getComponent(i, j))) w += sw.getComponent(i, j);
            if (w > 0.5) indices.push(i);
          }
          indices.sort((a, b) => g.attributes.position.getY(a) - g.attributes.position.getY(b));
          if (indices.length) rows.push({ mesh, indices });
        }
        this._stanceSamples[side] = rows;
      }
    }
    const out = {}, point = new THREE.Vector3();
    for (const side of ['Left', 'Right']) {
      let min = Infinity;
      for (const { mesh, indices } of this._stanceSamples[side]) {
        mesh.skeleton.update();
        for (const i of indices) { mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld); min = Math.min(min, point.y); }
      }
      out[side] = min;
    }
    return out;
  }

  _stanceLeg(side, target, orientation, forward, right) {
    const upper = this.bones[side + 'UpLeg'], lower = this.bones[side + 'Leg'], foot = this.bones[side + 'Foot'];
    if (!upper || !lower || !foot) return null;
    const hip = upper.getWorldPosition(new THREE.Vector3()), oldKnee = lower.getWorldPosition(new THREE.Vector3());
    const oldFoot = foot.getWorldPosition(new THREE.Vector3()), a = hip.distanceTo(oldKnee), b = oldKnee.distanceTo(oldFoot);
    const direction = target.clone().sub(hip), wanted = direction.length();
    const length = clamp(wanted, Math.abs(a - b) + 0.003, (a + b) * 0.995);
    if (wanted < 1e-6 || !(a > 0 && b > 0)) return null;
    direction.multiplyScalar(1 / wanted);
    const x = (a * a - b * b + length * length) / (2 * length), height = Math.sqrt(Math.max(0, a * a - x * x));
    const pole = forward.clone().addScaledVector(right, side === 'Left' ? -0.12 : 0.12);
    pole.addScaledVector(direction, -pole.dot(direction));
    if (pole.lengthSq() < 1e-8) pole.copy(oldKnee).sub(hip).addScaledVector(direction, -oldKnee.clone().sub(hip).dot(direction));
    pole.normalize();
    const knee = hip.clone().addScaledVector(direction, x).addScaledVector(pole, height);
    this._aimY(upper, knee.clone().sub(hip).normalize(), 1);
    const nowKnee = lower.getWorldPosition(new THREE.Vector3()), goal = hip.clone().addScaledVector(direction, length);
    this._aimY(lower, goal.sub(nowKnee).normalize(), 1);
    const parent = foot.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    foot.quaternion.copy(parent.multiply(orientation)); foot.updateMatrixWorld(true);
    const actual = foot.getWorldPosition(new THREE.Vector3());
    const bend = Math.acos(clamp(hip.clone().sub(nowKnee).normalize().dot(actual.clone().sub(nowKnee).normalize()), -1, 1));
    return { target: target.toArray(), actual: actual.toArray(), reachError: Math.max(0, wanted - length), kneeAngle: bend * 180 / Math.PI };
  }

  _applyBodyPose() {
    const pose = this.bodyPose, hips = this.bones.Hips;
    if (!pose || this.armIK < 0.95 || !hips || !this.bones.LeftFoot || !this.bones.RightFoot) { this._bodyPlant = null; this.bodyPoseInfo = null; return; }
    const affected = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
    this._bodyRestore = affected.flatMap(name => this.bones[name] ? [{ bone: this.bones[name], position: this.bones[name].position.clone(), quaternion: this.bones[name].quaternion.clone() }] : []);
    this.root.updateMatrixWorld(true);
    const baseSoles = this._stanceSoles(), base = {};
    for (const side of ['Left', 'Right']) {
      const foot = this.bones[side + 'Foot'];
      base[side] = { position: foot.getWorldPosition(new THREE.Vector3()), quaternion: foot.getWorldQuaternion(new THREE.Quaternion()) };
    }
    if (!this._bodyPlant || this._bodyPlant.key !== pose.key) this._bodyPlant = { key: pose.key, feet: null };
    const rotation = this.tilt.getWorldQuaternion(new THREE.Quaternion());
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation).setY(0).normalize();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(rotation).setY(0).normalize();
    const goals = {}, orientation = {}, soleGoals = {};
    for (const side of ['Left', 'Right']) {
      const sign = side === 'Left' ? -1 : 1, free = pose.freeSide === side ? (pose.freeLift || 0) : 0;
      goals[side] = base[side].position.clone().addScaledVector(right, sign * (pose.width || 0))
        .addScaledVector(forward, side === 'Left' ? (pose.front || 0) : -(pose.back || 0));
      goals[side].y += free;
      orientation[side] = base[side].quaternion.clone();
      soleGoals[side] = Math.max(0.004, baseSoles[side]) + free;
    }
    if (pose.plant && pose.phase >= pose.plantAt && !this._bodyPlant.feet) {
      this._bodyPlant.feet = Object.fromEntries(['Left', 'Right'].map(side => [side, { position: goals[side].clone(), quaternion: orientation[side].clone(), sole: soleGoals[side] }]));
      this._bodyPlant.spin = this.spin;
    }
    if (this._bodyPlant.feet) for (const side of ['Left', 'Right']) {
      if (pose.freeSide && pose.freeSide === side) continue;
      const fixed = this._bodyPlant.feet[side]; goals[side].copy(fixed.position); orientation[side].copy(fixed.quaternion); soleGoals[side] = fixed.sole;
      if (pose.pivot) orientation[side].premultiply(new THREE.Quaternion().setFromAxisAngle(UP, this.spin - this._bodyPlant.spin));
    }
    const hipBefore = hips.getWorldPosition(new THREE.Vector3()), hipGoal = hipBefore.clone().addScaledVector(UP, -(pose.drop || 0));
    hipGoal.addScaledVector(right, pose.lateral || 0).addScaledVector(forward, pose.forward || 0);
    if (pose.supportBias && pose.freeSide) {
      const support = goals[pose.freeSide === 'Left' ? 'Right' : 'Left'];
      hipGoal.x = lerp(hipGoal.x, support.x, pose.supportBias); hipGoal.z = lerp(hipGoal.z, support.z, pose.supportBias);
    }
    hips.position.copy(hips.parent.worldToLocal(hipGoal)); hips.updateMatrixWorld(true);
    // Correct the generic clip's nearly horizontal folded spine while retaining
    // its axial twist. Knee/hip lowering supplies the source's low stance.
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(forward, pose.torsoLean || 0.2).normalize();
    for (const name of ['Spine', 'Spine1', 'Spine2']) if (this.bones[name]) this._aimY(this.bones[name], up, pose.torsoWeight ?? 0.75);
    if (this.bones.Neck) this._aimY(this.bones.Neck, up, (pose.torsoWeight ?? 0.75) * 0.55);
    const legs = {};
    for (const side of ['Left', 'Right']) legs[side] = this._stanceLeg(side, goals[side], orientation[side], forward, right);
    // Every foot/toe-weighted vertex decides ground correction; no character root is
    // lowered, no ankle is lengthened, and swing feet keep their positive lift.
    let finalSoles = null;
    for (let iteration = 0; iteration < 2; iteration++) {
      this.root.updateMatrixWorld(true); const soles = this._stanceSoles();
      let changed = false;
      for (const side of ['Left', 'Right']) {
        const delta = clamp(soleGoals[side] - soles[side], -0.06, 0.06);
        if (Math.abs(delta) < 1e-5) continue;
        changed = true;
        goals[side].y += delta; legs[side] = this._stanceLeg(side, goals[side], orientation[side], forward, right);
      }
      if (!changed) { finalSoles = soles; break; }
    }
    this.root.updateMatrixWorld(true);
    this.bodyPoseInfo = { drop: pose.drop, hipsBefore: hipBefore.toArray(), hipsAfter: hips.getWorldPosition(new THREE.Vector3()).toArray(), soles: finalSoles || this._stanceSoles(), baseSoles, legs };
  }

  _updateStaff(dt) {
    const p = this.staffPose, t = this.staffTarget, k = 1 - Math.exp(-this.staffBlend * dt);
    p.grip.lerp(t.grip, k);
    p.dir.lerp(t.dir, k).normalize();
    p.gripT = lerp(p.gripT, t.gripT, k); p.twoHand = lerp(p.twoHand, t.twoHand, k); p.leftT = lerp(p.leftT, t.leftT, k); p.rightHand = lerp(p.rightHand, t.rightHand, k);
    // staff transform in root space (follows tilt so leaning carries the staff)
    const L = this.staff.userData.length;
    _q1.setFromUnitVectors(UP, p.dir);
    _v1.copy(p.grip).addScaledVector(p.dir, -p.gripT * L);     // staff centre
    _m1.compose(_v1, _q1, _v2.set(1, 1, 1));
    _m1.premultiply(this.tilt.matrix);
    _m1.decompose(this.staff.position, this.staff.quaternion, this.staff.scale);
    this.staff.updateMatrixWorld(true);
    this.staffTip.set(0, L * 0.5, 0).applyMatrix4(this.staff.matrixWorld);
    this.staffTail.set(0, -L * 0.5, 0).applyMatrix4(this.staff.matrixWorld);
    this._clearStaffHead();
    if (this.armIK > 0.01) {
      // Q3 briefly transfers the staff to the left hand while the right hand
      // releases/regrips. Default rightHand=1 preserves the other actions.
      const leftPrimary = (t.rightHand < 0.5 || p.rightHand < 0.99) && p.twoHand > 0.9 && t.twoHand > 0.5;
      const solve = side => {
        const left = side === 'Left', weight = left ? p.twoHand : p.rightHand;
        if (weight <= 0.01 || (left ? t.twoHand : t.rightHand) <= 0.5) return;
        const target = left ? this.tmpHandL : this.tmpHandR;
        target.set(0, (p.gripT + (left ? p.leftT : 0)) * L, 0).applyMatrix4(this.staff.matrixWorld);
        this._ikArm(side, target, this.armIK * weight);
      };
      const primary = leftPrimary ? 'Left' : 'Right';
      solve(primary);
      const target = leftPrimary ? this.tmpHandL : this.tmpHandR, hand = this.bones[primary + 'Hand'];
      const weight = leftPrimary ? p.twoHand : p.rightHand;
      if (hand && this.armIK > 0.99 && weight > 0.99) {
        hand.getWorldPosition(_v2); _v3.copy(_v2).sub(target);
        if (_v3.lengthSq() > 0.0025) {
          this.root.getWorldQuaternion(_q3).invert(); _v4.copy(_v3).applyQuaternion(_q3);
          this.staff.position.add(_v4); this.staff.updateMatrixWorld(true);
          this.staffTip.add(_v3); this.staffTail.add(_v3); target.copy(_v2);
        }
      }
      solve(leftPrimary ? 'Right' : 'Left');
      if (this.freeLeftHand) {
        this.tmpFreeLeft ??= new THREE.Vector3();
        this.tmpFreeLeft.copy(this.freeLeftHand).applyMatrix4(this.tilt.matrix).applyMatrix4(this.root.matrixWorld);
        this._ikArm('Left', this.tmpFreeLeft, this.armIK * (1 - smoothstep(0.15, 0.70, p.twoHand)));
      }
      if (this.freeRightHand) {
        // Keep the released hand at the source's open waist-side gesture,
        // rather than inheriting the generic slash clip's overhead arm.
        this.tmpFreeRight ??= new THREE.Vector3();
        this.tmpFreeRight.copy(this.freeRightHand).applyMatrix4(this.tilt.matrix).applyMatrix4(this.root.matrixWorld);
        this._ikArm('Right', this.tmpFreeRight, this.armIK * (1 - smoothstep(0.15, 0.70, p.rightHand)));
      }
    }
  }

  _headBounds() {
    if (this._headShape !== undefined) return this._headShape;
    const head = this.bones.Head;
    if (!head) return (this._headShape = null);
    const points = [], point = new THREE.Vector3();
    head.updateWorldMatrix(true, false);
    const inverse = head.matrixWorld.clone().invert();
    for (const mesh of this.meshes) {
      if (!mesh.isSkinnedMesh) continue;
      mesh.skeleton.update();
      const joints = mesh.geometry.attributes.skinIndex, weights = mesh.geometry.attributes.skinWeight;
      const headJoints = new Set(mesh.skeleton.bones.flatMap((bone, index) => /Head/.test(bone.name) ? [index] : []));
      if (!headJoints.size) continue;
      for (let i = 0; i < joints.count; i++) {
        let influence = 0;
        for (let j = 0; j < 4; j++) if (headJoints.has(joints.getComponent(i, j))) influence += weights.getComponent(i, j);
        if (influence < 0.25) continue;
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
        points.push(point.clone());
      }
    }
    this._headShape = points.length ? { head, sphere: new THREE.Sphere().setFromPoints(points), vertices: points.length } : null;
    return this._headShape;
  }

  _clearStaffHead() {
    const shape = this._headBounds(), rightArm = this.bones.RightArm, leftArm = this.bones.LeftArm;
    if (!shape || !rightArm || !this.bones.RightHand || !this.bones.RightForeArm) return;
    const p = this.staffPose, L = this.staff.userData.length;
    const center = shape.sphere.center.clone().applyMatrix4(shape.head.matrixWorld);
    const headRadius = shape.sphere.radius * shape.head.matrixWorld.getMaxScaleOnAxis();
    const shaftRadius = this.staff.userData.maximumRadius ?? 0.027;
    let clearance = headRadius + shaftRadius + 0.015;
    const direction = this.staffTip.clone().sub(this.staffTail).normalize();
    const original = new THREE.Vector3(0, p.gripT * L, 0).applyMatrix4(this.staff.matrixWorld);
    const shoulder = rightArm.getWorldPosition(new THREE.Vector3());
    const reach = (shoulder.distanceTo(this.bones.RightForeArm.getWorldPosition(new THREE.Vector3()))
      + this.bones.RightForeArm.getWorldPosition(new THREE.Vector3()).distanceTo(this.bones.RightHand.getWorldPosition(new THREE.Vector3()))) * 0.985;
    const right = p.rightHand > 0.99 && this.staffTarget.rightHand > 0.5;
    // Reach constraints apply only to hands currently maintaining a closed grip.
    const two = p.twoHand > 0.9 && this.staffTarget.twoHand > 0.5 && leftArm && this.bones.LeftHand && this.bones.LeftForeArm;
    const leftShoulder = two ? leftArm.getWorldPosition(new THREE.Vector3()) : null;
    const leftReach = two ? (leftShoulder.distanceTo(this.bones.LeftForeArm.getWorldPosition(new THREE.Vector3()))
      + this.bones.LeftForeArm.getWorldPosition(new THREE.Vector3()).distanceTo(this.bones.LeftHand.getWorldPosition(new THREE.Vector3()))) * 0.985 : 0;
    const leftOffset = direction.clone().multiplyScalar(p.leftT * L);
    const leftCenter = two ? leftShoulder.clone().sub(leftOffset) : null;
    const alongMin = (-0.5 - p.gripT) * L, alongMax = (0.5 - p.gripT) * L;
    const minimumReach = this.staffMinimumReach || 0;
    const staffFloor = Number.isFinite(this.staffGroundClearance) ? this.staffGroundClearance
      : this.armIK > .95 ? .004 : null;
    const segments=(this.staff.userData.collisionSegments ?? [{a:-L*.5,b:L*.5,radius:.027}])
      .map(s=>({a:s.a-p.gripT*L,b:s.b-p.gripT*L,radius:s.radius}));
    const minimumGripY = staffFloor === null ? -Infinity : Math.max(...segments.map(s=>staffFloor
      -Math.min(s.a*direction.y,s.b*direction.y)+s.radius*Math.sqrt(Math.max(0,1-direction.y*direction.y))));
    const near = new THREE.Vector3();
    let selectedRadius=shaftRadius;
    const nearest = grip => {
      const along=center.clone().sub(grip).dot(direction);let worst=Infinity;
      for(const s of segments){
        const candidate=grip.clone().addScaledVector(direction,clamp(along,s.a,s.b));
        const gap=candidate.distanceTo(center)-s.radius;
        if(gap<worst){worst=gap;near.copy(candidate);selectedRadius=s.radius;}
      }
      clearance=headRadius+selectedRadius+.015;return near;
    };
    const headViolation=grip=>{const d=nearest(grip).distanceTo(center);return Math.max(0,clearance-d);};
    const projectBall = (point, origin, radius) => {
      const length2 = point.distanceToSquared(origin);
      if (length2 > radius * radius) point.sub(origin).multiplyScalar(radius / Math.sqrt(length2)).add(origin);
      else if (minimumReach > 0 && length2 < minimumReach * minimumReach) {
        if (length2 > 1e-12) point.sub(origin).multiplyScalar(minimumReach / Math.sqrt(length2)).add(origin);
        else point.copy(origin).addScaledVector(new THREE.Vector3(0, -1, 0), minimumReach);
      }
    };
    const violation = grip => (right ? Math.max(0, grip.distanceTo(shoulder) - reach) : 0)
      + (two ? Math.max(0, grip.distanceTo(leftCenter) - leftReach) : 0)
      + headViolation(grip)
      + (right ? Math.max(0, minimumReach - grip.distanceTo(shoulder)) : 0)
      + (two ? Math.max(0, minimumReach - grip.distanceTo(leftCenter)) : 0)
      + Math.max(0, minimumGripY - grip.y);
    let best = original.clone(), score = Infinity, residual = violation(original);
    if (residual < 1e-5) score = 0;
    // A lower grip is preferred for a horizontal sweep; lateral alternatives keep vertical attacks clear.
    const localRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()));
    const localForward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()));
    const normals = residual < 1e-5 ? [] : [new THREE.Vector3(0, -1, 0), localRight, localRight.clone().negate(), localForward,
      localForward.clone().negate(), new THREE.Vector3(0, 1, 0), nearest(original).sub(center).clone()];
    for (const normal of normals) {
      normal.addScaledVector(direction, -normal.dot(direction));
      if (normal.lengthSq() < 1e-8) continue;
      normal.normalize();
      const candidate = original.clone();
      for (let iteration = 0; iteration < 24; iteration++) {
        for (let j = 0; j < 3; j++) { if (right) projectBall(candidate, shoulder, reach); if (two) projectBall(candidate, leftCenter, leftReach); }
        const relative = nearest(candidate).sub(center);
        if (relative.length() < clearance) candidate.addScaledVector(normal, clearance).sub(relative);
        candidate.y = Math.max(candidate.y, minimumGripY);
        if (violation(candidate) < 1e-5) break;
      }
      const error = violation(candidate);
      const upperSweep = Math.abs(direction.y) < 0.65 && nearest(candidate).y > center.y;
      const cost = candidate.distanceToSquared(original) + (upperSweep ? 0.2 : 0) + Math.max(0, candidate.y - original.y) * 0.01;
      if (error < 1e-4 ? residual >= 1e-4 || cost < score : residual >= 1e-4 && error < residual) {
        best.copy(candidate); score = cost; residual = error;
      }
    }
    const delta = best.clone().sub(original);
    if (delta.lengthSq() > 1e-12) {
      const position = this.staff.getWorldPosition(new THREE.Vector3()).add(delta);
      this.staff.position.copy(this.root.worldToLocal(position)); this.staff.updateMatrixWorld(true);
      this.staffTip.add(delta); this.staffTail.add(delta);
    }
    const nearestDistance=nearest(best).distanceTo(center);
    this.staffClearance = { headRadius, shaftRadius, surfaceGap: nearestDistance - headRadius - selectedRadius,
      rightReachError: right ? Math.max(0, best.distanceTo(shoulder) - reach) : 0, leftReachError: two ? Math.max(0, best.distanceTo(leftCenter) - leftReach) : 0,
      offset: delta.toArray(), headVertices: shape.vertices, feasible: residual < 1e-4, staffGroundGap: Number.isFinite(minimumGripY) ? best.y - minimumGripY : null, minimumArmDistance:minimumReach,
      leftGripEngaged: !!two, rightGripEngaged: !!right, rightHandWeight: p.rightHand, rightHandTarget: this.staffTarget.rightHand, twoHandWeight: p.twoHand, twoHandTarget: this.staffTarget.twoHand };
  }

  _aimY(bone, dirWorld, weight) {
    const owned=ownsStaffArmAim(this,bone);
    bone.parent.getWorldQuaternion(_q1);
    if(owned)_q1.normalize();
    _q2.copy(_q1).multiply(bone.quaternion);                  // current world orientation
    if(owned)_q2.normalize();
    _v3.set(0, 1, 0).applyQuaternion(_q2);
    if(owned)_v3.normalize();
    if(owned&&1+_v3.dot(dirWorld)<Number.EPSILON)_q3.setFromAxisAngle(_v4.set(1,0,0).applyQuaternion(_q2).normalize(),Math.PI);
    else _q3.setFromUnitVectors(_v3, dirWorld);
    _q3.multiply(_q2);                                        // desired world orientation
    _q1.invert().multiply(_q3);                               // back to local
    if (weight >= 0.999) bone.quaternion.copy(_q1); else bone.quaternion.slerp(_q1, weight);
    if(owned)bone.quaternion.normalize();
    bone.updateMatrixWorld(true);
  }

  _ikArm(side, target, weight) {
    const arm = this.bones[side + 'Arm'], fore = this.bones[side + 'ForeArm'], hand = this.bones[side + 'Hand'];
    if (!arm || !fore || !hand) return;
    if (!this.armLen) {
      const s = this.inner.scale.x;
      this.armLen = { a: fore.position.length() * s, b: hand.position.length() * s };
    }
    const a = this.armLen.a, b = this.armLen.b;
    const S = arm.getWorldPosition(_v1).clone();             // preserve the shoulder when _v1 is reused for the elbow
    const toT = _v2.copy(target).sub(S); let d = toT.length();
    const maxD = (a + b) * 0.995; if (d > maxD) { toT.multiplyScalar(maxD / d); d = maxD; }
    if (d < 0.05) return;
    const n = toT.clone().multiplyScalar(1 / d);
    const x = (a * a - b * b + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, a * a - x * x));
    // elbow pole: outward and down/back relative to the hero
    const sgn = side === 'Right' ? 1 : -1;
    const pole = _v4.set(sgn * 0.7, -0.6, 0.45).applyQuaternion(this.root.getWorldQuaternion(_q1));
    pole.addScaledVector(n, -pole.dot(n)).normalize();
    const elbow = S.clone().addScaledVector(n, x).addScaledVector(pole, h);
    this._aimY(arm, elbow.clone().sub(S).normalize(), weight);
    const E = fore.getWorldPosition(_v1);
    const Tn = S.clone().add(toT);
    this._aimY(fore, Tn.sub(E).normalize(), weight);
  }

  // ---- appearance helpers ----
  forEachMaterial(fn) { for (const m of this.meshes) { const ms = Array.isArray(m.material) ? m.material : [m.material]; ms.forEach(fn); } }
  setVisible(v) { this.root.visible = v; }
}

// Translucent look used for clones (orange-gold) and Cloud Step (pale ghost): keeps the texture but tints,
// adds a fresnel-ish emissive and alpha. Returns a new material so the base model is untouched.
export function makeSpectralMaterial(base, { color = 0xb06a1e, emissive = 0x6a3408, opacity = 0.62, emissiveIntensity = 0.75 } = {}) {
  const m = base.clone();
  m.color = new THREE.Color(color);
  m.emissive = new THREE.Color(emissive); m.emissiveIntensity = emissiveIntensity; m.emissiveMap = null;
  m.transparent = true; m.opacity = opacity; m.depthWrite = true;
  m.metalness = 0.0; m.metalnessMap = null; m.roughness = 0.6; m.roughnessMap = null;
  m.envMapIntensity = 0.3;
  return m;
}
