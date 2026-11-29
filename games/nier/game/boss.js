// The Amusement Park Goliath Tank: where it drives, what it throws, how it fights and how it takes damage.
// Its body is an oriented box on the floor (`length` along its heading, `width` across).
import { BOSS, PLAYER, LIMB } from './config.js';
import { clamp, ease, wrap, turnTo, fwd, rgt, heading, hyp, DEG } from './util.js';

// While nobody fights it, it drives about the plaza from place to place and stands a while at some of them, throwing its
// decorations. Each recording finds it somewhere on such a way (config.js gives every entrance its next places, read off
// the footage); after those it goes on to places of its own choosing among these.
const PLACES = [[2, -50], [-13, -39], [-12, -28], [-6, -19], [1, -10], [10, -11], [11, -26], [8, -40], [-8, -8], [-16, -14]];
// where it stands when it fights (both complete fights: it holds a place for some seconds, then drives on to another)
const STANDS = [[-11, -21], [-8, -5], [-9, 8], [-17, 2], [0, -12], [2, 6], [2, -3], [-6, -17], [8, -10]];
// the paving it keeps to when it fights: the plaza, short of its walls and houses
const ARENA = { x0: -24, x1: 20, z0: -56, z1: 14 };
// what its attacks take off 2B's health
const HURT = { orb: 22, darkOrb: 30, charge: 58, beam: 64, slam: 46 };

export function createBoss(S, at) {
  // The footage's own fight (its route, and its limbs', gun's, dark rounds' and orbs' times) is for a replay of the footage.
  // Played by a person the tank has none of it: it drives and chooses by its own rules from the first hit (choose, below).
  if (S.live) at = { ...at, route: null, limbs: null, gun: null, dark: null, orbs: null };
  const start = [at.at[0], at.at[1], (at.face || 0) * DEG], hp = Math.round(BOSS.hp * (at.health || 1));
  const b = {
    present: true, destroyed: false, hostile: false, engaged: false, pos: [start[0], 0, start[1]], vel: [0, 0, 0], facing: start[2], speed: at.way && at.way.length ? at.speed || BOSS.cruise : 0, turret: (at.turret || 0) * DEG, turretRest: (at.turret || 0) * DEG, lift: 0,      // (met on its round, already under way)
    hp, hpMax: hp, hpShown: hp, level: BOSS.level, name: BOSS.name,
    length: BOSS.length, width: BOSS.width, height: BOSS.height, radius: Math.max(BOSS.length, BOSS.width) / 2,
    action: 'patrol', actionTime: 0, way: (at.way || []).map(w => w.slice()), wait: 0, cruise: at.speed || BOSS.cruise, decorTimer: at.decor !== undefined ? at.decor : 0.2, plan: 0,
    smoke: 0, lastHit: -9, volley: 0, treads: 0, bulbs: 1, glow: 0, ring: -1, spin: 0, hostileAt: null, far: 0, moves: 0, rushed: false,
    route: at.route || null, routePlaces: at.routePlaces === undefined ? BOSS.routePlaces : at.routePlaces, move: -1, knot: 0, frame: null, from: null, gunPlan: at.gun || [], gunNext: 0, gun: null, darkPlan: at.dark || [], darkNext: 0, orbPlan: at.orbs || BOSS.orbs.round, orbNext: 0, orbLap: 0, strings: [],
    guns: BOSS.orbs.guns.map(g => ({ at: [g[0], g[1]], rest: g[2] * DEG, idle: g[3] * DEG, yaw: g[2] * DEG, pitch: g[3] * DEG, busy: 0, kick: 0 })), discs: null, fired: 0,
    moveGap: BOSS.moveFirst, moveCount: 0, ranged: 0, moveNow: null, tip: 0,
    limbs: [-1, 1].map(side => ({ side, pose: LIMB.rest.slice(), hot: 0, keys: [], from: null, t: 0, kind: null, stage: null, due: null, strike: null, what: null, passes: 0, spin: 0, hit: false, line: null })), limbPlan: at.limbs || [], limbNext: 0, rear: 0,
  };
  b.local = (x, z) => { const [fx, fz] = fwd(b.facing), [rx, rz] = rgt(b.facing), dx = x - b.pos[0], dz = z - b.pos[2]; return [dx * fx + dz * fz, dx * rx + dz * rz]; };      // [ahead, to its right]
  b.world = (a, r) => { const [fx, fz] = fwd(b.facing), [rx, rz] = rgt(b.facing); return [b.pos[0] + fx * a + rx * r, b.pos[2] + fz * a + rz * r]; };
  b.pushOut = (pos, radius) => {
    const [a, r] = b.local(pos[0], pos[2]), ha = b.length / 2 + radius, hr = b.width / 2 + radius; let hit = false;
    if (Math.abs(a) < ha && Math.abs(r) < hr && (pos[1] || 0) <= BOSS.deck) {
      const da = ha - Math.abs(a), dr = hr - Math.abs(r); let na = a, nr = r;
      if (da < dr) na = Math.sign(a || 1) * ha; else nr = Math.sign(r || 1) * hr;
      const w = b.world(na, nr); pos[0] = w[0]; pos[2] = w[1]; hit = true;
    }
    // a limb lying out on the ground is in the way as the hull is (boss-fight-1 22.6 to 23.4 s: 2B, running, is held up by the
    // one just come down beside her); one that sweeps is not held back by anybody
    return b.offLimbs(pos, radius, 1.9) || hit;
  };
  b.offLimbs = (pos, radius, under) => {
    let hit = false;
    for (const L of b.limbs) if (L.line && L.stage !== 'pass' && L.pose[3] < 30 && L.pose[2] < 1.6 && (pos[1] || 0) < under) {
      const [x0, z0, x1, z1] = L.line, dx = x1 - x0, dz = z1 - z0, k = clamp(((pos[0] - x0) * dx + (pos[2] - z0) * dz) / (dx * dx + dz * dz), 0, 1), ox = pos[0] - x0 - dx * k, oz = pos[2] - z0 - dz * k, d = hyp(ox, oz), keep = 0.8 + radius;
      if (d < keep && d > 1e-3) { pos[0] = x0 + dx * k + ox * keep / d; pos[2] = z0 + dz * k + oz * keep / d; hit = true; }
    }
    return hit;
  };
  // the nearest of it to a place: of its hull, or of a limb reached out or lying on the ground, which she strikes at as she
  // does at the hull (boss-fight-1 29.6 to 31 s: the limb that swept lies before her and she goes along it, cutting)
  b.nearestPoint = pos => {
    const [a, r] = b.local(pos[0], pos[2]), w = b.world(clamp(a, -b.length / 2, b.length / 2), clamp(r, -b.width / 2, b.width / 2)); let best = [w[0], 0, w[1]], far = hyp(w[0] - pos[0], w[1] - pos[2]);
    for (const L of b.limbs) if (L.line && L.stage !== 'pass' && L.pose[3] < 30 && L.pose[2] < 1.6) {
      const [x0, z0, x1, z1] = L.line, dx = x1 - x0, dz = z1 - z0, k = clamp(((pos[0] - x0) * dx + (pos[2] - z0) * dz) / (dx * dx + dz * dz), 0, 1), ox = pos[0] - x0 - dx * k, oz = pos[2] - z0 - dz * k, d = hyp(ox, oz), off = Math.max(0, d - 0.8);
      if (off < far) { far = off; const q = d > 1e-3 ? Math.min(1, 0.8 / d) : 0; best = [x0 + dx * k + ox * q, 0, z0 + dz * k + oz * q]; }
    }
    return best;
  };
  b.hitTest = (pos, radius) => { const [a, r] = b.local(pos[0], pos[2]); return Math.abs(a) < b.length / 2 + radius && Math.abs(r) < b.width / 2 + radius && pos[1] < b.height + radius && pos[1] > -radius; };
  b.aimPoint = () => [b.pos[0], BOSS.aimHeight, b.pos[2]];
  // where a straight line from a place to a place inside it first meets its body (a box as long and as wide as it is, a
  // little higher than its deck)
  b.meet = (from, to) => {
    const [a0, r0] = b.local(from[0], from[2]), [a1, r1] = b.local(to[0], to[2]), lo = [-b.length / 2, -b.width / 2, 0], hi = [b.length / 2, b.width / 2, BOSS.deck + 0.4], p0 = [a0, r0, from[1]], d = [a1 - a0, r1 - r0, to[1] - from[1]];
    let t0 = 0, t1 = 1;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-6) { if (p0[i] < lo[i] || p0[i] > hi[i]) return to.slice(); continue; }
      let u = (lo[i] - p0[i]) / d[i], v = (hi[i] - p0[i]) / d[i]; if (u > v) [u, v] = [v, u];
      t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return to.slice();
    }
    // (a Pod within the box, beside a limb or under the deck's edge: the beam still runs a few metres before it meets plate)
    const len = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) || 1; t0 = Math.min(1, Math.max(t0, 2.5 / len));
    return [from[0] + (to[0] - from[0]) * t0, from[1] + (to[1] - from[1]) * t0, from[2] + (to[2] - from[2]) * t0];
  };
  // its gun's mouth: the turret turns 2 m ahead of its middle, the gun reaches 3.4 m out from there, 4.5 m up
  b.muzzle = () => { const [hx, hz] = fwd(b.facing), [fx, fz] = fwd(b.facing + b.turret); return [b.pos[0] + hx * 2.0 + fx * 3.4, 4.5, b.pos[2] + hz * 2.0 + fz * 3.4]; };
  // (one of its moves begun by name: the benches under tools/ look at each by itself; the game never calls this)
  // a secondary turret's mouth and the line of its barrel, in the plaza: [place, unit direction]. Its tub stands on the deck
  // at `at` [to the tank's right, behind its middle] and turns about the upright; the barrel is hinged `pivot` [out from the
  // tub's middle, over its foot] and pitches; the mouth is `barrel` along it.
  b.gunLine = i => {
    const g = b.guns[i], O = BOSS.orbs, [wx, wz] = b.world(-g.at[1], g.at[0]), [fx, fz] = fwd(b.facing + g.yaw), c = Math.cos(g.pitch), dir = [fx * c, Math.sin(g.pitch), fz * c];
    return [[wx + fx * O.pivot[0] + dir[0] * O.barrel, O.foot + O.pivot[1] + dir[1] * O.barrel, wz + fz * O.pivot[0] + dir[2] * O.barrel], dir];
  };
  b.begin = (move, side = 0, own) => move === 'beam' ? startGun(S, b, side || 30) : move === 'discs' ? startDiscs(S, b, BOSS.dark.rows, BOSS.dark.every) : strike(S, b, move, side, own);
  b.becomeHostile = () => { b.hostile = true; b.hostileAt = S.G.time; b.engaged = true; b.far = 0; b.action = 'rouse'; b.actionTime = 0; };
  // is something of its about to reach this place? (an evade begun then is a perfect one)
  // (slack: how long before a limb lands it counts; near: how far from where it lands; a sweeping limb counts as it comes
  // within `over` degrees of her)
  S.threat = (pos, within, slack = 0.15, near = 1.4, over = 14) => {
    const G = S.G;
    for (const q of G.projectiles) if (q.kind === 'orb' || q.kind === 'darkOrb') {
      const dx = pos[0] - q.pos[0], dz = pos[2] - q.pos[2], d = hyp(dx, dz), closing = d > 1e-3 ? (q.vel[0] * dx + q.vel[2] * dz) / d : 0;
      if (d - q.r - 0.45 < Math.max(0, closing) * within + 0.25 && Math.abs(q.pos[1] - pos[1] - 1) < q.r + 1.1) return q.kind;
    }
    if (b.action === 'charge' || b.action === 'rush') { const [a, r] = b.local(pos[0], pos[2]); if (a > 0 && a - b.length / 2 < b.speed * within + 0.6 && Math.abs(r) < b.width / 2 + 0.6) return 'charge'; }
    for (const L of b.limbs) if (L.due !== null && pos[1] < 2.4 && (L.what === 'sweep' ? L.due - L.passes < within + slack && inSweep(b, L, pos) && Math.abs(L.pose[4] - sweepAt(b, L, pos)) < over : L.due < within + slack && offLimb(b, L, LIMB[L.strike], pos) < near)) return L.what || 'slam';
    return false;
  };
  // when will a blow of its reach this place? { after: seconds from now, from } for the soonest of its limbs on their way
  // (one coming down within `near` metres; one sweeping, from when it starts round, for whoever is in its way) or its
  // charge; null when none is
  S.blowIn = (pos, near) => {
    let best = null;
    if (b.action === 'charge' || b.action === 'rush') { const [a, r] = b.local(pos[0], pos[2]); if (a > 0 && Math.abs(r) < b.width / 2 + 0.6) best = { after: Math.max(0, (a - b.length / 2 - 0.6) / Math.max(b.speed, 0.1)), from: 'charge' }; }
    for (const L of b.limbs) if (L.due !== null && pos[1] < 2.4) {
      let after = null;
      if (L.what === 'sweep') { if (inSweep(b, L, pos)) after = Math.max(0, L.due - L.passes); }
      else if (offLimb(b, L, LIMB[L.strike], pos) < near) after = L.due;
      if (after !== null && after > -0.05 && (!best || after < best.after)) best = { after: Math.max(0, after), from: L.what || 'slam' };
    }
    return best;
  };
  b.reach = pos => b.limbs.map(L => [L.what, L.due, L.passes, L.pose[4], sweepAt(b, L, pos), L.strike ? offLimb(b, L, LIMB[L.strike], pos) : null, inSweep(b, L, pos)]);      // (for tools/simrun.mjs)
  if (at.marked) { b.hostile = true; b.hostileAt = -60; }      // shot at before the recording began, and left alone since
  return b;
}

