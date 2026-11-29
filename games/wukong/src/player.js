// The Destined One: input-driven state machine, resources, spells, stances, damage.
import * as THREE from 'three';
import { clamp, lerp, damp, dampAngle, angDiff, smoothstep } from './rng.js';

const DEG = Math.PI / 180;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();

export const P = {
  maxHp: 580, maxMana: 300, maxStamina: 300,
  jog: 5.2, sprint: 8.85, accel: 30, decel: 34, turn: 14,      // sprint 8.85 m/s: the masked SfM camera track covers 0.75 units/s at 11.8 m per unit
  sprintCoast: 1.5, sprintTurn: 1.8,              // while sprint is held the hero keeps his stride through brief stick drop-outs
  lateralReleaseGrace: 0.10,                    // release a sideways steering tap promptly; momentum is handled separately
  dodgeCost: 22, lightCost: 14, heavyCost: 30, sprintDrain: 5.2, staminaRegen: 110, staminaDelay: 0.55, jumpCost: 30,
  costs: { immobilize: 50, cloud: 35, pluck: 120 },
  cooldowns: { immobilize: 50, cloud: 40, pluck: 120, spirit: 90, transform: 120 },
  mightMax: 100,
};

// Light chain (Smash stance). Staff poses are [time 0..1, r, u, f, yaw, pitch].
const LIGHTS = [
  { dur: 0.50, hit: 0.20, lunge: 1.0, dmg: 124, focus: 0.15, reach: 2.6, pose: [[0, 0.34, 1.25, 0.05, 60, 28], [0.34, 0.20, 1.30, 0.25, 25, 24], [0.48, -0.15, 0.95, 0.60, -35, -18], [1, -0.30, 0.85, 0.35, -60, -25]], lean: [0, 0.18, 0.30, 0.1], spin: 0 },
  { dur: 0.52, hit: 0.22, lunge: 0.8, dmg: 124, focus: 0.15, reach: 2.7, pose: [[0, -0.40, 1.05, 0.20, -95, 5], [0.38, -0.20, 1.10, 0.45, -50, 4], [0.52, 0.30, 1.05, 0.55, 55, 0], [1, 0.45, 1.0, 0.25, 95, -8]], lean: [0, 0.12, 0.2, 0.08], spin: 0 },
  { dur: 0.58, hit: 0.26, lunge: 0.9, dmg: 140, focus: 0.2, reach: 2.7, pose: [[0, 0.30, 1.10, 0.08, 80, 55], [0.20, 0.22, 0.95, 0.15, 50, 40], [0.45, 0.22, 0.76, 0.18, -90, -5], [1, 0.25, 0.80, 0.10, -100, -8]], handoff: true, lean: [0, 0.1, -0.08, 0], spin: 0 },
  { dur: 1.35, hit: 0.30, lunge: 1.1, dmg: 170, focus: 0.28, reach: 2.9, pose: [[0, 0.35, 1.15, 0.10, 100, 5], [0.30, 0.35, 1.15, 0.30, 80, 0], [0.55, 0.30, 1.10, 0.45, 60, 0], [1, 0.30, 1.10, 0.30, 70, 0]], lean: [0, 0.15, 0.2, 0.05], spin: 1, twirl: 2 },
  { dur: 0.86, hit: 0.44, lunge: 1.4, dmg: 235, focus: 0.4, reach: 3.0, pose: [[0, 0.10, 1.70, 0.0, 0, 85], [0.40, 0.05, 1.95, 0.10, 0, 78], [0.52, 0.0, 0.75, 0.85, 0, -12], [1, 0.0, 0.65, 0.70, 0, -15]], lean: [0, -0.15, 0.45, 0.2], spin: 0, hop: 0.9, hopFullState: true },
];
const HOLD_IDLE = [0.36, 0.86, -0.02, -116, 47];        // staff resting in the right hand, head end behind the left shoulder
const HOLD_SPRINT = [0.24, 1.12, -0.12, -104, 36];      // source: right hand below shoulder; modest diagonal carry
const HOLD_GUARD = [0.28, 1.05, 0.30, -40, 35];
const HOLD_COMBAT_JOG = [0.32, 0.92, 0.10, -40, 0];  // source: nonsprint approach carries a level shaft at the waist; guard yaw preserves foreshortening

function poseAt(keys, t, out) {
  let i = 0; while (i < keys.length - 2 && keys[i + 1][0] <= t) i++;
  const a = keys[i], b = keys[i + 1]; let k = clamp((t - a[0]) / Math.max(1e-4, b[0] - a[0]), 0, 1); k = k * k * (3 - 2 * k);
  for (let j = 0; j < 5; j++) out[j] = lerp(a[j + 1], b[j + 1], k);
  return out;
}
const _pose = [0, 0, 0, 0, 0];
const Q3_FREE_RIGHT = new THREE.Vector3(0.55, 1.0, -0.08);
const Q4_FREE_LEFT = new THREE.Vector3(-0.45, 1.0, -0.08);

export class Player {
  constructor(game) {
    this.game = game;
    this.pos = new THREE.Vector3(0, 0, 0);
    this.vel = new THREE.Vector3();
    this.heading = 0;               // azimuth (0 = north), radians
    this.model = null; this.heroModel = null; this.wolfModel = null; this.spiritModel = null;
    this.reset();
  }

  reset() {
    this.heroModel?.resetStaffArmOwner();
    this.pos.set(0, 0, 0); this.vel.set(0, 0, -P.sprint); this.heading = 0;
    this.hp = P.maxHp; this.hpLag = P.maxHp; this.hpLagT = 0; this.mana = P.maxMana; this.stamina = 186; this.staminaIdle = 0;
    this.focus = 0; this.qi = 1; this.might = P.mightMax;
    this.stance = 'smash';
    this.cd = { immobilize: 0, cloud: 0, pluck: 0, spirit: 0, transform: 0 };
    this.st = 'move'; this.stT = 0; this.sub = {};
    this.lastStick = 0; this.stickAge = 0; this.moveDir = new THREE.Vector3(0, 0, -1); this.speed = P.sprint;
    this.chain = 0; this.chainTimer = 0; this.buffer = null; this.bufferT = 0;
    this.pending = [];              // face-button presses waiting for chord resolution
    this.iframes = 0; this.hitIds = new Map();
    this.cloud = 0; this.decoy = null;
    this.transformed = false; this.formHp = 0; this.formMax = 360; this.formMight = 1;
    this.gourds = 5; this.gourdFlash = 0;
    this.dead = false; this.camDistScale = 1;
    this.y = 0; this.vy = 0; this.airborne = false;
    this.runPhase = 0; this.hurtFlash = 0; this.shock = 0;
    this.lastHit = null;
    this.spiritT = -1;
    this.opening = true;            // the checkpoint starts mid-sprint: hold that stride until the first input arrives
    this._visualWasHop = false; this._visualLandingAge = Infinity;
  }

