// 2B's strikes: what each press starts, how far it carries her, when it lands and what it does.
// Times are seconds from the start of the strike. `hits` are the moments the blade passes through its arc;
// `cancel` is from when the next action may take over; `steps` are stretches of forward travel [from, to, metres].
import { PLAYER } from './config.js';
import { clamp, fwd, heading, hyp, turnTo, wrap, DEG } from './util.js';
import { damageBoss } from './boss.js';

export const ATTACKS = {
  // the chain of light strikes (attack: four presses 0.5-0.9 s apart carry her 6.9 m; by the camera that follows her, 1.0 m
  // with the first, most of it at once; 1.2 m with the second, evenly; 2.3 m with the third, on through her turn; 2.3 m
  // with the fourth: by the camera 0.25 m in its first 0.15 s, next to nothing while she winds up, 1.76 m from 0.35 to 0.75 s as she uncoils and throws, 0.43 m as she settles)
  light1: { kind: 'light', time: 1.0, hits: [0.2], cancel: 0.40, steps: [[0.02, 0.2, 0.85], [0.2, 0.5, 0.2]], next: 'light2', dmg: [[26, 34], [114, 136]], reach: 2.7, arc: 150 },
  light2: { kind: 'light', time: 1.05, hits: [0.16], cancel: 0.44, steps: [[0.0, 0.36, 1.0], [0.36, 0.58, 0.2]], next: 'light3', dmg: [[26, 34], [114, 136]], reach: 2.8, arc: 150 },
  light3: { kind: 'light', time: 1.45, hits: [0.30], cancel: 0.66, steps: [[0.0, 0.5, 1.6], [0.5, 0.9, 0.6]], next: 'light4', dmg: [[27, 34], [116, 136]], reach: 3.1, arc: 360 },
  light4: { kind: 'light', time: 2.8, hits: [0.36], cancel: 0.70, steps: [[0, 0.15, 0.2], [0.35, 0.75, 1.65], [0.75, 1.1, 0.4]], next: 'light1', dmg: [[27, 34], [116, 136]], reach: 3.2, arc: 360 },      // (four strikes: a press after the fourth begins the first again, boss-fight-2 42.35 s)
  // the heavy on the ground is kicks (attack 37.66 s, 40.84 s, 43.66 s: a low sweep of the right leg turning on the left
  // foot, a high kick of the left leg in the air, a last low sweep after she lands: 0.55 m on by 0.4 s, 0.9 by 0.6, 3.0 by
  // 1.0, 4.2 in all, in her stance again at 1.45 s). A second press begins it again: no recording shows another.
  heavy1: { kind: 'heavy', time: 1.45, hits: [0.38, 0.72], cancel: 1.2, steps: [[0.05, 0.5, 0.75], [0.5, 1.2, 3.45], [1.2, 1.4, 0.2]], next: null, dmg: [[40, 52], [118, 134]], reach: 3.3, arc: 170 },
  // in the air: light strikes hold her up while the chain lasts
  air1: { kind: 'light', air: true, hang: true, time: 0.45, hits: [0.14], cancel: 0.30, steps: [[0.02, 0.2, 0.5]], next: 'air2', dmg: [[26, 34], [114, 136]], reach: 2.7, arc: 180 },
  air2: { kind: 'light', air: true, hang: true, time: 0.45, hits: [0.14], cancel: 0.30, steps: [[0.02, 0.2, 0.5]], next: 'air3', dmg: [[26, 34], [114, 136]], reach: 2.7, arc: 180 },
  air3: { kind: 'light', air: true, hang: true, time: 0.6, hits: [0.22], cancel: 0.45, steps: [[0.02, 0.2, 0.4]], next: null, dmg: [[27, 34], [116, 136]], reach: 2.9, arc: 360 },
  // heavy with the jump: a hop and half a front flip on the spot, a kick straight up at 0.47 s, and from there she goes up,
  // eight metres in three quarters of a second (attack: Space 23.69 s, heavy 23.76 s, the kick at 24.20 to 24.27, at her highest 24.80 to 24.90)
  launcher: { kind: 'heavy', air: true, ground: true, time: 1.3, hits: [0.36, 0.47], cancel: 0.88, steps: [[0.1, 0.5, 0.4], [0.5, 1.1, 0.4]], rise: 20.4, riseAt: 0.45, next: null, dmg: [[30, 40], [118, 134]], reach: 3.0, arc: 200 },
  // heavy in the air: she hangs a third of a second, tucking and turning over, then comes down head first onto both hands
  // (attack: heavy 24.79 s, falling straight from 25.17, the hands strike at 25.45; out of the handstand over a cartwheel
  // into her stance by 26.57)
  dive: { kind: 'heavy', air: true, time: 1.6, hits: [], cancel: 9, steps: [], lift: 3, diveAt: 0.38, dive: 24, next: null, dmg: [[60, 80], [118, 134]], reach: 3.4, arc: 360,
    land(S, p) { if (p.attack && !p.attack.landed) { p.attack.landed = true; p.attack.t = 0; p.attack.stepDist = null; p.attack.def = ATTACKS.diveLand; p.attack.name = 'diveLand'; strike(S, p, ATTACKS.dive); S.emit('diveLand', { pos: p.pos.slice() }); } } },
  // (out of the handstand she goes over backward as in a cartwheel: by the map 1.2 m back from where her hands struck, boss-fight-1 13.8 to 14.7 s)
  diveLand: { kind: 'heavy', time: 1.15, hits: [], cancel: 1.0, steps: [[0.4, 0.95, -1.2]], next: null, dmg: [[0, 0]], reach: 0, arc: 0 },
  // after a perfect evade: a rapid counter that lifts her off the ground
  counter: { kind: 'light', time: 0.9, hits: [0.1, 0.22, 0.34, 0.46, 0.6], cancel: 0.75, steps: [[0, 0.2, 1.2]], rise: 7.5, riseAt: 0.45, next: null, dmg: [[26, 33], [60, 80]], reach: 3.2, arc: 360 },
};
for (const k in ATTACKS) ATTACKS[k].name = k;