// The Pod's shots lose their bite with distance (pod: 0 at 52 m, 1 at 47 m, 2 at 44 m, 3 at 41 m; boss-fight-1: 7 at 25 m)
export function shotDamage(S, d) { return d >= 50 ? 0 : d >= 46 ? 1 : d >= 43 ? 2 : d >= 40 ? 3 : d >= 36 ? 5 : Math.round(S.dice.range(6.6, 8.4)); }

export function damageBoss(S, amount, at, kind) {
  const G = S.G, b = G.boss; if (!b || b.destroyed || G.fight.ended) return;
  const p = G.player;
  if (kind === 'shot') amount = shotDamage(S, hyp(p.pos[0] - b.pos[0], p.pos[2] - b.pos[2]));
  if (kind === 'companion') { amount = Math.min(amount, b.hp - 1); if (amount <= 0) return; }      // 9S leaves the last of it to 2B
  b.hpHeld = 0.8;
  S.number(String(amount), [at[0] + S.diceFx.range(-0.5, 0.5), at[1] + S.diceFx.range(-0.3, 0.6), at[2] + S.diceFx.range(-0.5, 0.5)], 'damage');
  if (kind !== 'companion') {
    // a tenth of what 2B deals comes back as health, and says so over her head
    const heal = Math.floor(amount * 0.1), got = Math.min(p.hpMax - p.hp, heal); p.hp += got; p.healTotal += got;
    S.number('+' + heal, [p.pos[0], p.pos[1] + PLAYER.height + 0.25, p.pos[2]], 'heal');
  }
  S.emit('bossHit', { at: at.slice(), amount, kind });
  if (amount <= 0) return;
  if (kind !== 'companion') G.hud.combatAt = G.time;
  if (!b.hostile) S.turnHostile(kind);
  b.hp = Math.max(0, b.hp - amount); b.lastHit = G.time;
  if (b.hp <= 0) { G.fight.ended = true; G.fight.endedAt = G.time; b.action = 'dying'; b.actionTime = 0; for (const q of G.projectiles) if (q.kind === 'orb') q.life = Math.min(q.life, S.random.range(0.1, 0.45)); S.emit('bossDown', {});      // (its orbs go out with it: boss-fight-1 has none from 76 s)
    S.startDestruction(); }
}