  setModels({ hero, wolf, spirit }) { this.heroModel = hero; this.wolfModel = wolf; this.spiritModel = spirit; this.model = hero; if (hero) { hero.staffArmOwnerEnabled = true; hero.resetStaffArmOwner(); } if (wolf) wolf.setVisible(false); if (spirit) spirit.setVisible(false); }

  get forward() { return _v.set(Math.sin(this.heading), 0, -Math.cos(this.heading)); }
  get sprinting() { return this.game.input.held('KeyX'); }
  busy() { return this.st !== 'move'; }

  // ---- input edges (called in arrival order from the fixed step) ----
  onDown(code) {
    this.opening = false;
    if (this.dead) { if (code === 'Enter' || code === 'Space' || code === 'KeyQ') this.game.requestRestart(); return; }
    const g = this.game;
    switch (code) {
      case 'KeyQ': case 'KeyR': case 'KeyE': case 'Space':
        this.pending.push({ code, tick: g.tick + 2, rt: g.input.held('KeyV') }); break;
      case 'KeyV': // RT arriving just after a face button still forms the chord
        for (const p of this.pending) p.rt = true;
        if (g.input.held('KeyC') || this.ltTick !== undefined && g.tick - this.ltTick <= 3) { this._spirit(); this.ltTick = undefined; }
        this.rtTick = g.tick; break;
      case 'KeyC':
        if (g.input.held('KeyV') || this.rtTick !== undefined && g.tick - this.rtTick <= 3) this._spirit();
        else this.ltTick = g.tick;
        break;
      case 'KeyZ': this._gourd(); break;
      case 'ArrowUp': this._setStance('pillar'); break;
      case 'ArrowRight': this._setStance('thrust'); break;
      case 'ArrowLeft': this._setStance('smash'); break;
      case 'KeyG': g.cam.toggleLock(); break;
      default: break;
    }
  }
  onUp(code) {
    if (code === 'KeyR') {
      // release of a held heavy
      for (const p of this.pending) if (p.code === 'KeyR') p.released = true;
      if (this.st === 'charge') this._releaseHeavy();
    }
    if (code === 'KeyQ' && this.sub && this.sub.holdQ) this.sub.holdQ = false;
  }

  _resolvePending() {
    const g = this.game;
    while (this.pending.length && this.pending[0].tick <= g.tick) {
      const p = this.pending.shift();
      const rt = p.rt || g.input.held('KeyV');
      if (rt) {
        if (p.code === 'KeyQ') this._cast('immobilize');
        else if (p.code === 'KeyR') this._cast('cloud');
        else if (p.code === 'Space') this._cast('pluck');
        else if (p.code === 'KeyE') this._transform();
      } else {
        if (p.code === 'KeyQ') this._light();
        else if (p.code === 'KeyR') this._heavy(p.released);
        else if (p.code === 'KeyE') this._dodge();
        else if (p.code === 'Space') this._jump();
      }
    }
    // LT alone -> staff spin
    if (this.ltTick !== undefined && g.tick - this.ltTick > 3) { this.ltTick = undefined; this._spin(); }
  }

  canAct() { return this.st === 'move' || (this.st === 'attack' && this.stT > this.sub.dur * 0.55) || (this.st === 'heavy' && this.stT > this.sub.dur * 0.8) || (this.st === 'getup' && this.stT > 0.35); }
  _enter(st, sub = {}) { this.st = st; this.stT = 0; this.sub = sub; }

  _setStance(s) { if (this.transformed) return; if (this.stance !== s) { this.stance = s; this.game.hud.pulseStance(); this.game.log('stance', { s }); } }