const STAND_OFF = 2.0;      // how near the hull a light strike carries her
export function startAttack(S, p, kind) {
  const G = S.G; let name;
  const ran = p.action === 'move' && hyp(p.vel[0], p.vel[2]) > 3;
  const justJumped = p.jumpAt !== undefined && G.time - p.jumpAt < 0.22;
  if (kind === 'light' && p.perfectEvade > 0) name = 'counter';
  else if (kind === 'heavy' && (justJumped || (p.queuedJump && G.time - p.queuedJump < 0.15))) name = 'launcher';
  else if (p.airborne) name = kind === 'heavy' ? 'dive' : (p.lastAttack && p.lastAttack.air && p.lastAttack.next && p.comboTimer > 0 && ATTACKS[p.lastAttack.next].air ? p.lastAttack.next : 'air1');
  else if (kind === 'light') name = p.lastAttack && p.lastAttack.kind === 'light' && !p.lastAttack.air && p.lastAttack.next && p.comboTimer > 0 ? p.lastAttack.next : 'light1';
  else name = 'heavy1';
  const def = ATTACKS[name];
  p.attack = { def, name, t: 0, hitIndex: 0, canCancel: false, landed: false, stepped: 0 };
  p.action = name; p.actionTime = 0; p.lastAttack = def; p.comboTimer = 0; p.sprinting = false; p.perfectEvade = 0; p.queued = null;
  p.combo = def.kind === 'light' && !def.air ? (parseInt(name.slice(5)) || 1) : 0;
  if (def.rise && !def.riseAt) { p.airborne = true; p.vel[1] = def.rise; }
  if (def.ground) { p.pos[1] = 0; p.vel[1] = 0; p.airborne = false; }      // (the hop the jump key began is taken back)
  if (def.dive) { p.vel[1] = def.lift; p.vel[0] = p.vel[2] = 0; }
  // She goes for the tank when it is within a few strides. A light strike begun out of a run goes on the way she ran,
  // carrying her further than one begun standing; the others turn her toward the tank's middle, an eighth of a turn at most
  // each, and each carries her on until she is a blade's length from its hull (boss-fight-1 4.05 to 6.2 s, by the map: 2.4 m
  // on the way she ran, then 1.4 m and 0.9 m turned in toward it, then none). The heavier ones turn her to the hull's
  // nearest part and take her right up to it.
  const b = G.boss; p.attack.stepDist = null;
  if (b && b.present && !b.destroyed) {
    const near = b.nearestPoint(p.pos), dx = near[0] - p.pos[0], dz = near[2] - p.pos[2], d = hyp(dx, dz);
    if (d < 11 && d > 0.05 && def.kind === 'light' && !def.air && name !== 'counter') {
      const whole = def.steps.reduce((s, q) => s + q[2], 0), running = name === 'light1' && ran;
      if (d > def.reach) { if (!running || Math.abs(wrap(heading(dx, dz) - p.facing)) > 75 * DEG) p.facing = heading(dx, dz); }      // (too far off to reach it: she goes for the nearest of it, unless her run is taking her there)
      else if (!running) p.facing += clamp(wrap(heading(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]) - p.facing), -45 * DEG, 45 * DEG);
      p.attack.stepDist = clamp(d - STAND_OFF, 0.15, whole + 5.5); if (running) p.attack.reach = def.reach + 0.9;      // (and that one's blade comes round wide: at 4.33 s it bites from three and a half metres)
    }
    else if (d < 11 && d > 0.05) { p.facing = heading(dx, dz); p.attack.stepDist = name === 'launcher' ? clamp(d - STAND_OFF, 0.15, 0.3) : d - 1.4; }      // (the launching kick hardly moves her: boss-fight-1 11.7 to 13.7 s)
    else if (d <= 0.05) p.facing = heading(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]);
  }
  S.emit('swing', { name, kind: def.kind });
}