function drive(b, dt, targetSpeed, targetHeading, turnRate, grip = 1.6) {
  b.facing = turnTo(b.facing, targetHeading, turnRate * DEG * dt);
  b.speed += (targetSpeed - b.speed) * ease(grip, dt);
  const [fx, fz] = fwd(b.facing); b.vel[0] = fx * b.speed; b.vel[2] = fz * b.speed;
  b.pos[0] += b.vel[0] * dt; b.pos[2] += b.vel[2] * dt; b.treads += b.speed * dt;
}
function keepIn(b, dt) {
  const A = ARENA;
  if (b.pos[0] < A.x0) b.pos[0] += (A.x0 - b.pos[0]) * ease(3, dt); if (b.pos[0] > A.x1) b.pos[0] += (A.x1 - b.pos[0]) * ease(3, dt);
  if (b.pos[2] < A.z0) b.pos[2] += (A.z0 - b.pos[2]) * ease(3, dt); if (b.pos[2] > A.z1) b.pos[2] += (A.z1 - b.pos[2]) * ease(3, dt);
}
// how far it can drive along a heading before the paving ends
function roomAhead(b, h) {
  const [fx, fz] = fwd(h), A = ARENA; let t = 1e9;
  if (fx > 1e-6) t = Math.min(t, (A.x1 - b.pos[0]) / fx); if (fx < -1e-6) t = Math.min(t, (A.x0 - b.pos[0]) / fx);
  if (fz > 1e-6) t = Math.min(t, (A.z1 - b.pos[2]) / fz); if (fz < -1e-6) t = Math.min(t, (A.z0 - b.pos[2]) / fz);
  return Math.max(0, t);
}

function spawnOrb(S, pos, vel, r, kind, extra = {}) {
  const G = S.G;
  G.projectiles.push({ id: G.nextId++, kind, pos: pos.slice(), vel: vel.slice(), r, life: extra.life || 9, age: 0, damage: HURT[kind], step: kind === 'darkOrb' ? stepDisc : stepOrb, ...extra });
}
function touch(S, q) {
  const p = S.G.player, a = p.attack;
  if (a && (a.def.rise || (a.def.dive && !a.landed))) return;      // (her kick up and her dive burst it: combat.js)
  if (hyp(q.pos[0] - p.pos[0], q.pos[1] - (p.pos[1] + 1.0), q.pos[2] - p.pos[2]) < q.r + 0.4 && S.hurtPlayer(q.damage, q.pos)) { q.life = 0; S.emit('orbPop', { pos: q.pos.slice(), r: q.r, kind: q.kind }); }
}
function stepOrb(S, q, dt) {
  // Out of a barrel's mouth along its line, slowing from the first moment (boss-fight-1 11.53 to 12.2 s: 5 to 6 m/s as it
  // leaves, within 4 or 5 m of its machine 0.7 s on) to a slow drift the same way, and hanging there; those of a chain
  // keep their pace. One that hangs sinks to head height through its last seconds (`sink`, to `low`) and is gone there.
  if (q.stream) q.vel[1] *= 1 - ease(1.6, dt);
  else if (q.way) { const k = ease(BOSS.orbs.slows, dt); q.vel[0] += (q.way[0] * q.drift - q.vel[0]) * k; q.vel[2] += (q.way[1] * q.drift - q.vel[2]) * k; q.vel[1] *= 1 - k; }
  else { const slow = q.age > 0.7 ? ease(1.3, dt) : 0; q.vel[0] *= 1 - slow; q.vel[2] *= 1 - slow; q.vel[1] *= 1 - ease(1.6, dt); }
  q.pos[0] += q.vel[0] * dt; q.pos[1] += q.vel[1] * dt; q.pos[2] += q.vel[2] * dt;
  if (q.settle !== undefined) q.pos[1] += ((q.sink && q.life - q.age < q.sink ? q.low : q.settle) - q.pos[1]) * ease(0.8, dt);
  touch(S, q);
}
// its decorations: balloons off its deck, and streamers and confetti out of its gun, every three seconds (boss: the bang at 15.2, 21.2, 24.2, 27.2, 33.2 s)
// while nobody fights it, and for four seconds into a fight (boss-fight-1, hit at 4.25 s: the last at 6 s; boss-fight-2, hit at
// 1.05 s: thrown at 1.3 and 4.3 s, none at 7.3 s).
function decorate(S, b, dt) {
  b.decorTimer -= dt;
  if (b.decorTimer <= 0) { b.decorTimer += BOSS.decorEvery; S.emit('decor', { at: [b.pos[0], b.height, b.pos[2]], facing: b.facing, muzzle: b.muzzle(), aim: b.facing + b.turret, seed: Math.floor(S.diceFx() * 1e9) }); }
}

