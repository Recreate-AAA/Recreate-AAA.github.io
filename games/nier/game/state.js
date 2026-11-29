// A plain copy of everything the game keeps, for whoever wants to read it (window.__gameState). The game never
// reads it back. GAME_STATE.md describes every field.
import { r3 } from './util.js';

const v = a => a.map(r3);
const deg = a => r3(a * 180 / Math.PI);

export function exportState(G, hudState, audioCues) {
  const p = G.player, n = G.companion, b = G.boss, c = G.camera, pod = G.pods.pod042, pod2 = G.pods.pod153;
  return {
    frame: G.frame, time: r3(G.time), checkpoint: G.checkpoint, recording: G.recording, mode: G.mode,
    identities: { ...G.identities },
    fight: { begun: G.fight.begun, ended: G.fight.ended, hostile: G.fight.hostile, marked: G.fight.marked, beganAt: G.fight.beganAt === null ? null : r3(G.fight.beganAt), endedAt: G.fight.endedAt === null ? null : r3(G.fight.endedAt), openedBy: G.fight.openedBy, approached: G.fight.approached, podsOut: !!G.fight.podsOut, podAlert: r3(G.fight.podAlert || 0) },
    gameOver: G.gameOver,
    input: { move: G.input.move.slice(), walk: G.input.walk, fire: G.input.fire, jumpHeld: G.input.jumpHeld },
    player: {
      name: '2B', position: v(p.pos), velocity: v(p.vel), speed: r3(Math.hypot(p.vel[0], p.vel[2])), facingDeg: deg(p.facing), action: p.action, actionTime: r3(p.actionTime), pace: p.pace,
      health: Math.round(p.hp), healthMax: p.hpMax, healthShownLost: Math.round(p.hpLag), level: p.level,
      evading: p.action === 'evade', sprinting: p.sprinting, airborne: p.airborne, gliding: p.gliding, invulnerable: p.invulnerable > 0, perfectEvadeWindow: p.perfectEvade > 0,
      combo: p.combo, attack: p.attack ? { name: p.attack.name, time: r3(p.attack.t), canCancel: p.attack.canCancel } : null, queued: p.queued ? p.queued.kind : null, dead: p.dead, stopDue: !!p.stopDue, combatStance: p.stance, squaredUp: !!p.squared,
    },
    companion: { name: '9S', position: v(n.pos), velocity: v(n.vel), facingDeg: deg(n.facing), action: n.action, actionTime: r3(n.actionTime), pace: n.pace, invulnerable: true },
    pods: {
      pod042: { owner: '2B', position: v(pod.pos), facingDeg: deg(pod.facing), firing: pod.firing, firedFor: r3(pod.firedFor || 0), shotsFired: pod.shots, skill: 'R010: Laser', skillCharging: pod.charging > 0, skillTime: pod.skillT == null ? null : r3(pod.skillT), skillChargeLeft: r3(pod.charging), beamActive: pod.beam > 0, cooldown: r3(pod.cooldown), cooldownShown: pod.cooldown > 0 ? Math.ceil(pod.cooldown) : 0, skillReady: pod.cooldown <= 0 && pod.charging <= 0 },
      pod153: { owner: '9S', position: v(pod2.pos), facingDeg: deg(pod2.facing), firing: false },
    },
    boss: b ? { name: b.name, present: b.present, destroyed: b.destroyed, hostile: b.hostile, position: v(b.pos), velocity: v(b.vel), facingDeg: deg(b.facing), turretDeg: deg(b.turret), action: b.action, actionTime: r3(b.actionTime), gunFiring: !!(b.gun && b.gun.aim <= 0), gunAiming: !!(b.gun && b.gun.aim > 0), move: b.moveNow || null, limbs: b.limbs.map(L => L.stage || 'rest'), secondaryTurrets: b.guns.map(g => ({ headingDeg: deg(g.yaw), pitchDeg: deg(g.pitch), firing: g.kick > 0 })), health: Math.round(b.hp), healthMax: b.hpMax, level: b.level, smoking: b.smoke > 0 } : { present: false },
    projectiles: G.projectiles.map(q => ({ id: q.id, kind: q.kind, position: v(q.pos), velocity: v(q.vel), radius: q.r })),
    camera: { position: v(c.pos), yawDeg: deg(c.yaw), pitchDeg: deg(c.pitch), distance: r3(c.dist), pivot: v(c.pivot), cinematic: false },
    dialogue: { line: G.dialogue.line, id: G.dialogue.id, elapsed: r3(G.dialogue.elapsed), queued: G.dialogue.queue.length, notice: G.dialogue.notice },
    cinematic: { phase: G.cinematic.phase, time: r3(G.cinematic.time), control: G.cinematic.phase === 'none' || !!G.cinematic.control, bands: G.hud.bands > 0.5 },
    core: G.core ? { position: v(G.core.pos), reached: !!G.core.reached } : null,
    effects: { hitGlitch: r3(G.glitch), fade: r3(G.fade), cameraShake: r3(c.shake) },
    audio: { cues: audioCues ? audioCues.slice() : [] },
    hud: JSON.parse(JSON.stringify(hudState || {})),
  };
}