  _light() {
    if (this.cloud > 0 && this.st === 'move') { this._unveil(); return; }
    if (this.st === 'cast') return;
    if (this.st === 'attack') { this.buffer = 'light'; this.bufferT = 0.45; return; }
    if (!this.canAct()) { if (this.st === 'dodge' || this.st === 'getup' || this.st === 'heavy' || this.st === 'cast') { this.buffer = 'light'; this.bufferT = 0.3; } return; }
    this._startLight();
  }
  _startLight() {
    if (this.stamina < 4) return;
    const tf = this.transformed;
    const idx = (this.chainTimer > 0 ? this.chain : 0) % (tf ? 4 : LIGHTS.length);
    const def = tf ? { dur: 0.19, hit: 0.07, lunge: 0.35, dmg: 22, focus: 0.03, reach: 3.0, fire: true, spin: 1 } : LIGHTS[idx];
    this.stamina = Math.max(0, this.stamina - (tf ? 0 : P.lightCost)); this.staminaIdle = 0;
    // The chain's starter closes distance on a locked target; follow-ups shuffle to stay in reach.
    const starter = idx === 0 && !tf;
    const locked = this._faceTarget(def.reach + (starter ? 5.0 : 3.2));
    let lunge = def.lunge;
    if (locked) { const cp = this.game.boss.closestBody(_v.copy(this.pos).setY(1.2), _w); const flat = Math.hypot(cp.point.x - this.pos.x, cp.point.z - this.pos.z) - (cp.u >= 0 ? this.game.bossRadius(cp.u) : 1.2); lunge = clamp(flat - 1.3, 0.15, starter ? 5.6 : 3.4); }
    this._enter('attack', { idx, dur: def.dur, hit: def.hit, def, hitDone: false, lunge });
    this.chain = idx + 1; this.chainTimer = def.dur + 0.5;
    this.game.log('attack', { idx, tf });
  }
  _heavy(released) {
    if (!this.canAct()) { return; }
    if (this.stamina < 4) return;
    this._faceTarget(8);
    if (released || this.transformed) { this._enter('charge', { t: 0, quick: true }); this._releaseHeavy(); return; }
    this._enter('charge', { t: 0 });
  }
  _releaseHeavy() {
    const charge = this.sub.t || this.stT;
    const pips = Math.floor(this.focus + 1e-6);
    const power = 1 + Math.min(1, charge / 1.2) * 0.8 + pips * 0.9;
    const tf = this.transformed;
    this.stamina = Math.max(0, this.stamina - P.heavyCost); this.staminaIdle = 0;
    this._faceTarget(tf ? 60 : 9);
    let def;
    if (tf) def = { dur: 0.95, hit: 0.62, dash: true, dmg: 560, kind: 'heavy', reach: 3.6, fire: true };
    else if (this.stance === 'thrust') def = { dur: 0.75, hit: 0.22, lunge: 2.4, dmg: 150 * power, kind: 'heavy', reach: 5.5, thrust: true };
    else if (this.stance === 'pillar') def = { dur: 0.9, hit: 0.42, lunge: 1.0, dmg: 150 * power, kind: 'heavy', reach: 3.6, hop: 1.6 };
    else def = { dur: 0.85, hit: 0.36, lunge: 1.5, dmg: 150 * power, kind: 'heavy', reach: 3.2, hop: 0.6 };
    if (!tf) this.focus = Math.max(0, this.focus - pips);
    let dashTo = null;
    if (def.dash) { // Chasse-lune: a chain of lightning-fast strikes that carries the form to its target
      const cp = this.game.boss.closestBody(_v.copy(this.pos).setY(1.2), new THREE.Vector3());
      if (cp.dist < 55) { const d = cp.point.clone().setY(0).sub(this.pos).setY(0); const l = d.length(); if (l > 2.2) dashTo = this.pos.clone().addScaledVector(d, (l - 1.9) / l); }
    }
    this._enter('heavy', { dur: def.dur, hit: def.hit, def, hitDone: false, lunge: def.lunge || 0, dashTo, from: this.pos.clone(), power });
    this.game.log('heavy', { power, stance: this.stance, tf });
  }
  _dodge() {
    if (!(this.st === 'move' || this.st === 'attack' || this.st === 'charge' || (this.st === 'heavy' && this.stT > this.sub.dur * 0.6) || (this.st === 'dodge' && this.stT > 0.34) || (this.st === 'getup' && this.stT > 0.2) || (this.st === 'cast' && this.stT > 0.5))) return;
    if (this.stamina < 6) return;
    this.stamina = Math.max(0, this.stamina - P.dodgeCost); this.staminaIdle = 0;
    const mv = this.game.input.moveVector();
    let dir;
    if (Math.hypot(mv[0], mv[1]) > 0.3) { const f = this.game.cam.forward(_v); dir = new THREE.Vector3(f.x * mv[1] - f.z * mv[0], 0, f.z * mv[1] + f.x * mv[0]).normalize(); }
    else dir = this.forward.clone().multiplyScalar(-1);
    const nth = (this.st === 'dodge' ? (this.sub.nth || 1) + 1 : 1);
    this._enter('dodge', { dir, dur: 0.50, nth, back: Math.hypot(mv[0], mv[1]) <= 0.3 });
    this.iframes = 0.36;
    // perfect dodge: an attack volume or a bolt about to land right now
    if (this.game.threatSoon(this.pos, 0.22)) { this.focus = Math.min(3.999, this.focus + 0.4); this.game.fx.afterimage(this); this.game.log('perfectDodge', {}); }
    if (!this.sub.back) this.heading = Math.atan2(dir.x, -dir.z);
    this.chainTimer = 0;
  }
  _jump() {
    if (this.st !== 'move' || this.airborne || this.stamina < P.jumpCost * 0.5) return;
    this.stamina = Math.max(0, this.stamina - P.jumpCost); this.staminaIdle = 0;
    this.vy = 7.2; this.airborne = true; this._enter('jump', {});
  }
  _spin() { if (this.st !== 'move' || this.transformed) return; this._enter('spin', { dur: 0.7 }); }
  _gourd() {
    // Drinking needs a free hand and a steady stride: not while sprinting, attacking, dodging, casting or staggered.
    this.gourdAttempt = this.game.time;
    if (this.transformed || this.st !== 'move' || this.sprinting || this.airborne || this.gourds <= 0 || this.hp >= P.maxHp) { this.game.log('gourdRefused', { st: this.st, sprint: this.sprinting }); return; }
    this.gourds--; this._enter('drink', { dur: 1.25, healed: false });
    this.game.log('gourd', {});
  }
  _cast(spell) {
    const g = this.game;
    if (this.transformed) return;
    if (!(this.st === 'move' || (this.st === 'attack' && this.stT > this.sub.dur * 0.5) || (this.st === 'cast' && this.stT > 0.35) || this.st === 'getup')) return;
    if (this.cd[spell] > 0 || this.mana < P.costs[spell]) { g.hud.denySpell(spell); g.log('castRefused', { spell }); return; }
    this.mana -= P.costs[spell]; this.cd[spell] = P.cooldowns[spell];
    if (spell === 'cloud') {
      this.cloud = 7.0; this.decoy = { pos: this.pos.clone(), heading: this.heading, t: 0 };
      g.fx.cloudStep(this); this._enter('cast', { spell, dur: 0.32 });
    } else if (spell === 'pluck') {
      this._enter('cast', { spell, dur: 2.15, done: false });
    } else if (spell === 'immobilize') {
      this._faceTarget(40); this._enter('cast', { spell, dur: 0.62, done: false });
    }
    g.log('cast', { spell });
  }
  _unveil() {
    // strike out of Cloud Step
    this.cloud = 0; this.decoy = null; this.game.fx.unveil(this);
    this._faceTarget(12);
    this._enter('attack', { idx: 4, dur: 0.6, hit: 0.24, def: { dur: 0.6, hit: 0.24, lunge: 2.2, dmg: 190, kind: 'unveil', reach: 3.4, pose: LIGHTS[4].pose, lean: LIGHTS[4].lean, hop: 0.5, unveil: true }, hitDone: false, lunge: 2.2 });
    this.game.log('unveil', {});
  }
  _spirit() {
    if (this.transformed || this.cd.spirit > 0 || this.qi < 1 || !(this.st === 'move' || this.st === 'attack')) { this.game.log('spiritRefused', {}); return; }
    this.cd.spirit = P.cooldowns.spirit; this.qi = 0;
    this._faceTarget(60);
    this._enter('spirit', { dur: 2.45, hitDone: false, from: null });
    this.game.fx.spiritMorph(this, true);
    this.game.log('spirit', {});
  }
  _transform() {
    if (this.transformed) { if (this.st === 'move') this._revert(); return; }
    if (this.cd.transform > 0 || this.might < P.mightMax || !(this.st === 'move' || this.st === 'attack' || this.st === 'dodge')) { this.game.log('transformRefused', {}); return; }
    this.cd.transform = P.cooldowns.transform; this.might = 0;
    this._enter('cast', { spell: 'transform', dur: 0.85, done: false });
    this.game.fx.transformPuff(this);
    this.game.log('transform', {});
  }
  _revert() {
    this.heroModel?.resetStaffArmOwner();
    this.transformed = false; this.model.setVisible(false); this.model = this.heroModel; this.model.setVisible(true);
    this.game.fx.transformPuff(this); this.game.hud.setTransformed(false);
  }