export function stepBoss(S, dt) {
  const G = S.G, b = G.boss, p = G.player; if (!b.present) return;
  // what it threw before anyone was looking is in the air still: its balloons stay up for four volleys
  if (!b.opened) {
    b.opened = true;
    if (!b.hostile) for (let k = 0; k < 4; k++) {
      const age = BOSS.decorEvery - b.decorTimer + k * BOSS.decorEvery, [hx, hz] = fwd(b.facing), back = b.speed * age, m = b.muzzle();
      S.emit('decor', { at: [b.pos[0] - hx * back, b.height, b.pos[2] - hz * back], facing: b.facing, muzzle: [m[0] - hx * back, m[1], m[2] - hz * back], aim: b.facing + b.turret, seed: 9001 + k, age });
    }
  }
  b.actionTime += dt;
  // the bar's orange part is what it lost lately: it stays, running out only slowly, while blows keep coming, and is gone
  // soon after they stop (boss-fight-2 70 s: a sixth of the bar)
  b.hpHeld = Math.max(0, (b.hpHeld || 0) - dt); b.hpShown += (b.hp - b.hpShown) * ease(b.hpHeld > 0 ? 0.17 : 3, dt);
  if (b.glow > 0 && b.destroyed) b.glow = 0;
  const dx = p.pos[0] - b.pos[0], dz = p.pos[2] - b.pos[2], dist = hyp(dx, dz), toPlayer = heading(dx, dz);
  if (b.destroyed) return;
  if (b.action === 'dying') { b.speed *= 1 - ease(4, dt); b.vel[0] = b.vel[2] = 0; b.smoke = 1; return; }
  b.smoke = b.hp < b.hpMax * 0.3 ? 1 : b.hp < b.hpMax * 0.55 ? 0.45 : 0;
  b.lift += (b.rear - b.lift) * ease(b.rear ? 7 : 3, dt);

  // Does it fight? Once hit it goes for whoever hit it; it lets a fight go when 2B stays far off, and takes it up again
  // when she comes near (pod: shot at from 41 m and more for 25 s, it keeps to its round)
  if (b.hostile) {
    if (b.engaged) { b.far = dist > BOSS.engageOut ? b.far + dt : 0; if (b.far > 4) { b.engaged = false; b.action = 'patrol'; b.actionTime = 0; } }
    else if (dist < BOSS.engageIn) { b.engaged = true; b.far = 0; b.action = 'rouse'; b.actionTime = 0; }
  }

  if (!b.engaged) {
    b.action = 'patrol';
    if (!b.way.length) { const q = PLACES[Math.floor(S.random() * PLACES.length)]; if (hyp(q[0] - b.pos[0], q[1] - b.pos[2]) > 8) b.way.push([q[0], q[1], S.random() < 0.5 ? S.random.range(4, 12) : 0]); }
    if (b.wait > 0) { b.wait -= dt; drive(b, dt, 0, b.facing, 0, 2); }
    else if (b.way.length) {
      const w = b.way[0], d = hyp(w[0] - b.pos[0], w[1] - b.pos[2]), want = heading(w[0] - b.pos[0], w[1] - b.pos[2]), off = Math.abs(wrap(want - b.facing));
      // it steers as it goes, slowing where the way bends sharply
      drive(b, dt, off > 60 * DEG ? b.cruise * 0.35 : b.cruise, want, BOSS.turnRate, 1.2);
      if (d < 1.6) { b.wait = w[2] || 0; b.way.shift(); }
    }
    b.turret = turnTo(b.turret, b.turretRest, 0.6 * dt);
    decorate(S, b, dt); limbs(S, b, dt, -1); aimGuns(S, b, dt);
    return;
  }

  // The moves it made in the footage's own fights (routes.js gives the two complete fights' entrances theirs, timed from
  // the first hit and laid out before the view): it makes those while they last, and fights by its own rules after, or where it has none.
  if (G.time - b.hostileAt < BOSS.decorFought) decorate(S, b, dt);
  aimGuns(S, b, dt);
  if (b.route && followRoute(S, b, dt, G.time - b.hostileAt, toPlayer)) { keepIn(b, dt); attacks(S, b, dt, toPlayer, G.time - b.hostileAt); arms(S, b, dt, G.time - b.hostileAt, toPlayer, false); return; }

  const facingErr = Math.abs(wrap(toPlayer - b.facing)), hull = Math.max(0, dist - b.width / 2), since = G.time - b.hostileAt;
  const hold = (seconds) => { b.action = 'hold'; b.actionTime = 0; b.plan = seconds; b.away = 0; };
  const nextHold = () => hold(BOSS.hold[0] + S.plan() * (BOSS.hold[1] - BOSS.hold[0]));
  const ram = () => { const [a, r] = b.local(p.pos[0], p.pos[2]); if (a > 0 && a < b.length / 2 + 1.0 && Math.abs(r) < b.width / 2 + 0.3 && p.pos[1] < 2.5) S.hurtPlayer(HURT.charge, b.pos); };
  track(b, dt, toPlayer);
  switch (b.action) {
    case 'rouse': {               // hit: it stops where it is for a moment
      drive(b, dt, 0, b.facing, 0, 2.5);
      if (b.actionTime > 0.45) {
        if (dist > BOSS.rushFrom) { b.action = 'rush'; b.actionTime = 0; b.rushed = true; S.emit('bossCharge', {}); }
        else hold(BOSS.firstHold - 0.45);
      }
      break;
    }
    case 'rush': {                // whoever hit it is far off: it comes straight at them (boss-fight-2: 30 m in two seconds)
      drive(b, dt, BOSS.rush, toPlayer, 90, 4); ram();
      if (hull < 6.5 || b.actionTime > 6) hold(BOSS.holdAfterRush);
      break;
    }
    case 'hold': {                // it stands and fires; its turret follows 2B as far as it can
      drive(b, dt, 0, b.facing, 0, 3);
      b.plan -= dt;
      // 2B gone off: it comes after her (boss-fight-1 51-56 s, boss-fight-2 27.8-32.8 s)
      b.away = hull > BOSS.follow ? (b.away || 0) + dt : 0;
      // Played by a person: a move under way is finished where it stands. With her far off it drives at her to ram her; at
      // a middle distance it uses its gun first (chooseByLot) and comes after her then, or at once where the gun cannot
      // be brought round to her.
      const busy = S.live && (b.limbs.some(L => L.kind) || b.gun || b.discs);
      if (S.live) {
        if (!b.away) b.gunned = 0;
        if (b.away > BOSS.followAfter && !busy) {
          if (hull > BOSS.chance.far) { b.action = 'rush'; b.actionTime = 0; b.rushed = true; S.emit('bossCharge', {}); break; }
          if (b.gunned || facingErr > 100 * DEG) { b.action = 'approach'; b.actionTime = 0; break; }
        }
      } else if (b.away > BOSS.followAfter) { b.action = 'approach'; b.actionTime = 0; break; }
      if (b.plan <= 0 && !busy) {
        b.moves++;
        // the first time, when it has not yet charged anyone, it breaks away straight ahead (boss-fight-1 13.7 s);
        // after that it drives on to another of its places, or turns on 2B and charges her (boss-fight-2 25.3 s)
        if (!b.rushed && roomAhead(b, b.facing) > 16) { b.action = 'windup'; b.actionTime = 0; b.rushed = true; }
        else if (S.plan() < BOSS.chargeShare && hull > 3) { b.action = 'face'; b.actionTime = 0; }
        else {
          const near = STANDS.filter(q => { const d = hyp(q[0] - b.pos[0], q[1] - b.pos[2]); return d > BOSS.shift[0] && d < BOSS.shift[1]; });
          b.goal = (near.length ? near : STANDS)[Math.floor(S.plan() * (near.length || STANDS.length))]; b.action = 'shift'; b.actionTime = 0;
        }
      }
      break;
    }
    case 'windup': {              // a breath, its nose lifting, then straight ahead
      drive(b, dt, -1.0, b.facing, 0, 3); b.lift = Math.min(1, b.lift + dt * 5);
      if (b.actionTime > 0.6) { b.action = 'charge'; b.actionTime = 0; b.chargeDir = b.facing; b.chargeLeft = Math.min(BOSS.chargeRun, roomAhead(b, b.facing) - 2); S.emit('bossCharge', {}); }
      break;
    }
    case 'face': {                // round to face 2B, then at her
      drive(b, dt, 0.4, toPlayer, BOSS.turnRate * 1.6, 2);
      if (facingErr < 8 * DEG || b.actionTime > 5) { b.action = 'windup'; b.actionTime = 0; }
      break;
    }
    case 'charge': {
      drive(b, dt, BOSS.charge, b.chargeDir, 5, 4); b.chargeLeft -= b.speed * dt; ram();
      if (b.chargeLeft <= 0 || b.actionTime > 4) { b.action = 'turn'; b.actionTime = 0; }
      break;
    }
    case 'turn': {                // round to face 2B again, slowly
      drive(b, dt, 0.6, toPlayer, BOSS.turnRate, 2);
      if (facingErr < 12 * DEG || b.actionTime > 8) nextHold();
      break;
    }
    case 'approach': {            // after her, until she is within reach again
      drive(b, dt, facingErr > 50 * DEG ? BOSS.shiftSpeed * 0.5 : BOSS.followSpeed, toPlayer, BOSS.turnRate * 1.5, 1.6);
      if (hull < BOSS.followTo || b.actionTime > 12) hold(Math.max(b.plan, 3));
      break;
    }
    case 'shift': {               // on to another of its places
      const g = b.goal, want = heading(g[0] - b.pos[0], g[1] - b.pos[2]), left = hyp(g[0] - b.pos[0], g[1] - b.pos[2]);
      drive(b, dt, Math.abs(wrap(want - b.facing)) > 50 * DEG ? BOSS.shiftSpeed * 0.5 : BOSS.shiftSpeed, want, BOSS.turnRate * 1.5, 1.6);
      if (left < 1.5 || b.actionTime > 16) nextHold();
      break;
    }
  }
  keepIn(b, dt);

  attacks(S, b, dt, toPlayer, since); arms(S, b, dt, since, toPlayer, true);
}

// Its turret has the half circle before its nose to turn in, and turns slowly: with 2B gone round behind it the gun waits
// at the end nearest her, and one who runs round it gets ahead of the gun (boss-fight-2 43.6 to 44.8 s: she cuts at its rear
// and the gun points off to its front left; 53.8 to 56.05 s: some 35 degrees a second). While the gun aims it leads her by
// the beam's own offset; the beam, once out, carries it round by itself.
function track(b, dt, toPlayer) {
  const g = b.gun, span = BOSS.turretSpan * DEG, step = (b.discs ? BOSS.turretSlow : BOSS.turretRate) * DEG * dt; if (g && g.aim <= 0) return;
  const want = clamp(wrap(toPlayer + (g ? g.off : b.discs ? b.discs.off : 0) * DEG - b.facing), -span, span);
  b.turret = clamp(b.turret + clamp(want - b.turret, -step, step), -span, span);
}

