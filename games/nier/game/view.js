// What the game adds to the place: 2B, 9S, the two Pods, the tank, their light and shadow. It reads the simulation's
// state every frame and never changes it.
import * as THREE from 'three';
import { GLTFLoader } from '../lib/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../lib/libs/meshopt_decoder.module.js';
import { Rig, keyed, mixPose } from './rig.js';
import * as POSES from './poses.js';
import { PLAYER, COMPANION, BOSS, POD } from './config.js';
import * as SkeletonUtils from '../lib/utils/SkeletonUtils.js';
import { createFx } from './fx.js';
import { createTank, TANK_FILES } from './tank.js';
import { createBlade, createDarkBlade } from './props.js';
import { createSky } from './sky.js';
import { createPlaceLight } from './light.js';

const T = 'assets/tripo/';
const FILES = {
  b2: T + 'android-f/rig.game.glb', s9: T + 'android-m/rig.game.glb', katana: T + 'katana2b/model.game.glb', katana9: T + 'katana9s/model.web.glb', pod: T + 'pod3/model.pale.glb', podDark: T + 'pod3/model.dark.glb', ...TANK_FILES,
};
const CLIPS = { b2: ['idle', 'walk', 'run'], s9: ['idle', 'walk', 'run'] };

export async function loadAssets(base = './') {
  // (the models' vertices, triangles and keyframes are packed without loss: KHR_meshopt_compression gives back the same bytes)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), out = {};
  const jobs = Object.entries(FILES).map(async ([k, f]) => { out[k] = await loader.loadAsync(base + f); });
  for (const who in CLIPS) for (const c of CLIPS[who]) jobs.push(loader.loadAsync(base + T + (who === 'b2' ? 'android-f' : 'android-m') + '/anim-' + c + '.glb').then(g => { (out[who + 'Clips'] = out[who + 'Clips'] || {})[c] = g.animations[0]; }));
  jobs.push(new THREE.TextureLoader().loadAsync(base + 'sky.jpg').then(t => { t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; out.sky = t; }));
  jobs.push(fetch(base + 'assets/sky/dusk.json').then(r => r.json()).then(t => { out.dusk = t; }));
  jobs.push(fetch(base + 'assets/light/probes.json').then(r => r.json()).then(t => { out.probes = t; }));
  await Promise.all(jobs);
  return out;
}

// smaller textures for small things: nothing the eye can tell at the size they are drawn, a lot the card has to hold
function shrinkMaps(root, size) {
  root.traverse(o => {
    if (!o.isMesh) return;
    for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
      const t = o.material[key]; if (!t || !t.image || t.image.width <= size || t.userData.shrunk) continue;
      const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(t.image, 0, 0, size, size);
      t.image = c; t.userData.shrunk = true; t.needsUpdate = true;
    }
  });
}

let SKY = null;      // the sky's light, once the view has made it

// `env` is how much of the sky's light a model takes, where that is not the scene's own share.
// What the game adds takes two things from where it stands, and no colour of its own choosing (the figures' paint is
// set right in their pictures: tools/figtex.py). What shines in it mirrors the place around it, as blurred as the
// place's light is kept (light.js). And its darkest is the footage's black, which is not nothing: the darkest of
// every frame of the figure recording is 5,2,11.
const BLACK = 'vec3(0.0015, 0.0008, 0.0034)';
const MIRRORED = '0.3';
const RIM = 7;      // how strong the edge of a figure shows with the bright sky beyond it (of the sun's own light on a face turned to it)
const GLOW = [0.034, 0.208, -0.977];      // toward that sky: over the wall behind the wheel, heading 2 degrees and 12 up (figure 10 and 12 s)
function prepare(root, { shadow = true, env = null, rim = 0 } = {}) {
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = shadow; o.receiveShadow = false; o.frustumCulled = false;
    const m = o.material; m.toneMapped = false;
    if (env !== null && SKY) { m.envMap = SKY; m.envMapIntensity = env; }      // (a material takes the scene's share of the sky unless it carries the sky itself)
    if (m.map) m.map.anisotropy = 8;
    if (!m.isMeshStandardMaterial) return;
    const before = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = (sh, r) => {
      before.call(m, sh, r);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined( USE_LIGHT_PROBES ) && defined( RE_IndirectSpecular )
 radiance += getLightProbeIrradiance( lightProbe, reflect( - geometryViewDir, geometryNormal ) ) * RECIPROCAL_PI * ${MIRRORED};
 #ifdef USE_SHEEN
  sheenSpecularIndirect += getLightProbeIrradiance( lightProbe, geometryNormal ) * material.sheenColor * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
 #endif
#endif`)
        .replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>
 gl_FragColor.rgb += ${BLACK};`);
      // With the bright sky behind the wheel beyond a figure, its light catches the edge turned to it: a thin warm line
      // along that side of the hair, the tops of the shoulders and the near sleeve (figure 10.0 s, seen from behind
      // toward the wheel: the line is on the wheel's side of her, which is not the sun's).
      if (rim) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
 { vec3 glow = normalize( ( viewMatrix * vec4( ${GLOW.join(', ')}, 0.0 ) ).xyz ), across = glow - geometryViewDir * dot( glow, geometryViewDir );      // (across: the side of the picture it stands to)
   float edge = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 5.0 ), beyond = saturate( - dot( glow, geometryViewDir ) ), turned = saturate( dot( geometryNormal, across / max( length( across ), 0.05 ) ) * 1.1 + 0.1 );
   reflectedLight.directDiffuse += directionalLights[ 0 ].color * ( material.diffuseColor + 0.012 ) * ( ${rim.toFixed(3)} * edge * beyond * beyond * turned ); }
#endif`);
    };
    m.customProgramCacheKey = () => key + '|placed' + (rim ? '|rim' + rim : '');
    m.needsUpdate = true;
  });
  return root;
}