  _faceTarget(range) {
    const cp = this.game.boss.closestBody(_v.copy(this.pos).setY(1.2), _w);
    if (cp.dist < range) { const dx = cp.point.x - this.pos.x, dz = cp.point.z - this.pos.z; if (Math.hypot(dx, dz) > 0.3) { this.heading = Math.atan2(dx, -dz); return true; } }
    const f = this.game.cam.forward(_u); this.heading = Math.atan2(f.x, -f.z);
    return false;
  }

  // Strike test against the dragon: sample the staff's reach in front of the hero.
  _strike(def) {
    const g = this.game, boss = g.boss;
    const f = this.forward.clone();
    let best = null;
    const tall = def.dash || def.unveil;                    // the dash and the strike out of Cloud Step are leaping cuts
    const hs = tall ? [0.6, 1.4, 2.4, 3.3, 4.4, 5.6, 6.8] : [0.6, 1.4, 2.4, 3.3], tol = tall ? 1.1 : 0.75;
    for (const fr of [0.5, 1.3, 2.2, def.reach]) for (const h of hs) {
      const p = _v.set(this.pos.x + f.x * fr, this.pos.y + h, this.pos.z + f.z * fr);
      const cp = boss.closestBody(p, _w);
      if (cp.dist < tol && (!best || cp.dist < best.dist)) best = { dist: cp.dist, point: cp.point.clone(), u: cp.u };
    }
    if (!best && def.dash) { // the chase ends in a leaping cut at whatever part of her is nearest
      const cp = boss.closestBody(_v.copy(this.pos).setY(1.6), _w); if (cp.dist < 7.5) best = { dist: cp.dist, point: cp.point.clone(), u: cp.u }; }
    if (!best) { g.log('whiff', {}); return false; }
    const kind = def.kind || (def.fire ? 'fire' : 'light');
    const dealt = boss.damage(def.dmg, kind, best.point);
    if (!this.transformed) { this.focus = Math.min(3.999, this.focus + (def.focus || 0.2)); this.qi = Math.min(1, this.qi + 0.04); this.might = Math.min(P.mightMax, this.might + 3); }
    g.fx.hitSpark(best.point, def.fire ? 'fire' : (def.unveil ? 'unveil' : 'gold'), def.kind === 'heavy' || def.unveil ? 1.6 : 1.0);
    g.cam.addShake(def.kind ? 0.35 : 0.14);
    g.hitstop(def.kind ? 0.07 : 0.03);
    g.log('hit', { kind, dmg: Math.round(dealt), hp: Math.round(boss.hp) });
    return true;
  }

  takeHit(dmg, knock, from, id) {
    if (this.dead || this.st === 'dead') return false;
    if (this.iframes > 0 || this.st === 'spirit' || this.st === 'down' || (this.st === 'getup' && this.stT < 0.45) || (this.st === 'cast' && this.sub.spell === 'transform')) { this.game.log('evade', { id }); return false; }
    if (this.transformed) {
      this.formHp -= dmg * 0.4; this.hpLagT = 0.5; this.hurtFlash = 1;      // the form is hardier than the monkey (footage: the burst costs ~13% of its bar)
      if (this.formHp <= 0) { this._revert(); }
    } else {
      this.hp = Math.max(0, this.hp - dmg); this.hpLagT = 0.6; this.hurtFlash = 1;
    }
    this.cloud = 0;
    this.game.cam.addShake(0.5);
    this.game.fx.playerHit(this, knock);
    this.game.log('playerHit', { id, dmg, hp: this.hp });
    if (this.hp <= 0 && !this.transformed) { this.dead = true; this._enter('dead', {}); this.game.onPlayerDead(); return true; }
    const away = _v.copy(this.pos).sub(from || this.pos).setY(0); if (away.lengthSq() < 0.01) away.copy(this.forward).multiplyScalar(-1); away.normalize();
    if (knock >= 2) { this._enter('down', { dir: away.clone(), dur: 1.5, launch: 1 }); this.vy = 6.5; this.airborne = true; }
    else if (knock >= 1 && !this.transformed) { this._enter('down', { dir: away.clone(), dur: 1.25, launch: 0 }); }
    else { this._enter('hit', { dir: away.clone(), dur: 0.45 }); }
    this.chainTimer = 0; this.buffer = null;
    return true;
  }

  step(dt) {
    const g = this.game, input = g.input;
    this.stT += dt;
    this._resolvePending();
    for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - dt);
    this.camDistScale = damp(this.camDistScale, this.st === 'spirit' ? 0.94 : 1, 4, dt);
    this.camBetaScale = damp(this.camBetaScale ?? 1, 1, 4, dt);
    this.iframes = Math.max(0, this.iframes - dt);
    this.chainTimer = Math.max(0, this.chainTimer - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.5);
    this.gourdFlash = Math.max(0, this.gourdFlash - dt * 3);
    if (this.buffer) { this.bufferT -= dt; if (this.bufferT <= 0) this.buffer = null; }
    if (this.hpLag > this.hp) { this.hpLagT -= dt; if (this.hpLagT <= 0) this.hpLag = Math.max(this.hp, this.hpLag - P.maxHp * 0.5 * dt); } else this.hpLag = this.hp;
    if (this.cloud > 0) { this.cloud -= dt; if (this.decoy) this.decoy.t += dt; if (this.cloud <= 0) { this.decoy = null; g.fx.cloudEnd(this); } }
    if (this.transformed) { this.formMight -= dt / 26; if (this.formMight <= 0 && this.st === 'move') this._revert(); }