// One move at a time, by its own rules (the orbs apart): a limb's blow from its reach to the limb drawn in again, the beam
// from its aiming line to its end, a burst of disc rows from the first to the last. The next begins a second after, with 2B
// within its limbs' reach (boss-fight-1 57 to 76 s: no more than a second between them), and by where she stands:
// beside its front half the limb of that side comes down on her, where it lies or reached forward; before its nose a limb
// sweeps across or both come down; out to its side that limb sweeps. Every sixth move, and where no limb reaches her, its
// gun: the beam and the rows of discs in turn. It strikes standing or driving slowly, not while it charges. The fights of the
// footage keep the footage's own times (config.js), and these rules follow when those have run out.
function choose(S, b, dt, toPlayer) {
  b.moveGap -= dt; if (b.moveGap > 0 || b.speed > BOSS.moveSlow || b.action === 'rouse' || b.action === 'rush' || b.action === 'windup' || b.action === 'face' || b.action === 'charge') return;
  if (S.live) return chooseByLot(S, b, toPlayer);
  const p = S.G.player, [a, r] = b.local(p.pos[0], p.pos[2]), n = b.moveCount++, side = Math.abs(r) < 0.8 ? (n % 4 < 2 ? 1 : -1) : r < 0 ? -1 : 1, off = Math.abs(r), nose = b.length / 2;
  const arm = p.pos[1] > 4 ? null : off > 2.4 && off < 6.5 && a > -1 && a < 12.5 ? (a < 4 ? 'chop' : 'slam') : off <= 2.4 && a > nose - 1 && a < nose + 9 ? (n % 2 ? 'double' : 'sweep') : off >= 6.5 && off < 12 && a > -5 && a < 12 ? 'sweep' : null;
  if (arm && n % 6 !== 5) { strike(S, b, arm, arm === 'double' ? 0 : side); b.moveGap = BOSS.moveGap[0]; return; }
  if (Math.abs(wrap(toPlayer - b.facing)) > 100 * DEG) { b.moveGap = 0.5; return; }
  if (b.ranged++ % 2) startGun(S, b, S.plan() < 0.5 ? 30 : -30); else startDiscs(S, b, BOSS.dark.rows, BOSS.dark.every);
  b.moveGap = arm ? BOSS.moveGap[0] : BOSS.moveGap[1];
}
// Played by a person: how far off she is decides what it may do, and lots (BOSS.chance) what it does. Near, before it,
// where a limb reaches her (the same reach as above): that limb's blow, or a burst of dark rounds or the beam. At a middle
// distance, no limb reaching her: the beam or dark rounds. Far off: nothing of its own; it drives at her (stepBoss, hold)
// under its hovering orbs. It does not use the gun three times running in the same way. Every blow runs its stages at
// their own times (BLOWS), and the next move waits for the last to end, as above.
function chooseByLot(S, b, toPlayer) {
  const C = BOSS.chance, lot = S.plan, p = S.G.player, [a, r] = b.local(p.pos[0], p.pos[2]), off = Math.abs(r), nose = b.length / 2;
  if (Math.max(0, hyp(p.pos[0] - b.pos[0], p.pos[2] - b.pos[2]) - b.width / 2) > C.far) { b.moveGap = 0.5; return; }
  b.moveCount++;
  const side = off < 0.8 ? (lot() < 0.5 ? 1 : -1) : r < 0 ? -1 : 1;
  const arm = p.pos[1] > 4 ? null : off > 2.4 && off < 6.5 && a > -1 && a < 12.5 ? (a < 4 ? 'chop' : 'slam') : off <= 2.4 && a > nose - 1 && a < nose + 9 ? (lot() < C.both ? 'double' : 'sweep') : off >= 6.5 && off < 12 && a > -5 && a < 12 ? 'sweep' : null;
  const before = Math.abs(wrap(toPlayer - b.facing)) <= 100 * DEG, u = lot();
  if (arm && (u < C.limb || !before)) { strike(S, b, arm, arm === 'double' ? 0 : side); b.moveGap = BOSS.moveGap[0]; return; }
  if (!before) { b.moveGap = 0.5; return; }
  let beam = arm ? u >= C.limb + C.dark : u < C.beamMid;
  if (b.gunRun >= 2 && b.gunLast === beam) beam = !beam;
  b.gunRun = b.gunLast === beam ? (b.gunRun || 0) + 1 : 1; b.gunLast = beam; b.gunned = (b.gunned || 0) + 1;
  if (beam) startGun(S, b, lot() < 0.5 ? 30 : -30); else startDiscs(S, b, BOSS.dark.rows, BOSS.dark.every);
  b.moveGap = arm ? BOSS.moveGap[0] : BOSS.moveGap[1];
}
// its moves of the footage's fights at their times, and its own after them
function arms(S, b, dt, since, toPlayer, own) {
  const G = S.G;
  // (white-hot first, orange as it thins)
  if (b.wash) { b.wash[3] -= dt * 1.7; const k = clamp(b.wash[3] / (b.wash[4] || 1), 0, 1); b.wash[1] = 0.6 + 0.35 * k; b.wash[2] = 0.32 + 0.5 * k; G.flash = b.wash[3] > 0 ? b.wash.slice(0, 4) : null; if (!G.flash) b.wash = null; }
  b.fired = Math.max(0, b.fired - dt);
  const busy = b.limbs.some(L => L.kind) || b.gun || b.discs;
  if (own && !busy && b.limbNext >= b.limbPlan.length && b.gunNext >= b.gunPlan.length && b.darkNext >= b.darkPlan.length) choose(S, b, dt, toPlayer);
  discs(S, b, dt, since); gun(S, b, dt, since); limbs(S, b, dt, since);
  const L = b.limbs.find(l => l.kind); b.moveNow = b.gun ? 'beam' : b.discs ? 'discs' : L ? L.kind : null;
}

// Its main gun (boss-fight-2 53.8 to 56.95 s). First a hair-thin line from the gun's mouth for 0.9 s, the turret still
// turning; then the beam leaves the mouth along the gun's own heading, aimed down at the ground as far off as 2B stands
// (never nearer than BOSS.gunReach, so that close under the gun it goes over her head), and the turret carries it on round
// at its own rate for two seconds, across where she stood. Whoever it passes over is burnt. It lights nothing else: one it
// passes close by sees its own body fill the view, and that is all.
function startGun(S, b, off, early = 0) {
  b.gun = { aim: BOSS.gunAim + early, line: false, off, sweep: off > 0 ? -1 : 1, time: 0, last: BOSS.gunLasts, reach: BOSS.gunReach, power: 0, thin: 1, from: null, to: null, done: false };
  S.emit('tankMove', { move: 'beam' });
}
function gun(S, b, dt, since) {
  const G = S.G, p = G.player, c = G.camera;
  while (b.gunNext < b.gunPlan.length && since >= b.gunPlan[b.gunNext][0] - (b.gunPlan[b.gunNext][2] || 0)) { const q = b.gunPlan[b.gunNext++]; if (!b.gun) startGun(S, b, q[1], q[2] || 0); }
  const g = b.gun; if (!g) return;
  if (g.aim <= 0) {
    g.time += dt; if (g.time >= g.last) { b.gun = null; return; }
    const span = BOSS.turretSpan * DEG; b.turret = clamp(b.turret + g.sweep * BOSS.turretRate * DEG * dt, -span, span);
  }
  const m = b.muzzle(), dir = b.facing + b.turret, [fx, fz] = fwd(dir);
  if (g.aim > 0) g.reach = Math.max(BOSS.gunReach, hyp(p.pos[0] - m[0], p.pos[2] - m[2]));
  const run = g.reach * m[1] / (m[1] - 1.0);      // to where it meets the ground
  g.from = m; g.to = [m[0] + fx * run, 0, m[2] + fz * run]; g.dir = dir;
  if (g.aim > 0) { g.aim -= dt; g.line = g.aim <= BOSS.gunAim && g.aim > BOSS.gunAim - BOSS.gunShown; if (g.aim <= 0) { g.line = false; S.emit('bossGun', { at: m }); } return; }
  g.power = Math.min(1, g.time / 0.1); g.thin = Math.min(1, (g.last - g.time) / 0.25);
  const off = q => { const d = [g.to[0] - m[0], -m[1], g.to[2] - m[2]], w = [q[0] - m[0], q[1] - m[1], q[2] - m[2]], k = clamp((w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), 0, 1); return Math.hypot(w[0] - d[0] * k, w[1] - d[1] * k, w[2] - d[2] * k); };
  if (!g.done && off([p.pos[0], p.pos[1] + 1.0, p.pos[2]]) < BOSS.gunWide && S.hurtPlayer(HURT.beam, m)) g.done = true;
  c.shake = Math.max(c.shake, 0.4 * clamp(1 - (off(c.pos) - 1.2) / 3.5, 0, 1) * g.thin);
}