// (what a blow takes: its first number at every hit, the rest at its last; the numbers are the footage's own, 26-34 and 114-136 a light blow)
function strike(S, p, def, last = true) {
  const G = S.G, b = G.boss, [fx, fz] = fwd(p.facing);
  let landed = false;
  const inArc = (x, z, extra) => {
    const dx = x - p.pos[0], dz = z - p.pos[2], d = hyp(dx, dz);
    if (d > (p.attack && p.attack.reach || def.reach) + extra) return false;
    if (def.arc >= 360 || d < 0.6 + extra) return true;
    return (dx * fx + dz * fz) / (d || 1) >= Math.cos(def.arc * 0.5 * DEG);
  };
  if (b && b.present && !b.destroyed) {
    const near = b.nearestPoint(p.pos);          // the point of its hull closest to her
    if (Math.abs((p.pos[1] + 1.0) - clamp(p.pos[1] + 1.0, 0, b.height)) < 0.5 && inArc(near[0], near[2], 0.2)) {
      const at = [near[0], clamp(p.pos[1] + 1.1, 0.4, b.height - 0.2), near[2]];
      def.dmg.forEach(([lo, hi], i) => { if (i === 0 || last) damageBoss(S, Math.round(S.dice.range(lo, hi)), at, 'melee'); });
      landed = true;
    }
  }
  for (const o of G.projectiles) {
    if ((o.kind === 'orb' || o.kind === 'darkOrb') && o.life > 0 && Math.abs(o.pos[1] - (p.pos[1] + 1.0)) < 1.6 + o.r && inArc(o.pos[0], o.pos[2], o.r)) {
      o.life = 0; S.emit('orbPop', { pos: o.pos.slice(), r: o.r, kind: o.kind });
    }
  }
  S.emit(landed ? 'strikeHit' : 'strikeMiss', { name: def.name });
}

export function stepAttack(S, p, dt, moveDir) {
  const a = p.attack, def = a.def, G = S.G; a.t += dt;
  // forward travel of the strike
  const [fx, fz] = fwd(p.facing); let v = 0, whole = 0;
  for (const step of def.steps) whole += step[2];
  const share = a.stepDist === null || a.stepDist === undefined || def.air ? 1 : Math.min(Math.max(a.stepDist, 0.15), whole + 5.5) / whole;
  for (const [from, to, dist] of def.steps) if (a.t >= from && a.t < to) v = dist * share / (to - from);
  if (!def.dive) { p.vel[0] = fx * v; p.vel[2] = fz * v; }
  if (def.hang && p.airborne) p.vel[1] = Math.max(p.vel[1], -0.6);
  if (def.riseAt && !a.rose && a.t >= def.riseAt) { a.rose = true; p.airborne = true; p.vel[1] = def.rise; }
  if (def.dive && !a.landed && a.t >= def.diveAt) p.vel[1] = -def.dive;
  if ((def.dive && !a.landed) || def.rise) {
    // (kicking up off the ground, turning over and coming down she goes through whatever of the tank's hangs in her way: it
    // bursts on her: boss-fight-1 11.7 to 13.7 s, up through the orbs as they leave the deck and down again, unhurt)
    for (const o of G.projectiles) if ((o.kind === 'orb' || o.kind === 'darkOrb') && o.life > 0 && hyp(o.pos[0] - p.pos[0], o.pos[1] - (p.pos[1] + 1.0), o.pos[2] - p.pos[2]) < o.r + 1.2) { o.life = 0; S.emit('orbPop', { pos: o.pos.slice(), r: o.r, kind: o.kind }); }
  }
  while (a.hitIndex < def.hits.length && a.t >= def.hits[a.hitIndex]) { a.hitIndex++; strike(S, p, def, a.hitIndex === def.hits.length); }
  if (a.t >= def.cancel) a.canCancel = true;
  if (a.canCancel && p.queued && G.time - p.queued.at < 0.6) {
    const q = p.queued; p.queued = null;
    if (q.kind === 'jump') { p.attack = null; p.comboTimer = 0.35; S.tryJump(); return; }
    p.comboTimer = 0.5; S.tryAttack(q.kind); return;
  }
  if (a.canCancel && moveDir && a.t >= def.cancel + 0.08 && !def.air) { endAttack(p); return; }
  if (a.t >= def.time) endAttack(p);
}

function endAttack(p) {
  const air = p.airborne;
  p.attack = null; p.comboTimer = 0.45; p.action = air ? 'fall' : 'idle'; p.actionTime = 0;
}