// (2026-11-27: the tank takes half the sun and 0.63 of the place's light, in place of half the sun and 3.75 of the place: it
// stood pale on every side, where the footage's has a lit side, boss 31.0 s: plates 125,83,76, and a shaded one that is all
// but a silhouette under its bulbs, boss-fight-1 50.0 s: glacis 62,38,41, drum 17,13,25. tools/_tanklight.sh: a plate full in
// the sun 139,90,83, the same in the shade 64,41,38.)
// The tank's paint was fitted to the footage under a sun half as strong and a light of the place nearly four times
// as strong as the figures now stand in (look.json; boss-fight-2 at 8, 10 and 40 s: its lit flank a dusty tan, its
// shaded one lit by its own bulbs). It keeps those shares: of the sun `sun`, of the place's light `place`.
function keepLight(root, sun, place) {
  root.traverse(o => {
    if (!o.isMesh || !o.material.isMeshStandardMaterial) return;
    const m = o.material, before = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = (sh, r) => {
      before.call(m, sh, r);
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin
        .replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= ${sun.toFixed(3)};`)
        .replace('irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );', `irradiance += getLightProbeIrradiance( lightProbe, geometryNormal ) * ${place.toFixed(3)};`));
    };
    m.customProgramCacheKey = () => key + '|kept' + sun + ',' + place;
    m.needsUpdate = true;
  });
}

// how a sword's model lies in its file: some of its points, their middle, the line they are spread along most and its
// ends on that line
function lying(root) {
  root.updateMatrixWorld(true);
  const pts = [], v = new THREE.Vector3();
  root.traverse(o => { if (!o.isMesh) return; const p = o.geometry.attributes.position, step = Math.max(1, Math.floor(p.count / 6000)); for (let i = 0; i < p.count; i += step) pts.push(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).clone()); });
  const mean = pts.reduce((a, q) => a.add(q), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  const axis = new THREE.Vector3(1, 0.9, 0.8).normalize();
  for (let it = 0; it < 40; it++) { const n = new THREE.Vector3(); for (const q of pts) { const d = q.clone().sub(mean); n.addScaledVector(d, d.dot(axis)); } axis.copy(n.normalize()); }
  let lo = Infinity, hi = -Infinity; for (const q of pts) { const t = q.clone().sub(mean).dot(axis); lo = Math.min(lo, t); hi = Math.max(hi, t); }
  return { pts, mean, axis, lo, hi };
}

// a sword model, whichever way its file has it lying, made to point along -z from hilt to tip, centred on its length
function swordFrom(gltf, length) {
  const root = gltf.scene, { pts, mean, axis, lo: a, hi: b } = lying(root); let lo = a, hi = b;
  // the hilt is the end that is thick (guard, wrapped handle); the blade's end is thin
  const thick = (a, b) => { let m = 0, n = 0; for (const q of pts) { const d = q.clone().sub(mean), t = d.dot(axis); if (t >= a && t <= b) { m += d.addScaledVector(axis, -t).length(); n++; } } return n ? m / n : 0; };
  const span = hi - lo; if (thick(lo, lo + span * 0.3) < thick(hi - span * 0.3, hi)) { axis.negate(); [lo, hi] = [-hi, -lo]; }
  const mid = mean.clone().addScaledVector(axis, (lo + hi) / 2);            // now lo is the hilt's end and axis runs hilt -> tip
  const holder = new THREE.Group(), inner = new THREE.Group(); inner.add(root); holder.add(inner);
  const s = length / span;
  inner.quaternion.setFromUnitVectors(axis, new THREE.Vector3(0, 0, -1)); inner.scale.setScalar(s);
  inner.position.copy(mid).applyQuaternion(inner.quaternion).multiplyScalar(-s);
  holder.userData = { length, inner };
  return holder;
}

// A sword of the two: the hilt of its model, which came out with a short broad blade both times, and the blade of
// props.js in that one's place (SLIM: how much thinner than the model's the hilt is). Like swordFrom's it points along -z from hilt to tip and is centred on its length.
function hiltedFrom(gltf, grip, blade, SLIM = 0.24) {
  const root = gltf.scene, { pts, mean, axis, lo: a, hi: b } = lying(root), v = new THREE.Vector3(); let lo = a, hi = b;
  // across its length the model is spread least through the blade's flat
  const e1 = new THREE.Vector3(1, 0, 0); if (Math.abs(axis.x) > 0.8) e1.set(0, 1, 0); e1.addScaledVector(axis, -e1.dot(axis)).normalize(); const e2 = axis.clone().cross(e1);
  let s11 = 0, s12 = 0, s22 = 0; for (const q of pts) { const d = q.clone().sub(mean), x = d.dot(e1), y = d.dot(e2); s11 += x * x; s12 += x * y; s22 += y * y; }
  const th = 0.5 * Math.atan2(2 * s12, s11 - s22) + Math.PI / 2, flat = e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th));
  // the hilt is the end that is thick through that flat, and the guard is what stands out of it farthest
  const deep = (t0, t1) => { let m = 0, n = 0; for (const q of pts) { const d = q.clone().sub(mean), t = d.dot(axis); if (t >= t0 && t <= t1) { m += Math.abs(d.dot(flat)); n++; } } return n ? m / n : 0; };
  const span = hi - lo; if (deep(lo, lo + span * 0.25) < deep(hi - span * 0.25, hi)) { axis.negate(); [lo, hi] = [-hi, -lo]; }
  let guard = lo, far = 0; for (const q of pts) { const d = q.clone().sub(mean), t = d.dot(axis), off = Math.abs(d.dot(flat)); if (t < lo + span * 0.6 && off > far) { far = off; guard = t; } }
  // every face past the guard goes
  const cut = guard + span * 0.012;
  root.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry, p = g.attributes.position, ix = g.index, n = ix ? ix.count : p.count, at = i => ix ? ix.getX(i) : i, t = new Float32Array(p.count), keep = [];
    for (let i = 0; i < p.count; i++) t[i] = v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).sub(mean).dot(axis);
    for (let i = 0; i + 2 < n; i += 3) { const i0 = at(i), i1 = at(i + 1), i2 = at(i + 2); if (Math.max(t[i0], t[i1], t[i2]) <= cut) keep.push(i0, i1, i2); }
    g.setIndex(keep);
  });
  const s = grip / (cut - lo), length = grip + blade.userData.length, z0 = length / 2 - grip;      // the guard's far face is z0 along the holder
  const holder = new THREE.Group(), slim = new THREE.Group(), inner = new THREE.Group(); inner.add(root); slim.add(inner); holder.add(slim, blade);
  slim.scale.set(SLIM, SLIM, 1);                            // (the model's hilt is as thick as a wrist; the footage's is a third as wide as his head: figure 15.0 s)
  const back = new THREE.Vector3().crossVectors(flat, axis);
  inner.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(flat, back, axis.clone().negate()).transpose()); inner.scale.setScalar(s);
  inner.position.copy(mean).addScaledVector(axis, cut).applyQuaternion(inner.quaternion).multiplyScalar(-s); inner.position.z += z0;
  blade.position.z = z0;
  holder.userData = { length, inner, guard: far * s * SLIM };
  return holder;
}

// A Pod (figure 10.0 and 15.0 s from behind and below, 5.0 s from before): an upright box with rounded edges, a third
// taller than wide, a short red lamp on its top; under it a dark hub with a red coil, and from the hub two arms out
// and down, each a black shoulder, a red sleeve, a thick forearm and a small black claw. Both are the one model
// (assets/tripo/pod3) in two paints (tools/figtex.py): 2B's a plain grey with white forearms, 9S's with all that is pale
// in it black, and what is red left red in both. 0.7 m from lamp to claws; it faces -z.
function podFrom(gltf) {
  const root = gltf.scene, holder = new THREE.Group(), inner = new THREE.Group(); inner.add(root); holder.add(inner);
  inner.rotation.y = Math.PI / 2;                              // its file faces +x
  const box = new THREE.Box3().setFromObject(holder), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()), s = 0.54 / size.y;     // its body is as wide as 2B's head (figure 0 to 5 s and 15 s, sighted from three places)
  inner.scale.setScalar(s); inner.position.set(-mid.x * s, -mid.y * s - 0.028, -mid.z * s);
  return holder;
}

const UP = new THREE.Vector3(0, 1, 0);
const START = { hold: 0.12, turn: 14 };      // a figure's start out of a stand: how long the stand holds (s), and how fast it comes round (radians a second)
class Figure {
  constructor(gltf, clips, { height, legs = 1, waist = null, arms = null, stance, strike, keeps = 0, head = 1, cycles = null }) {
    this.root = new THREE.Group(); this.model = gltf.scene;
    this.rig = new Rig(this.model, { legs, waist, arms });
    const scale = height / this.rig.height; this.model.scale.setScalar(scale); this.model.rotation.y = Math.PI / 2;      // its file faces +x; ours face -z at heading 0
    this.scale = scale; this.rig.unit = 1 / scale;
    this.root.add(this.model);
    for (const name in clips) this.rig.addClip(name, clips[name]);
    this.stancePose = stance; this.strikeKeys = strike; this.headSize = head; this.cycles = cycles; this.cyclePhase = 0; this.stopT = null; this.evadeFrom = 0; this.lastBody = null; this.wasPace = ''; this.face = null; this.startHold = 0; this.wasAction = ''; this.bodies = []; this.clock = 0;
    this.pose = null; this.poseW = 0; this.prev = null; this.blend = 1; this.key = '';
    this.phase = 0; this.sword = null; this.swordState = { on: 'back' }; this.keeps = keeps; this.drawn = 0; this.putT = null;
    this.handR = new THREE.Vector3(); this.handL = new THREE.Vector3(); this.chest = new THREE.Vector3(); this.head = new THREE.Vector3(); this.skull = new THREE.Vector3();
  }

  // s: { pos, facing, action, pace, speed, vy, airborne, gliding, attack: {name, t}, actionTime, stance, skill }
  update(dt, s) {
    const rig = this.rig;
    this.root.position.set(s.pos[0], s.pos[1], s.pos[2]); this.root.rotation.y = -s.facing;
    // clips: standing, walking, running, by the pace and speed
    const w = { idle: 0, walk: 0, run: 0 };
    let target = null, tw = 0, key = s.action;
    // out of a stand she does not go at once: for a good tenth of a second the stance holds, and then she comes round to her
    // heading at a rate (movement 20.66 to 20.84 s: a tap of 0.10 s, and her back is still to the camera at its end)
    // (a tap let go before she has got going leaves her as she stood)
    if (s.action === 'move' && this.wasAction === 'idle') { this.startHold = START.hold; this.fromStand = true; } else if (s.action !== 'move') { this.startHold = 0; this.fromStand = false; }
    this.wasAction = s.action; this.startHold -= dt;
    const holding = s.action === 'move' && (this.startHold > 0 || (this.fromStand && !s.held));
    if (s.action === 'move' && !holding) this.fromStand = false;
    // the keys let go out of a sprint: she stops with a move of her own (the simulation slides her meanwhile), unless
    // something else takes her first
    if (this.stopT === null) { if (this.cycles && this.wasPace === 'sprint' && s.action === 'move' && s.pace !== 'sprint' && !s.held && !s.attack && !s.airborne) { this.stopT = 0; this.stopFrom = this.shown; this.stopKind = 'sprint'; this.stopHeading = s.facing; }
      else if (this.cycles && this.wasPace === 'run' && this.wasSpeed > 4 && s.action === 'move' && !s.held && !s.attack && !s.airborne) { this.stopT = 0; this.stopFrom = this.shown; this.stopKind = 'run'; this.stopHeading = s.facing; } }
    else { this.stopT += dt; if (s.held || s.attack || s.airborne || (s.action !== 'move' && s.action !== 'idle') || (this.stopT >= POSES.stopEnds(this.stopKind) && s.action === 'idle') || this.stopT > 1.6) this.stopT = null; }
    this.wasPace = s.action === 'move' && s.held ? s.pace : ''; this.wasSpeed = s.speed;
    if (s.attack) { target = POSES.strikePose(s.attack.name, s.attack.t) || (this.strikeKeys && keyed(this.strikeKeys, s.attack.t)); tw = 1; key = 'strike'; }
    else if (s.action === 'attack' && this.strikeKeys) { target = keyed(this.strikeKeys, s.actionTime); tw = 1; key = 'strike'; }
    else if (s.action === 'evade' && this.cycles) {
      // an evade along the way she faced is one move, an evade across or against it another (poses.js): told apart by
      // how her body stood to the evade's direction as it began. She runs on out of either in her sprint.
      // (the first of the two taps has already begun to turn her: what counts is how she stood before it, 0.3 s back)
      if (this.key !== 'evade') { const was = this.bodies.length ? this.bodies[0][1] : this.lastBody; this.evadeFrom = was === null ? 0 : (((was - s.facing) * 180 / Math.PI + 540) % 360 + 360) % 360 - 180; this.cyclePhase = Math.abs(this.evadeFrom) < 50 ? 0.72 : 0.2; }
      const C = this.cycles.sprint, ends = POSES.evadeEnds(this.evadeFrom);
      if (s.actionTime > ends - 0.12) this.cyclePhase = (this.cyclePhase + s.speed * dt / C.stride) % 1;
      const run = POSES.cyclePose(C, this.cyclePhase);
      target = s.actionTime < ends ? POSES.evadePose(s.actionTime, this.evadeFrom, run) : run; tw = 1;
    }
    else if (s.action === 'evade') { target = POSES.EVADE; tw = 1; }
    else if (s.action === 'hurt') { target = POSES.HURT; tw = 1; }
    else if (s.airborne) { target = s.gliding ? POSES.GLIDE : s.vy > 1.5 ? POSES.JUMP_UP : POSES.FALL; tw = 1; key = s.gliding ? 'glide' : s.vy > 1.5 ? 'up' : 'fall'; }
    else if (s.action === 'land') { target = POSES.LAND; tw = 1; }
    else if (s.skill != null && s.action === 'idle') { target = POSES.laserPose(s.skill, s.stanceTurn == null ? this.stancePose : { ...this.stancePose, turn: s.stanceTurn }, POD.laserDelay); tw = 1; key = 'strike'; }      // (the Pod's program: her turn and lunge; keyed like a strike, so nothing eases over it)
    else if (this.stopT !== null && this.cycles && (s.action === 'move' || s.action === 'idle')) {
      // (its turn is told from the way she was going; her heading itself comes round at the end of the slide, sim.js)
      const pose = POSES.stopPose(this.stopKind, this.stopT, this.stopFrom), d = (s.facing - this.stopHeading) * 180 / Math.PI;
      target = { ...pose, turn: (pose.turn || 0) - ((d + 540) % 360 + 360) % 360 + 180 }; tw = 1; key = 'stop';
    }
    else if (holding) { w.idle = 1; key = this.key; if (this.shown && this.poseW > 0.5) { target = this.shown; tw = 1; } }
    else if (s.action === 'move') {
      // a pace with a cycle of its own goes on by the ground covered, so a foot on the ground stays where it is
      const C = this.cycles && this.cycles[s.pace];
      if (C) { this.cyclePhase = this.key.startsWith('move') ? (this.cyclePhase + s.speed * dt / C.stride) % 1 : 0; target = POSES.cyclePose(C, this.cyclePhase); tw = 1; }
      else if (s.pace === 'walk') { w.walk = 1; rig.actions.walk.timeScale = Math.max(0.5, s.speed / 0.95); }
      else { w.run = 1; rig.actions.run.timeScale = s.pace === 'sprint' ? 1.5 : Math.max(0.6, s.speed / 4.6); if (s.pace === 'sprint') { target = POSES.SPRINT_LEAN; tw = 0.85; } }
      key = 'move-' + s.pace;
    } else { w.idle = 1; if (s.stance) { target = s.stanceTurn == null ? this.stancePose : this.stoodAt && this.stoodAt.turn === s.stanceTurn ? this.stoodAt : (this.stoodAt = { ...this.stancePose, turn: s.stanceTurn }); tw = 1; key = 'stance'; if (this.putT !== null) target = POSES.sheathe(this.putT, target); } }
    // the first picture of a figure is already in its pose: nothing eases in from the model's own spread arms
    const settle = this.started ? dt : 100; this.started = true;
    rig.setClips(w, settle, 9);
    rig.mixer.update(dt);
    if (this.headSize !== 1) rig.bones.Head.bone.scale.setScalar(this.headSize);
    // from one pose into the next over a moment, so nothing snaps
    if (key !== this.key) { this.prev = this.shown; this.blend = 0; this.key = key; }
    this.blend = Math.min(1, this.blend + settle / (key === 'strike' || key === 'evade' || key === 'stop' ? 0.07 : 0.16));
    this.poseW += ((target ? tw : 0) - this.poseW) * (1 - Math.exp(-(target ? 22 : 10) * settle));
    let pose = target || this.shown;
    if (target && this.prev && this.blend < 1) {
      // (a body that has turned right round is where it was: the blend takes the short way)
      const pt = this.prev.turn || 0, tt = target.turn || 0, near = pt + Math.round((tt - pt) / 360) * 360;
      pose = mixPose(near === pt ? this.prev : { ...this.prev, turn: near }, target, this.blend * this.blend * (3 - 2 * this.blend));
    }
    // Where the blade went between the last picture and this one, for its wake (fx.js): a cut is a quarter turn and more
    // from one picture to the next, so the strike is read at moments between them too.
    this.sweep = null;
    const at = s.attack, before = this.lastAtk;
    if (this.wakes && at && before && before.name === at.name && before.t < at.t && this.face !== null) {
      const n = Math.min(8, Math.max(1, Math.round((at.t - before.t) / 0.006))), here = this.root.position.clone(), sweep = [];
      for (let k = 1; k < n; k++) {
        const f = k / n, q = POSES.strikePose(at.name, before.t + (at.t - before.t) * f);
        if (!q || !q.sword || !q.sword.cut || !q.sword.dir) { sweep.length = 0; break; }
        rig.applyPose(q, 1);
        this.root.position.lerpVectors(before.pos, here, f); this.root.rotation.y = -this.face - (q.turn || 0) * Math.PI / 180; this.root.updateMatrixWorld(true);
        const d = q.sword.dir, g = q.sword.grip;      // (a blade that goes by itself is held by nothing: its own place)
        sweep.push({ f, hand: g ? new THREE.Vector3(g[0], g[1], -g[2]).applyAxisAngle(UP, this.root.rotation.y).add(this.root.position) : rig.bonePos(q.sword.left ? 'LeftHand' : 'RightHand', new THREE.Vector3()), dir: new THREE.Vector3(d[0], d[1], -d[2]).applyAxisAngle(UP, this.root.rotation.y).normalize() });
      }
      this.root.position.copy(here); if (sweep.length) this.sweep = sweep;
    }
    this.lastAtk = at ? { name: at.name, t: at.t, pos: this.root.position.clone() } : null;
    if (pose && this.poseW > 0.003) rig.applyPose(pose, Math.min(1, this.poseW));
    if (target) this.shown = pose;
    // a pose may stand the whole figure turned against the way it faces (the fighting stance is side-on to it)
    this.turn = pose && pose.turn ? pose.turn * Math.min(1, this.poseW) : 0;
    if (this.face === null || !key.startsWith('move') && key !== 'stance' || !this.started2) this.face = s.facing;
    else if (!holding) { const d = Math.atan2(Math.sin(s.facing - this.face), Math.cos(s.facing - this.face)), most = START.turn * dt; this.face += Math.max(-most, Math.min(most, d)); }
    this.started2 = true;
    this.root.rotation.y = -this.face - this.turn * Math.PI / 180; this.lastBody = this.face + this.turn * Math.PI / 180;
    this.clock += dt; this.bodies.push([this.clock, this.lastBody]); while (this.bodies.length > 1 && this.bodies[1][0] <= this.clock - 0.3) this.bodies.shift();
    // A sword that has been swung stays in the hand that swung it for a while (boss-fight-1: one press at 71.29 s and it is
    // still in her right hand at 73.1; after the last presses at 75.33 and 75.88 she holds it low through the explosion,
    // the walk and the standing to 89.5 s: out to her right and low as she stands, down by her leg as she walks, up
    // behind her as she runs, boss-fight-2 82.0 s), about 14 s; then, standing, she swings it up and round to her back
    // (90.0 to 91.5 s) and it is there with its burst (92.0 s). 9S's goes back behind him between his cuts (85.5 s).
    // A strike that takes it from her back shows it there first and then nowhere for a moment (`pre`): one she already
    // carries stays in her hand through that. A kick never holds one (`put`): it is at her back at once.
    let sw = pose && pose.sword && this.poseW > 0.5 ? pose.sword : null;
    if (!at || !before || before.name !== at.name || before.t > at.t) this.carrying = this.drawn > 0;      // (as a strike begins)
    if (sw && sw.pre && this.carrying && s.attack) sw = null;
    if (sw && sw.put && s.attack) this.drawn = 0;
    const held = sw && sw.on !== 'back' ? sw : null;
    // A blade that was thrown is nowhere until it comes back: it is at her back again all at once, glowing, when the
    // strike that threw it has run out with no strike after it (attack 4.85 s); a next strike simply begins.
    const away = held && (held.on === 'air' || held.on === 'gone') && !held.pre;
    if (away) this.thrown = s.attack ? s.attack.name : 'x';
    else if (this.thrown) { if (!held && (!s.attack || s.attack.name === this.thrown)) this.returned = 0; this.thrown = null; if (!held) this.drawn = 0; }
    if (this.returned !== undefined) this.returned += dt;
    if (this.putT !== null) {
      // (anything else she does takes her out of putting it away: she carries it on, if it was still in her hand)
      const was = this.putT; this.putT += dt;
      if (key !== 'stance') { this.putT = null; this.drawn = was < POSES.SHEATHED ? 2 : 0; }
      else if (was < POSES.SHEATHED && this.putT >= POSES.SHEATHED) { this.returned = 0; this.drawn = 0; }
      else if (this.putT >= POSES.SHEATHE_ENDS) this.putT = null;
    } else {
      const before = this.drawn;
      this.drawn = away ? 0 : held ? this.keeps : Math.max(0, this.drawn - dt);
      if (before > 0 && this.drawn === 0 && !away && !(sw && sw.put) && !this.thrown) { if (key === 'stance') this.putT = 0; this.drawn = 0.05; }      // (she puts it away standing)
    }
    this.swordWant = held || (this.drawn ? { on: 'hand', dir: s.action !== 'move' ? POSES.CARRY_DIR : s.pace === 'walk' ? [0.16, -0.80, -0.58] : [-0.45, 0.50, -0.74] } : pose && pose.sword && pose.sword.on === 'back' && this.poseW > 0.5 ? pose.sword : { on: 'back' });
    this.root.updateMatrixWorld(true);
    // a kicking leg, from the hip to the toes, for the wake it leaves (fx.js)
    const leg = pose && pose.kick && s.attack ? (pose.kick === 'L' ? 'Left' : 'Right') : null;
    this.kick = leg ? { a: rig.bonePos(leg + 'UpLeg', new THREE.Vector3()), b: rig.bonePos(leg + 'ToeBase', new THREE.Vector3()) } : null;
    rig.bonePos('RightHand', this.handR); rig.bonePos('LeftHand', this.handL); this.heading = s.facing; rig.bonePos('Spine2', this.chest); rig.bonePos(rig.bones.HeadTop_End ? 'HeadTop_End' : 'Head', this.head); rig.bonePos('Head', this.skull);
  }
}

export function createView({ scene, renderer, assets, splats, look }) {
  // ---- light ----------------------------------------------------------------------------------------------------------------
  // The sun is the render kit's look (look.json: where it stands, its colour and strength, the haze over what stands far
  // off; `look_fit` fits those numbers to the footage). Everything else that lights a figure is the place itself, as it is
  // around the spot 2B stands on (light.js), as strong as the look's `sky.ambient` says. The look's own sky is not drawn:
  // the place has its sky (sky.js), and nothing of the look is laid over the place's picture.
  const pmrem = new THREE.PMREMGenerator(renderer); SKY = pmrem.fromEquirectangular(assets.sky).texture;
  scene.add(createSky(assets.dusk));
  scene.remove(look.sky);
  const sun = look.sun; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const light = createPlaceLight(assets.probes), focus = new THREE.Vector3(); scene.add(light.probe);
  const applyLook = look.apply.bind(look);
  look.apply = () => { applyLook(); scene.environment = null; light.probe.intensity = look.params.sky.ambient ?? 1; };
  look.apply();
  // the floor takes their shadows: an unseen sheet over the paving that only darkens (boss-fight-2 8.0 s: paving 74,55,69 in the
  // sun, 24,21,35 in 2B's shadow and in the tank's)
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.72, color: 0x050816, depthWrite: false }));
  catcher.rotation.x = -Math.PI / 2; catcher.position.y = 0.03; catcher.receiveShadow = true; catcher.renderOrder = 2; scene.add(catcher);

  // ---- the figures ----------------------------------------------------------------------------------------------------
  const b2 = new Figure(assets.b2, assets.b2Clips, { height: PLAYER.height, legs: PLAYER.legs, waist: PLAYER.waist, arms: PLAYER.arms, stance: POSES.STANCE, keeps: 14, cycles: POSES.CYCLES });
  const s9 = new Figure(assets.s9, assets.s9Clips, { height: COMPANION.height, head: COMPANION.head, arms: COMPANION.arms, stance: POSES.STANCE_9S, strike: POSES.STRIKE_9S, cycles: POSES.CYCLES_9S });
  prepare(b2.root, { rim: RIM }); prepare(s9.root, { rim: RIM });
  scene.add(b2.root, s9.root);
  // Their swords (figure 10.0 and 15.0 s from behind, 5.0 s from before): hers a little longer than she is tall in her
  // stance, a third of it a white wrapped hilt no wider than her wrist with a white tassel (its white is in its picture:
  // tools/figtex.py) and the rest a thin dark blade; his as long, a wrapped
  // hilt 0.6 m long and an orange blade from there to behind his left calf.
  const katana = hiltedFrom(assets.katana, 0.5, createDarkBlade(0.93), 0.27), sword9 = hiltedFrom(assets.katana9, 0.55, createBlade(0.83));
  prepare(katana); prepare(sword9); shrinkMaps(katana, 1024); shrinkMaps(sword9, 1024); scene.add(katana, sword9);
  b2.swordObj = katana; s9.swordObj = sword9; b2.wakes = true;

  const pods = {};
  for (const id of ['pod042', 'pod153']) { const g = podFrom(id === 'pod153' ? assets.podDark : assets.pod); prepare(g); shrinkMaps(g, 1024); scene.add(g); pods[id] = { group: g, bob: id === 'pod042' ? 0 : 1.7 }; }

  const tankModel = createTank({ renderer, assets }), tank = tankModel.group; tank.visible = false; scene.add(tank);
  // (its shaded faces are as dark as the footage's with half of the sky's light the rest of the scene takes: boss-fight-2 8 s)
  // (with the sun low behind it the tank throws a shadow two and a half times its height long: boss-fight-2 8.0 s)
  tank.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) { o.material.envMap = SKY; o.material.envMapIntensity = 0.15; o.castShadow = o.receiveShadow = true; } });
  keepLight(tank, 0.46, 0.5);

  // where each sword is when it is put away: its middle from where its owner stands as [right, up, forward] m, and how
  // it points (both found from the figure recording's 5 and 20 s, where each end is seen from two sides). Nothing holds
  // them. His hangs behind his back, its hilt beside his head over the right shoulder and its point behind the left
  // calf; hers stands a forearm's length behind her, its hilt above her head and its point a foot off the floor. `chest`
  // is the chest's height in the stance: a sword goes up with its owner by what the chest is above that.
  const CARRY = { b2: { at: [-0.023, 0.985, -0.315], dir: [-0.198, -0.967, -0.165], chest: 1.07 }, s9: { at: [0.04, 0.84, -0.435], dir: [-0.213, -0.966, -0.149], chest: 1.10 } };
  const fx = createFx({ scene, renderer });
  const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, -1), _left = new THREE.Vector3();
  const figDir = (fig, d, out) => out.set(d[0], d[1], -d[2]).applyAxisAngle(_up, fig.root.rotation.y).normalize();      // figure [r,u,f] -> world

  function placeSword(fig, dt, time) {
    const want = fig.swordWant || { on: 'back' }, obj = fig.swordObj, L = obj.userData.length;
    const pos = new THREE.Vector3(), dir = new THREE.Vector3(); let roll = 0;
    if (want.on === 'hand') { figDir(fig, want.dir, dir); pos.copy(want.left ? fig.handL : fig.handR).addScaledVector(dir, L * 0.5 - L * 0.2); }
    else if (want.on === 'fly') { figDir(fig, want.dir, dir); figDir(fig, want.grip, pos).multiplyScalar(Math.hypot(...want.grip)).add(fig.root.position).addScaledVector(dir, L * 0.3); }      // (going by itself, where the pose has it: the place a hand will hold it by)
    else if (want.on === 'gone') { pos.copy(obj.position); dir.set(0, 0, -1).applyQuaternion(obj.quaternion); }
    else if (want.on === 'air') {
      // thrown, it spins flat by itself about a place given from where she stands (`ahead` the way she faces, `side` to
      // her right), or wheels about a point over her. It is not drawn as a blade then: it turns too fast to be seen as
      // one, and shows as a disc of turned picture with thin arcs in it (fx.js).
      const r = (want.radius ?? 1.5) * 0.55, tilt = (want.tilt || 0) * Math.PI / 180, turnY = want.ahead !== undefined ? -fig.heading : fig.root.rotation.y;
      const a = (want.spin || 0) * Math.PI * 2; dir.set(Math.cos(a), Math.sin(a) * Math.sin(tilt), Math.sin(a) * Math.cos(tilt)).applyAxisAngle(_up, turnY).normalize();
      pos.copy(fig.root.position); pos.y += want.height || 1.2;
      if (want.ahead !== undefined) { pos.x += Math.sin(fig.heading) * want.ahead + Math.cos(fig.heading) * (want.side || 0); pos.z += -Math.cos(fig.heading) * want.ahead + Math.sin(fig.heading) * (want.side || 0); }
      pos.addScaledVector(dir, r); roll = Math.PI / 2;
    } else {
      const c0 = fig === b2 ? CARRY.b2 : CARRY.s9, c = want.at ? { at: want.at, dir: want.dir || c0.dir, chest: 9 } : c0, len = Math.hypot(...c.at);      // (a pose may carry it its own way: leaning back in a run)
      figDir(fig, c.dir, dir); figDir(fig, c.at, pos).multiplyScalar(len).add(fig.root.position); pos.y += Math.max(0, fig.chest.y - fig.root.position.y - c.chest) + Math.sin(time * 1.3 + c.at[0] * 9) * 0.012;
    }
    // the blade along dir: the holder's -z
    _m.lookAt(new THREE.Vector3(0, 0, 0), dir, want.on === 'back' ? figDir(fig, [-1, 0, 0], _left) : Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : _up); _q.setFromRotationMatrix(_m);
    if (want.on === 'hand' || want.on === 'fly') roll = Math.PI * 0.42;      // (in a hand its flat is up and out, where the light is: attack 1.60 s, 10.0 s)
    if (roll) _q.multiply(new THREE.Quaternion().setFromAxisAngle(_z, roll));
    const came = fig.returned !== undefined && fig.returned <= dt + 1e-6 && want.on === 'back';      // (back from a throw this moment: it is simply there)
    const snap = came || want.on === 'air' || want.on === 'fly' || (fig.swordOn === 'fly' && want.on === 'hand') || (fig.swordOn !== want.on && (want.on === 'hand' || fig.swordOn === undefined)), k = snap ? 1 : 1 - Math.exp(-28 * dt);
    obj.position.lerp(pos, k); obj.quaternion.slerp(_q, k); fig.swordOn = want.on; obj.visible = want.on !== 'gone' && want.on !== 'air';
    if (came) fig.cameBack = { pos: [pos.x, pos.y, pos.z], dir: [dir.x, dir.y, dir.z], len: L };
    return { pos: obj.position, dir };
  }

  // ---- an evade made as a blow arrives (boss-fight-1 22.50 to 22.90 s, 27.93 to 28.27 s) ---------------------------------------
  // She herself is not drawn for a third of a second. Four pale figures of her are: each her own model in the pose she had
  // a thirtieth of a second after the one before, drawn as its outline in pale grey-white (as thick as her wrist) with a
  // striped, partly see-through inside; each slides out along the way she evades, fanned a little to both sides, the first
  // furthest, drawn out along its way as it fades (`fan`: each one's way against hers, degrees: a third of a circle in all,
  // 28.00 s; `poses`: the moment of the evade each is posed at). Then she is there again, with a pale rim for two frames.
  const GHOST = { n: 4, every: 0.033, lasts: 0.3, reach: [2.4, 1.9, 1.5, 1.1], fan: [8, -35, 45, -60], poses: [0.14, 0.22, 0.3, 0.38], stretch: [1.0, 0.8, 0.6, 0.45], low: 0.25, hidden: 0.36, rim: 0.07, push: 0.024 };
  const ghosts = [], b2Bones = {}; b2.model.traverse(o => { if (o.isBone) b2Bones[o.name] = o; });
  function makeGhost() {
    const model = SkeletonUtils.clone(b2.model), way = new THREE.Group(), turn = new THREE.Group(), bones = {}, fade = { value: 0 }, skins = [];
    turn.add(model); way.add(turn); way.visible = false; scene.add(way);
    model.traverse(o => { if (o.isBone) bones[o.name] = o; else if (o.isSkinnedMesh) skins.push(o); });
    const pale = new THREE.Color(0xe9e6dc);
    for (const m of skins) {
      // (its own depth first, so that of the hull pushed out round it only the rim shows; then the stripes over its inside)
      const depth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
      const hull = new THREE.MeshBasicMaterial({ color: pale, side: THREE.BackSide, transparent: true, depthWrite: false, toneMapped: false });
      hull.onBeforeCompile = sh => { sh.uniforms.uFade = fade; sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize( normal ) * ${(GHOST.push / b2.scale).toFixed(5)};`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFade;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a *= uFade;'); };
      hull.customProgramCacheKey = () => 'ghost-hull';
      const inside = new THREE.MeshBasicMaterial({ color: pale, transparent: true, depthWrite: false, toneMapped: false });
      inside.onBeforeCompile = sh => { sh.uniforms.uFade = fade;
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFade;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a *= uFade * ( 0.16 + 0.22 * step( 0.5, fract( ( gl_FragCoord.y + gl_FragCoord.x * 0.35 ) / 9.0 ) ) );'); };
      inside.customProgramCacheKey = () => 'ghost-inside';
      m.material = depth; m.renderOrder = 6; m.castShadow = m.receiveShadow = false; m.frustumCulled = false;
      for (const [mat, order] of [[hull, 7], [inside, 8]]) { const o = new THREE.SkinnedMesh(m.geometry, mat); o.position.copy(m.position); o.quaternion.copy(m.quaternion); o.scale.copy(m.scale); o.bind(m.skeleton, m.bindMatrix); o.renderOrder = order; o.frustumCulled = false; m.parent.add(o); }
    }
    return { way, turn, bones, fade, age: -1, at: [0, 0, 0], dir: [0, 0], reach: 0, still: false };
  }
  let evade = null;      // { t, at, dir, taken }
  // a figure takes the pose she has now
  function takePose(g, k, still) {
    // (she is not drawn meanwhile, so her own bones can be put through the evade's poses for the figures to take)
    if (!still && b2.cycles) b2.rig.applyPose(POSES.evadePose(GHOST.poses[k], b2.evadeFrom, POSES.cyclePose(b2.cycles.sprint, b2.cyclePhase)), 1);
    for (const name in g.bones) { const a = b2Bones[name], o = g.bones[name]; if (a) { o.position.copy(a.position); o.quaternion.copy(a.quaternion); o.scale.copy(a.scale); } }
    const h0 = Math.atan2(evade.dir[0], -evade.dir[1]), h = h0 + (still ? 0 : GHOST.fan[k] * Math.PI / 180);
    g.at = [b2.root.position.x, b2.root.position.y, b2.root.position.z]; g.dir = [Math.sin(h), -Math.cos(h)]; g.reach = still ? 0 : GHOST.reach[k]; g.stretch = still ? 0 : GHOST.stretch[k]; g.age = 0; g.still = still; g.lasts = still ? GHOST.rim : GHOST.lasts;
    g.way.rotation.y = -h; g.turn.rotation.y = b2.root.rotation.y + h0; g.way.visible = true;      // (turned with its way)
  }
  function evadeFigures(events, dt) {
    for (const e of events) if (e.type === 'perfectEvade') { if (!ghosts.length) for (let i = 0; i <= GHOST.n; i++) ghosts.push(makeGhost()); evade = { t: 0, dir: e.dir || [0, -1], taken: 0, back: false }; }
    if (evade) {
      while (evade.taken < GHOST.n && evade.t >= evade.taken * GHOST.every) takePose(ghosts[evade.taken], evade.taken++, false);
      evade.t += dt;
      const hide = evade.t < GHOST.hidden; b2.root.visible = !hide; if (hide) katana.visible = false;
      if (!hide && !evade.back) { evade.back = true; takePose(ghosts[GHOST.n], 0, true); }
      if (evade.t > GHOST.hidden + GHOST.rim + 0.05) evade = null;
    }
    for (const g of ghosts) {
      if (g.age < 0) continue;
      g.age += dt; const k = g.age / g.lasts; if (k >= 1) { g.age = -1; g.way.visible = false; continue; }
      // (out quickly and slowing; drawn out along its way as it goes; the rim she comes back with keeps to her)
      const out = g.reach * (1 - (1 - k) * (1 - k));
      if (g.still) g.way.position.copy(b2.root.position); else g.way.position.set(g.at[0] + g.dir[0] * out, g.at[1], g.at[2] + g.dir[1] * out);
      g.way.scale.set(1, g.still ? 1 : 1 - GHOST.low * k, g.still ? 1 : 1 + g.stretch * k * k);      // (drawn out along its way and lower as it goes, the first to twice its length)
      g.fade.value = g.still ? 0.9 * (1 - k) : Math.min(1, 1.25 * (1 - k * k));
    }
  }

  let lastTime = 0;
  function update(G, events, dt, camera) {
    const p = G.player, n = G.companion, b = G.boss;
    b2.update(dt, { pos: p.pos, facing: p.facing, action: p.action, pace: p.pace, speed: Math.hypot(p.vel[0], p.vel[2]), vy: p.vel[1], airborne: p.airborne, gliding: p.gliding,
      attack: p.attack ? { name: p.attack.name, t: p.attack.t } : null, actionTime: p.actionTime, stance: p.stance, stanceTurn: p.stanceTurn, squared: p.squared, held: G.input.move[0] !== 0 || G.input.move[1] !== 0, skill: G.pods.pod042.skillT == null ? null : G.pods.pod042.skillT });
    s9.update(dt, { pos: n.pos, facing: n.facing, action: n.action, pace: n.pace, speed: Math.hypot(n.vel[0], n.vel[2]), vy: 0, airborne: false, attack: null, actionTime: n.actionTime, stance: n.stance, held: true });
    const blade = placeSword(b2, dt, G.time); placeSword(s9, dt, G.time);
    evadeFigures(events, dt);
    for (const id in pods) {
      const s = G.pods[id], o = pods[id]; o.bob += dt;
      o.group.position.set(s.pos[0], s.pos[1] + Math.sin(o.bob * 1.7) * 0.05, s.pos[2]); o.group.rotation.y = -s.facing;
    }
    tankModel.update(b, dt, camera);
    // the sun's shadow box goes with 2B, and the place's light is what is around her
    focus.set(p.pos[0], 0, p.pos[2]); light.at(p.pos[0], p.pos[2]);
    if (b2.cameBack) { events.push({ type: 'bladeReturn', ...b2.cameBack }); b2.cameBack = null; }
    fx.update(G, events, dt, camera, { blade, b2, s9, pods, tank });
    lastTime = G.time;
  }
  return { update, b2, s9, pods, tank, fx, sun, light, focus, catcher, katana, sword9 };
}