// Its hovering orbs (the orbs stand outside "one move at a time"). Every one of them leaves the mouth of a secondary
// turret, the clown-headed machines along the deck: orb after orb along that barrel's line, so that each firing machine
// sends a string, and where its aim turns while it sends the string bends into an arc or a row (boss-fight-1 11.50 to
// 12.20 s, a frame at a time: four machines each with an orb whole at its mouth at 11.53 s, strings of three to five by
// 11.85 s, each machine's another way; 23.5 to 25.75 s: rows and arcs at two or three heights round the tank).
// Each turret aims by itself: its tub turns about the upright within `swing` of where it rests, its barrel pitches between
// `pitch` degrees, both no faster than `turn` degrees a second. Idle, each keeps a pitch of its own and wanders a little
// (27.0 to 28.0 s: one up at 45 to 60 degrees, the next below level).
// An entrance's `orbs` is its plan, a list of waves [seconds since the first hit, kind, how many, over how many seconds,
// {guns, pitch, sweep, speed} where a wave has its own]; without one, and when a plan has run out, it goes by
// BOSS.orbs.round, which is boss-fight-1's read off its footage (NOTES.md "OB1", "OB2"), again and again. The kinds
// (BOSS.orbs.kinds gives each its guns, its barrels' pitch from first orb to last, how far the tubs turn meanwhile, the
// speed an orb leaves at):
//   'burst': up and outward from every machine, to hang over the tank 4 to 10 m up; after six seconds or so each sinks to
//            head height and is gone (boss-fight-1 11.5 to 20.5 s; 37.5 s; 51 s; 70 s)
//   'rows':  the barrels lower and the tubs turning as they send: level rows and arcs round the tank (22.0 s, 64 s)
//   'twin':  the two machines at the turret's shoulders, their barrels ahead and below level: a pair at a time, flying
//            level straight ahead at chest height at a walking pace and a half (19.5 to 22.5 s; 30.3, 36.3, 60.2, 74.3 s)
//   'chain': the machines of the rear deck, barrels near level, the tubs turning slowly: orbs one after another in chains
//            and bent rows just over head height (boss-fight-2 20 to 35 s)
function orbSize(S) { return S.random() < 0.06 ? S.random.range(0.5, 0.62) : S.random.range(0.25, 0.38); }
function aimGuns(S, b, dt) {
  const O = BOSS.orbs, t = S.G.time, rate = O.turn * DEG * dt;
  b.guns.forEach((g, i) => {
    let wy = g.rest + Math.sin(t * 0.31 + i * 1.9) * 0.3, wp = g.idle + Math.sin(t * 0.23 + i * 2.7) * 0.16;
    if (g.want) { wp = g.want[0]; wy = g.rest + g.want[1]; }
    wy = clamp(wy, g.rest - O.swing * DEG, g.rest + O.swing * DEG); wp = clamp(wp, O.pitch[0] * DEG, O.pitch[1] * DEG);
    g.yaw += clamp(wy - g.yaw, -rate, rate); g.pitch += clamp(wp - g.pitch, -rate, rate); g.kick = Math.max(0, g.kick - dt); g.want = null;
  });
}
function waves(S, b, dt, since) {
  const O = BOSS.orbs, plan = b.orbPlan;
  // (a plan run out: the round again, from its second wave, `every` seconds on from where the last one began)
  if (b.orbNext >= plan.length && plan.length) { b.orbBase = plan[plan.length - 1][0] + (b.orbBase || 0) + O.every - O.round[1][0]; b.orbPlan = O.round; b.orbLap = (b.orbLap || 0) + 1; b.orbNext = 1; return; }
  // (a wave is known `lead` early, so that the barrels are on their lines when the first orb leaves)
  while (b.orbNext < plan.length && since >= plan[b.orbNext][0] + (b.orbBase || 0) - O.lead) {
    const [, kind, n, lasts, own] = plan[b.orbNext++], K = { ...O.kinds[kind], ...(own || {}) }, each = Math.ceil(n / K.guns.length);
    K.guns.forEach((gi, k) => {
      // (each machine a line of its own: steeper or flatter by turns, turning one way or the other)
      const way = k % 2 ? -1 : 1, tilt = K.fan * (((k * 7 + b.orbNext * 3) % 5) / 4 - 0.5);
      b.strings.push({ gun: gi, kind, K, first: k === 0, n, left: each, total: each, every: lasts / each, timer: O.lead + (K.pairs ? 0 : (k % 3) * lasts / each / 3),
        from: [(K.pitch[0] + tilt) * DEG, -way * K.sweep / 2 * DEG + (K.yaw === undefined ? 0 : K.yaw * DEG - b.guns[gi].rest)], to: [(K.pitch[1] + tilt) * DEG, way * K.sweep / 2 * DEG + (K.yaw === undefined ? 0 : K.yaw * DEG - b.guns[gi].rest)] });
    });
  }
  for (let i = b.strings.length - 1; i >= 0; i--) {
    const w = b.strings[i], g = b.guns[w.gun], u = 1 - w.left / w.total, K = w.K;
    g.want = [w.from[0] + (w.to[0] - w.from[0]) * u, w.from[1] + (w.to[1] - w.from[1]) * u];
    w.timer -= dt; if (w.timer > 0) continue;
    if (w.first && w.left === w.total) S.emit('orbWave', { kind: w.kind, n: w.n });      // (a wave's first orb leaves)
    w.timer += w.every; if (--w.left <= 0) b.strings.splice(i, 1);
    const [m, d] = b.gunLine(w.gun), r = K.stream ? S.random.range(0.3, 0.4) : orbSize(S), sp = K.speed * (K.stream ? 1 : S.random.range(O.pace[0], O.pace[1])), at = [m[0] + d[0] * O.born, m[1] + d[1] * O.born, m[2] + d[2] * O.born];
    // (it hangs about as high as its line carries it)
    const extra = K.stream ? { stream: true, settle: K.level + S.random.range(-0.15, 0.25), life: K.reach ? K.reach / K.speed : S.random.range(4.6, 5.8) }
      : { settle: clamp(at[1] + d[1] * sp * O.carry + S.random.range(-1.2, 1.2), 2.2, 11), life: S.random.range(O.life[0], O.life[1]), sink: O.sink, low: S.random.range(O.low[0], O.low[1]), way: fwd(heading(d[0], d[2]) + S.random.range(-O.apart, O.apart) * DEG), drift: S.random.range(O.drift[0], O.drift[1]) };
    spawnOrb(S, at, [d[0] * sp, d[1] * sp, d[2] * sp], r, 'orb', { ...extra, gun: w.gun, born: [at.slice(), d.slice()] });
    g.kick = 0.1; S.emit('orbVolley', { at: m, gun: w.gun });
  }
}
function attacks(S, b, dt, toPlayer, since) { waves(S, b, dt, since); }

// Its dark discs (boss-fight-1 35.2 to 37.8 s and 50.6 to 53.2 s). A volley is one row of flat round discs side by side,
// leaving the gun's mouth together, packed like a roll of coins; the mouth glows and the barrel's sleeve jerks. The gun aims where it aims, turning only slowly meanwhile (51 s: forty degrees off 2B, to the tank's right). The row
// falls in an arc to the ground some six metres on (0.3 s after it left), bounces, keeping most of its speed, and flies on
// bouncing, a little wider after each bounce and very slightly bowed, its ends behind its middle. A volley follows the one
// before by half a second to two thirds, five or six to a burst, and the turret turns between them, so that the rows fan
// out over the place. (They hurt as the dark ones always did, and a blade does to them what it did.)
function startDiscs(S, b, rows, every, off = 0) { b.discs = { left: rows, every, off, n: 0, timer: 0.3 }; S.emit('tankMove', { move: 'discs' }); S.emit('darkCharge', {}); }
function discs(S, b, dt, since) {
  while (b.darkNext < b.darkPlan.length && since >= b.darkPlan[b.darkNext][0] - 0.3) { const q = b.darkPlan[b.darkNext++]; if (!b.discs) startDiscs(S, b, q[1], q[2], q[3] || 0); }
  const d = b.discs; if (!d) return;
  d.timer -= dt; if (d.timer > 0) return;
  d.timer += Array.isArray(d.every) ? d.every[Math.min(d.n++, d.every.length - 1)] : d.every; if (--d.left <= 0) b.discs = null;
  const D = BOSS.dark, dir = b.facing + b.turret, m = b.muzzle(), [fx, fz] = fwd(dir), [rx, rz] = rgt(dir), half = (D.discs - 1) / 2;
  for (let i = 0; i < D.discs; i++) {
    const o = i - half, v = D.speed * (1 - D.bow * o * o / (half * half));
    spawnOrb(S, [m[0] + fx * 0.5 + rx * o * D.gap, m[1], m[2] + fz * 0.5 + rz * o * D.gap], [fx * v + rx * o * D.spread, -D.down, fz * v + rz * o * D.spread], D.r, 'darkOrb', { life: D.life, face: dir, across: [rx * o, rz * o], lead: o === 0 });
  }
  b.fired = 0.14; S.emit('darkVolley', { at: m, dir });
}
function stepDisc(S, q, dt) {
  const D = BOSS.dark; q.vel[1] -= D.gravity * dt;
  q.pos[0] += q.vel[0] * dt; q.pos[1] += q.vel[1] * dt; q.pos[2] += q.vel[2] * dt;
  if (q.pos[1] < q.r && q.vel[1] < 0) {
    q.pos[1] = q.r; q.vel[1] *= -D.bounce; q.vel[0] += q.across[0] * D.widen; q.vel[2] += q.across[1] * D.widen;
    if (q.lead) S.emit('discLand', { pos: q.pos.slice(), dir: q.face });
  }
  touch(S, q);
}

