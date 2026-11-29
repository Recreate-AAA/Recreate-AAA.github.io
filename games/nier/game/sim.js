// The game itself: one fixed step of everything that happens, driven by the queued inputs. Nothing here draws.
// Headings and camera angles are radians (0 looks along -z, positive to the right); positions are metres.
import { STEP, CAM, PLAYER, COMPANION, BOSS, POD, CHECKPOINTS, TEXT } from './config.js';
import { clamp, lerp, ease, wrap, turnTo, fwd, rgt, heading, rng, DEG, hyp } from './util.js';
import { ATTACKS, startAttack, stepAttack } from './combat.js';
import { createBoss, stepBoss, damageBoss } from './boss.js';
import { installCinematic } from './cinematic.js';

const DIRS = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] };

// `live`: a person plays (no recording is replayed), and `seed` is that play's own: the tank then fights by chance from
// the first hit, not by the footage's timetable (boss.js). Without them everything is as a replay has it.
export function createSim({ checkpoint, controller, walls, live = false, seed = BOSS.planSeed }) {
  const cp = CHECKPOINTS[checkpoint];
  const G = {}, events = [];
  const emit = (type, data) => events.push({ type, t: G.time, ...data });
  // separate dice for what the tank throws, for damage, for 9S, for what is only seen and for the tank's moves: one never shifts another
  const S = { G, cp, emit, events, controller, walls, random: rng(20261123), dice: rng(977), dice9: rng(4242), diceFx: rng(31337), plan: rng(BOSS.planSeed) };
  installCinematic(S);

  function reset(how = {}) {
    S.live = how.live !== undefined ? !!how.live : false;
    S.random.seed(20261123); S.dice.seed(977); S.dice9.seed(4242); S.diceFx.seed(31337); S.plan.seed(S.live && how.seed !== undefined ? how.seed : BOSS.planSeed);
    events.length = 0;
    Object.keys(G).forEach(k => delete G[k]);
    Object.assign(G, {
      frame: 0, time: 0, checkpoint, recording: cp.recording,
      mode: cp.path ? 'path' : 'play',
      identities: { player: '2B (YoRHa No.2 Type B)', companion: '9S (YoRHa No.9 Type S)', playerPod: 'Pod 042', companionPod: 'Pod 153', boss: cp.boss ? BOSS.name : null, skill: 'R010: Laser' },
      fight: { begun: !!cp.marked, ended: false, hostile: !!cp.marked, marked: !!cp.marked, beganAt: null, endedAt: null, approached: false, approachAt: null, openedBy: null, podAlert: 0 },
      input: { move: [0, 0], walk: false, fire: false, jumpHeld: false, lastTap: {}, lastTapKey: null, mouse: [0, 0], gathered: [0, 0] },
      player: {
        pos: [0, 0, 0], vel: [0, 0, 0], facing: 0, action: 'idle', actionTime: 0, attack: null, pace: 'stand',
        hp: PLAYER.hp, hpMax: PLAYER.hp, hpShown: PLAYER.hp, hpLag: PLAYER.hp, level: PLAYER.level, grounded: true, sprinting: false, evading: false, evadeDir: [0, 0],
        airborne: false, airJumps: 0, gliding: false, invulnerable: 0, combo: 0, comboTimer: 0, queued: null, perfectEvade: 0, perfectAt: null, dead: false, stance: !!cp.combatStance, squared: false, healTotal: 0,
      },
      companion: { pos: [0, 0, 0], vel: [0, 0, 0], facing: 0, action: 'idle', actionTime: 0, pace: 'stand', attackTimer: 3, blows: (cp.comp && cp.comp.blows) || null, blow: 0, due: 0, stance: !!cp.combatStance },
      pods: {
        pod042: { pos: [0, 2.3, 0], vel: [0, 0, 0], facing: 0, firing: false, fireTimer: 0, cooldown: 0, charging: 0, beam: 0, beamFrom: null, beamTo: null, shots: 0 },
        pod153: { pos: [0, 2.3, 0], vel: [0, 0, 0], facing: 0, firing: false, fireTimer: 0, cooldown: 0, charging: 0, beam: 0 },
      },
      boss: null,
      projectiles: [], nextId: 1,
      camera: { yaw: 0, pitch: 0, wx: 0, wy: 0, lag: [], dist: CAM.dist, distBase: CAM.dist, rise: 0, pivot: [0, CAM.pivotY, 0], pos: [0, 0, 0], yawGoal: 0, pitchGoal: 0, yawVel: 0, shake: 0, lift: 0 },
      dialogue: { line: null, id: null, elapsed: 0, hold: 0, queue: [], notice: null, noticeElapsed: 0, noticeIn: 0 },
      cinematic: { phase: 'none', time: 0 },
      hud: { minimap: cp.hud && cp.hud.minimapFading ? 1 : 0, hpBar: 0, bossLabel: cp.marked ? 1 : 0, banner: { phase: 'none', time: 0 }, bands: 0, tag9S: 1, minimapOn: false, hpOn: false, numbers: [], hidden: false, aim: null, skl: null,
        activeAt: cp.hud && cp.hud.minimapFading ? -10 : -99, activeSince: null, combatAt: -99, mapUp: false },
      audio: { cues: [] },
      core: null, fade: 0, glitch: 0, gameOver: false,
    });
    const p = G.player, c = G.camera;
    if (cp.cam) {
      const [x, y, z, yawD, pitD] = cp.cam, yaw = yawD * DEG, pit = pitD * DEG;
      // the camera's arm as the first frame has it: its length where the figure's feet were measured, else from the pivot's usual height
      const d = cp.pivotY ? cp.dist : Math.abs(pitD) > 2 ? (y - CAM.pivotY) / Math.sin(-pit) : cp.dist;
      c.yaw = c.yawGoal = yaw; c.pitch = c.pitchGoal = pit; c.dist = d; c.distBase = d; c.rise = (cp.pivotY || CAM.pivotY) - CAM.pivotY;
      c.pivot = [x + d * Math.cos(pit) * Math.sin(yaw), y + d * Math.sin(pit), z - d * Math.cos(pit) * Math.cos(yaw)];
      p.pos = cp.at ? [cp.at[0], 0, cp.at[1]] : [c.pivot[0], 0, c.pivot[2]];      // (under the camera's pivot unless the entrance says where; the pivot comes to her by itself)
      p.facing = cp.face * DEG;
      G.companion.pos = [cp.comp.at[0], 0, cp.comp.at[1]]; G.companion.facing = cp.comp.face * DEG;
    }
    if (cp.boss) G.boss = createBoss(S, cp.boss);
    if (cp.path) stepPath(0);
    G.fight.podsOut = !!cp.podsOut; G.player.stanceTurn = cp.stanceTurn ?? null; placePods(true);
    cameraPose();
  }

  // ---- inputs --------------------------------------------------------------------------------------------------
  function takeInputs(input, upTo) {
    const I = G.input, presses = [], got = input.take(upTo);
    for (const e of got.events) {
      if (e.type === 'down') presses.push(e.code);
      if (e.type === 'down' && DIRS[e.code]) {
        const last = I.lastTap[e.code];
        if (last !== undefined && G.time - last <= PLAYER.tapWindow && I.lastTapKey === e.code) { presses.push('Evade:' + e.code); I.lastTap[e.code] = -9; }
        else I.lastTap[e.code] = G.time;
        I.lastTapKey = e.code;
      }
    }
    let mx = 0, mz = 0;
    for (const k in DIRS) if (input.isDown(k)) { mx += DIRS[k][0]; mz += DIRS[k][1]; }
    I.move = [mx, mz]; I.walk = input.isDown('ControlLeft') || input.isDown('ControlRight');
    I.fire = input.isDown('ShiftLeft') || input.isDown('KeyV'); I.jumpHeld = input.isDown('Space');
    I.turn = (input.isDown('ArrowRight') ? 1 : 0) - (input.isDown('ArrowLeft') ? 1 : 0);
    I.tilt = (input.isDown('ArrowUp') ? 1 : 0) - (input.isDown('ArrowDown') ? 1 : 0);
    // The mouse is read as the footage's game read it: its travel gathered over a thirtieth of a second and spent
    // evenly over the two steps after (the numbers of CAM.stick are fitted to that)
    if (G.frame % 2 === 1) { I.mouse = [I.gathered[0] / 2, I.gathered[1] / 2]; I.gathered = [0, 0]; }
    I.gathered[0] += got.dx; I.gathered[1] += got.dy;
    I.presses = presses;
  }

  // ---- the walk's own path (environment-start): the camera goes where the recording's did, 2B under its arm --------
  function stepPath(dt) {
    const c = G.camera, p = G.player, pl = controller;
    if (dt > 0) pl.step(dt);
    const q = pl.state, was = [p.pos[0], p.pos[2]];
    c.yaw = c.yawGoal = q.yaw; c.pitch = c.pitchGoal = q.pitch; c.dist = pl.numbers.orbit_m; c.distBase = c.dist;
    c.pivot = [q.x, (pl.numbers.pivot_m ?? pl.numbers.eye_m) + q.y, q.z];
    p.pos = [q.x, 0, q.z];
    if (dt > 0) {
      const vx = (p.pos[0] - was[0]) / dt, vz = (p.pos[2] - was[1]) / dt, sp = hyp(vx, vz);
      p.vel = [lerp(p.vel[0], vx, 0.2), 0, lerp(p.vel[2], vz, 0.2)];
      const s = hyp(p.vel[0], p.vel[2]);
      if (s > 0.35) { p.facing = turnTo(p.facing, heading(p.vel[0], p.vel[2]), 6 * dt); p.action = 'move'; p.pace = s > 3.6 ? 'run' : 'walk'; }
      else { p.action = 'idle'; p.pace = 'stand'; }
    } else {
      // the first frame of the walk shows 2B from her left side: she faces to the camera's left, 9S a step and a half to her back
      p.facing = q.yaw - Math.PI / 2;
      const comp = G.companion; const [rx, rz] = rgt(q.yaw), [fx, fz] = fwd(q.yaw);
      comp.pos = [q.x + rx * 1.5 + fx * 0.1, 0, q.z + rz * 1.5 + fz * 0.1]; comp.facing = p.facing;
    }
  }

  // ---- 2B ------------------------------------------------------------------------------------------------------
  function collide(pos, radius) {
    if (walls) walls.push(pos, radius);
    const b = G.boss;
    if (b && b.present && !b.destroyed) b.pushOut(pos, radius);
  }

  function stepPlayer(dt) {
    const p = G.player, I = G.input, c = G.camera;
    p.actionTime += dt; if (p.invulnerable > 0) p.invulnerable -= dt; if (p.perfectEvade > 0) p.perfectEvade -= dt;
    const locked = (G.cinematic.phase !== 'none' && !(G.cinematic.phase === 'aftermath' && G.cinematic.control)) || p.dead;
    const [mx, mz] = locked ? [0, 0] : I.move, moving = mx !== 0 || mz !== 0;
    const [fx, fz] = fwd(c.yaw), [rx, rz] = rgt(c.yaw);
    let wx = fx * mz + rx * mx, wz = fz * mz + rz * mx; const wl = hyp(wx, wz) || 1; wx /= wl; wz /= wl;
    const presses = locked ? [] : I.presses;

    // presses start actions (or wait for the one in hand to let go)
    for (const code of presses) {
      if (code.startsWith('Evade:')) { const d = DIRS[code.slice(6)]; tryEvade(fx * d[1] + rx * d[0], fz * d[1] + rz * d[0]); }
      else if (code === 'Space') tryJump();
      else if (code === 'Mouse0') tryAttack('light');
      else if (code === 'Mouse2') tryAttack('heavy');
      else if (code === 'KeyQ') trySkill();
    }

    if (p.action === 'hurt' || p.action === 'evade' || p.attack) p.stopDue = false;
    if (p.action !== 'idle' || p.attack) p.stanceTurn = null;      // (how an entrance stood her holds until she first stirs)
    if (p.action === 'hurt') {             // knocked back: a moment without control
      p.vel[0] *= 1 - ease(8, dt); p.vel[2] *= 1 - ease(8, dt);
      if (p.actionTime >= 0.32) { p.action = p.airborne ? 'fall' : 'idle'; p.actionTime = 0; }
    } else if (p.action === 'evade') {
      // the dash: she is still getting into her run when the second tap comes, then goes at the dash's pace and
      // comes out of it at the sprint's (or to a stand when the key was let go)
      const E = PLAYER.evade, on = moving && !I.walk;
      // A perfect one: something of the tank's would have struck her in the evade's first third of a second. From that
      // moment she is gone from sight and all but held for a quarter of a second, then the dash carries her on, slower,
      // for what is left of the evade's time
      // (boss-fight-1: evade at 22.40 s, the limb lands and the effect begins at 22.50 s, the map has her 0.4 m on at 22.60,
      // 0.5 m at 22.73, 1.6 m at 22.87, 3.1 m at 23.00 s; evade at 27.75 s, the sweep passes and the effect begins at 27.93 s,
      // 0.4 m on at 28.00, 1.05 m at 28.27, 2.5 m at 28.40 s; also 65.33 s with the effect at 65.6 s, 73.42 s with 73.7 s).
      if (p.perfectAt !== -1 && p.actionTime < E.perfectFor && p.evadeWait <= 0) {
        const blow = S.blowIn ? S.blowIn(p.pos, E.perfectNear) : null;
        const at = blow ? Math.max(E.perfectFrom, p.actionTime + blow.after) + (blow.from === 'sweep' ? E.perfectSweep : 0) : 0;
        if (blow && p.actionTime + blow.after <= E.perfectFor && (p.perfectAt === null || at < p.perfectAt)) { p.perfectAt = at; p.perfectBy = blow.from; }
      }
      const from = p.perfectAt !== null && p.perfectAt >= 0 && p.actionTime >= p.perfectAt - 0.02 ? p.perfectBy : false;
      if (from) {
        p.perfectAt = -1; p.perfectEvade = 0.6; p.evadeWait = E.perfectWait; p.invulnerable += p.evadeWait; emit('perfectEvade', { at: p.pos.slice(), dir: p.evadeDir.slice(), wait: p.evadeWait, from });
      }
      if (p.evadeWait > 0) { p.evadeWait -= dt; if (p.evadeWait <= 0) p.evadeLate = true; }      // (the evade's own time runs on through the hold: it ends no later for it)
      const t = p.actionTime, waiting = p.evadeWait > 0, rampTo = E.rampTo, dash = p.evadeLate ? E.perfectSpeed : E.speed;      // (out of a perfect one's hold the dash is slower)
      let sp;
      if (t < E.rampFrom) sp = p.evadeSpeed = p.evadeSpeed + (PLAYER.run - p.evadeSpeed) * (1 - Math.exp(-dt / PLAYER.accelTau));
      else if (t < rampTo) sp = lerp(p.evadeSpeed, dash, (t - E.rampFrom) / (rampTo - E.rampFrom));
      else if (t < E.steer) sp = p.evadeOut = dash;
      else if (on && !p.evadeBraked && !(p.evadeLate && t >= E.hold)) sp = p.evadeOut = t < E.hold ? dash :      // (a perfect one ends in a stand: 22.4 and 27.75 s, the key still down)
        lerp(dash, PLAYER.sprint, clamp((t - E.hold) / (E.time - E.hold), 0, 1));
      else { p.evadeBraked = true; sp = p.evadeOut = p.evadeOut * Math.exp(-dt / E.brakeTau); }      // the key let go: she comes out of it to a stand
      // (once the dash is under way she can be steered: it comes round to the keys as a run does)
      if (t >= E.steer && moving) { const h0 = heading(p.evadeDir[0], p.evadeDir[1]), h1 = h0 + wrap(heading(wx, wz) - h0) * (1 - Math.exp(-dt / PLAYER.turnTau)); p.evadeDir = fwd(h1); p.facing = h1; }
      if (waiting) sp = E.perfectDrift;
      p.vel[0] = p.evadeDir[0] * sp; p.vel[2] = p.evadeDir[1] * sp;
      if (p.airborne) p.vel[1] = 0;
      if (t >= E.time || (p.evadeBraked && sp < 1.5)) {
        p.evading = false; p.sprinting = moving && !I.walk && !p.evadeBraked; p.evadeBraked = false;
        p.action = p.airborne ? 'fall' : (moving ? 'move' : 'idle'); p.actionTime = 0;
      }
    } else if (p.attack) {
      stepAttack(S, p, dt, moving ? [wx, wz] : null);
    } else {
      // on the ground or in the air under control: the keys set where she heads and how fast. She goes the way she
      // faces: her body comes round to the new heading in a moment, and she brakes while it is still against her.
      // let go at a run, she stops a quarter turn to her right of the way she was going, in her stance (movement 19.88 to
      // 20.60 s and 26.47 to 27.25 s); the stance itself stands side-on, and the rest of that turn is her heading's
      if (moving || p.airborne) p.stopDue = false; else if (hyp(p.vel[0], p.vel[2]) > PLAYER.stopFrom && !I.walk) p.stopDue = true;
      if (!moving) p.sprinting = false;
      const pace = !moving ? 0 : I.walk ? PLAYER.walk : p.sprinting ? PLAYER.sprint : PLAYER.run;
      let sp0 = hyp(p.vel[0], p.vel[2]), off = 0;
      if (moving) {
        const want = heading(wx, wz); off = Math.abs(wrap(want - p.facing));
        // from a stand she pivots on the spot and goes; under way she steers, a touch slower, and no faster than a rate
        // (a turn of more than a third of a circle from a stand is slower: attack 7.29 s, 107 degrees of 152 in a 0.26 s tap)
        if (sp0 < 0.6 && !(p.startLeft > 0)) { p.startLeft = PLAYER.startTime; p.startRate = off > PLAYER.aboutTurn * DEG ? PLAYER.aboutTurnMax : PLAYER.startTurnMax; }
        const tau = p.startLeft > 0 ? PLAYER.startTurnTau : PLAYER.turnTau, most = (p.startLeft > 0 ? p.startRate : PLAYER.turnMax) * DEG * dt;
        p.facing += clamp(wrap(want - p.facing) * (1 - Math.exp(-dt / tau)), -most, most);
      }
      if (p.startLeft > 0) p.startLeft -= dt;
      // (a heading against her brakes her until she has come round)
      const target = !moving ? 0 : off > PLAYER.brakeAngle * DEG && sp0 > PLAYER.brakeFrom ? 0 : pace * Math.max(0.05, Math.cos(Math.min(off, 1.5))) ** PLAYER.turnSlow;
      // (a sprint takes longer to stop than a run: she slides)
      const stopTau = sp0 > PLAYER.run + 1 ? PLAYER.skidTau : PLAYER.decelTau;
      const k = 1 - Math.exp(-dt / (target > sp0 ? PLAYER.accelTau : stopTau));
      const sp1 = sp0 + (target - sp0) * (p.airborne ? k * 0.6 : k), [hx, hz] = fwd(p.facing);
      p.vel[0] = hx * sp1; p.vel[2] = hz * sp1;
      if (!p.airborne) {
        const s = sp1;
        p.action = s > 0.15 || moving ? 'move' : 'idle';
        if (p.action === 'idle' && p.stopDue) { p.facing = wrap(p.facing + PLAYER.stopTurn * DEG); p.stopDue = false; }
        p.pace = !moving && s < 0.15 ? 'stand' : I.walk ? 'walk' : p.sprinting ? 'sprint' : 'run';
        if (p.action === 'idle') p.pace = 'stand';
      }
    }

    // height: jumps, falls, the slow descent while jump stays held
    if (p.airborne) {
      if (p.action !== 'evade' && !(p.attack && p.attack.def.hang)) {
        p.gliding = I.jumpHeld && p.vel[1] < 0 && !p.attack && !locked;
        p.vel[1] -= PLAYER.gravity * dt;
        if (p.gliding) p.vel[1] = Math.max(p.vel[1], -PLAYER.glideFall);
      }
      if (!p.attack && p.action !== 'evade' && p.action !== 'hurt') p.action = p.vel[1] > 0 ? 'jump' : 'fall';
      p.pos[1] += p.vel[1] * dt;
      if (p.pos[1] <= 0 && p.vel[1] <= 0) {
        p.pos[1] = 0; p.vel[1] = 0; p.airborne = false; p.gliding = false; p.airJumps = 0;
        if (p.attack && p.attack.def.land) p.attack.def.land(S, p);
        else if (!p.attack) { p.action = 'land'; p.actionTime = 0; emit('land', {}); }
      }
    } else if (p.action === 'land' && p.actionTime > 0.12) { p.action = 'idle'; }
    p.pos[0] += p.vel[0] * dt; p.pos[2] += p.vel[2] * dt;
    collide(p.pos, PLAYER.radius);
    if (p.comboTimer > 0) { p.comboTimer -= dt; if (p.comboTimer <= 0) p.combo = 0; }
    // health shown: the bar follows at once, the red part behind it settles after a moment
    p.hpLagDelay = Math.max(0, (p.hpLagDelay || 0) - dt);
    if (p.hpLagDelay <= 0 && p.hpLag > p.hp) p.hpLag = Math.max(p.hp, p.hpLag - p.hpMax * 0.5 * dt);
    if (p.hpLag < p.hp) p.hpLag = p.hp;
  }

  function busy() { const p = G.player; return p.action === 'evade' || (p.attack && !p.attack.canCancel) || p.action === 'hurt'; }

  function tryEvade(dx, dz) {
    const p = G.player; if (p.action === 'evade' || p.action === 'hurt') return;
    const l = hyp(dx, dz) || 1; p.evadeDir = [dx / l, dz / l];
    p.evadeSpeed = Math.max(0, p.vel[0] * dx / l + p.vel[2] * dz / l); p.evadeBraked = false;
    p.attack = null; p.action = 'evade'; p.actionTime = 0; p.evading = true; p.invulnerable = Math.max(p.invulnerable, PLAYER.evade.hold * 0.8);
    p.facing = heading(dx, dz); p.combo = 0; p.queued = null;
    p.evadeWait = 0; p.perfectAt = null; p.perfectBy = null; p.evadeLate = false;
    emit('evade', { dir: p.evadeDir.slice() });
  }

  function tryJump() {
    const p = G.player; if (p.action === 'evade' || p.action === 'hurt') return;
    if (p.attack && !p.attack.canCancel) { p.queued = { kind: 'jump', at: G.time }; return; }
    if (!p.airborne) { p.attack = null; p.airborne = true; p.vel[1] = PLAYER.jumpV; p.action = 'jump'; p.actionTime = 0; p.jumpAt = G.time; emit('jump', {}); }
    else if (p.airJumps < 1) { p.attack = null; p.airJumps++; p.vel[1] = PLAYER.jumpV * 0.85; p.action = 'jump'; p.actionTime = 0; emit('jump', { double: true }); }
  }

  function tryAttack(kind) {
    const p = G.player; if (p.action === 'evade' && p.actionTime < PLAYER.evade.hold * 0.6 || p.action === 'hurt') { p.queued = { kind, at: G.time }; return; }
    if (p.attack && !p.attack.canCancel) { p.queued = { kind, at: G.time }; return; }
    if (p.attack) p.comboTimer = 0.5;                      // it takes over from a strike still in hand: the chain goes on
    startAttack(S, p, kind);
  }
  S.tryAttack = tryAttack; S.tryJump = tryJump;

  function trySkill() {
    const pod = G.pods.pod042; if (pod.cooldown > 0 || pod.charging > 0 || G.player.dead) return;
    pod.charging = POD.laserDelay; pod.cooldown = POD.cooldown; pod.skillT = 0; pod.aside = Math.max(pod.aside || 0, POD.skillAside); emit('laserCharge', {});
  }

  // ---- the camera ------------------------------------------------------------------------------------------------
  // Standing ready with the tank about and not yet fought, the tank counts as faced while it is before the view (figure,
  // 7 to 13 s). She herself does not stir for it: she holds the one stance and the one heading through the whole of that
  // recording, seen from behind in those seconds; it is Pod 042 that comes up beside her (placePods).
  function stepSquare(dt) {
    const p = G.player, b = G.boss, c = G.camera; let on = false;
    if (p.stance && b && b.present && !b.hostile && !b.destroyed && !G.fight.hostile && p.action === 'idle' && !p.airborne && c.pos) {
      const off = wrap(heading(b.pos[0] - c.pos[0], b.pos[2] - c.pos[2]) - c.yaw) / DEG;
      on = Math.abs(off + PLAYER.squareLeft) < PLAYER.squareWithin;
    }
    p.squared = on;
  }

  function stepCamera(dt) {
    const c = G.camera, p = G.player, I = G.input, b = G.boss;
    const held = G.cinematic.phase !== 'none' && !(G.cinematic.phase === 'aftermath' && G.cinematic.control);
    // the mouse and the arrow keys turn it: a stick's push, its dead zones and curve, and turn rates that chase it
    const K = CAM.stick; c.lag.push(held ? [0, 0] : I.mouse); while (c.lag.length > K.lagFrames + 1) c.lag.shift();
    const [mx, my] = c.lag.length > K.lagFrames ? c.lag[0] : [0, 0];
    let vx = mx * K.gx * (STEP * 60), vy = my * K.gy * (STEP * 60);
    vx = Math.sign(vx) * Math.max(0, Math.abs(vx) - K.deadX); vy = Math.sign(vy) * Math.max(0, Math.abs(vy) - K.deadY);
    const m = hyp(vx, vy), f = m > 1e-9 ? Math.min(m, 1) ** K.power / m : 0;
    const tx = vx * f * K.rateX + (held ? 0 : I.turn * CAM.keyYaw), ty = -vy * f * K.rateY + (held ? 0 : I.tilt * CAM.keyPitch);
    c.wx += (tx - c.wx) * ease(Math.abs(tx) > Math.abs(c.wx) ? K.up : K.down, dt); c.wy += (ty - c.wy) * ease(Math.abs(ty) > Math.abs(c.wy) ? K.up : K.down, dt);
    // (with the tank fought the mouse turns it a little less)
    const locked = !held && !!b && b.engaged && b.present && !b.destroyed, L = CAM.lock;
    c.yawGoal += c.wx * DEG * dt * (locked ? L.mouse : 1); c.pitchGoal += c.wy * DEG * dt * (locked ? L.mouseY : 1);
    // by itself: it swings round after a run across the view, and settles its pitch while 2B runs
    const sp = hyp(p.vel[0], p.vel[2]);
    {
      // it swings after her as she is sent across it: at a rate set by the keys and her pace, reached in a moment
      // (not in an evade until she can be steered, not while the Pod fires)
      const free = (p.action === 'move' || (p.action === 'evade' && p.actionTime >= PLAYER.evade.steer && !p.airborne)) && !p.attack && !held && !I.fire && !(b && b.engaged && !CAM.swingInFight);
      // (by where the keys send her: across the view it swings at the full rate, back toward the camera in proportion,
      // and not at all while they send her forward as much as across: movement 29.5-30 s, boss-fight-1 1.2-2 s)
      const il = hyp(I.move[0], I.move[1]), pace = I.walk ? PLAYER.walk : (p.sprinting || p.action === 'evade') ? PLAYER.sprint : PLAYER.run;
      const across = il > 0 ? I.move[0] / il : 0, ahead = il > 0 ? I.move[1] / il : 0;
      const want = free && il > 0 ? Math.sign(across) * Math.max(0, Math.abs(across) - CAM.swingAhead * Math.max(0, ahead)) * pace * CAM.swing * DEG : 0;
      { const slew = (want === 0 ? CAM.swingStop : CAM.swingSlew) * DEG * dt, was = c.swing || 0; c.swing = was + clamp(want - was, -slew, slew); }
      c.yawGoal += c.swing * dt;
    }
    if (sp > 2 && !p.attack && p.action !== 'evade' && !held) {
      const want = (p.sprinting && !I.fire ? CAM.pitchSprint : CAM.pitchRun) * DEG;      // (pod: with the Pod firing it keeps the run's pitch in a sprint too)
      c.pitchGoal += (want - c.pitchGoal) * ease(CAM.pitchRate, dt);
    }
    if (!held && b && b.engaged && b.present && !b.destroyed) {
      // it turns with the line from her through the tank's middle, by a share of that line's own turning gathered over a
      // moment, and is drawn faintly toward the tank
      const brg = heading(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]), far = hyp(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]);
      const turning = c.brg === undefined || far < L.near ? 0 : clamp(wrap(brg - c.brg) / dt, -L.max * DEG, L.max * DEG); c.brg = brg;
      c.brgRate = (c.brgRate || 0) + (turning - (c.brgRate || 0)) * ease(L.gather, dt);
      c.yawGoal += c.brgRate * L.follow * dt;
      c.yawGoal += clamp(wrap(brg - c.yawGoal) * L.rate, -40 * DEG, 40 * DEG) * dt;
      // while she strikes at it, it comes round behind her blows: toward the part of the hull she is at (both fights: with
      // the mouse still it turns at half the angle a second, and leaves the tank's middle some 15 degrees to one side)
      if (p.attack) c.struck = G.time;
      if (c.struck !== undefined && G.time - c.struck < CAM.strikeFor) {
        const at = CAM.strikeMiddle ? b.pos : b.nearestPoint(p.pos), d = hyp(at[0] - p.pos[0], at[2] - p.pos[2]);
        if (d > 0.3 && d < CAM.strikeWithin) { const e = wrap(heading(at[0] - p.pos[0], at[2] - p.pos[2]) - c.yawGoal); c.yawGoal += clamp(e * CAM.strikeGain, -CAM.strikeMax * DEG, CAM.strikeMax * DEG) * dt; }
      }
      const near = hyp(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]) < 22;
      if (near && sp <= 2) c.pitchGoal += (CAM.pitchFight * DEG - c.pitchGoal) * ease(0.5, dt);
    }
    // attack 23.7-25.8 s, 27.2-29.6 s, 32.6-34.8 s: it looks up along the rising strike, down after her as she goes on up
    // and comes down, and settles ten degrees down once she has landed. Beside the tank it keeps the tank in the picture
    // instead: the rising strike leaves it be and the dive takes it only a little down (boss-fight-1 12.1-13.7 s,
    // boss-fight-2 13.8-15.4 s and 77.5-79.5 s)
    if (!held && p.attack) {
      const A = CAM.aerial, fought = !!(G.boss && G.boss.present && G.boss.engaged && !G.fight.ended);
      const to = p.attack.name === 'launcher' ? (fought ? null : A.up) : p.attack.name === 'dive' ? (fought ? A.fightDown : A.down) : p.attack.name === 'diveLand' ? A.rest : null;
      if (to !== null) {
        if (p.attack.name === 'diveLand') c.pitchGoal += (to[0] * DEG - c.pitchGoal) * ease(to[1], dt);
        else c.pitchGoal += clamp(to[0] * DEG - c.pitchGoal, -to[1] * DEG * dt, to[1] * DEG * dt);
      }
    }
    if (!locked) { c.brg = undefined; c.brgRate = 0; }
    c.pitchGoal = clamp(c.pitchGoal, CAM.pitchMin * DEG, CAM.pitchMax * DEG);
    c.yaw = c.yawGoal; c.pitch = c.pitchGoal;
    // it stands off further the nearer the tank is, and during a chain of strikes; its pivot rises as it backs off
    if (G.cinematic.phase === 'none') {
      let want = CAM.dist;
      // (only with the tank in the picture: attack, with it 45 m off to one side or behind, keeps the short arm throughout;
      // and only once she is about something: standing as she was found, the tank 43 m off and full in the view, the arm
      // keeps its 3.9 m from 8 to 14 s of the figure recording)
      if (b && b.present && !b.destroyed && (G.hud.mapUp || G.fight.hostile)) {
        const off = Math.abs(wrap(heading(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]) - c.yaw)) / DEG, seen = clamp((CAM.zoomOut - off) / (CAM.zoomOut - CAM.zoomIn), 0, 1);
        want = CAM.dist + (zoomFor(hyp(p.pos[0] - b.pos[0], p.pos[2] - b.pos[2])) - CAM.dist) * seen;
      }
      c.distBase += (want - c.distBase) * ease(CAM.zoomRate, dt);
    }
    c.dist = c.distBase; c.rise = CAM.risePerMetre * (c.dist - CAM.dist);
    // the point it keeps to trails her
    { const k = 1 - Math.exp(-dt / CAM.followTau); c.pivot[0] += (p.pos[0] - c.pivot[0]) * k; c.pivot[2] += (p.pos[2] - c.pivot[2]) * k; }
    c.pivot[1] += (CAM.pivotY + c.rise + c.lift + p.pos[1] - c.pivot[1]) * ease(p.airborne ? 16 : 12, dt);
    if (c.shake > 0) c.shake = Math.max(0, c.shake - dt * 3);
  }
  function zoomFor(r) {
    const T = CAM.zoom; if (r <= T[0][0]) return T[0][1];
    for (let i = 1; i < T.length; i++) if (r < T[i][0]) { const k = (r - T[i - 1][0]) / (T[i][0] - T[i - 1][0]); return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * k; }
    return T[T.length - 1][1];
  }

  function cameraPose() {
    const c = G.camera;
    const cp_ = Math.cos(c.pitch), at = d => [c.pivot[0] - d * cp_ * Math.sin(c.yaw), c.pivot[1] - d * Math.sin(c.pitch), c.pivot[2] + d * cp_ * Math.cos(c.yaw)];
    // (it does not look out of the inside of a limb lying on the ground: it comes in toward her until it is clear of it)
    let fit = 1; const b = G.boss;
    if (b && b.present && !b.destroyed && b.limbs.some(L => L.line)) for (; fit > 0.25 && b.offLimbs(at(c.dist * fit), 0.3, 2.4); fit *= 0.86);
    c.fit = c.fit === undefined ? 1 : c.fit + (fit - c.fit) * (fit < c.fit ? 0.5 : 0.06);
    c.pos = at(c.dist * c.fit);
    c.shown = { pivot: c.pivot, dist: c.dist * c.fit, yaw: c.yaw, pitch: c.pitch };
  }

  // ---- 9S: stays within a few body lengths, runs when 2B is far, strikes at the tank now and then -----------------------
  function stepCompanion(dt) {
    const n = G.companion, p = G.player, b = G.boss; n.actionTime += dt;
    let goal = null, hold = 2.2;
    if (b && b.engaged && !b.destroyed && G.cinematic.phase === 'none') {
      // at the tank's hull where it is nearest the place beside 2B: at her shoulder while she is at the tank, between her and it when
      // she is off (boss-fight-2 4.4-5.2 s and 42.4-46.4 s: an arm's length to two from her at the hull; 48-50 s: he stays by the tank)
      const dx = b.pos[0] - p.pos[0], dz = b.pos[2] - p.pos[2], l = hyp(dx, dz) || 1, side = n.side || (n.side = 1);
      const sx = p.pos[0] - (dz / l) * 1.7 * side, sz = p.pos[2] + (dx / l) * 1.7 * side, q = b.nearestPoint([sx, 0, sz]), ox = sx - q[0], oz = sz - q[2], o = hyp(ox, oz);
      goal = o < 1.5 ? [sx, sz] : [q[0] + ox / o * 1.5, q[2] + oz / o * 1.5]; hold = 0.8;
    } else {
      const [fx, fz] = fwd(p.facing), [rx, rz] = rgt(p.facing), side = n.slot || (n.slot = -1);
      goal = [p.pos[0] - fx * 0.6 + rx * 1.7 * side, p.pos[2] - fz * 0.6 + rz * 1.7 * side];
      if (hyp(n.pos[0] - p.pos[0], n.pos[2] - p.pos[2]) < 3.0 && hyp(p.vel[0], p.vel[2]) < 0.3) goal = null;
    }
    let tx = 0, tz = 0;
    if (goal && n.action !== 'attack') {
      const dx = goal[0] - n.pos[0], dz = goal[1] - n.pos[2], l = hyp(dx, dz);
      if (l > hold || (n.pace !== 'stand' && l > 0.35)) {
        const far = hyp(n.pos[0] - p.pos[0], n.pos[2] - p.pos[2]);
        const pace = l < 1.2 && hyp(p.vel[0], p.vel[2]) < 1.6 ? PLAYER.walk * 1.4 : far > 9 || l > 6 ? PLAYER.sprint : Math.min(PLAYER.run, Math.max(2.2, l * 2.5));
        tx = dx / l * pace; tz = dz / l * pace;
      }
    }
    const k = ease(8, dt); n.vel[0] += (tx - n.vel[0]) * k; n.vel[2] += (tz - n.vel[2]) * k;
    const s = hyp(n.vel[0], n.vel[2]);
    if (n.action === 'attack') {
      if (n.actionTime > 0.9) { n.action = 'idle'; n.actionTime = 0; }
      if (b) n.facing = turnTo(n.facing, heading(b.pos[0] - n.pos[0], b.pos[2] - n.pos[2]), 8 * dt);
      if (!n.struck && n.actionTime > 0.3 && b && !b.destroyed) { n.struck = true; const at = b.nearestPoint(n.pos); at[1] = 1.2; n.strikes = (n.strikes || 0) + 1; emit('companionStrike', { pos: at, blast: n.strikes % COMPANION.blastEvery === 0 }); for (const [lo, hi] of COMPANION.blow) damageBoss(S, Math.round(S.dice9.range(lo, hi)), at, 'companion'); }
    } else if (s > 0.25) { n.facing = turnTo(n.facing, heading(n.vel[0], n.vel[2]), 10 * dt); n.action = 'move'; n.pace = s > 7.5 ? 'sprint' : s > 2.0 ? 'run' : 'walk'; }
    else {
      n.action = 'idle'; n.pace = 'stand';
      const look = b && b.engaged ? heading(b.pos[0] - n.pos[0], b.pos[2] - n.pos[2]) : null;
      if (look !== null) n.facing = turnTo(n.facing, look, 4 * dt);
    }
    if (b && b.engaged && !b.destroyed && G.cinematic.phase === 'none' && n.action !== 'attack') {
      // when he strikes: in the two complete fights as often as that fight's footage has his blows land (ally.js), each as
      // soon as he is at the hull; past those, and in any other fight, at his own pace
      if (n.blows && n.blow < n.blows.length) { const since = G.time - b.hostileAt; while (n.blow < n.blows.length && since >= n.blows[n.blow]) { n.blow++; n.due++; } n.attackTimer = COMPANION.every[0]; }
      else { n.attackTimer -= dt; if (n.attackTimer <= 0 && !n.due) n.due = 1; }
      const near = b.nearestPoint(n.pos);
      if (n.due > 0 && hyp(near[0] - n.pos[0], near[2] - n.pos[2]) < 2.6) { n.due--; n.action = 'attack'; n.actionTime = 0; n.struck = false; n.attackTimer = S.dice9.range(COMPANION.every[0], COMPANION.every[1]); if (S.dice9() < 0.25) n.side = -n.side; }
    }
    n.pos[0] += n.vel[0] * dt; n.pos[2] += n.vel[2] * dt;
    // not inside 2B, not inside the tank
    const dx = n.pos[0] - p.pos[0], dz = n.pos[2] - p.pos[2], l = hyp(dx, dz);
    if (l < 0.8 && l > 1e-4) { n.pos[0] = p.pos[0] + dx / l * 0.8; n.pos[2] = p.pos[2] + dz / l * 0.8; }
    if (walls) walls.push(n.pos, 0.35);
    if (b && b.present && !b.destroyed) b.pushOut(n.pos, 0.35);
  }

  // ---- the two Pods: each hovers behind its owner's back, and comes up beside the owner when the tank is faced -------
  function podBehind(owner, [back, up, side = 0]) {
    const [fx, fz] = fwd(owner.facing);
    return [owner.pos[0] - fx * back - fz * side, (owner.pos[1] || 0) + up, owner.pos[2] - fz * back + fx * side];
  }
  function podAbreast(owner, b, [side, lead], up) {
    const [fx, fz] = fwd(heading(b.pos[0] - owner.pos[0], b.pos[2] - owner.pos[2]));
    return [owner.pos[0] + fx * lead - fz * side, (owner.pos[1] || 0) + up, owner.pos[2] + fz * lead + fx * side];
  }
  function podGoal(owner, lead, side, up) {
    const c = G.camera, [fx, fz] = fwd(c.yaw), [rx, rz] = rgt(c.yaw);
    return [owner.pos[0] + fx * lead + rx * side, (owner.pos[1] || 0) + up, owner.pos[2] + fz * lead + rz * side];
  }
  function placePods(snap, dt = 0) {
    // (To fire, Pod 042 comes down beside her head on her left and stays there a moment after: the two fights at 2.8,
    // 16.0, 36.8 and 48.8 s)
    const pods = G.pods, aside = pods.pod042.aside > 0, b = G.boss, there = !!(b && b.present);
    const c = G.camera, faced = there && !b.destroyed && (G.player.squared || G.fight.hostile || b.engaged);
    // (Where the two stand ready to strike with the tank about, both Pods are out on its side of them whether or not it
    // is before the view: attack 0.3 and 6.5 s, the tank far off to their left and never in the picture)
    const out = there && !b.destroyed && !!G.fight.podsOut;
    // (unfought, the tank has to stay before the view a moment before the Pod comes forward: figure, in view from 8 s, the Pod off at 9.5 s)
    G.fight.facedFor = faced ? (G.fight.facedFor || 0) + dt : 0;
    G.fight.podAlert = faced && (G.fight.hostile || b.engaged || G.fight.facedFor >= POD.alertAfter) ? POD.alertHold : Math.max(0, (G.fight.podAlert || 0) - dt);
    const alert = there && (G.fight.podAlert > 0 || out), fought = there && (G.fight.hostile || b.engaged), place = (id, owner) => out && !fought ? podAbreast(owner, b, POD.out[id], POD.out[id][2]) : alert && (id === 'pod042' || fought) ? podAbreast(owner, b, POD.abreast[id], faced ? POD.abreast[id][2] : POD.behind[id][1]) : podBehind(owner, POD.behind[id]);
    // (while the tank is fought it keeps at her left at the height of her shoulder: boss-fight-1 14.5 to 20 s)
    const goals = { pod042: aside ? podGoal(G.player, POD.fireLead, POD.fireSide, POD.fireHeight) : fought ? podGoal(G.player, POD.fought[0], POD.fought[1], POD.fought[2]) : place('pod042', G.player), pod153: place('pod153', G.companion) };
    for (const id in pods) {
      // (each looks where its owner does, and at the tank when that is faced: figure 4 s shows their faces from before
      // the two, 12 s their backs from behind)
      const pod = pods[id], g = goals[id], owner = id === 'pod042' ? G.player : G.companion;
      if (snap) { pod.pos = g.slice(); pod.vel = [0, 0, 0]; pod.facing = owner.facing; continue; }
      // (called to fire it is simply there: pod, Shift at 0.49 s; at 0.55 s it still hangs out before her toward the tank, at 0.62 s it is at her shoulder and its first shot is away)
      if (id === 'pod042') { if (aside && !pod.called) { pod.pos = g.slice(); pod.vel = [0, 0, 0]; } pod.called = aside; }
      // Its owner standing and nothing fought, it goes round its owner to a new place and takes its time: out wide and
      // a quarter of a metre lower on the way (figure 14.5 to 20 s: Pod 042 from her right front round her right side to
      // behind her, 1.7 m out and 2.1 m up at 15.5 s). Otherwise it goes straight.
      let to = g;
      if (!fought && !pod.firing && !(id === 'pod042' && aside) && owner.action === 'idle') {
        const px = pod.pos[0] - owner.pos[0], pz = pod.pos[2] - owner.pos[2], gx = g[0] - owner.pos[0], gz = g[2] - owner.pos[2];
        const rg = hyp(gx, gz), ap = Math.atan2(px, -pz), da = wrap(Math.atan2(gx, -gz) - ap), R = POD.round;
        if (Math.abs(da) > R.within && hyp(px, pz) > 0.3) {
          const wide = alert ? 0 : Math.sin(Math.min(Math.abs(da), Math.PI / 2)), r = rg * (alert ? R.close : 1) + R.out * wide, lead = R.lead * (alert ? R.forward : 1 + R.rush * (1 - wide)), a = ap + clamp(da, -lead, lead);      // (coming forward it keeps close: 10 and 12 s; going back it is slow out to the side and quick over the last of the way: 15 to 17 s)
          to = [owner.pos[0] + Math.sin(a) * r, g[1] - R.dip * wide, owner.pos[2] - Math.cos(a) * r];
        }
      }
      for (let i = 0; i < 3; i++) {                       // a damped spring: it trails its owner and settles
        // (while it fires it keeps to her shoulder closely)
        const quick = id === 'pod042' && aside, a = (to[i] - pod.pos[i]) * (quick ? POD.fireCome[0] : 9) - pod.vel[i] * (quick ? POD.fireCome[1] : 5.4); pod.vel[i] += a * dt; pod.pos[i] += pod.vel[i] * dt;
      }
      const aim = there && (alert || pod.firing) ? heading(b.pos[0] - pod.pos[0], b.pos[2] - pod.pos[2]) : owner.facing;
      pod.facing = turnTo(pod.facing, aim, 6 * dt);
    }
    // the two keep clear of each other: the one passing shoulders the other aside (figure 15.0 s: Pod 153 a third of a
    // metre out of its place as Pod 042 goes by)
    if (!snap) {
      const a = pods.pod042, c = pods.pod153, dx = c.pos[0] - a.pos[0], dy = c.pos[1] - a.pos[1], dz = c.pos[2] - a.pos[2], d = Math.hypot(dx, dy, dz);
      if (d < POD.clear && d > 0.01) { const k = (POD.clear - d) * POD.shove * dt / d; c.vel[0] += dx * k; c.vel[1] += dy * k; c.vel[2] += dz * k; a.vel[0] -= dx * k * 0.25; a.vel[1] -= dy * k * 0.25; a.vel[2] -= dz * k * 0.25; }
    }
  }

  function stepPods(dt) {
    placePods(false, dt);
    const pod = G.pods.pod042, b = G.boss, p = G.player, I = G.input;
    const can = !p.dead && (G.cinematic.phase === 'none' || (G.cinematic.phase === 'aftermath' && G.cinematic.control));
    const target = b && b.present && !b.destroyed ? b.aimPoint() : null;
    pod.firing = can && I.fire; pod.firedFor = pod.firing ? (pod.firedFor || 0) + dt : 0;
    pod.aside = pod.firing ? 0.7 : Math.max(0, (pod.aside || 0) - dt);
    G.hud.aim = pod.firing && target ? target.slice() : null;
    if (pod.firing) {
      pod.fireTimer -= dt;
      while (pod.fireTimer <= 0) {
        pod.fireTimer += 1 / POD.fireRate; pod.shots++;
        const from = [pod.pos[0], pod.pos[1] - 0.25, pod.pos[2]];
        let dir;
        if (target) { const d = [target[0] - from[0], target[1] - from[1], target[2] - from[2]], l = hyp(d[0], d[1], d[2]) || 1; dir = [d[0] / l, d[1] / l, d[2] / l]; }
        else { const [fx, fz] = fwd(G.camera.yaw); dir = [fx, 0, fz]; }
        const jitter = 0.012; dir = [dir[0] + S.diceFx.range(-jitter, jitter), dir[1] + S.diceFx.range(-jitter, jitter), dir[2] + S.diceFx.range(-jitter, jitter)];
        G.projectiles.push({ id: G.nextId++, kind: 'podShot', pos: from, vel: [dir[0] * POD.shotSpeed, dir[1] * POD.shotSpeed, dir[2] * POD.shotSpeed], r: 0.12, life: 1.6, age: 0 });
        emit('podShot', { pos: [from[0] + dir[0] * 0.3, from[1] + 0.4, from[2] + dir[2] * 0.3] });      // (the burst stands at the face it fires from, not under it: pod 0.70 and 0.90 s)
      }
    } else pod.fireTimer = Math.min(pod.fireTimer, 0);
    if (pod.cooldown > 0) pod.cooldown = Math.max(0, pod.cooldown - POD.cooldownRate * dt);
    if (pod.charging > 0) {
      pod.charging -= dt;
      if (pod.charging <= 0) {
        pod.charging = 0; pod.beam = POD.beamLasts;
        const from = [pod.pos[0], pod.pos[1] - 0.2, pod.pos[2]];
        let to;
        if (target) to = b.meet ? b.meet(from, target) : target.slice(); else { const [fx, fz] = fwd(G.camera.yaw); to = [from[0] + fx * 60, from[1], from[2] + fz * 60]; }
        pod.beamFrom = from; pod.beamTo = to; emit('laserFire', { from, to });
        if (target) damageBoss(S, POD.laserDamage + Math.round(S.dice.range(0, 16)), to, 'laser');
      }
    }
    if (pod.skillT != null) { pod.skillT += dt; if (pod.skillT > POD.skillEnds) pod.skillT = null; }
    if (pod.beam > 0) { pod.beam = Math.max(0, pod.beam - dt); if (pod.beamFrom) pod.beamFrom = [pod.pos[0], pod.pos[1] - 0.2, pod.pos[2]]; }
    G.hud.skl = pod.cooldown > 0 ? Math.ceil(pod.cooldown) : null;
  }

  // ---- what flies ---------------------------------------------------------------------------------------------------
  function stepProjectiles(dt) {
    const b = G.boss, p = G.player, list = G.projectiles;
    for (const q of list) {
      q.age += dt; q.life -= dt;
      if (q.kind === 'podShot') {
        q.pos[0] += q.vel[0] * dt; q.pos[1] += q.vel[1] * dt; q.pos[2] += q.vel[2] * dt;
        if (b && b.present && !b.destroyed && b.hitTest(q.pos, q.r)) { q.life = 0; damageBoss(S, POD.shotDamage, q.pos.slice(), 'shot'); continue; }
        for (const o of list) if (o.kind === 'orb' && o.life > 0 && hyp(o.pos[0] - q.pos[0], o.pos[1] - q.pos[1], o.pos[2] - q.pos[2]) < o.r + q.r) { o.life = 0; q.life = 0; emit('orbPop', { pos: o.pos.slice(), r: o.r, kind: 'orb' }); break; }
        if (q.pos[1] < 0) q.life = 0;
      } else if (q.step) q.step(S, q, dt);
    }
    for (let i = list.length - 1; i >= 0; i--) if (list[i].life <= 0) list.splice(i, 1);
  }

  S.hurtPlayer = (amount, from) => {
    const p = G.player; if (p.dead || p.invulnerable > 0 || G.cinematic.phase !== 'none') return false;
    p.hp = Math.max(0, p.hp - amount); p.hpLagDelay = 0.6; p.invulnerable = 0.5; G.glitch = Math.max(G.glitch, 0.45); G.hud.combatAt = G.time;
    G.camera.shake = Math.max(G.camera.shake, 0.5);
    p.attack = null; p.queued = null; p.action = 'hurt'; p.actionTime = 0; p.sprinting = false;
    if (from) { const dx = p.pos[0] - from[0], dz = p.pos[2] - from[2], l = hyp(dx, dz) || 1; p.vel[0] = dx / l * 5; p.vel[2] = dz / l * 5; }
    emit('playerHit', { amount });
    if (p.hp <= 0) { p.dead = true; G.gameOver = true; emit('gameOver', {}); }
    return true;
  };
  S.number = (text, pos, kind) => G.hud.numbers.push({ text, pos: pos.slice(), kind, age: 0, life: kind === 'heal' ? 0.6 : 0.8, seed: S.diceFx() });

  // ---- the encounter: approach, first hit, fight, destruction, aftermath ----------------------------------------------
  function say(id, hold, more = {}) { G.dialogue.queue.push({ id, text: TEXT[id], hold, voice: true, ...more }); }
  function stepDialogue(dt) {
    const d = G.dialogue;
    if (d.line) { d.elapsed += dt; if (d.elapsed >= d.hold) { d.line = null; d.id = null; d.gap = d.nextGap || 0.6; } }
    else if (d.coming) {
      // the line has begun to be spoken: its words show a moment later (`lead`), or at once
      d.coming.lead -= dt;
      if (d.coming.lead <= 0) { const n = d.coming; d.coming = null; d.line = n.text; d.id = n.id; d.hold = n.hold; d.elapsed = 0; d.nextGap = n.gapAfter ?? 1.4; emit('subtitle', { id: n.id, text: n.text, voice: n.voice }); if (n.notice) d.noticeIn = n.notice; }
    } else if (d.queue.length) {
      d.gap = (d.gap || 0) - dt;
      if (d.gap <= 0) { const n = d.queue.shift(); d.coming = { ...n, lead: n.lead || 0 }; emit('voice', { id: n.id }); }
    }
    if (d.noticeIn > 0) { d.noticeIn -= dt; if (d.noticeIn <= 0) { d.notice = TEXT.notice; d.noticeElapsed = 0; emit('notice', { text: TEXT.notice }); } }
    if (d.notice) { d.noticeElapsed += dt; if (d.noticeElapsed > 2.7 && d.id !== 'close2') d.notice = null; }
  }
  S.say = say;

  function stepEncounter(dt) {
    const f = G.fight, b = G.boss, p = G.player, h = G.hud;
    // the minimap comes up a third of a second into a run, a strike or the Pod's program, and goes ten seconds after the last of them
    const sp = hyp(p.vel[0], p.vel[2]);
    const active = (p.action === 'move' && p.pace !== 'walk' && sp > 2.5) || p.action === 'evade' || !!p.attack || p.airborne || G.pods.pod042.charging > 0 || G.pods.pod042.beam > 0;
    if (active) { if (h.activeSince === null) h.activeSince = G.time; h.activeAt = G.time; } else if (G.time - h.activeAt > 0.5) h.activeSince = null;
    if (active && G.time - h.activeSince >= 0.3) h.mapUp = true;
    if (G.time - h.activeAt > 10.3) h.mapUp = false;
    h.minimapOn = h.mapUp;
    // 2B's health bar: while she fights (a strike, a hit given or taken) and for some seconds after, and whenever the tank is near
    if (p.attack) h.combatAt = G.time;
    const away = b && b.present && !b.destroyed ? hyp(p.pos[0] - b.pos[0], p.pos[2] - b.pos[2]) : Infinity, near = away < BOSS.alert;
    if (away < BOSS.remark && !f.approached) {
      f.approached = true; f.approachAt = G.time;
      // the two remarks 9S makes, the first time the two of them come up to it unprovoked (boss: he begins the first at
      // 5.63 s and its words show from 6.10 s to 8.55 s; the second's from 9.70 s to 13.30 s)
      if (cp.remarks && !f.hostile) { say('open1', 2.45, { lead: 0.47, gapAfter: 1.15 }); say('open2', 3.6); }
    }
    h.hpOn = !h.hidden && (near || G.time - h.combatAt < 4.8);
    if (f.hostile && !f.begun) { f.begun = true; f.beganAt = G.time; }
    // banner: grows, holds about a second, collapses to a line that becomes the bar of the label over the tank
    const bn = h.banner;
    if (bn.phase !== 'none') {
      bn.time += dt;
      if (bn.phase === 'open' && bn.time >= 0.2) { bn.phase = 'hold'; bn.time = 0; }
      else if (bn.phase === 'hold' && bn.time >= 0.72) { bn.phase = 'close'; bn.time = 0; }
      else if (bn.phase === 'close' && bn.time >= 0.75) { bn.phase = 'none'; bn.time = 0; }
      if (bn.phase === 'close' && bn.time >= 0.14) { h.bossLabel = 1; f.marked = true; }
    }
    h.minimap += ((h.minimapOn && !h.hidden ? 1 : 0) - h.minimap) * ease(h.minimapOn ? 14 : 9, dt);
    h.hpBar += ((h.hpOn ? 1 : 0) - h.hpBar) * ease(14, dt);
    for (const n of h.numbers) n.age += dt;
    for (let i = h.numbers.length - 1; i >= 0; i--) if (h.numbers[i].age >= h.numbers[i].life) h.numbers.splice(i, 1);
    if (G.glitch > 0) G.glitch = Math.max(0, G.glitch - dt);
  }

  S.turnHostile = (by) => {
    const f = G.fight; if (f.hostile || f.ended || !G.boss) return;
    f.hostile = true; f.openedBy = by; f.beganAt = G.time; f.begun = true; G.hud.combatAt = G.time;
    if (!f.marked) { G.hud.banner = { phase: 'open', time: 0 }; emit('banner', { text: BOSS.name }); }
    G.boss.becomeHostile(S);
    G.player.stance = true; G.companion.stance = true;
  };

  // one step of the game; `upTo` is the step's moment on the page's clock (ms): it takes the inputs up to then
  function step(input, upTo) {
    const dt = STEP;
    G.frame++; G.time += dt;
    takeInputs(input, upTo);
    if (G.mode === 'path') {
      if (G.input.move[0] || G.input.move[1] || G.input.presses.some(c => c === 'Space' || c === 'Mouse0' || c === 'Mouse2')) {
        // a person takes over: from here the keys move 2B
        G.mode = 'play'; controller.path = null; G.camera.yawGoal = G.camera.yaw; G.camera.pitchGoal = G.camera.pitch; G.camera.distBase = G.camera.dist;
      } else stepPath(dt);
    }
    const T = S.test;                // (set by tools/simrun.mjs alone: the camera or 2B held to where a recording had them)
    if (T && T.cam) { const o = T.cam(G.time); if (o) { G.camera.yaw = G.camera.yawGoal = o[0]; if (o[1] !== null) G.camera.pitch = G.camera.pitchGoal = o[1]; } }
    if (G.mode === 'play') {
      stepPlayer(dt);
      if (T && T.player) { const o = T.player(G.time); if (o) { const p = G.player; p.vel[0] = (o[0] - p.pos[0]) / dt; p.vel[2] = (o[1] - p.pos[2]) / dt; p.pos[0] = o[0]; p.pos[2] = o[1]; } }
      stepCamera(dt);
      if (T && T.cam) { const o = T.cam(G.time); if (o) { G.camera.yaw = G.camera.yawGoal = o[0]; if (o[1] !== null) G.camera.pitch = G.camera.pitchGoal = o[1]; } }
      stepSquare(dt);
    }
    stepCompanion(dt);
    if (G.boss) stepBoss(S, dt);
    stepPods(dt);
    stepProjectiles(dt);
    stepEncounter(dt);
    stepDialogue(dt);
    if (S.stepCinematic) S.stepCinematic(dt);
    cameraPose();
  }

  S.stepCameraFree = stepCamera;
  reset({ live, seed });
  return { G, S, events, step, reset };
}