    // ---- movement intent ----
    const mv = input.moveVector(); const mag = Math.min(1, Math.hypot(mv[0], mv[1]));
    const camF = g.cam.forward(_u);
    const sprint = this.sprinting && !this.transformed ? true : this.sprinting;
    let wish = _w.set(0, 0, 0), wishSpeed = 0;
    // Threshold-derived forward keys can flicker. Keep that dropout handling separate from lateral steering:
    // a released sideways tap must not continue turning the running character for most of a second.
    let mx = mv[0], my = mv[1], m2 = mag;
    if (mag > 0.1) { if (this.stickHeld === undefined || this.stickHeld < 0) this.stickHeld = 0; this.stickHeld += dt; this.lastMv = [mv[0], mv[1]]; this.bridge = 0; }
    else {
      if (this.stickHeld > 0) {
        const lateral = this.lastMv && Math.abs(this.lastMv[0]) > 0.1 && Math.abs(this.lastMv[1]) < 0.1;
        this.bridge = this.stickHeld < 0.35 ? (lateral ? P.lateralReleaseGrace : 0.8) : 0;
        this.stickHeld = -1;
      }
      if (this.bridge > 0 && this.lastMv && input.lastDevice === 'keyboard') { this.bridge -= dt; mx = this.lastMv[0]; my = this.lastMv[1]; m2 = Math.min(1, Math.hypot(mx, my)); }
    }
    if (m2 > 0.1 && g.cam.mode === 'lock' && my > 0) {
      // Locked on, a roughly forward push runs at the target: the sideways part of the stick only bends the path.
      const ang = Math.atan2(mx, my); const k = lerp(0.4, 1.0, smoothstep(0.5, 1.45, Math.abs(ang)));
      const a2 = ang * k; mx = Math.sin(a2) * m2; my = Math.cos(a2) * m2;
    }
    if (m2 > 0.1) {
      wish.set(camF.x * my - camF.z * mx, 0, camF.z * my + camF.x * mx).normalize();
      this.moveDir.copy(wish); this.stickAge = 0;
      wishSpeed = (sprint ? P.sprint : P.jog) * (m2 < 0.6 ? m2 : 1);
    } else {
      this.stickAge += dt;
      // sprint keeps its stride through short stick drop-outs
      // (he coasts along his present line of travel: a released stick carries momentum, it does not keep steering)
      if (sprint && this.stickAge < P.sprintCoast && this.speed > 1.0) { wish.set(this.vel.x, 0, this.vel.z); if (wish.lengthSq() > 1e-4) wish.normalize(); else wish.copy(this.moveDir); wishSpeed = P.sprint; }
      else if (this.opening && this.game.time < 0.6) { wish.copy(this.moveDir); wishSpeed = P.sprint; this.stickAge = 0; }
    }
    if (this.game.time >= 0.6) this.opening = false;
    if (this.cloud > 0) wishSpeed *= 1.25;
    if (this.transformed) wishSpeed *= 1.05;

    let moveAllowed = false, speedScale = 1;
    switch (this.st) {
      case 'move': moveAllowed = true; break;
      case 'jump': moveAllowed = true; speedScale = 0.9; if (!this.airborne && this.stT > 0.1) this._enter('move'); break;
      case 'drink': moveAllowed = true; speedScale = 0.35;
        if (!this.sub.healed && this.stT > 0.75) { this.sub.healed = true; this.hp = Math.min(P.maxHp, this.hp + P.maxHp * 0.33); this.gourdFlash = 1; }
        if (this.stT >= this.sub.dur) this._enter('move'); break;
      case 'attack': case 'heavy': {
        const s = this.sub, def = s.def;
        // lunge during the wind-up
        if (s.dashTo && this.stT < s.hit) { // homing dash: keeps closing on the nearest part of her body until the blow lands
          const cp = g.boss.closestBody(_v.copy(this.pos).setY(1.2), _w);
          const dx = cp.point.x - this.pos.x, dz = cp.point.z - this.pos.z; const flat = Math.hypot(dx, dz);
          if (this.stT > s.dur * 0.1 && flat > 2.0) { const remain = Math.max(dt, s.hit - this.stT); const sp = Math.min(95, (flat - 1.9) / remain); this._moveBy(dx / flat * sp * dt, dz / flat * sp * dt); this.heading = Math.atan2(dx, -dz); g.fx.flame(_u.copy(this.pos).setY(1.0), 2, 1.2); }
        }
        else if (this.stT < s.hit && s.lunge) { const sp = s.lunge / s.hit; const f = this.forward; this._moveBy(f.x * sp * dt, f.z * sp * dt); }
        if (!s.hitDone && this.stT >= s.hit) { s.hitDone = true; if (def.unveil && input.held('KeyQ')) def.dmg = 330; this._strike(def); if (def.thrust) g.fx.thrust(this); }
        if (this.st === 'attack' && this.buffer === 'light' && this.stT > s.dur * 0.62) { this.buffer = null; this._startLight(); break; }
        if (this.stT >= s.dur) { this._enter('move'); if (this.buffer === 'light') { this.buffer = null; this._startLight(); } }
        this.vel.set(0, 0, 0); this.speed = 0;
        break;
      }
      case 'charge': {
        this.sub.t = this.stT; this.focus = Math.min(3.999, this.focus + dt * 0.5);
        moveAllowed = this.stance === 'smash'; speedScale = 0.6;
        if (this.sub.quick) break;
        if (!input.held('KeyR') && this.stT > 0.05) this._releaseHeavy();
        break;
      }
      case 'dodge': {
        const s = this.sub; const k = this.stT / s.dur;
        const sp = (s.back ? 7.0 : 10.5) * (1 - k * k * 0.85);
        this._moveBy(s.dir.x * sp * dt, s.dir.z * sp * dt);
        if (this.stT >= s.dur) { this._enter('move'); this.vel.copy(s.dir).multiplyScalar(2.0); this.speed = 2; if (this.buffer === 'light') { this.buffer = null; this._startLight(); } }
        break;
      }
      case 'spin': if (this.stT >= this.sub.dur) this._enter('move'); break;
      case 'cast': {
        const s = this.sub;
        if (s.spell === 'immobilize' && !s.done && this.stT > 0.34) { s.done = true; g.castImmobilize(this); }
        if (s.spell === 'pluck' && !s.done && this.stT > 1.95) { s.done = true; g.spawnClones(this); }
        if (s.spell === 'transform' && !s.done && this.stT > 0.5) { s.done = true; this._becomeWolf(); }
        if (s.spell === 'cloud') moveAllowed = true;
        if (this.stT >= s.dur) this._enter('move');
        break;
      }
      case 'spirit': {
        const s = this.sub;
        // charge, then a draw-slash that carries the spirit through its target
        if (this.stT > 1.72 && !s.from) { s.from = this.pos.clone(); this._faceTarget(60); const cp = g.boss.closestBody(_v.copy(this.pos).setY(1.5), new THREE.Vector3()); const reach = clamp(cp.dist - 2.0, 5, 24); s.to = this.pos.clone().addScaledVector(this.forward, reach); g.fx.spiritSlash(this, s.from, s.to); }
        if (s.from) { const k = smoothstep(1.72, 1.95, this.stT); this.pos.lerpVectors(s.from, s.to, k); }
        if (!s.hitDone && this.stT > 1.86) {
          s.hitDone = true;
          // the slash covers the whole dash line
          let hit = false;
          for (let k = 0; k <= 8 && !hit; k++) { const p = _v.lerpVectors(s.from, s.to, k / 8); for (const h of [1.0, 2.2, 3.4, 4.8, 6.2]) { p.y = h; const cp = g.boss.closestBody(p, _w); if (cp.dist < 2.4) { g.boss.damage(570, 'spirit', cp.point); g.fx.hitSpark(cp.point.clone(), 'gold', 2.2); g.cam.addShake(0.6); g.hitstop(0.09); g.log('hit', { kind: 'spirit', hp: Math.round(g.boss.hp) }); hit = true; break; } } }
          if (!hit) g.log('whiff', { kind: 'spirit' });
        }
        if (this.stT > 2.1 && !s.back) { s.back = true; g.fx.spiritMorph(this, false); }
        if (this.stT >= s.dur) this._enter('move');
        break;
      }
      case 'hit': { const s = this.sub; const sp = 5 * (1 - this.stT / s.dur); this._moveBy(s.dir.x * sp * dt, s.dir.z * sp * dt); if (this.stT >= s.dur) this._enter('move'); break; }
      case 'down': {
        const s = this.sub; const sp = (s.launch ? 9 : 6) * Math.max(0, 1 - this.stT / 0.8);
        this._moveBy(s.dir.x * sp * dt, s.dir.z * sp * dt);
        if (this.stT >= s.dur && !this.airborne) this._enter('getup', { dur: 0.7 });
        break;
      }
      case 'getup': if (this.stT >= this.sub.dur) this._enter('move'); break;
      case 'dead': break;
      default: break;
    }