// Its limbs. Each has a pose (config.js LIMB) and goes from one to the next: drawn in while nothing is asked of it. A blow
// is a row of stages, each with a course and an easing of its own:
//   slam    the limb slides forward, closed (boss-fight-1 20.88 to 21.05 s); the drum at its end opens into a gear, turning
//           (21.13 to 21.47 s); after a breath the whole of it rises until it stands steep over the hull's corner, and the
//           hull is tipped toward its other side (21.55 to 22.22 s); it comes down (22.30 to 22.50 s) and the hull is level;
//           it lies, the gear turning; the gear closes and the limb is drawn back (to 24.3 s)
//   chop    the pod lifts its nose where it lies, its gear opening, hangs and comes down (boss-fight-2 53.9 to 55.0 s, lying
//           still after to 56.8 s; boss-fight-1 29.6 to 31.0 s; slowly at 67.5 to 69.45 s)
//   lift    the same without the gear, let down slowly: nothing is struck (boss-fight-1 36.6 to 39.3 s, 2B cutting at it)
//   double  both slide forward and open (boss-fight-1 57.95 to 58.10 s), rise to stand near upright, the hull's nose up on
//           its four pillars (to 59.15 s), and come down ahead together as the pillars draw in (59.6 s); they lie to 61.4 s
//   sweep   the limb reaches forward and opens outward at once, turning a quarter about its own length at the knuckle so that
//           the track's run faces forward; it lies out there, 120 degrees round, the other limb a little off the hull
//           (boss-fight-1 71.17 to 73.17 s), then comes round along the ground to before the nose (73.33 to 73.83 s), turns
//           back and is drawn in. Sometimes it stands up at the corner first (boss-fight-2 58.3 to 59.8 s; boss-fight-1 62.6 s).
// each stage as [its name, the pose it goes to, seconds, how it goes there, what it does on arriving]; a fight's plan may
// give a blow its own seconds by the stages' names. Only what is under a pod as it comes down is hurt (37.8 s: 2B an
// arm's length from its side, unhurt), and what a sweeping one meets on its way.
const BLOWS = {
  slam: [['reach', 'reach', 0.25], ['open', 'ready', 0.34], ['wait', 'ready', 0.08], ['rise', 'top', 0.67], ['top', 'top', 0.08], ['fall', 'ready', 0.2, 'in', 'slam'], ['lie', 'ready', 0.75], ['close', 'reach', 0.35], ['back', 'rest', 0.6]],
  chop: [['rise', 'lifted', 0.5], ['top', 'lifted', 0.5], ['fall', 'eased', 0.25, 'in', 'slam'], ['lie', 'eased', 0.9], ['close', 'rest', 0.4]],
  lift: [['rise', 'up', 0.5], ['top', 'up', 0.35], ['lower', 'rest', 0.95, 'lin'], ['lie', 'rest', 0.4]],
  double: [['reach', 'ready', 0.3], ['rise', 'high', 0.3], ['top', 'high', 0.75], ['fall', 'fore', 0.33, 'io', 'slam'], ['lie', 'fore', 1.85], ['close', 'fore0', 0.15], ['back', 'rest', 0.3]],
  sweep: [['lift', 'stand', 0], ['stood', 'stand', 0], ['reach', 'out', 0.4], ['hold', 'out', 1.5], ['pass', 'swept', 0.5, 'io', 'sweep'], ['lie', 'swept', 0.25], ['turn', 'fore0', 0.3], ['back', 'rest', 0.45]],
};
// where a limb's pod lies in a pose, in the tank's own frame: [ahead, right] of its rear end and of the end of the piece before it
function lie(L, P, far = LIMB.pod + LIMB.tip) {
  const sw = P[4] * DEG, da = Math.cos(sw), dr = L.side * Math.sin(sw), a = LIMB.ahead + P[1] * da, r = L.side * LIMB.x + P[1] * dr;
  return [a - 0.9 * da, r - 0.9 * dr, a + far * da, r + far * dr];
}
// how far a place is from where a limb's pod lies in a pose
function offLimb(b, L, P, pos, far) {
  const [a0, r0, a1, r1] = lie(L, P, far), [a, r] = b.local(pos[0], pos[2]), da = a1 - a0, dr = r1 - r0, k = clamp(((a - a0) * da + (r - r0) * dr) / (da * da + dr * dr), 0, 1);
  return hyp(a - a0 - da * k, r - r0 - dr * k);
}
// is a place on the ground a sweeping limb goes over?
function sweepAt(b, L, pos) { const [a, r] = b.local(pos[0], pos[2]); return Math.atan2((r - L.side * LIMB.x) * L.side, a - LIMB.ahead) / DEG; }
function inSweep(b, L, pos) {
  const [a, r] = b.local(pos[0], pos[2]), da = a - LIMB.ahead, dr = (r - L.side * LIMB.x) * L.side, d = hyp(da, dr), at = Math.atan2(dr, da) / DEG;
  return d > 1.5 && d < LIMB.out[1] + LIMB.pod + LIMB.tip + 1 && at > LIMB.swept[4] - 8 && at < LIMB.out[4] + 8;
}
function strike(S, b, kind, side, own = {}) {
  let begun = false;
  for (const L of b.limbs) if ((!side || L.side === side) && !L.kind) {
    L.keys = BLOWS[kind].map(k => { const q = k.slice(); if (own[q[0]] !== undefined) q[2] = own[q[0]]; if (own.to && own.to[q[0]]) q[1] = own.to[q[0]]; return q; }).filter(q => q[2] > 0);
    const at = L.keys.findIndex(q => q[4]);
    L.kind = kind; L.from = null; L.hit = false; begun = true;
    L.due = at < 0 ? null : L.keys.slice(0, at + 1).reduce((s, q) => s + q[2], 0); L.strike = at < 0 ? null : L.keys[at][1]; L.what = at < 0 ? null : L.keys[at][4]; L.passes = at < 0 ? 0 : L.keys[at][2];
  }
  if (begun) S.emit('tankMove', { move: kind, side });
  return begun;
}
// a pod comes down: the ground under it is struck along its whole length, and whoever stands there with it
function land(S, b, L) {
  const G = S.G, p = G.player, c = G.camera, [a0, r0, a1, r1] = lie(L, L.pose), from = b.world(a0, r0), to = b.world(a1, r1), both = L.kind === 'double';
  // (lifted where it lay, the pod alone comes down on the ground: the piece before it carries its drum clear of it)
  if (p.pos[1] < 2.2 && offLimb(b, L, L.pose, p.pos, L.kind === 'chop' ? LIMB.pod + 0.6 : undefined) < 0.9) S.hurtPlayer(HURT.slam, [(from[0] + to[0]) / 2, 0, (from[1] + to[1]) / 2]);
  S.emit('slam', { from: [from[0], 0, from[1]], to: [to[0], 0, to[1]], side: L.side, kind: 'slam', both });
  // the view near it shakes; under both at once it is a blast for half a second, white-hot and then orange dust, the
  // colours torn apart (boss-fight-1 59.6 to 60.0 s, the view some eight metres before the nose)
  const d = offLimb(b, L, L.pose, c.pos), near = clamp(1 - (d - 3) / 16, 0, 1), close = clamp(1 - (d - 7) / 14, 0, 1);
  c.shake = Math.max(c.shake, 0.25 + 0.75 * near);
  if (both && close > 0.02) { G.glitch = Math.max(G.glitch, 0.5 * close); b.wash = [1, 0.95, 0.82, 0.95 * close, 0.95 * close]; G.flash = b.wash.slice(0, 4); }
}
// since: seconds since it was first hit (less than nothing while nobody fights it)
function limbs(S, b, dt, since) {
  const G = S.G, p = G.player, plan = b.limbPlan;
  // the blows of the footage's own fights at their times (config.js gives each entrance its own)
  if (since >= 0) while (b.limbNext < plan.length && since >= plan[b.limbNext][0]) { const q = plan[b.limbNext++]; strike(S, b, q[1], q[2], q[3]); }
  b.rear = 0; let tip = 0;
  for (const L of b.limbs) {
    const k = L.keys[0], other = b.limbs[L.side < 0 ? 1 : 0];
    if (!k) {
      // nothing asked of it: drawn in, or stood a little off the hull while the other lies out to sweep
      const want = other.kind === 'sweep' && (other.stage === 'reach' || other.stage === 'hold') ? LIMB.off : LIMB.rest, e = ease(5, dt);
      for (let j = 0; j < 9; j++) L.pose[j] = Math.abs(want[j] - L.pose[j]) < 1e-4 ? want[j] : L.pose[j] + (want[j] - L.pose[j]) * e;
      L.hot += (0 - L.hot) * ease(2.5, dt); L.stage = null; L.line = null; continue;
    }
    const to = LIMB[k[1]]; if (!L.from) { L.from = L.pose.slice(); L.t = 0; L.stage = k[0]; }
    L.t += dt; if (L.due !== null) L.due -= dt;
    const u = Math.min(1, L.t / k[2]), e = k[3] === 'in' ? u * u : k[3] === 'lin' ? u : u * u * (3 - 2 * u), s = k[0];
    for (let j = 0; j < 9; j++) L.pose[j] = L.from[j] + (to[j] - L.from[j]) * e;
    const [a0, r0, a1, r1] = lie(L, L.pose), w0 = b.world(a0, r0), w1 = b.world(a1, r1); L.line = [w0[0], w0[1], w1[0], w1[1]];
    L.hot += ((L.kind === 'lift' ? 0 : L.kind === 'sweep' ? (s === 'pass' ? 0.4 : 0.12) : s === 'back' || s === 'close' || s === 'turn' ? 0.3 : s === 'lie' ? 0.55 : s === 'top' || s === 'hold' || s === 'fall' || s === 'pass' ? 1 : 0.7) - L.hot) * ease(8, dt);
    // (a sweeping limb's belt glows only faintly, and as it passes: boss-fight-1 63.2 to 63.9 s, 65.5 to 65.9 s)
    // its gear turns fast as it opens, on while the limb is up, slowly where it lies
    L.spin += dt * (s === 'open' ? 14 : s === 'lie' ? 3 : 7) * (s === 'open' || s === 'close' ? 1 : L.pose[7]);
    if (L.kind === 'double' && (s === 'rise' || s === 'top')) b.rear = 1;
    if ((L.kind === 'slam' || L.kind === 'chop') && (s === 'rise' || s === 'top')) tip += L.side;
    if (L.kind === 'sweep' && (s === 'reach' || s === 'hold')) tip += L.side * 0.3;
    if (s === 'pass') {
      if (L.t <= dt) S.emit('slam', { from: [w0[0], 0, w0[1]], to: [w1[0], 0, w1[1]], side: L.side, kind: 'sweep', both: false });
      if (!L.hit && p.pos[1] < 2.0 && offLimb(b, L, L.pose, p.pos) < 1.3 && S.hurtPlayer(HURT.slam, [(w0[0] + w1[0]) / 2, 0, (w0[1] + w1[1]) / 2])) L.hit = true;
      G.camera.shake = Math.max(G.camera.shake, 0.3 * clamp(1 - (offLimb(b, L, L.pose, G.camera.pos) - 3) / 10, 0, 1));
    }
    if (u >= 1) {
      L.keys.shift(); L.from = null;
      if (k[4] === 'slam') land(S, b, L);
      if (k[4]) L.due = null;
      if (!L.keys.length) { L.kind = null; L.stage = null; }
    }
  }
  b.tip += (clamp(tip, -1, 1) - b.tip) * ease(tip ? 4 : 9, dt);
}

