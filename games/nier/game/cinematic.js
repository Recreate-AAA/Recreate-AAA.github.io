// The tank's end: from its health reaching zero through the explosion to the fragment it leaves and the remarks
// over it. One shot from behind 2B, timed from the two complete fights in seconds from the last blow: the HUD goes at
// once and the view draws back, low and level, a little to one side of the line to the tank, which smokes with its
// lights on; at 2.35 it blows (the picture torn, shaken and lit orange, the hull rolling over) and the fire fills the
// view by 3.3, when the tank is gone; it clears by 4.05 on the two of them and the fragment, the view low behind her;
// the keys answer again from 4.7 and the roar has died by 5.45. As she walks to the fragment the view tips down over
// her (boss-fight-2 85.6-89.4 s: from 11 degrees down to 25) and levels again a moment after she has stopped
// (91.2-92.4 s). Standing still, the two put their swords up. The dark bands stay.
import { clamp, ease, heading, hyp, DEG, wrap } from './util.js';
import { CAM } from './config.js';

export function installCinematic(S) {
  const G = S.G;
  const T = { blast: 2.35, gone: 3.3, clear: 4.05, low: 4.3, control: 4.7, calm: 5.45, atEase: 6.2 };
  const SHOT = { arm: 9.5, lift: 0.5, off: 10 * DEG, armBlast: 7.0, armAfter: 5.3, armPlay: 4.3 };
  const PITCH = { low: 1.5 * DEG, play: -11 * DEG, over: -26 * DEG, level: -7 * DEG };

  S.startDestruction = () => {
    const b = G.boss, p = G.player, c = G.camera;
    G.cinematic = { phase: 'smoking', time: 0 }; c.lift = c.lift || 0;
    G.hud.hidden = true; G.dialogue.queue.length = 0;
    // from the tank to 2B: the line the shot is taken along
    let ux = p.pos[0] - b.pos[0], uz = p.pos[2] - b.pos[2]; const l = hyp(ux, uz) || 1; ux /= l; uz /= l;
    G.cinematic.u = [ux, uz]; G.cinematic.place = [b.pos[0], b.pos[2]];
    p.attack = null; p.queued = null; p.sprinting = false; p.vel[0] = p.vel[2] = 0; if (!p.airborne) p.action = 'idle';
    // what it had in the air goes out over the next second and a half
    G.projectiles.forEach((q, i) => { q.life = Math.min(q.life, 0.4 + (i % 7) * 0.18); });
    G.pods.pod042.firing = false; b.gun = null; b.wash = null; G.flash = null;
  };

  S.stepCinematic = dt => {
    const ci = G.cinematic, b = G.boss, p = G.player, c = G.camera, h = G.hud;
    // the dark bands come with the sequence and stay for the remarks
    const bandsOn = ci.phase !== 'none';
    h.bands += ((bandsOn ? 1 : 0) - h.bands) * ease(8, dt);
    if (ci.phase === 'none') return;
    ci.time += dt; const t = ci.time, [ux, uz] = ci.u;
    if (ci.phase === 'smoking') {
      // the view comes round behind her and draws back, low and level
      const k = ease(4.5, dt);
      c.yawGoal += wrap(heading(-ux, -uz) + SHOT.off - c.yawGoal) * k; c.pitchGoal += (0 - c.pitchGoal) * k;
      c.distBase += (SHOT.arm - c.distBase) * k; c.lift += (SHOT.lift - c.lift) * k;
      p.facing += wrap(heading(-ux, -uz) - p.facing) * ease(4, dt);
      if (t >= T.blast) { ci.phase = 'blast'; G.glitch = 0.3; c.shake = 1; b.glow = 1; S.emit('explosionStart', { at: [b.pos[0], 2.5, b.pos[2]] }); S.emit('explosion', { at: [b.pos[0], 1.5, b.pos[2]] }); }
    } else if (ci.phase === 'blast') {
      // everything is lit by it, the hull goes over on its side, and the view is thrown in toward her
      G.flash = [1, 0.4, 0.16, 0.2]; b.blown = clamp((t - T.blast) / 0.9, 0, 1); c.shake = Math.max(c.shake, 0.6);
      c.distBase += (SHOT.armBlast - c.distBase) * ease(9, dt);
      if (!ci.second && t >= T.blast + 0.45) { ci.second = true; S.emit('explosion', { at: [b.pos[0], 2.5, b.pos[2]] }); }
      if (t >= T.gone) {
        // the tank is gone inside the fire; the fragment hangs over the ground ahead of her, toward where it stood
        ci.phase = 'aftermath'; b.destroyed = true; b.present = false; S.emit('explosion', { at: [b.pos[0] + ux * 3, 2.5, b.pos[2] + uz * 3] }); S.emit('bossDestroyed', {});
        const far = Math.min(4.6, hyp(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]));
        G.core = { pos: [p.pos[0] - ux * far + uz * 0.4, 0, p.pos[2] - uz * far - ux * 0.4], reached: false, near: 0, far };
        c.wx = c.wy = 0; c.swing = 0; p.facing = heading(-ux, -uz); p.action = 'idle';
      }
    } else if (ci.phase === 'aftermath') {
      // the fire thins to a dim picture, and that clears
      const k = clamp((t - T.gone) / (T.clear - T.gone), 0, 1);
      G.flash = k < 1 ? [0.8 - 0.25 * k, 0.2 - 0.1 * k, 0.07, 0.9 * (1 - k * k)] : null;
      G.fade = t < T.clear ? 0.45 * k : Math.max(0, G.fade - dt * 1.6);
      ci.control = t >= T.control;
      const core = G.core, d = core ? hyp(p.pos[0] - core.pos[0], p.pos[2] - core.pos[2]) : 0;
      if (!ci.control) {
        // behind her along the line, low, then up to where it is carried in play
        const e = ease(3.5, dt), low = t < T.low;
        c.yawGoal += wrap(heading(-ux, -uz) - c.yawGoal) * ease(1.5, dt); c.lift += (0 - c.lift) * e;
        c.distBase += ((low ? SHOT.armAfter : SHOT.armPlay) - c.distBase) * e; c.pitchGoal += ((low ? PITCH.low : PITCH.play) - c.pitchGoal) * (low ? e : ease(4.5, dt));
      } else if (core && !core.reached) {
        // it tips down over her as she walks up to the fragment
        c.lift = 0; c.distBase += (SHOT.armPlay - c.distBase) * ease(3.5, dt);
        if (hyp(p.vel[0], p.vel[2]) > 0.3) c.pitchGoal += (PITCH.play + (PITCH.over - PITCH.play) * clamp((core.far - d) / Math.max(0.5, core.far - 1.65), 0, 1) - c.pitchGoal) * ease(3, dt);
      } else if (core) {
        // and levels a moment after she has stopped by it
        ci.since = (ci.since || 0) + dt; c.distBase += (CAM.dist - c.distBase) * ease(1.5, dt);
        if (ci.since > 1.2 && ci.since < 4.2) c.pitchGoal += (PITCH.level - c.pitchGoal) * ease(2.5, dt);
      }
      if (!ci.calm && t >= T.calm) { ci.calm = true; S.emit('aftermathStart', {}); }
      if (t >= T.atEase && p.stance && p.action === 'idle') { p.stance = false; G.companion.stance = false; }
      if (core && !core.reached) {
        // she has reached it when she stands by it for a moment, or steps right up to it; it stays where it hangs
        if (d < 2.0) core.near += dt; else core.near = 0;
        if (core.near > 0.9 || d < 1.65) {
          core.reached = true;
          S.say('close1', 2.0, { gapAfter: 1.1 }); S.say('close2', 3.75, { gapAfter: 0.8, notice: 0.85 }); S.say('close3', 3.4);
          S.emit('coreReached', {});
        }
      }
    }
  };
}