    // ---- locomotion integration ----
    if (moveAllowed) {
      const tv = _v.copy(wish).multiplyScalar(wishSpeed * speedScale);
      // at a sprint he carries momentum: the line of travel swings round at a bounded rate instead of snapping to the stick
      { const sp0 = Math.hypot(this.vel.x, this.vel.z), tl = Math.hypot(tv.x, tv.z);
        if (sp0 > 6.0 && tl > 6.0) { const a0 = Math.atan2(this.vel.x, -this.vel.z), a1 = Math.atan2(tv.x, -tv.z); const da = clamp(angDiff(a0, a1), -P.sprintTurn * dt, P.sprintTurn * dt); const a = a0 + da; tv.set(Math.sin(a) * tl, 0, -Math.cos(a) * tl); } }
      const dv = tv.sub(this.vel); const rate = (wishSpeed > 0.1 ? P.accel : P.decel) * dt;
      const dl = dv.length(); if (dl > rate) dv.multiplyScalar(rate / dl);
      this.vel.add(dv);
      this.speed = Math.hypot(this.vel.x, this.vel.z);
      this._moveBy(this.vel.x * dt, this.vel.z * dt);
      if (this.speed > 0.4) this.heading = dampAngle(this.heading, Math.atan2(this.vel.x, -this.vel.z), P.turn, dt);
      if (sprint && this.speed > P.jog + 0.5 && this.st === 'move') { this.stamina = Math.max(0, this.stamina - P.sprintDrain * dt); this.staminaIdle = 0; }
    } else if (this.st !== 'attack' && this.st !== 'heavy') { this.vel.multiplyScalar(Math.max(0, 1 - 10 * dt)); this.speed = Math.hypot(this.vel.x, this.vel.z); }
    // vertical
    if (this.airborne) { this.vy -= 19 * dt; this.pos.y += this.vy * dt; if (this.pos.y <= 0) { this.pos.y = 0; this.vy = 0; this.airborne = false; } }
    // stamina regen
    this.staminaIdle += dt;
    if (this.staminaIdle > P.staminaDelay) this.stamina = Math.min(P.maxStamina, this.stamina + P.staminaRegen * dt);
    // arena bounds and the dragon's bulk
    const r = Math.hypot(this.pos.x, this.pos.z); if (r > 520) { this.pos.x *= 520 / r; this.pos.z *= 520 / r; }
    this._collideBoss();
    // hazards
    this._hazards();
  }

  _moveBy(dx, dz) { this.pos.x += dx; this.pos.z += dz; }

  _collideBoss() {
    const P3 = this.game.boss.state.pos, N = P3.length / 3;
    for (let i = 0; i < N; i += 2) {
      const y = P3[i * 3 + 1]; const u = i / (N - 1);
      const rr = this.game.bossRadius(u);
      if (y - rr > 1.5 || this.pos.y > y + rr * 0.6) continue;
      const dx = this.pos.x - P3[i * 3], dz = this.pos.z - P3[i * 3 + 2]; const d = Math.hypot(dx, dz), min = rr * 0.92 + 0.38;
      if (d < min && d > 1e-4) { this.pos.x += dx / d * (min - d); this.pos.z += dz / d * (min - d); }
    }
  }

  _hazards() {
    const g = this.game;
    // body / bite capsules
    if (this.cloud > 0) return;          // unseen in Cloud Step: she strikes at the decoy
    for (const hv of g.boss.hitVolumes) {
      if (this.hitIds.has(hv.id) && g.time - this.hitIds.get(hv.id) < 1.2) continue;
      const cx = this.pos.x, cy = this.pos.y + 0.95, cz = this.pos.z;
      const abx = hv.b.x - hv.a.x, aby = hv.b.y - hv.a.y, abz = hv.b.z - hv.a.z;
      const t = clamp(((cx - hv.a.x) * abx + (cy - hv.a.y) * aby + (cz - hv.a.z) * abz) / (abx * abx + aby * aby + abz * abz + 1e-9), 0, 1);
      const d = Math.hypot(cx - (hv.a.x + abx * t), cy - (hv.a.y + aby * t), cz - (hv.a.z + abz * t));
      if (d < hv.r + 0.45) {
        this.hitIds.set(hv.id, g.time);
        this.takeHit(hv.dmg, hv.knock, _v.set(hv.a.x + abx * t, 0, hv.a.z + abz * t), hv.id);
      }
    }
  }

  _becomeWolf() {
    if (!this.wolfModel) return;
    this.heroModel?.resetStaffArmOwner();
    this.transformed = true; this.formHp = this.formMax; this.formMight = 1; this.cloud = 0;
    this.model.setVisible(false); this.model = this.wolfModel; this.model.setVisible(true);
    this.game.hud.setTransformed(true);
  }

  // ---- presentation (called every fixed step after the simulation) ----
  animate(dt) {
    const m = this.model; if (!m) return; m.freeRightHand = null; m.freeLeftHand = null; m.bodyPose = null; m.staffGroundClearance = null; m.staffMinimumReach = 0;
    const g = this.game;
    m.root.position.copy(this.pos);
    m.setHeading(this.heading);
    let lean = 0, roll = 0, hop = 0, spin = 0, crouch = 0, ik = 1, two = 0, trail = null;
    const st = this.st, sub = this.sub, tf = this.transformed;
    const visualHop = st === 'attack' && !!sub.def?.hopFullState && m === this.heroModel && !tf;
    if (this._visualWasHop && !visualHop && st === 'move' && !this.airborne) this._visualLandingAge = 0;
    else if (st === 'move' && Number.isFinite(this._visualLandingAge)) this._visualLandingAge += dt;
    else if (st !== 'move') this._visualLandingAge = Infinity;
    this._visualWasHop = visualHop;
    const set = (a, o) => m.setStaffPose(a[0], a[1], a[2], a[3], a[4], o);
    if (st === 'move' || st === 'jump' || st === 'drink' || (st === 'cast' && sub.spell === 'cloud')) {
      const sp = this.speed;
      if (this.airborne) m.play('jump', { fade: 0.12, timeScale: 1.0 });
      else if (sp > 5.6) { m.play('run', { fade: 0.18, timeScale: lerp(1.15, 1.25, smoothstep(5.6, P.sprint, sp)) }); } // authored run already leans forward; +X tilt would lean it backward
      else if (sp > 2.6) m.play('run', { fade: 0.2, timeScale: sp / 5.6 * 1.15 });
      else if (sp > 0.25) m.play('walk', { fade: 0.2, timeScale: Math.max(0.6, sp / 1.5) });
      else if (g.boss && g.boss.closestBody(_v.copy(this.pos).setY(1.2), _w).dist < 22 && !this.transformed) { m.sampleClip('slash', 1.32, { fade: 0.12 }); two = 1; }      // beside her he never stands at ease: a coiled guard
      else m.play('idle', { fade: 0.25 });
      const combatJog = st === 'move' && !this.airborne && !tf && !this.sprinting && sp > 0.25 && sp <= 5.6
        && g.cam?.mode === 'lock' && g.boss && g.boss.closestBody(_v.copy(this.pos).setY(1.2), _w).dist < 22;
      if (combatJog) set(HOLD_COMBAT_JOG, { gripT: -0.18, blend: 10 });
      else if (sp > 5.6 && !tf) set(HOLD_SPRINT, { gripT: 0.06, blend: 9 });
      else if (two > 0 && !tf) set(HOLD_GUARD, { twoHand: 1, leftT: -0.25, blend: 10 });
      else set(tf ? [0.34, 1.0, 0.05, -60, 20] : HOLD_IDLE, { gripT: -0.10, blend: 9 });
      if (!tf && m === this.heroModel && st === 'move' && !this.airborne && (combatJog || two > 0)) {
        const landing = Number.isFinite(this._visualLandingAge) ? 1 - smoothstep(0.05, 0.70, this._visualLandingAge) : 0;
        m.bodyPose = { key: combatJog ? 'combat-jog' : 'guard', phase: 0, drop: (combatJog ? 0.09 : 0.16) + 0.14 * landing,
          torsoWeight: combatJog ? 0.45 + 0.30 * landing : 0.70, torsoLean: 0.20,
          width: combatJog ? 0.025 : 0.08, front: combatJog ? 0 : 0.08, back: combatJog ? 0 : 0.05 };
      }
    } else if (st === 'attack' || st === 'heavy') {
      const def = sub.def, k = clamp(this.stT / sub.dur, 0, 1);
      if (!tf && m === this.heroModel) {
        // The 6.58 s export's useful wind-up/strike/recovery is 1.45/2.08/2.42 s.
        // Align its actual strike with this attack's hit; the old 3x cap ended short attacks in the lead-in.
        const hitPhase = clamp(sub.hit / Math.max(sub.dur, 1e-4), 0.15, 0.85);
        const poseTime = k <= hitPhase ? lerp(1.45, 2.08, k / hitPhase) : lerp(2.08, 2.42, (k - hitPhase) / (1 - hitPhase));
        m.sampleClip('slash', poseTime, { fade: 0.055 });
      } else {
        m.play('slash', { fade: 0.07, loop: false, at: this.stT < dt * 1.5 ? 0.12 : null, timeScale: clamp(m.clipDuration('slash') * 0.8 / Math.max(0.3, sub.dur), 0.6, 3.0) });
      }
      if (def.pose) {
        poseAt(def.pose, k, _pose);
        // The fourth light's recovery rolls the shaft twice in a vertical plane.
        // These are generic attack phases; the strike and its initial pose stay unchanged.
        const twirl = def.twirl ? smoothstep(0.40, 0.48, k) * (1 - smoothstep(0.93, 1, k)) : 0;
        if (def.twirl) {
          if (k >= 0.40) { m.staffGroundClearance = 0.02; m.staffMinimumReach = 0.055; }
          _pose[0] = lerp(_pose[0], 0.20, twirl); _pose[1] = lerp(_pose[1], 1.18, twirl);
          _pose[2] = lerp(_pose[2], 0.45, twirl); _pose[3] = lerp(_pose[3], 70, twirl);
          _pose[4] -= 360 * def.twirl * clamp((k - 0.44) / (0.93 - 0.44), 0, 1);
        }
        if (def.handoff) {
          // Source Q3: both wrists at the belt; right hand releases while the
          // staff passes the left shoulder, then catches a natural waist grip.
          const release = smoothstep(0.04, 0.12, k) * (1 - smoothstep(0.20, 0.30, k));
          m.freeRightHand = Q3_FREE_RIGHT;
          set(_pose, { gripT: -0.10, twoHand: 1, leftT: lerp(-0.20, 0.20, smoothstep(0.12, 0.28, k)), rightHand: 1 - release, blend: 40 });
        } else {
          // Source recovery: the right hand rolls the shaft while the left
          // opens into a waist-side fist, then regrips for the next light.
          const release = def.twirl ? smoothstep(0.32, 0.42, k) * (1 - smoothstep(0.94, 1, k)) : 0;
          if (def.twirl) m.freeLeftHand = Q4_FREE_LEFT;
          set(_pose, { gripT: lerp(-0.18, 0, twirl), twoHand: 1 - release, leftT: -0.22, blend: 40 });
        }
        two = 1;
      }
      else if (def.thrust) { const e = smoothstep(0.1, sub.hit / sub.dur, k) * (1 - smoothstep(0.5, 1, k)); set([0.18, 1.15, 0.2 + e * 1.3, 0, 2], { gripT: -0.3, twoHand: 1, leftT: -0.2, blend: 40 }); lean = 0.25 * e; }
      else if (def.fire) { const a = (this.chain % 2 ? 1 : -1) * (k * 360 - 180); set([0.1, 1.15, 0.35, a, 10 * Math.sin(k * 6)], { gripT: 0, twoHand: 1, leftT: -0.2, blend: 50 }); spin = (this.chain % 2 ? 1 : -1) * k * Math.PI * 2; }
      else { const e = smoothstep(0, sub.hit / sub.dur, k); set([0.05, lerp(1.9, 0.6, e), lerp(0.1, 0.9, e), 0, lerp(85, -12, e)], { gripT: -0.2, twoHand: 1, leftT: -0.2, blend: 40 }); lean = lerp(-0.2, 0.45, e); }
      if (def.lean && (tf || m !== this.heroModel)) { const L = def.lean; const f = k * (L.length - 1); const i = Math.min(L.length - 2, Math.floor(f)); lean = lerp(L[i], L[i + 1], f - i) * 1.5 + 0.12; }
      if (def.spin && !def.fire) spin = smoothstep(0.05, 0.75, k) * Math.PI * 2;
      if (def.hop) {
        // The light-chain finisher stays aloft through recovery; other hops keep their hit-timed envelope.
        const hopPhase = def.hopFullState ? k : clamp(k / (sub.hit / sub.dur), 0, 1);
        hop = Math.sin(hopPhase * Math.PI) * def.hop;
      }
      if (!tf && m === this.heroModel && st === 'attack' && !this.airborne && !def.hop && sub.idx >= 0 && sub.idx <= 3) {
        const q3 = sub.idx === 2, pivot = sub.idx === 3;
        m.bodyPose = { key: sub, phase: k, drop: (q3 ? 0.16 : pivot ? 0.12 : 0.14) + 0.03 * Math.sin(Math.PI * k),
          torsoWeight: q3 ? 0.82 : pivot ? 0.66 : 0.70, torsoLean: q3 ? 0.20 : 0.25,
          width: q3 ? 0.10 : pivot ? 0.045 : 0.07, front: pivot ? 0.02 : 0.12, back: pivot ? 0.02 : 0.07,
          plant: true, plantAt: sub.hit / sub.dur, pivot, freeSide: pivot ? 'Right' : null,
          freeLift: pivot ? 0.18 * smoothstep(0.02, 0.14, k) * (1 - smoothstep(0.78, 1, k)) : 0,
          supportBias: pivot ? 0.35 : 0 };
      }
      if (def.dash) { lean = 0.5; }
      const tipK = k;
      if (m.staff) trail = { size: st === 'heavy' || def.fire || def.unveil ? 2 : 1, kind: def.fire ? 'fire' : (this.focus >= 0.9 ? 'focus' : 'white') };
      if (def.fire) { // whirling blades leave a ring of fire on the ice
        const a0 = g.time * 11; for (let i = 0; i < 4; i++) { const a = a0 + i * 0.16; g.fx.flame(_v.set(this.pos.x + Math.cos(a) * 2.4, 0.05, this.pos.z + Math.sin(a) * 2.4), 1, 0.55); } if (g.fx.r() < 0.5) g.fx.ember(_v.set(this.pos.x, 0.4, this.pos.z), 1); }
    } else if (st === 'charge') {
      m.play('idle', { fade: 0.1 }); crouch = 0.8; lean = 0.2;
      if (this.stance === 'thrust') set([0.3, 1.0, -0.35, 0, 4], { gripT: 0.1, twoHand: 1, leftT: -0.25, blend: 14 });
      else if (this.stance === 'pillar') set([0.1, 1.2, 0.35, 0, 86], { gripT: 0.2, twoHand: 1, leftT: -0.2, blend: 14 });
      else set([0.3, 1.3, -0.3, 150, 35], { gripT: 0.0, twoHand: 1, leftT: -0.25, blend: 14 });
      g.fx.chargeGlow(this, this.stT);
    } else if (st === 'dodge') {
      const k = this.stT / sub.dur;
      m.play('dive', { fade: 0.06, loop: false, at: this.stT < dt * 1.5 ? 1.18 : null, timeScale: 2.3 });
      ik = 0.0; set([0.3, 0.8, 0.0, -100, 20], { blend: 30 });
    } else if (st === 'spin') {
      m.play('idle', { fade: 0.1 }); const k = this.stT / sub.dur; set([0.25, 1.2, 0.45, 90, k * 1080], { gripT: 0, blend: 60 });
    } else if (st === 'cast') {
      m.play('idle', { fade: 0.1 });
      if (sub.spell === 'immobilize') { set([0.38, 1.0, -0.1, -110, 50], { blend: 14 }); lean = 0.1; }
      else if (sub.spell === 'pluck') { const k = this.stT / sub.dur; set([0.4, 1.0 + 0.5 * smoothstep(0, 0.5, k), 0.2, 0, 88], { blend: 10 }); crouch = 0.3 * Math.sin(k * Math.PI); }
      else if (sub.spell === 'transform') { crouch = 0.5; }
    } else if (st === 'spirit') {
      m.play('idle', { fade: 0.1 });
    } else if (st === 'hit') {
      m.play('idle', { fade: 0.05 }); lean = -0.35 * (1 - this.stT / sub.dur); set(HOLD_GUARD, { blend: 20 });
    } else if (st === 'down' || st === 'dead') {
      m.play('fall', { fade: 0.08, loop: false, at: this.stT < dt * 1.5 ? 0.9 : null, timeScale: 1.25 }); ik = 0;
    } else if (st === 'getup') {
      m.play('idle', { fade: 0.5 }); crouch = 0.8 * (1 - this.stT / sub.dur); lean = 0.5 * (1 - this.stT / sub.dur);
    }
    m.lean = damp(m.lean, lean, 14, dt); m.roll = damp(m.roll, roll, 14, dt); m.spin = spin; m.hop = hop; m.crouch = damp(m.crouch, crouch, 12, dt);
    m.armIK = damp(m.armIK, ik, 16, dt);
    m.staffArmToken = sub;
    m.update(dt);
    // Sample the evaluated pose so the trail follows this step's staff, not the preceding step's endpoints.
    if (trail) g.fx.staffTrail(m, trail.size, trail.kind);
  }
}