// Its moves: when a move's time comes it looks where the camera stands and which way it looks, and the move's knots are
// places before the view from there (so it comes at 2B, passes her and turns about her as the footage's did about its
// own, wherever she has got to); it is at each knot at the knot's time, headed as the knot has it, and stands between moves:
// its turret, not its hull, follows 2B, as far and as fast as it can. Driven hard it rams whoever is in front of it. Returns false once they are done.
function followRoute(S, b, dt, since, toPlayer) {
  const R = b.route, M = R.moves, G = S.G, p = G.player;
  if (since >= R.end) { b.route = null; b.action = 'hold'; b.actionTime = 0; b.plan = BOSS.hold[0] + S.plan() * (BOSS.hold[1] - BOSS.hold[0]); b.away = 0; b.rushed = true; return false; }
  while (b.move + 1 < M.length && since >= M[b.move + 1].at) {
    b.move++; b.knot = 0; b.frame = [G.camera.pos[0], G.camera.pos[2], G.camera.yaw]; b.from = [M[b.move].at, b.pos[0], b.pos[2], b.facing];
    // (the view the footage's own move was laid out before, from its first knot's two ways of saying where it is: the frame
    // is drawn a share of the way to it, its heading and its place each by its own share, so that the fight does not
    // wander off round the plaza with every move while it still goes as it did before the view)
    const k = M[b.move].knots[0], A = BOSS.routeAnchor;
    if (k && (A[0] || A[1])) {
      const yaw = (k[7] - k[3]) * DEG, [fx, fz] = fwd(yaw), [rx, rz] = rgt(yaw), x = k[5] - fx * k[1] - rx * k[2], z = k[6] - fz * k[1] - rz * k[2];
      b.frame[2] += wrap(yaw - b.frame[2]) * A[0]; b.frame[0] += (x - b.frame[0]) * A[1]; b.frame[1] += (z - b.frame[1]) * A[1];
    }
  }
  const K = b.move >= 0 ? M[b.move].knots : [];
  while (b.knot < K.length && since >= K[b.knot][0]) { b.from = [K[b.knot][0], b.pos[0], b.pos[2], b.facing]; b.knot++; }
  let tx = b.pos[0], tz = b.pos[2], tf = b.facing, set = false;
  if (b.knot < K.length) {
    const k = K[b.knot], [x, z, yaw] = b.frame, [fx, fz] = fwd(yaw), [rx, rz] = rgt(yaw), u = clamp((since - b.from[0]) / Math.max(1e-6, k[0] - b.from[0]), 0, 1);
    // (and part of the way from there to the knot's own place of the plaza, so that the fight keeps to its ground)
    const w = b.routePlaces, vx = x + fx * k[1] + rx * k[2], vz = z + fz * k[1] + rz * k[2], vf = yaw + k[3] * DEG;
    const gx = k[4] ? b.from[1] : clamp(vx + (k[5] - vx) * w, ARENA.x0, ARENA.x1), gz = k[4] ? b.from[2] : clamp(vz + (k[6] - vz) * w, ARENA.z0, ARENA.z1);
    tx = b.from[1] + (gx - b.from[1]) * u; tz = b.from[2] + (gz - b.from[2]) * u; tf = b.from[3] + wrap(vf + wrap(k[7] * DEG - vf) * w - b.from[3]) * u; set = true;
  }
  let vx = (tx - b.pos[0]) / Math.max(dt, 0.25), vz = (tz - b.pos[2]) / Math.max(dt, 0.25); const want = hyp(vx, vz), most = BOSS.rush + 3;
  if (want > most) { vx *= most / want; vz *= most / want; }
  b.vel[0] += (vx - b.vel[0]) * ease(6, dt); b.vel[2] += (vz - b.vel[2]) * ease(6, dt);
  b.pos[0] += b.vel[0] * dt; b.pos[2] += b.vel[2] * dt; b.speed = hyp(b.vel[0], b.vel[2]); b.treads += b.speed * dt;
  const was = b.action; b.action = b.speed > 7 ? 'charge' : b.speed > 0.5 ? 'shift' : 'hold'; if (b.action !== was) { b.actionTime = 0; if (b.action === 'charge') S.emit('bossCharge', {}); }
  if (set) b.facing = turnTo(b.facing, tf, BOSS.routeTurn * DEG * dt);
  track(b, dt, toPlayer);
  if (b.action === 'charge') { const [a, r] = b.local(p.pos[0], p.pos[2]); if (a > 0 && a < b.length / 2 + 1.0 && Math.abs(r) < b.width / 2 + 0.3 && p.pos[1] < 2.5) S.hurtPlayer(HURT.charge, b.pos); }
  return true;
}
