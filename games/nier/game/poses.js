// What 2B and 9S look like doing each thing: poses in the figure's own terms ([right, up, forward] directions,
// [pitch, yaw, roll] degrees; see rig.js), keyed over each action's time. The sword rides along with every pose:
//   sword: { on: 'back' | 'hand' | 'air', dir: [r,u,f] of the blade, at: [r,u,f] offset for 'air', spin: turns }
import { keyed, mixPose, mirrorPose, loop, flow, curve } from './rig.js';

const down = [0, -1, 0];
// ---- standing ---------------------------------------------------------------------------------------------------------
// Ready for a fight: the one stance she holds through the whole figure recording, the camera going round her. Set on
// the pose page (tools/posepage.html) against joints sighted in twelve of its moments and found where the sightings meet
// (her own right, up, forward from where she stands, m): feet a metre apart side to side, ankles at 0.50 and -0.52;
// the right knee out over its foot and forward (0.46, 0.54, 0.12), bent to 130 degrees with the shin near upright; the
// left leg one long line to its foot, the knee just unlocked and turned to where she looks; the hips a little to the
// right of the middle and upright over the feet, the back hollow and the chest lifted (waist 0.01, 0.95, 0.01; neck
// 0.00, 1.24); the head turned 42 degrees to her left and tipped down at the ground beyond her left foot; the right hand
// out from the hip, palm down and fingers spread (wrist 0.41, 0.86, 0.03), the left by the thigh (-0.29, 0.77, -0.05),
// the right elbow drawn back behind the line of the body, the left upper arm down along it (20 degrees off) with the forearm hanging. Her blade stands at her back.
// Her chest is turned a few degrees further to her right than her feet (feet line 27 degrees, shoulder line 28, and the
// line from the window in her back to the one in her chest 32, each from four to ten moments).
// turn: she stands side-on to the way she faces for play. In the figure recording her shoulders and her feet face 28
// degrees while her Pod hovers straight behind a heading of -2 to -4, and in the first frames of attack, pod and the
// second fight she shows the camera behind her her right side. (How far side-on is to be read again from the stops in
// the movement recording.)
export const STANCE = {
  turn: 32, hips: [8, 2, 8], spine: [[-2, 3, -12], [-3, 4, -2]], chest: [-6, 5, 2], neck: [4, -18, 0], head: [16, -42, 0], plant: true, hipsAt: [0.022, -0.02, 0.013],
  clavR: [4, 0], clavL: [4, 0],
  footR: { at: [0.497, 0.013], turn: 45, knee: [0.7, 0, 0.7] }, footL: { at: [-0.523, 0.023], turn: -40, knee: [-0.5, 0, 0.87] },
  armR: [[0.27, -0.94, -0.20], [0.40, -0.71, 0.58], 0, 0], armL: [[-0.2, -0.95, -0.2], [-0.40, -0.89, 0.20], 0, 0],
  reachR: { at: [0.377, 0.86, 0.043], pole: [0.3, 0, -0.95] }, reachL: { at: [-0.31, 0.76, -0.037], pole: [0.75, 0, -0.65] },
  handR: [[0.4, -0.35, 0.85], 0, 0.7, 0.1], handL: [[-0.25, -0.9, 0.35], 0, 0.7, 0.1],
  sword: { on: 'back' },
};
// 9S beside her (figure, eleven moments sighted the same way): feet three quarters of a metre apart with the toes out,
// both knees bent out over them and never locked, the right more (136 and 158 degrees); his weight on the right leg and
// a little back, the hips 0.06 right of the middle; upright, the chest a very little hollowed and the shoulders round;
// the shoulders low and sloping; each arm one easy line from shoulder to hand, 25 degrees off the body on his right and
// less on his left, the elbows only just bent and pointing back, the gloved fingers loosely curled and pointing at the
// ground, never a fist (wrists 0.40, 0.79, -0.03 and -0.22, 0.78, -0.11); the head turned 50 degrees to his left and
// bowed, the top of his hair toward whoever stands before his left (5.0 s), in profile from behind at 13.5 and 15 s.
export const STANCE_9S = {
  turn: 6, hips: [-3, 0, 0], spine: [[-2, 0, 3], [2, 0, 4]], chest: [8, 0, 4], neck: [8, -24, 2], head: [18, -50, 0], plant: true, hipsAt: [0.055, -0.01, -0.07],
  clavR: [-12, 8], clavL: [-12, 8],
  footR: { at: [0.38, -0.01], turn: 35, knee: [0.5, 0, 0.87] }, footL: { at: [-0.38, 0.01], turn: -35, knee: [-0.5, 0, 0.87] },
  armR: [[0.3, -0.94, 0.1], [0.3, -0.94, 0.15], 0, 0], armL: [[-0.3, -0.94, 0.1], [-0.3, -0.94, 0.15], 0, 0],
  reachR: { at: [0.40, 0.79, -0.03], pole: [0.15, 0, -1] }, reachL: { at: [-0.22, 0.78, -0.11], pole: [-0.15, 0, -1] },
  handR: [null, 0, 0.25, 0.3], handL: [null, 0, 0.25, 0.3],
  sword: { on: 'back' },
};
// a stance at the end of a move that has turned her right round: the same, every part of the body so many degrees on
const turnedBy = (p, deg) => ({ ...p, hips: [p.hips[0], p.hips[1] + deg, p.hips[2]], spine: p.spine.map(q => [q[0], q[1] + deg, q[2]]), chest: [p.chest[0], p.chest[1] + deg, p.chest[2]], neck: [p.neck[0], p.neck[1] + deg, p.neck[2]], head: [p.head[0], p.head[1] + deg, p.head[2]] });
const HAND = dir => ({ on: 'hand', dir });

// ---- moving -----------------------------------------------------------------------------------------------------------
export const EVADE = {             // the dash: low and stretched along its line
  hips: [38, 0, 0], chest: [52, 0, 0], head: [20, 0, 0], plant: true, lift: 0.0,
  armR: [[0.35, -0.35, -0.87], [0.25, -0.2, -0.95]], armL: [[-0.35, -0.35, -0.87], [-0.25, -0.2, -0.95]],
  legR: [[0.08, -0.65, 0.76], [0.02, -0.80, -0.60]], legL: [[-0.08, -0.80, -0.60], [-0.02, -0.45, -0.89]],
  sword: { on: 'back' },
};
// ---- running ----------------------------------------------------------------------------------------------------------
// A run is one cycle, read by its phase: 0 as the left foot lands, 0.5 as the right does, and the phase goes on by the
// ground covered over the cycle's length (view.js), so a foot on the ground stays where it landed. Each foot is given
// by its ball: on the ground from `land` ahead of the hips straight back for `stance` of the cycle, then through the
// air by `swing` ([phase, [forward, height, heel over ball in degrees]], m); the leg is solved to it. The arms swing as
// one piece from the shoulder, each with the other side's leg; hips and chest turn a little against each other.
// 2B (movement 15.0 to 16.3 s, D held, seen from her right; footfalls 15.18, 15.44, 15.71, 15.97, 16.24: 0.267 s a
// step, 0.533 s a cycle): the foot comes down on its ball a foot's length ahead of the hips with the leg near straight,
// is off the ground again well before the body has passed over it, trails far behind with the shin level and the heel
// at the height of the seat (15.48 s), and is brought through under the knee. More than half of every step is in the
// air. Torso 16 degrees forward and still, head level. The hand comes forward to a forearm's length ahead of the waist
// with the forearm level (15.35 s the left, 15.62 s the right) and goes back until the elbow is behind the back and
// the forearm hangs (15.35 to 15.45 s the right), the elbow hardly opening.
const BALL = 0.10, TAU = Math.PI * 2;      // the ball of a foot ahead of its ankle as she stands, m
export const RUN = {
  stride: 3.52, stance: 0.21, land: 0.38, line: 0.035, toeOut: 4, kneeIn: 0.04,
  swing: [[0.26, [-0.56, 0.14, 85]], [0.32, [-0.76, 0.34, 105]], [0.41, [-0.82, 0.45, 115]], [0.51, [-0.72, 0.56, 125]], [0.6, [-0.655, 0.73, 135]], [0.69, [-0.4, 0.59, 120]], [0.79, [-0.26, 0.2, 70]], [0.88, [0.28, 0.1, 30]], [0.94, [0.56, 0.07, 12]]],
  heel: [12, 20, 60],                       // the heel over the ball as the foot lands, at mid-stance and as it leaves
  lean: [14, 23, 3], twist: [5, 6], drop: -0.025, bob: 0.02, low: 0.1, forward: 0,
  // (the elbows a hand's width off the ribs and the hand a hand's width outside the hip's line at the back of its swing: movement 31.95 to 32.45 s from the front; the hand edge-up, the thumb on top and the palm toward her: 15.27 to 15.67 s from the side)
  // (palm: the forearm and the hand turned about their own length until the palm faces her own body, the back of the hand outward
  // and the thumb's edge on top where the forearm reaches forward, as a jogger's; 0.6: how much of that turn the forearm takes)
  arm: { lead: 0.34, mid: -20, swing: 37, elbow: 67.5, opens: 12.5, out: 0.26, fore: 0.1, flare: 0, back: 0.2, palm: 0.6 },
  // (a hand at ease: the four fingers together and lightly bent, the thumb along the forefinger. The model's own fingers stand
  // apart at rest, so "together" is a spread below nought here)
  hand: [null, 0, -0.7, 0.4],
  sword: { on: 'back', at: [-0.05, 1.32, -0.47], dir: [-0.1, -0.83, -0.55] },
};
// The turn about its own length (degrees) that brings a hand's palm to face the figure's own body, for a forearm along
// `f` ([right, up, forward]) on side s (1 right, -1 left). rig.js lays a hand along a line by the shortest turn from its rest
// (out to the side, palm down) and twists it about its length before that: this is the twist that ends palm-inward.
function palmIn(f, s) {
  const n = Math.hypot(f[0], f[1], f[2]) || 1, v = [f[0] / n, f[1] / n, -f[2] / n];
  let t = [-s - v[0] * -s * v[0], -v[1] * -s * v[0], -v[2] * -s * v[0]]; const tn = Math.hypot(t[0], t[1], t[2]);
  if (tn < 0.05) return 0;
  t = t.map(q => q / tn);
  // the shortest turn that takes v back to rest (s, 0, 0), laid on t
  const k = [0, v[2] * s, -v[1] * s], sn = Math.hypot(k[1], k[2]), c = v[0] * s;
  let p = t;
  if (sn > 1e-6) { const u = [0, k[1] / sn, k[2] / sn], d = u[1] * t[1] + u[2] * t[2], x = [u[1] * t[2] - u[2] * t[1], u[2] * t[0], -u[1] * t[0]]; p = [t[0] * c + x[0] * sn, t[1] * c + x[1] * sn + u[1] * d * (1 - c), t[2] * c + x[2] * sn + u[2] * d * (1 - c)]; }
  // from palm down (0, -1, 0) round the rest line to p
  return Math.atan2(-p[2] * s, -p[1]) * 180 / Math.PI;
}
export function cyclePose(R, phase) {
  const S = R.stance, path = [[0, [R.land, 0, R.heel[0]]], [S / 2, [R.land - R.stride * S / 2, 0, R.heel[1]]], [S, [R.land - R.stride * S, 0, R.heel[2]]], ...R.swing];
  const foot = (ph, s) => {
    ph -= Math.floor(ph);
    const [f, h, pitch] = loop(path, ph), on = ph < S, off = on ? 0 : Math.min(1, Math.min(ph - S, 1 - ph) / 0.05);      // (the toes lie on the ground while the heel rises, and in line with the foot in the air)
    return { at: [s * R.line, (on ? R.land - R.stride * ph : f) - BALL], lift: on ? 0 : Math.max(0, h), pitch, toe: pitch * off, turn: s * R.toeOut, knee: [-s * R.kneeIn, 0, 1] };
  };
  const A = R.arm, arm = (ph, s) => {
    const c = Math.cos(TAU * ph), a = (A.mid + A.swing * c) * Math.PI / 180, b = a + (A.elbow + A.opens * c) * Math.PI / 180;
    const fl = A.flare * (c + 1) / 2 + (A.back || 0) * (1 - c) / 2;      // (a looser arm goes out to the side as it comes forward; hers a little as it goes back)
    const fore = [s * (A.fore + fl), -Math.cos(b), Math.sin(b)], turn = A.palm ? palmIn(fore, s) : s * (A.turn || 0);
    return [[s * (A.out + fl * 0.6), -Math.cos(a), Math.sin(a)], fore, 0, A.palm ? turn * A.palm : turn, turn];      // (turn: the forearm turned about its own length; the fifth is the hand's own)
  };
  const turnC = Math.cos(TAU * (phase - A.lead)), armL = arm(phase - A.lead, -1), armR = arm(phase - A.lead - 0.5, 1);
  return {
    hips: [R.lean[0], -R.twist[0] * turnC, 0], chest: [R.lean[1], R.twist[1] * turnC, 0], head: [R.lean[2], 0, 0], plant: 0,
    hipsAt: [0, R.drop - R.bob * Math.cos(2 * TAU * (phase - R.low)), R.forward],
    footL: foot(phase, -1), footR: foot(phase + 0.5, 1), armL, armR,
    clavR: [0, 0], clavL: [0, 0], handR: armR[4] ? [R.hand[0], armR[4], R.hand[2], R.hand[3]] : R.hand, handL: armL[4] ? [R.hand[0], armL[4], R.hand[2], R.hand[3]] : R.hand, sword: R.sword,
  };
}
// Her sprint (movement 22.40 to 22.77 s, from her right and behind; push-offs 22.40 and 22.60, footfalls 22.50 and 22.72:
// 0.2 s a step): the torso 50 degrees forward with the head in its line, the hips lower, the foot coming down half a
// metre ahead of them and leaving as far behind; the leg behind one line with the heel thrown up to the height of the
// seat (22.53 s), the knee ahead driven up until the thigh is near level with the shin hanging (22.70 s). The arm
// behind lies up along her back, near straight, the hand at the height of the shoulder blade (22.40, 22.63 s); the one
// ahead reaches forward under the chest; fingers spread. The blade lies along the line of her back.
export const SPRINT = {
  stride: 3.94, stance: 0.25, land: 0.46, line: 0.03, toeOut: 3, kneeIn: 0.04,
  swing: [[0.31, [-0.78, 0.14, 95]], [0.39, [-0.88, 0.4, 115]], [0.47, [-0.66, 0.66, 135]], [0.56, [-0.38, 0.64, 125]], [0.66, [-0.06, 0.38, 85]], [0.76, [0.3, 0.22, 40]], [0.86, [0.52, 0.14, 15]], [0.94, [0.6, 0.1, 8]]],
  heel: [10, 22, 65],
  lean: [38, 55, 40], twist: [8, 10], drop: -0.17, bob: 0.02, low: 0.13, forward: 0,
  arm: { lead: 0.36, mid: -32.5, swing: 67.5, elbow: 45, opens: 15, out: 0.12, fore: 0.04, flare: 0 },
  hand: [null, 0, 0.8, 0.1],
  sword: { on: 'back', at: [-0.05, 1.25, -0.2], dir: [-0.1, -0.42, -0.9] },
};
// 9S runs his own way (movement 31.95 to 32.45 s, coming at the camera beside her): a boy's looser run, the elbows away
// from the body and the hand going out to the side as it comes forward, a hand's length and more outside the hip; a
// shorter leg, so a shorter and quicker step at her speed.
export const RUN_9S = {
  stride: 3.1, stance: 0.21, land: 0.33, line: 0.06, toeOut: 8, kneeIn: 0,
  swing: [[0.26, [-0.49, 0.12, 80]], [0.32, [-0.66, 0.3, 100]], [0.41, [-0.71, 0.39, 110]], [0.51, [-0.63, 0.49, 120]], [0.6, [-0.57, 0.6, 125]], [0.69, [-0.35, 0.5, 115]], [0.79, [-0.22, 0.18, 65]], [0.88, [0.25, 0.1, 30]], [0.94, [0.49, 0.07, 12]]],
  heel: [4, 10, 55],
  lean: [10, 17, 5], twist: [6, 9], drop: -0.02, bob: 0.025, low: 0.1, forward: 0,
  arm: { lead: 0.34, mid: -8, swing: 24, elbow: 55, opens: 10, out: 0.32, fore: 0.02, flare: 0.45 },
  hand: [null, 0, 0.3, 0.35],
  sword: { on: 'back' },
};
export const SPRINT_9S = { ...RUN_9S, stride: 3.5, stance: 0.2, land: 0.36, lean: [18, 28, 10] };
export const CYCLES = { run: RUN, sprint: SPRINT }, CYCLES_9S = { run: RUN_9S, sprint: SPRINT_9S };
// ---- evades and the stop: moves by their own time ----------------------------------------------------------------------
const ease = k => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
const track = (keys, t) => { if (t <= keys[0][0]) return keys[0][1]; for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * ease((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])); return keys[keys.length - 1][1]; };
// a body leaning `pitch` forward and turned `spin` to its right about its own length, as [pitch, yaw, roll]
function spun(pitch, spin) {
  const p = pitch * Math.PI / 180, s = spin * Math.PI / 180, cp = Math.cos(p), sp = Math.sin(p), cs = Math.cos(s), ss = Math.sin(s), D = 180 / Math.PI;
  return [Math.asin(sp * cs) * D, Math.atan2(ss, cp * cs) * D, -Math.atan2(sp * ss, cp) * D];
}
// a place on the floor in the terms of a body turned `turn` to the right of the way it travels: `r` along the travel and `side` to its right
const along = (turn, r, side = 0) => { const a = turn * Math.PI / 180; return [-Math.sin(a) * r + Math.cos(a) * side, Math.cos(a) * r + Math.sin(a) * side]; };
const OPEN = [null, 0, 0.8, 0.1], EASY = [null, 0, 0.3, 0.25];

// An evade along the way she faces (movement, A tapped again at 34.12 s; she faces picture-left and the camera is on
// her left): 34.22 to 34.25 a deep crouch, the torso far forward; 34.28 to 34.32 she throws herself forward off both
// feet; 34.35 to 34.52 the dash, one long low line, the torso a third of a right angle over the ground and turned a
// quarter to her right about its own length (the camera sees her whole back), the arm on the low side reaching down
// ahead of the chest with the fingers spread, the other bent up over her back, the legs trailing lower still, one
// straight and one a little bent; 34.55 to 34.58 a foot comes down ahead; 34.62 to 34.65 a long low lunge up out of it,
// and she is in her sprint by 34.72.
const DASH = {
  plant: 0, hipsAt: [0, -0.42, 0.3],
  legR: [[0.08, -0.28, -0.96], [0.05, -0.33, -0.94], [0, -0.5, -0.87]], legL: [[-0.05, -0.12, -0.99], [-0.02, -0.48, -0.88], [0, -0.6, -0.8]],
  armR: [[0.15, -0.75, 0.65], [0.05, -0.6, 0.8], 0, 0], armL: [[-0.1, 0.35, -0.93], [0.25, 0.55, -0.8], 0, 0], handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0],
  sword: { on: 'back', at: [-0.2, 0.78, -0.1], dir: [-0.1, -0.25, -0.96] },      // the blade lies along her back
};
const EVADE_ALONG = [
  [0, { plant: 0, hipsAt: [0, -0.05, 0], footR: { at: [0.1, 0.12], pitch: 8 }, footL: { at: [-0.1, -0.2], pitch: 40 },
    armR: [[0.2, -0.9, -0.3], [0.2, -0.85, 0.4], 0, 0], armL: [[-0.2, -0.9, 0.2], [-0.2, -0.6, 0.75], 0, 0], handR: EASY, handL: EASY, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.1, { plant: 0, hipsAt: [0, -0.14, 0], footR: { at: [0.11, 0.1], pitch: 10 }, footL: { at: [-0.11, -0.16], pitch: 40 },
    armR: [[0.3, -0.85, 0.2], [0.2, -0.7, 0.65], 0, 0], armL: [[-0.3, -0.85, 0.3], [-0.25, -0.6, 0.75], 0, 0], handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.17, { plant: 0, hipsAt: [0, -0.32, 0.02], footR: { at: [0.12, 0.1], pitch: 15 }, footL: { at: [-0.12, -0.15], pitch: 45 },
    armR: [[0.3, -0.75, 0.55], [0.15, -0.5, 0.85], 0, 0], armL: [[-0.35, -0.7, 0.6], [-0.25, -0.45, 0.85], 0, 0], handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.24, { plant: 0, hipsAt: [0, -0.36, 0.26], footR: { at: [0.1, -0.15], pitch: 55 }, footL: { at: [-0.1, -0.5], pitch: 65 },
    armR: [[0.15, -0.6, 0.8], [0.05, -0.45, 0.9], 0, 0], armL: [[-0.3, -0.3, 0.2], [-0.1, 0.2, -0.6], 0, 0], handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.31, DASH], [0.42, { ...DASH, hipsAt: [0, -0.45, 0.3] }],
  [0.48, { plant: 0, hipsAt: [0, -0.3, 0.05], footR: { at: [0.1, 0.45], pitch: 5 }, footL: { at: [-0.1, -0.8], pitch: 70 },
    armR: [[0.15, -0.5, -0.85], [0.1, 0.1, -0.99], 0, 0], armL: [[-0.15, -0.7, 0.7], [-0.05, -0.2, 0.98], 0, 0], handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
];
const ALONG_LEAN = [[0, 16], [0.1, 40], [0.17, 64], [0.24, 72], [0.31, 60], [0.42, 60], [0.48, 52]], ALONG_SPIN = [[0.17, 0], [0.24, 30], [0.31, 88], [0.42, 88], [0.48, 22], [0.54, 0]];
const ALONG_ENDS = 0.58;
// An evade across or against the way she faces (movement, D tapped again at 20.83 s out of the stance, her back to the
// camera; a second take at 23.89 s out of a sprint): nothing leans into it. 20.90 the hips go first and the body is left
// behind, leaning away, the far leg stretched out along the ground; 20.95 to 21.10 the hips lead low and head and legs
// trail on the one side, while she comes round to face where she came from; 21.15 to 21.40 she travels backward, seated
// low over the ground with the torso upright and the head bowed, the knees drawn up, both heels skidding ahead of her
// and the hands by the knees; 21.45 to 21.55 she turns back the way she came round, rising, to face where she goes,
// and runs. `from` is the way her body faced before, in degrees to the right of the evade's direction.
const ACROSS = { turned: 0.36, hold: 0.57, ends: 0.76 };
function evadeAcross(t, from, run) {
  const A = ACROSS, S = from < 0 ? -1 : 1;
  const turn = t < A.turned ? from + (S * 180 - from) * track([[0, 0], [0.12, 0.12], [0.26, 0.5], [A.turned, 1]], t) : t < A.hold ? S * 180 : S * 180 * (1 - ease((t - A.hold) / (A.ends - A.hold)));
  const a = turn * Math.PI / 180, dr = -Math.sin(a), df = Math.cos(a);      // the evade's direction in her body's own terms
  const lean = track([[0, 0], [0.07, 28], [0.15, 48], [0.24, 42], [0.35, 6], [0.57, 4]], t), lead = track([[0, 0], [0.1, 0.25], [0.3, 0.08]], t), sit = track([[0, -0.02], [0.12, -0.36], [0.3, -0.47], [0.57, -0.45]], t);
  const far = track([[0, 0.5], [0.12, 0.9], [0.3, 0.64], [0.57, 0.62]], t), near = track([[0, -0.5], [0.1, -0.1], [0.2, 0.25], [0.3, 0.45]], t), heel = track([[0.12, 0], [0.3, -18]], t);
  const farSide = dr > 0.05 ? -1 : dr < -0.05 ? 1 : -S;      // the leg on the side away from the evade is the one stretched out
  const foot = s => { const r = s === farSide ? far : near; return { at: [s * 0.1 - dr * r, -df * r], pitch: heel, knee: [s * 0.25, 0, 1] }; };
  const seated = ease((t - 0.2) / 0.16), arm = s => {
    const trail = [[-dr * 0.75 + s * 0.2, -0.6, -df * 0.75], [-dr * 0.85 + s * 0.1, -0.4, -df * 0.85]], lap = [[s * 0.28, -0.78, 0.55], [-s * 0.12, -0.3, 0.95]];
    const mixD = (x, y) => { const v = x.map((q, i) => q + (y[i] - q) * seated), l = Math.hypot(...v) || 1; return v.map(q => q / l); };
    return [mixD(trail[0], lap[0]), mixD(trail[1], lap[1]), 0, 0];
  };
  const pose = {
    turn, hips: [-lean * df, 0, -lean * dr], chest: [-lean * df * 1.15 + 6 * seated, 0, -lean * dr * 1.15], head: [-lean * df * 0.5 + 22 * seated, 0, -lean * dr * 0.5], plant: 0,
    hipsAt: [dr * lead, sit, df * lead], footR: foot(1), footL: foot(-1), armR: arm(1), armL: arm(-1), handR: EASY, handL: EASY, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' },
  };
  return t > A.hold && run ? mixPose(pose, { ...run, turn: 0 }, ease((t - A.hold) / (A.ends - A.hold))) : pose;
}
// which evade, and where it has got to. `run` is the pose she runs on in (her sprint's, from view.js).
export const evadeEnds = from => Math.abs(from) < 50 ? ALONG_ENDS : ACROSS.ends;
export function evadePose(t, from, run) {
  if (Math.abs(from) >= 50) return evadeAcross(t, from, run);
  // (the torso's lean and its turn about its own length go by their own tracks, the limbs by the keys)
  const last = EVADE_ALONG[EVADE_ALONG.length - 1], lean = track(ALONG_LEAN, t), spin = track(ALONG_SPIN, t);
  const pose = { ...keyed(EVADE_ALONG, t), hips: spun(lean * 0.92, spin * 0.9), chest: spun(lean, spin), head: spun(lean * 0.7, spin * 0.6) };
  return t > last[0] && run ? mixPose(pose, run, ease((t - last[0]) / (ALONG_ENDS - last[0]))) : pose;
}
// The stop out of a sprint (movement, A let go at 26.47 s, she going to picture-left; again at 38.49 s): 26.55 she comes
// upright; 26.60 to 26.65 a small hop, the feet drawn up under her, turning in the air until her back is to the camera
// (a quarter turn to her right); 26.70 to 26.80 she lands on her heels with both legs out ahead along the way she was
// going and leans back against it, a third of a right angle and more, skidding, one arm out ahead and one behind;
// 26.85 to 26.95 still sliding she comes up over the front foot into a low wide lunge, the rear leg bent under her and
// both arms spread low with the fingers spread; 27.00 to 27.10 she straightens and draws the feet in; by 27.25 she is
// in her stance. Places are in her body's own terms, the body turned `turn` to the right of the way she was going.
const STOP = [
  [0.05, { turn: 10, hips: [5, 0, 0], chest: [8, 0, 0], head: [2, 0, 0], plant: 0, hipsAt: [0, -0.05, 0], footR: { at: [0.08, 0.05], pitch: 15 }, footL: { at: [-0.08, -0.1], pitch: 40, lift: 0.05 },
    armR: [[0.35, -0.9, -0.1], [0.4, -0.85, 0.3], 0, 0], armL: [[-0.35, -0.9, -0.1], [-0.4, -0.85, 0.3], 0, 0], handR: EASY, handL: EASY, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.1, { turn: 55, hips: [2, 0, 0], chest: [4, 0, 0], head: [5, -20, 0], plant: 0, hipsAt: [0, 0.03, 0], legR: [[0.1, -0.68, 0.73], [0.05, -0.5, -0.87], 0], legL: [[-0.1, -0.75, 0.66], [-0.05, -0.45, -0.89], 0],
    armR: [[0.5, -0.82, -0.1], [0.6, -0.72, 0.3], 0, 0], armL: [[-0.5, -0.82, -0.1], [-0.6, -0.72, 0.3], 0, 0], handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.15, { turn: 85, hips: [0, 0, 0], chest: [2, 0, 0], head: [5, -35, 0], plant: 0, hipsAt: [0, 0.03, 0], legR: [[0.1, -0.7, 0.71], [0.05, -0.55, -0.83], 0], legL: [[-0.12, -0.78, 0.62], [-0.05, -0.5, -0.87], 0],
    armR: [[0.55, -0.8, -0.1], [0.65, -0.7, 0.25], 0, 0], armL: [[-0.55, -0.8, -0.1], [-0.65, -0.7, 0.25], 0, 0], handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.2, { turn: 60, hips: [-16, 0, 28], chest: [-18, 0, 30], head: [0, -35, 8], plant: 0, hipsAt: [0.13, -0.2, -0.075], footL: { at: along(60, 0.75, -0.1), turn: -50, pitch: -20 }, footR: { at: along(60, 0.36, 0.12), turn: -40, pitch: -10 },
    armL: [[-0.75, -0.3, 0.55], [-0.8, -0.1, 0.6], 0, 0], armR: [[0.6, -0.7, -0.4], [0.5, -0.8, -0.3], 0, 0], handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.27, { turn: 60, hips: [-19, 0, 33], chest: [-21, 0, 36], head: [0, -35, 8], plant: 0, hipsAt: [0.13, -0.32, -0.075], footL: { at: along(60, 0.85, -0.1), turn: -50, pitch: -20 }, footR: { at: along(60, 0.38, 0.12), turn: -40, pitch: -8 },
    armL: [[-0.8, -0.2, 0.55], [-0.85, 0, 0.5], 0, 0], armR: [[0.6, -0.7, -0.4], [0.5, -0.8, -0.3], 0, 0], handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.35, { turn: 62, hips: [-5, 0, 8], chest: [-6, 0, 9], head: [4, -45, 0], plant: 0, hipsAt: [-0.09, -0.28, 0.05], footL: { at: along(62, 0.8, -0.05), turn: -55, pitch: -5 }, footR: { at: along(62, -0.05, 0.2), turn: 10, pitch: 20 },
    armL: [[-0.75, -0.4, 0.5], [-0.8, -0.25, 0.55], 0, 0], armR: [[0.55, -0.8, -0.25], [0.55, -0.8, 0.1], 0, 0], handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.42, { turn: 64, hips: [4, 0, 0], chest: [6, 0, 0], head: [8, -45, 0], plant: 0, hipsAt: [0.05, -0.24, 0], footL: { at: along(64, 0.78, -0.05), turn: -50 }, footR: { at: [0.25, -0.05], turn: 30, pitch: 15 },
    armL: [[-0.7, -0.55, 0.45], [-0.75, -0.35, 0.55], 0, 0], armR: [[0.55, -0.8, -0.2], [0.6, -0.75, 0.2], 0, 0], handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.51, { turn: 74, hips: [4, 0, 2], chest: [2, 0, 0], head: [10, -42, 0], plant: 0, hipsAt: [0, -0.05, 0], footL: { at: [-0.36, 0.08], turn: -40 }, footR: { at: [0.28, 0], turn: 40 },
    armL: [[-0.4, -0.85, 0.3], [-0.5, -0.8, 0.35], 0, 0], armR: [[0.4, -0.88, -0.2], [0.45, -0.8, 0.4], 0, 0], handR: [null, 0, 0.6, 0.1], handL: [null, 0, 0.6, 0.1], clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.72, { ...STANCE, turn: 90 }],
];
// The stop out of a plain run (movement, A let go at 19.88 s): 20.00 upright with the feet together, still side-on;
// 20.15 one braking step, the leg out ahead; 20.30 the knees give; 20.45 she has come round a quarter turn to her right,
// and by 20.60 she is in her stance with her back to where the camera stood beside her.
const RUN_STOP = [
  [0.12, { turn: 5, hips: [3, 0, 0], chest: [4, 0, 0], head: [2, 0, 0], plant: 0, hipsAt: [0, -0.03, 0], footR: { at: [0.08, 0.1], pitch: 5 }, footL: { at: [-0.08, -0.05], pitch: 25 },
    armR: [[0.25, -0.95, -0.1], [0.25, -0.9, 0.3], 0, 0], armL: [[-0.25, -0.95, -0.1], [-0.25, -0.9, 0.3], 0, 0], handR: EASY, handL: EASY, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.27, { turn: 20, hips: [-6, 0, 0], chest: [-6, 0, 0], head: [4, -10, 0], plant: 0, hipsAt: [0, -0.12, -0.05], footL: { at: along(20, 0.55, -0.1), turn: -15, pitch: -10 }, footR: { at: [0.1, -0.15], turn: 15, pitch: 20 },
    armR: [[0.4, -0.9, -0.15], [0.45, -0.85, 0.25], 0, 0], armL: [[-0.4, -0.9, 0.1], [-0.45, -0.8, 0.35], 0, 0], handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.42, { turn: 48, hips: [2, 0, 0], chest: [2, 0, 0], head: [8, -30, 0], plant: 0, hipsAt: [0, -0.1, 0], footL: { at: [-0.36, 0.18], turn: -30 }, footR: { at: [0.26, -0.05], turn: 30 },
    armR: [[0.35, -0.92, -0.15], [0.4, -0.85, 0.35], 0, 0], armL: [[-0.3, -0.93, -0.15], [-0.4, -0.88, 0.25], 0, 0], handR: [null, 0, 0.6, 0.1], handL: [null, 0, 0.6, 0.1], clavR: [0, 0], clavL: [0, 0], sword: { on: 'back' } }],
  [0.72, { ...STANCE, turn: 90 }],
];
export const stopEnds = () => 0.72;
export function stopPose(kind, t, from) { const K = kind === 'sprint' ? STOP : RUN_STOP; return t < K[0][0] && from ? mixPose(from, K[0][1], ease(t / K[0][0])) : keyed(K, t); }
// (for the bench: tools/movepage.html)
export const MOVES = { laser: t => laserPose(t, STANCE), stop: t => stopPose('sprint', t, cyclePose(SPRINT, 0.6)), runstop: t => stopPose('run', t, cyclePose(RUN, 0.6)), along: t => evadePose(t, 0, cyclePose(SPRINT, 0.72)), across: t => evadePose(t, -58, cyclePose(SPRINT, 0.2)), back: t => evadePose(t, 180, cyclePose(SPRINT, 0.2)) };
export const SPRINT_LEAN = { hips: [24, 0, 0], chest: [34, 0, 0], head: [8, 0, 0] };
export const JUMP_UP = {
  hips: [-6, 0, 0], chest: [-10, 0, 0], head: [-8, 0, 0], hipsAt: [0, 0.02, 0],
  armR: [[0.55, -0.6, -0.55], [0.5, -0.8, -0.3]], armL: [[-0.55, -0.6, -0.55], [-0.5, -0.8, -0.3]],
  legR: [[0.10, -0.75, 0.65], [0.04, -0.75, -0.66]], legL: [[-0.08, -0.99, -0.12], [-0.04, -0.90, -0.42]],
  sword: { on: 'back' },
};
export const FALL = {
  hips: [4, 0, 0], chest: [8, 0, 0], head: [10, 0, 0], hipsAt: [0, 0.02, 0],
  armR: [[0.75, -0.25, 0.1], [0.7, 0.35, 0.2]], armL: [[-0.75, -0.25, 0.1], [-0.7, 0.35, 0.2]],
  legR: [[0.12, -0.92, 0.36], [0.04, -0.90, -0.44]], legL: [[-0.12, -0.97, 0.12], [-0.04, -0.94, -0.34]],
  sword: { on: 'back' },
};
export const GLIDE = {             // jump kept held: she hangs from the Pod by one hand
  hips: [2, 0, 0], chest: [0, 0, 6], head: [-10, 0, 0], hipsAt: [0, 0.02, 0],
  armR: [[0.18, 0.97, 0.12], [0.02, 1, 0.05]], armL: [[-0.45, -0.85, 0.2], [-0.3, -0.9, 0.3]],
  legR: [[0.06, -0.99, 0.12], [0.02, -0.97, -0.24]], legL: [[-0.06, -0.93, 0.36], [-0.02, -0.86, -0.5]],
  sword: { on: 'back' },
};
export const LAND = {
  hips: [22, 0, 0], chest: [30, 0, 0], head: [6, 0, 0], plant: true,
  armR: [[0.6, -0.75, 0.25], [0.4, -0.7, 0.6]], armL: [[-0.6, -0.75, 0.25], [-0.4, -0.7, 0.6]],
  legR: [[0.30, -0.62, 0.72], [0.06, -0.86, -0.50]], legL: [[-0.30, -0.62, 0.72], [-0.06, -0.86, -0.50]],
  sword: { on: 'back' },
};
export const HURT = {
  hips: [-14, 0, 0], chest: [-24, 10, 0], head: [-14, 0, 0], plant: true,
  armR: [[0.7, -0.4, 0.5], [0.3, 0.4, 0.85]], armL: [[-0.7, -0.4, 0.5], [-0.3, 0.4, 0.85]],
  legR: [[0.22, -0.95, -0.2], [0.08, -0.96, -0.26]], legL: [[-0.2, -0.93, 0.3], [-0.08, -0.99, -0.1]],
  sword: { on: 'back' },
};
// The Pod's program (boss-fight-1, Q at 17.06 s; the beam leaves 0.74 s on there, POD.laserDelay here): she stands as she
// stood for a third of that, turns once right round on the spot to her left (17.33 to 17.80 s: her chest to the camera
// half way, the feet come near together under her and the arms are out low), and comes down into a low lunge facing where
// the Pod fires as the beam leaves, the right arm stretched out level before her and the left elbow bent at her side;
// she holds that to 1.4 s after the press and comes back to her stance.
const LASER_END = (() => {
  const k = mirrorPose({ hips: [10, 20, 0], chest: [16, 8, 0], head: [0, -8, 0], plant: true,
    armL: [[-0.25, 0.05, 0.97], [-0.1, 0.1, 0.99]], armR: [[0.5, -0.8, -0.3], [0.3, -0.85, 0.4]],
    legR: [[0.25, -0.15, 0.96], [0.05, -0.99, -0.10]], legL: [[-0.20, -0.90, -0.38], [-0.05, -0.12, -0.99]] });
  return { ...k, turn: 0, armL: [[-0.42, -0.86, -0.28], [-0.2, -0.25, 0.95], 0, 0], handR: [null, 0, 0.5, 0.05], handL: [null, 0, 0.3, 0.35], sword: { on: 'back' } };
})();
export function laserPose(t, stance, fires = 0.8) {
  const t0 = fires * 0.36, holds = fires + 0.66, ends = holds + 0.3, from = stance.turn || 0;
  if (t <= t0) return stance;
  if (t < fires) {
    // (round to her left: from where the stance has her body to a whole turn on, which is square to where the Pod fires)
    const u = (t - t0) / (fires - t0), turn = from + (-360 - from) * (u * u * (3 - 2 * u) * 0.5 + u * 0.5), up = whirl(turn, [0.13, 0.04], [-0.13, -0.03], 0.15, 0.55, 30);
    const body = u < 0.3 ? mixPose(stance, up, ease(u / 0.3)) : u < 0.72 ? up : mixPose(up, LASER_END, ease((u - 0.72) / 0.28));
    return { ...body, turn, sword: { on: 'back' } };
  }
  if (t < holds) return LASER_END;
  return t < ends ? { ...mixPose(LASER_END, stance, ease((t - holds) / (ends - holds))), sword: { on: 'back' } } : stance;
}

// ---- strikes ------------------------------------------------------------------------------------------------------------
// a lunge: front leg bent ahead, back leg stretched behind; `side` puts the right (1) or left (-1) leg ahead
const lunge = (depth, side = 1) => {
  const front = [[0.14 * side, -0.72 + depth * 0.2, 0.68], [0.04 * side, -0.94, -0.33 - depth * 0.2]], back = [[-0.16 * side, -0.80, -0.58 - depth * 0.1], [-0.05 * side, -0.72, -0.69]];
  return side > 0 ? { legR: front, legL: back } : { legL: front, legR: back };
};
// The chain of light strikes, read from the attack recording (left button at 0.69, 1.20, 1.78 and 2.65 s; the camera
// stands behind her and looks the way she faces, so a body turned 0 shows it her back). A strike's body turns by `turn`,
// its feet are held where they stand on the paving (given along the way she faces and across it), and where both
// hands are on the hilt the left is held to the right.
// two hands on the hilt: the blade along `dir` in the right hand, the left hand under it
const GRIP = [null, 0, 0, 0.9];
const two = dir => ({ handR: GRIP, handL: GRIP, sword: HAND(dir), reachL: { from: 'RightHand', off: [-dir[0] * 0.13, -dir[1] * 0.13, -dir[2] * 0.13], pole: [-0.5, -0.6, -0.4] } });
// both feet on the paving for a body turned `turn`: each [to her right of the way she faces, ahead along it, the foot's own heading], m and degrees; heels raised by `heel`
const stand = (turn, R, L, heel = 0) => ({ footR: { at: along(turn, R[1], R[0]), turn: R[2] - turn, pitch: heel }, footL: { at: along(turn, L[1], L[0]), turn: L[2] - turn, pitch: heel } });
// A blade swung in the hands goes its own way, and the hands are held to it. Its way is given in the terms of the way
// the strike goes (not of her body, which turns under it): `grip` is where the right hand is, [right, up, forward] m
// from the point she stands on; the blade's line is an angle `swing` (degrees) round a circle that lies in the plane of
// `zero` (its line at 0: straight back unless given) and `quarter` (its line at 90: to her right unless given), a plane
// that may tilt as the cut goes, and `rise` lifts the line out of that plane (1 is half a right angle); `both` is how
// far the left hand is on the hilt under the right (0 to 1). Where the blade goes by itself before a hand has it, `hand`
// is the hand's own way to it (the same as `grip` from where it takes the blade). Or the blade's line is given outright
// as `dirs`, the lines sighted in the frames, gone through in the same way. Each is keys [[time, value, rest?], ...] gone through without a
// halt (rig.js curve), so the point draws one unbroken arc and the wake is drawn from the same line.
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const toBody = (v, turn) => { const a = turn * Math.PI / 180, c = Math.cos(a), n = Math.sin(a); return [v[0] * c - v[2] * n, v[1], v[0] * n + v[2] * c]; };
const BACK = [[0, [0, 0, -1]]], RIGHT = [[0, [1, 0, 0]]];
function bladeAt(T, t) {
  if (T.dirs) return { grip: curve(T.grip, t), dir: unit(curve(T.dirs, t)), both: T.both ? Math.min(1, Math.max(0, curve(T.both, t))) : 0 };
  const e1 = unit(curve(T.zero || BACK, t)), q = curve(T.quarter || RIGHT, t), d = q[0] * e1[0] + q[1] * e1[1] + q[2] * e1[2], e2 = unit([q[0] - d * e1[0], q[1] - d * e1[1], q[2] - d * e1[2]]);
  const up = [e2[1] * e1[2] - e2[2] * e1[1], e2[2] * e1[0] - e2[0] * e1[2], e2[0] * e1[1] - e2[1] * e1[0]], k = (up[1] < 0 ? -1 : 1) * (T.rise ? curve(T.rise, t) : 0);
  const a = curve(T.swing, t) * Math.PI / 180, c = Math.cos(a), n = Math.sin(a);
  return { grip: curve(T.grip, t), dir: unit([c * e1[0] + n * e2[0] + k * up[0], c * e1[1] + n * e2[1] + k * up[1], c * e1[2] + n * e2[2] + k * up[2]]), both: T.both ? Math.min(1, Math.max(0, curve(T.both, t))) : 0 };
}
// the pose with the blade in its hands: `w` is how far the hands are given to the blade (the rest is the pose's own arms)
function wield(pose, T, t, w = 1, left = false) {
  const b = bladeAt(T, t), turn = pose.turn || 0, dir = toBody(b.dir, turn), o = { ...pose, sword: left ? { on: 'hand', left: true, dir } : HAND(dir) };
  const main = left ? 'L' : 'R', other = left ? 'R' : 'L';
  o['reach' + main] = { at: toBody(T.hand ? curve(T.hand, t) : b.grip, turn), pole: T.pole ? toBody(curve(T.pole, t), turn) : [left ? -0.6 : 0.6, -0.6, -0.5], wrist: true }; o['reach' + main + 'w'] = w; o['hand' + main] = GRIP;
  if (b.both > 0) { o['reach' + other] = { from: left ? 'LeftHand' : 'RightHand', off: [-dir[0] * 0.14, -dir[1] * 0.14, -dir[2] * 0.14], pole: [left ? 0.5 : -0.5, -0.6, -0.4], wrist: true }; o['reach' + other + 'w'] = b.both * w; if (b.both > 0.5) o['hand' + other] = GRIP; }
  return o;
}
// The strikes' keys are in seconds after the press, as the footage is read. A strike here begins a frame or two after
// its press is made (the press is taken at the next step and drawn the frame after): it makes that up in its first
// twentieth of a second.
const LAG = 0.027, sincePress = t => t + LAG * Math.min(1, t / 0.05);
const fade = (t, a, b) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
// a place [right, up, forward] of the way the strike goes, in the terms of a body turned `turn`
const hipsF = (turn, v) => toBody(v, turn);

// The first strike (attack, pressed 0.69 s seen from straight behind, 8.80 s from behind and above; the frames one by
// one, the blade's line sighted in both and found where the two agree). The blade turns one way from first to last,
// to its left as seen from above, once round and more, climbing from her hip to over her head and coming down again:
// - to +0.07 s it stands at her back; she comes round from her stance, the right hand going out low to her right, open.
// - +0.08 (0.767 s) it is beside her right hip, pointing ahead, by itself: no hand has it. +0.09 its point dips; +0.11
//   (0.800) it lies slanting at her hip, hilt up and to the right, and her arm is out level beyond it; +0.13 (0.817)
//   level at her waist, turning to her left; +0.14 (0.833) level at her shoulders, pointing to her left, the open hand
//   beside her head above it; +0.16 (0.850) the right hand has it above the right shoulder and the left comes to it.
// - +0.18 both hands on the hilt a hand's breadth right of her head and level with its top, her back square to the
//   camera, the feet wide across the way she goes; the blade level behind her head, pointing left and a little back.
// - the cut: the point goes on round behind her head to straight back (+0.217, 9.017 s: the blade across her hair,
//   toward the camera) and to her right (+0.233, 9.033 s), the hands over her head; it climbs at her right front
//   (+0.243, 0.933 s: a long thin line up to the upper right) and comes over, ahead of her, as the hands come down
//   past her left shoulder (+0.26, 0.950 s: upright before her), down to the low left front (+0.28). Its wake stands
//   at her right from the ground to over her head (0.95 to 1.03 s).
// She ends turned to her left and low (+0.285): the left knee bent deep with the thigh near level, the right leg long
// out to the right and ahead, the torso far forward, both hands low before the left hip and the blade ahead of her,
// slanting down, as a spade is held (1.00 to 1.25 s: from behind only its far end shows past her left side, and from
// above nothing of it).
const LOW_LEFT = {
  turn: -52, hips: [22, 0, 0], chest: [46, -12, 0], head: [14, 22, 0], plant: 0, hipsAt: hipsF(-52, [-0.13, -0.33, -0.05]), ...stand(-52, [0.42, 0.42, -40], [-0.38, -0.18, -98]),
  armR: [[-0.25, -0.9, 0.3], [-0.85, -0.45, -0.25], 0, 0], armL: [[-0.3, -0.9, -0.2], [-0.5, -0.7, -0.5], 0, 0], handR: GRIP, handL: GRIP, clavR: [0, 10], clavL: [0, 0],
};
const L1_BODY = [
  [0.00, { ...STANCE }],
  [0.07, { turn: 40, hips: [2, 0, 0], chest: [4, 8, 0], head: [0, -10, 0], plant: 0, hipsAt: [0, -0.03, 0], ...stand(40, [0.3, -0.05, 60], [-0.3, 0.1, 0]),
    armR: [[0.75, -0.6, 0.25], [0.8, -0.5, 0.35], 0, 0], armL: [[-0.16, -0.98, 0], [-0.12, -0.98, 0.12], 0, 0], handR: OPEN, handL: EASY, clavR: [0, 0], clavL: [0, 0] }],
  [0.11, { turn: 20, hips: [2, 2, 0], chest: [2, 12, 0], head: [0, -6, 0], plant: 0, hipsAt: [0, -0.05, 0], ...stand(20, [0.34, 0.05, 45], [-0.32, 0.02, -15]),
    armR: [[0.95, -0.1, 0.1], [0.97, 0, 0.2], 0, 0], armL: [[-0.16, -0.98, 0], [-0.14, -0.95, 0.25], 0, 0], handR: OPEN, handL: EASY, clavR: [0, 0], clavL: [0, 0] }],
  [0.15, { turn: 6, hips: [2, 4, 0], chest: [0, 16, 0], head: [0, -8, 0], plant: 0, hipsAt: [0, -0.14, 0], ...stand(6, [0.4, 0.1, 35], [-0.37, -0.05, -30]),
    armR: [[0.6, 0.75, -0.1], [-0.3, 0.9, 0.1], 0, 0], armL: [[-0.3, 0.2, 0.7], [0.5, 0.75, 0.3], 0, 0], handR: GRIP, handL: EASY, clavR: [10, 0], clavL: [6, 5] }],
  [0.185, { turn: 0, hips: [2, 2, 0], chest: [-2, 12, 0], head: [0, -4, 0], plant: 0, hipsAt: [0, -0.16, 0], ...stand(0, [0.4, 0.12, 30], [-0.37, -0.08, -30]),
    armR: [[0.4, 0.9, 0], [-0.1, 0.99, 0.1], 0, 0], armL: [[-0.2, 0.9, 0.3], [0.3, 0.9, 0.1], 0, 0], handR: GRIP, handL: GRIP, clavR: [14, 0], clavL: [14, 0] }],
  [0.205, { turn: -12, hips: [4, 0, 0], chest: [2, -4, 0], head: [2, 4, 0], plant: 0, hipsAt: [0, -0.13, 0.02], ...stand(-12, [0.4, 0.2, 12], [-0.37, -0.1, -45], 8),
    armR: [[0.2, 0.95, 0.2], [-0.1, 0.95, 0.3], 0, 0], armL: [[-0.2, 0.9, 0.3], [0.1, 0.9, 0.3], 0, 0], handR: GRIP, handL: GRIP, clavR: [14, 4], clavL: [14, 4] }],
  [0.235, { turn: -38, hips: [12, 0, 0], chest: [22, -14, 0], head: [8, 16, 0], plant: 0, hipsAt: hipsF(-38, [-0.08, -0.24, 0]), ...stand(-38, [0.42, 0.34, -20], [-0.38, -0.15, -78]),
    armR: [[-0.2, 0.2, 0.9], [-0.5, -0.3, 0.8], 0, 0], armL: [[-0.3, 0, 0.9], [-0.4, -0.4, 0.8], 0, 0], handR: GRIP, handL: GRIP, clavR: [4, 10], clavL: [4, 6] }],
  [0.275, LOW_LEFT, 1], [0.75, { ...LOW_LEFT, hipsAt: hipsF(-52, [-0.13, -0.31, -0.05]) }, 1],
  [1.0, { ...STANCE }],
];
const L1_REST = [[0.183, [0.23, 1.52, -0.04]], [0.20, [0.16, 1.53, 0]], [0.217, [0.12, 1.56, 0.05]], [0.233, [0.04, 1.5, 0.14]], [0.243, [-0.06, 1.38, 0.18]], [0.256, [-0.30, 1.12, 0.22]], [0.27, [-0.37, 0.78, 0.16]], [0.287, [-0.42, 0.62, 0.08], 1]];
const L1_BLADE = {
  grip: [[0.077, [0.22, 0.66, 0.25]], [0.093, [0.25, 0.64, 0.22]], [0.11, [0.42, 0.90, 0.22]], [0.127, [0.32, 1.08, 0.12]], [0.143, [0.28, 1.32, 0.02]], [0.16, [0.27, 1.5, -0.05]], ...L1_REST],
  hand: [[0.05, [0.38, 0.86, 0.04]], [0.077, [0.30, 0.76, 0.10]], [0.093, [0.44, 0.85, 0.10]], [0.11, [0.54, 1.07, 0.08]], [0.127, [0.52, 1.26, 0.04]], [0.143, [0.42, 1.44, 0]], [0.16, [0.27, 1.5, -0.05]], ...L1_REST],
  swing: [[0.077, -180], [0.093, -180], [0.11, -168], [0.127, -135], [0.143, -105], [0.16, -88], [0.183, -68], [0.200, -46], [0.217, -8], [0.233, 55], [0.245, 120], [0.256, 152], [0.27, 180], [0.287, 192, 1]],
  rise: [[0.077, -0.1], [0.093, -0.5], [0.11, -0.4], [0.127, 0], [0.143, 0.2], [0.16, 0.3], [0.183, 0.14], [0.20, -0.06], [0.217, -0.1], [0.233, 0.25], [0.245, 0.6], [0.256, 0.85], [0.27, 0.2], [0.287, -0.2, 1]],
  both: [[0.155, 0], [0.185, 1, 1]],
};
const CARRIED = [0.2, -0.9, 0.35];      // the blade kept in the right hand as she comes back to her stance: low, its point down ahead of her
const L1_TAKEN = 0.152;                  // from when the right hand has it
const L1 = t0 => {
  const t = sincePress(t0), body = flow(L1_BODY, t);
  if (t < 0.075) return { ...body, sword: { on: 'back', pre: true } };
  const w = fade(t, 0.05, 0.085) * (1 - fade(t, 0.75, 1.0)), o = wield(body, L1_BLADE, t, w);
  if (t < L1_TAKEN) { o.sword = { on: 'fly', pre: true, grip: toBody(bladeAt(L1_BLADE, t).grip, o.turn || 0), dir: o.sword.dir }; o.handR = OPEN; }
  else if (t > 0.75) o.sword = HAND(unit(o.sword.dir.map((v, i) => v * w + CARRIED[i] * (1 - w))));
  else if (t > 0.19 && t < 0.31) o.sword.cut = true;      // (while it cuts: its wake, fx.js)
  return o;
};
// Putting the blade away, standing (boss-fight-1 90.0 to 91.5 s): out of the hand held low at her right she swings it up
// and round over her right shoulder until it points down behind her; there it is at her back, and the arm comes down.
export const CARRY_DIR = [0.93, -0.15, 0.34], SHEATHED = 1.5, SHEATHE_ENDS = 1.9;
const SHEATHE = {
  grip: [[0, [0.377, 0.86, 0.043]], [0.5, [0.52, 1.15, 0.1]], [0.95, [0.34, 1.5, 0]], [1.3, [0.16, 1.5, -0.16]], [1.5, [0.12, 1.42, -0.2], 1]],
  zero: [[0, CARRY_DIR]], quarter: [[0, [0, 1, 0]]], swing: [[0, 0], [0.5, 50], [0.95, 140], [1.3, 225], [1.5, 252, 1]],
};
export function sheathe(t, stance) {
  if (t >= SHEATHED) return { ...wield({ ...stance, turn: 0 }, SHEATHE, SHEATHED, 1 - fade(t, SHEATHED, SHEATHE_ENDS)), turn: stance.turn, sword: { on: 'back', put: true } };
  const o = wield({ ...stance, turn: 0 }, SHEATHE, t, fade(t, 0, 0.2)); o.turn = stance.turn; o.sword.put = true; return o;
}
// The second strike (attack, pressed 1.20 s from behind, 9.32 s from behind and above; the frames one by one, each
// take by its own time after its press: the two agree to a hundredth of a second). Out of the first strike's low
// pose, both hands still on the hilt:
// - +0.05 to +0.12 she rises, her back coming square to the camera, and the blade is carried across her front from
//   the low left to her right, the hands coming up at her right side; +0.135 to +0.15 it stands up at her right.
// - +0.13 to +0.28 one whole turn to her right on the right foot, which stays where it stands, on its toes: a tenth of
//   the way at +0.148 (the left heel lifts), a quarter at +0.175 (1.383 s: in profile, facing right), half at +0.20
//   (1.400 s: her chest to the camera, the feet close together), three quarters at +0.23 (1.433 s), her back to the
//   camera again at +0.27; the left knee bent and the shin folded back from +0.165 to +0.265, and the left leg
//   stepping out wide to her left and behind at +0.28, down at +0.30.
// - the hilt is held before and over her forehead all the way round, so it goes with her from the right of her head
//   (+0.15) to over it (+0.20) to its left (+0.23 to +0.265). The blade tips over the top from her right to her left
//   as the turn begins (+0.15 up to the right, +0.165 up to the left, +0.18 level to the left: 1.350 to 1.383 s) and
//   then lies level behind her head and goes round with her: ahead and left (+0.197), ahead and right (+0.214), to
//   the right (+0.23, 1.433 s: its whole length level over her head), back, and to the left and back (+0.248).
// - the cut, from +0.265: from level at her left (1.467 s, 9.583 s) up over the top (+0.28, the left hand now off
//   the hilt and its arm going out to her left) and down to her right (+0.30, the right arm straight out), to the low
//   right (+0.315).
// She ends in a wide stance, the left foot out to the left and behind, the right ahead to the right, both knees bent:
// her back to the camera and the chest a little to her left and lifted, bent a very little backward; the right arm out
// and down to her right with the blade in one line with it, its point near the ground; the left arm out and down to
// her left, palm down, the fingers loose; the head toward the point. Held 0.3 s (1.57 to 1.87 s).
const WIDE_RIGHT = {
  turn: 345, hips: [-2, 0, 0], chest: [-8, -10, 0], head: [2, 30, 0], plant: 0, hipsAt: hipsF(-15, [0.1, -0.13, 0.05]), ...stand(-15, [0.28, 0.2, 35], [-0.5, -0.42, -50]),
  armR: [[0.8, -0.55, 0.15], [0.85, -0.5, 0.2], 0, 0], armL: [[-0.66, -0.7, -0.26], [-0.7, -0.68, -0.2], 0, 30], handR: GRIP, handL: [null, 0, 0.5, 0.15], clavR: [0, 0], clavL: [0, -6],
};
// on the right foot through the turn: the body turned `turn`, the hips `drop` lower, the left leg `tuck` of the way folded
// up behind; the hands before and over her forehead with the hilt
const spin = (turn, drop, tuck, extra = {}) => ({
  turn, hips: [2, 0, 0], chest: [0, 0, 0], head: [0, 12, 0], plant: 0, hipsAt: hipsF(turn, [0.06, drop, 0.08]),
  footR: { at: along(turn, 0.1, 0.1), turn: 14, pitch: 22 + 10 * tuck }, footL: { at: [-0.16 - 0.22 * (1 - tuck), -0.12 - 0.16 * tuck], turn: -12, lift: 0.36 * tuck, pitch: 20 + 55 * tuck, knee: [-0.25, 0, 1] },
  armR: [[0.4, 0.9, 0], [-0.1, 0.99, 0.1], 0, 0], armL: [[-0.2, 0.9, 0.3], [0.3, 0.9, 0.1], 0, 0], handR: GRIP, handL: GRIP, clavR: [12, 4], clavL: [12, 4], ...extra,
});
const L2_BODY = [
  [0.00, LOW_LEFT, 1], [0.04, LOW_LEFT],
  [0.09, { ...LOW_LEFT, turn: -24, hips: [10, 0, 0], chest: [16, -4, 0], head: [6, 8, 0], hipsAt: hipsF(-24, [-0.04, -0.2, 0.02]), ...stand(-24, [0.3, 0.3, -10], [-0.36, -0.14, -70]) }],
  [0.125, spin(0, -0.08, 0, { ...stand(0, [0.12, 0.1, 15], [-0.36, -0.06, -40]), chest: [2, 12, 0] })],
  [0.148, spin(40, -0.05, 0.3)], [0.165, spin(76, -0.03, 0.8)], [0.18, spin(112, -0.02, 0.95)], [0.197, spin(165, -0.02, 0.5)], [0.214, spin(220, -0.02, 0.8)],
  [0.23, spin(264, -0.03, 1)], [0.248, spin(302, -0.04, 1)], [0.265, spin(336, -0.06, 0.8)],
  [0.28, spin(356, -0.1, 0.4, { footL: { at: [-0.38, -0.24], turn: -30, lift: 0.1, pitch: 25, knee: [-0.5, 0, 0.87] } })],
  [0.30, { ...WIDE_RIGHT, turn: 358, hipsAt: hipsF(-2, [0.04, -0.1, 0]), ...stand(-2, [0.2, 0.16, 25], [-0.48, -0.38, -45]), hips: [2, 0, 0], chest: [0, 4, 0], head: [0, 10, 0] }],
  [0.34, WIDE_RIGHT, 1], [0.8, { ...WIDE_RIGHT, hipsAt: hipsF(-15, [0.1, -0.12, 0.05]) }, 1],
  [1.05, { ...STANCE, turn: STANCE.turn + 360 }],
];
const L2_BLADE = {
  grip: [[0, [-0.42, 0.62, 0.08], 1], [0.045, [-0.40, 0.64, 0.10]], [0.065, [-0.22, 0.76, 0.28]], [0.085, [0.06, 0.92, 0.34]], [0.105, [0.24, 1.05, 0.28]], [0.125, [0.30, 1.22, 0.22]], [0.148, [0.32, 1.5, 0.3]], [0.165, [0.38, 1.58, 0.18]],
    [0.18, [0.4, 1.6, 0.04]], [0.197, [0.2, 1.66, -0.14]], [0.214, [-0.06, 1.64, -0.12]], [0.23, [-0.2, 1.6, 0.06]], [0.248, [-0.14, 1.58, 0.26]], [0.265, [-0.02, 1.58, 0.34]], [0.28, [0.12, 1.56, 0.3]],
    [0.30, [0.44, 1.14, 0.16]], [0.315, [0.50, 1.00, 0.18]], [0.34, [0.50, 0.95, 0.18], 1]],
  dirs: [[0, [-0.2, -0.2, 0.96], 1], [0.045, [-0.2, -0.2, 0.96]], [0.065, [0.5, -0.1, 0.85]], [0.085, [0.9, 0.05, 0.4]], [0.105, [0.97, 0.15, 0.2]], [0.125, [0.9, 0.4, 0.15]], [0.138, [0.75, 0.62, 0.22]], [0.15, [0.4, 0.86, 0.3]],
    [0.165, [-0.45, 0.82, 0.3]], [0.18, [-0.93, 0.3, 0.1]], [0.197, [-0.5, 0.2, 0.84]], [0.214, [0.55, 0.15, 0.82]], [0.23, [0.98, 0.02, -0.2]], [0.248, [-0.45, 0, -0.9]], [0.265, [-1, 0.05, 0.05]], [0.278, [-0.6, 0.78, 0.15]],
    [0.29, [0.3, 0.93, 0.2]], [0.30, [0.9, 0.35, 0.25]], [0.315, [0.8, -0.5, 0.3]], [0.34, [0.72, -0.65, 0.22], 1]],
  both: [[0, 1], [0.262, 1], [0.28, 0, 1]],
};
const L2 = t0 => {
  const t = sincePress(t0), w = 1 - fade(t, 0.8, 1.05), o = wield(flow(L2_BODY, t), L2_BLADE, t, w);
  if (t > 0.8) o.sword = HAND(unit(o.sword.dir.map((v, i) => v * w + CARRIED[i] * (1 - w))));
  else if (t > 0.255 && t < 0.36) o.sword.cut = true;
  return o;
};
// The third strike (attack, pressed 1.78 s from behind, 10.00 s from behind and above; the frames one by one):
// - to +0.10 the second strike's end; the left arm comes up level at her left.
// - +0.13 to +0.18 the wind-up: a pace with the left foot, the body turned to her right and leaning forward and to the
//   right, the left arm folded before her chest; the right hand drawn back behind the right hip with the wrist cocked,
//   the blade low and level, pointing to her right and back (1.933 to 1.967 s, 10.133 to 10.183 s).
// - +0.20 to +0.25 the whip: she comes round and up, and the blade wheels once in the hand, the hand still low at her
//   right hip: from level at her right up through upright (+0.217, 2.000 s) to level at her left across her front
//   (+0.233) and down (+0.25) as the arm comes out level to her right; both arms are flung out level, her back to
//   the camera, the feet drawn together.
// - +0.267 the blade leaves the hand. It sweeps low round her right (a broad low ring of smeared picture, 2.067 s),
//   goes forward, and from +0.35 spins flat by itself at one place three metres ahead of her, at the height of her
//   waist, drifting from a metre to the right of her line to half a metre to its left: a patch of thin arcs over
//   the grass (2.133 to 2.50 s, sighted against her feet). No blade is near her from +0.27.
// - her turn, once round to her left, fast and then slow: a quarter at +0.335, facing the camera at +0.40, three
//   quarters at +0.49, her back to it again at +0.59, settled at +0.63; on her toes, stepping round (the right foot
//   the pivot, then the left, then the right). The left arm folds level before her through the first quarter and
//   opens to straight and level at her left by the end; the right arm drops to her side in 0.15 s.
// She ends standing tall a little to her left, the chest out and the head level, the left foot a little behind the
// right, the left arm out level at her side with the hand hollow and its back up, the right arm hanging, and holds
// that to the next press.
const TALL = {
  turn: -372, hips: [-2, 0, 0], chest: [-8, 0, 0], head: [0, 10, 0], plant: 0, hipsAt: hipsF(-12, [0, 0, 0]), ...stand(-12, [0.08, 0.05, 10], [-0.12, -0.1, -30], 6),
  armL: [[-0.98, 0.02, 0.1], [-0.99, 0.04, 0.1], 0, 0], armR: [[0.16, -0.98, 0], [0.12, -0.99, 0.06], 0, 0], handL: [null, 0, 0.3, 0.3], handR: EASY, clavR: [0, 0], clavL: [4, 0],
};
const lerp3 = (a, b, k) => unit([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]);
// turning on her toes: the body turned `turn`; each foot [right, ahead, lift] where it stands, its toes the way she faces;
// the left arm `fold` of the way folded level before her, the right arm `drop` of the way down from level
const whirl = (turn, R, L, fold, drop, heel = 26) => ({
  turn, hips: [0, 0, 0], chest: [-4, 0, 0], head: [0, -14, 0], plant: 0, hipsAt: hipsF(turn, [(R[0] + L[0]) / 2, 0, (R[1] + L[1]) / 2]),
  footR: { at: along(turn, R[1], R[0]), turn: 8, pitch: heel + (R[2] ? 20 : 0), lift: R[2] || 0 }, footL: { at: along(turn, L[1], L[0]), turn: -8, pitch: heel + (L[2] ? 20 : 0), lift: L[2] || 0 },
  armL: [lerp3([-0.98, 0.02, 0.1], [-0.7, 0, 0.7], fold), lerp3([-0.99, 0.04, 0.1], [0.5, 0, 0.85], fold), 0, 0], armR: [lerp3([0.97, 0, 0.1], [0.16, -0.98, 0], drop), lerp3([0.98, 0.05, 0.1], [0.12, -0.99, 0.06], drop), 0, 0],
  handL: OPEN, handR: drop > 0.5 ? EASY : OPEN, clavR: [0, 0], clavL: [2, 0],
});
const L3_BODY = [
  [0.00, { ...WIDE_RIGHT, turn: -15 }, 1], [0.07, { ...WIDE_RIGHT, turn: -15 }],
  [0.105, { ...WIDE_RIGHT, turn: 5, hips: [4, 0, 0], chest: [8, 6, 4], head: [2, 0, 0], hipsAt: hipsF(5, [-0.04, -0.24, 0]), ...stand(5, [0.3, 0.22, 45], [-0.4, -0.3, -30]),
    armL: [[-0.95, -0.1, 0.25], [-0.9, 0, 0.4], 0, 0], armR: [[0.6, -0.75, -0.2], [0.7, -0.7, -0.1], 0, 0] }],
  [0.135, { turn: 38, hips: [22, 0, 8], chest: [42, 12, 12], head: [14, -20, 0], plant: 0, hipsAt: hipsF(38, [0.06, -0.32, 0.05]), ...stand(38, [0.28, 0.2, 70], [-0.25, 0.05, 20], 6),
    armL: [toBody([-0.95, -0.2, 0.2], 38), toBody([-0.97, -0.1, 0.2], 38), 0, 0], armR: [[0.4, -0.75, -0.5], [0.3, -0.7, -0.65], 0, 0], handL: OPEN, handR: GRIP, clavR: [0, -8], clavL: [0, 8] }],
  [0.19, { turn: 62, hips: [26, 0, 10], chest: [48, 14, 14], head: [16, -30, 0], plant: 0, hipsAt: hipsF(62, [0.08, -0.36, 0.12]), ...stand(62, [0.28, 0.2, 80], [-0.14, 0.42, 35], 6),
    armL: [toBody([-0.95, -0.15, 0.25], 62), toBody([-0.97, -0.05, 0.2], 62), 0, 0], armR: [[0.35, -0.7, -0.6], [0.2, -0.6, -0.75], 0, 0], handL: OPEN, handR: GRIP, clavR: [0, -10], clavL: [0, 10] }],
  [0.215, { turn: 36, hips: [10, 0, 4], chest: [16, -6, 4], head: [4, -10, 0], plant: 0, hipsAt: hipsF(36, [0, -0.14, 0.24]), ...stand(36, [0.22, 0.24, 50], [-0.14, 0.42, 15], 14),
    armL: [toBody([-0.97, -0.1, 0.2], 36), toBody([-0.98, 0, 0.15], 36), 0, 0], armR: [[0.5, -0.8, -0.2], [0.6, -0.6, 0.4], 0, 0], handL: OPEN, handR: GRIP, clavR: [0, 0], clavL: [0, 4] }],
  [0.24, { ...whirl(6, [0.14, 0.36], [-0.12, 0.42], 0, 0, 20), armR: [[0.8, -0.5, 0.2], [0.9, -0.3, 0.25], 0, 0], handR: GRIP }],
  [0.267, whirl(0, [0.1, 0.4], [-0.1, 0.42], 0.3, 0)],
  [0.30, whirl(-34, [0.1, 0.4], [-0.14, 0.36, 0.07], 0.9, 0.6)],
  [0.335, whirl(-90, [0.1, 0.4], [0.02, 0.26], 1, 0.9)],
  [0.37, whirl(-140, [0.16, 0.3, 0.07], [0.02, 0.26], 1, 1)],
  [0.405, whirl(-185, [-0.04, 0.42], [0.02, 0.26], 1, 1)],
  [0.45, whirl(-235, [-0.04, 0.42], [-0.16, 0.3, 0.07], 0.95, 1)],
  [0.49, whirl(-270, [-0.04, 0.42], [-0.12, 0.5], 0.8, 1)],
  [0.52, whirl(-300, [-0.04, 0.42], [-0.14, 0.46], 0.55, 1, 20)],
  [0.555, whirl(-332, [0.0, 0.4], [-0.16, 0.36], 0.3, 1, 14)],
  [0.595, whirl(-358, [0.06, 0.2], [-0.14, 0.1], 0.1, 1, 10)],
  [0.64, TALL, 1], [1.25, TALL, 1],
  [1.45, { ...STANCE, turn: STANCE.turn - 360 }],
];
const L3_BLADE = {
  grip: [[0, [0.50, 0.95, 0.18], 1], [0.07, [0.50, 0.95, 0.18]], [0.105, [0.5, 0.9, 0.02]], [0.14, [0.34, 0.84, -0.3]], [0.18, [0.2, 0.84, -0.42]], [0.20, [0.3, 0.82, -0.2]], [0.217, [0.36, 0.8, 0.08]], [0.233, [0.42, 0.86, 0.2]],
    [0.25, [0.8, 1.2, 0.16]], [0.267, [0.9, 1.36, 0.1]]],
  dirs: [[0, [0.72, -0.65, 0.22], 1], [0.07, [0.72, -0.65, 0.22]], [0.105, [0.75, -0.6, -0.15]], [0.135, [0.7, -0.45, -0.55]], [0.15, [0.75, -0.28, -0.6]], [0.167, [0.86, -0.1, -0.5]], [0.183, [1, 0, -0.1]], [0.20, [0.7, 0.45, 0.5]],
    [0.217, [0.05, 0.98, 0.2]], [0.233, [-0.97, 0.1, 0.2]], [0.25, [0.1, -0.95, -0.2]], [0.267, [0.9, 0.1, 0.1]]],
};
// the thrown blade by itself: [to her right, up, ahead of her] m in the terms of the way the strike goes, and how many turns it has spun, flat
const L3_FLY = [[0.267, [0.9, 1.3, 0.1, 0]], [0.29, [1.5, 0.5, -0.3, 0.3]], [0.315, [1.95, 0.5, 1.1, 0.65]], [0.34, [1.6, 0.8, 2.5, 1.0]], [0.375, [1.1, 1.0, 3.1, 1.45]], [0.55, [-0.3, 1.0, 3.05, 3.1]], [0.9, [-0.6, 1.0, 3.0, 4.6]], [1.45, [-0.6, 1.0, 3.0, 5.6]]];
const flown = v => ({ on: 'air', side: v[0], height: v[1], ahead: v[2], spin: v[3], radius: 0, tilt: 0 });
const L3_THROWN = 0.267;
const L3 = t0 => {
  const t = sincePress(t0), body = flow(L3_BODY, t);
  if (t >= L3_THROWN) return { ...body, sword: flown(curve(L3_FLY, t)) };
  const o = wield(body, L3_BLADE, t, fade(t, 0, 0.03) * 0 + 1);
  if (t > 0.17) o.sword.cut = true;
  return o;
};
// The fourth strike (attack, pressed 2.65 s from behind, 10.90 s from behind and above; the frames one by one). The
// blade is still spinning where the third left it.
// - to +0.12 the third strike's end. +0.13 to +0.20 the left foot takes a big step back and to her left, the right
//   stays; both arms go out level; she begins to turn to her left.
// - +0.20 to +0.235 the blade comes flying in from ahead, a thin straight line, hilt first, to her right hand held up
//   before her right shoulder (11.117 to 11.150 s).
// - +0.25 to +0.31 she comes on round to her left and down with it, the blade sweeping down past her left (+0.27),
//   pointing at the ground behind her (+0.285), to level across her knees (+0.31, 11.200 s): a deep crouch, her face
//   to the camera, both forearms folded before her chest.
// - +0.33 to +0.47 wound up, the weight far back on the bent left leg and the right leg long: bowed and rounded,
//   facing her left rear and the ground, the head turned back toward her front, both elbows folded across her, the
//   left over the right; the right hand low behind her left hip with the blade slanting up from it to her right
//   front, point up, and sinking a little as she holds (11.233 to 11.367 s).
// - +0.48 to +0.52 she uncoils to her right, the feet where they stand: the left leg straightens, the weight goes
//   onto the bent right leg, the blade swings level round her right side (+0.50 level at her right, +0.517 at her
//   right rear) and leaves the hand behind her (+0.525); it goes on round behind her and up her left side and over,
//   forward (a fan of fine lines from her left up over to the upper right, 11.467 to 11.533 s).
// - +0.565 on, the long stance, sliding forward a metre in it: the left leg straight out behind and to her left,
//   the right knee bent, the torso far forward with a straight back, the head down toward her front right; both arms
//   flung open (+0.58 to +0.60: the right level out at her right rear, the left out at her left rear and a little
//   down), then the left stays out level at her left and the right arm bends down by her hip (11.55 s on; 3.4 to
//   4.8 s). The blade spins by itself five to six metres ahead. At +2.18 it is at her back, glowing; she rises
//   slowly (to +2.6).
const BACK_L = [-0.4, -0.45, -62], FRONT_R = [0.08, 0.05, 12];      // where the feet stand from the step back on: [right, ahead, heading]
const REACH = {
  turn: 12, hips: [20, 0, 14], chest: [34, 6, 20], head: [12, 15, -8], plant: 0, hipsAt: hipsF(12, [0.14, -0.26, 0.06]), ...stand(12, FRONT_R, BACK_L),
  armL: [[-0.95, -0.05, 0.2], [-0.95, 0, 0.3], 0, 0], armR: [[0.3, -0.8, -0.5], [0.2, -0.9, 0.35], 0, 0], handL: OPEN, handR: EASY, clavR: [0, -6], clavL: [0, 0],
};
// (take 1, 2.80 to 3.50 s at every 0.05 s: +0.15 upright, the arms out; +0.20 turned to her left and upright, the right
// arm up before her to the blade, the left down; +0.25 bent forward and sinking, the left arm reaching ahead of her;
// +0.30 low, the blade level across her knees; +0.35 to +0.47 the crouch, her head at half her height and where she
// stood, the torso bowed but not flat, the blade upright at her left hip in the right hand, its point over her head;
// +0.50 rising and turning back to her right; +0.55 her back to the camera again and near upright, the blade let go
// low at her left rear; +0.60 upright, both arms flung out level; +0.65 on, the long stance.)
const WOUND = { hips: [2, 0, 0], spine: [[6, 0, 0], [12, 0, 0]], chest: [18, 0, 0], neck: [12, 30, 0], head: [6, 55, 0], plant: 0,
  armL: [[-0.3, -0.5, 0.8], [0.7, -0.1, 0.7], 0, 0], armR: [[0.3, -0.75, 0.6], [-0.6, -0.5, 0.6], 0, 0], handL: OPEN, handR: GRIP, clavR: [0, 12], clavL: [0, 12] };
const L4_BODY = [
  [0.00, { ...TALL, turn: -12 }, 1], [0.12, { ...TALL, turn: -12 }],
  [0.165, { turn: -28, hips: [2, 0, 0], chest: [2, -6, 0], head: [0, -10, 0], plant: 0, hipsAt: hipsF(-28, [-0.08, -0.08, -0.1]), ...stand(-28, FRONT_R, BACK_L),
    armL: [[-0.85, -0.5, 0], [-0.9, -0.4, 0.1], 0, 0], armR: [[0.95, -0.1, 0.1], [0.97, 0, 0.15], 0, 0], handL: OPEN, handR: OPEN, clavR: [0, 0], clavL: [0, 0] }],
  [0.205, { turn: -62, hips: [4, 0, 0], chest: [4, -10, 0], head: [-4, 20, 0], plant: 0, hipsAt: hipsF(-62, [-0.1, -0.1, -0.12]), ...stand(-62, FRONT_R, BACK_L),
    armL: [[-0.4, -0.9, 0], [-0.4, -0.9, 0.15], 0, 0], armR: [[0.7, 0.4, 0.6], [0.5, 0.6, 0.6], 0, 0], handL: OPEN, handR: OPEN, clavR: [6, 6], clavL: [0, 0] }],
  [0.25, { turn: -112, hips: [16, 0, 0], chest: [26, -8, 0], head: [4, 10, 0], plant: 0, hipsAt: hipsF(-112, [-0.06, -0.2, -0.06]), ...stand(-112, FRONT_R, BACK_L),
    armL: [[-0.5, -0.2, 0.84], [-0.3, -0.1, 0.95], 0, 0], armR: [[0.5, 0.3, 0.8], [0.2, 0.6, 0.77], 0, 0], handL: OPEN, handR: GRIP, clavR: [4, 8], clavL: [0, 8] }],
  [0.30, { ...WOUND, turn: -160, hips: [6, 0, 0], chest: [20, 0, 0], head: [6, 20, 0], hipsAt: hipsF(-160, [-0.05, -0.36, -0.04]), ...stand(-160, FRONT_R, BACK_L),
    armL: [[-0.4, -0.6, 0.7], [0.6, -0.2, 0.75], 0, 0], armR: [[0.4, -0.7, 0.6], [-0.5, -0.4, 0.75], 0, 0] }],
  [0.35, { ...WOUND, turn: -150, hipsAt: hipsF(-150, [-0.05, -0.42, -0.04]), ...stand(-150, FRONT_R, BACK_L) }, 1],
  [0.47, { ...WOUND, turn: -148, hipsAt: hipsF(-148, [-0.05, -0.44, -0.04]), ...stand(-148, FRONT_R, BACK_L) }, 1],
  [0.51, { turn: -85, hips: [14, 0, 0], chest: [26, 14, 0], head: [8, 20, 0], plant: 0, hipsAt: hipsF(-85, [-0.03, -0.32, -0.03]), ...stand(-85, FRONT_R, BACK_L),
    armL: [[-0.6, -0.5, 0.6], [0.2, -0.4, 0.9], 0, 0], armR: [[0.5, -0.7, 0.5], [-0.3, -0.6, 0.74], 0, 0], handL: OPEN, handR: GRIP, clavR: [0, 8], clavL: [0, 6] }],
  [0.555, { turn: -12, hips: [8, 0, 0], chest: [14, 16, 0], head: [4, 0, 0], plant: 0, hipsAt: hipsF(-12, [0, -0.2, -0.05]), ...stand(-12, FRONT_R, BACK_L),
    armL: [[-0.85, -0.4, 0.3], [-0.8, -0.3, 0.5], 0, 0], armR: [[0.2, -0.75, -0.6], [-0.4, -0.7, -0.55], 0, 0], handL: OPEN, handR: OPEN, clavR: [0, -8], clavL: [0, 0] }],
  [0.605, { ...REACH, turn: 6, hips: [2, 0, 0], chest: [0, 4, 0], head: [0, 0, 0], hipsAt: hipsF(6, [0.04, -0.1, 0]), armL: [[-0.9, -0.1, -0.4], [-0.92, -0.05, -0.35], 0, 0], armR: [[0.9, 0, -0.42], [0.92, 0.02, -0.38], 0, 0], handR: OPEN }],
  [0.66, { ...REACH, hips: [12, 0, 5], chest: [20, 6, 6], head: [6, 10, 0], hipsAt: hipsF(12, [0.08, -0.18, 0.03]), armL: [[-0.92, -0.1, -0.2], [-0.95, -0.05, -0.1], 0, 0], armR: [[0.75, -0.4, -0.5], [0.7, -0.55, -0.3], 0, 0], handR: OPEN }],
  [0.74, REACH, 1], [2.25, { ...REACH, hipsAt: hipsF(12, [0.14, -0.28, 0.06]) }, 1],
  [2.6, { ...STANCE }, 1],
];
const L4_BLADE = {
  grip: [[0.20, [0.35, 1.5, 0.4]], [0.235, [0.3, 1.5, 0.35]], [0.265, [0, 1.3, 0.1]], [0.285, [0.1, 0.85, -0.1]], [0.31, [0.2, 0.55, -0.1]], [0.35, [0.28, 0.5, -0.08], 1], [0.47, [0.28, 0.48, -0.08], 1],
    [0.50, [0.1, 0.52, -0.4]], [0.525, [-0.3, 0.56, -0.45]], [0.55, [-0.55, 0.6, -0.25]]],
  dirs: [[0.20, [0.55, 0.45, 0.7]], [0.235, [0.55, 0.45, 0.7]], [0.255, [-0.3, 0.6, 0.6]], [0.27, [-0.9, 0.1, 0.1]], [0.285, [-0.8, -0.3, -0.4]], [0.31, [1, 0, 0.1]], [0.35, [0.15, 0.95, 0.25], 1], [0.47, [0.2, 0.94, 0.25], 1],
    [0.50, [0.5, 0.3, -0.8]], [0.525, [-0.5, -0.1, -0.86]], [0.55, [-0.6, -0.75, -0.2]]],
};
// the blade thrown the second time: round behind her, up her left side and over, to spin far ahead
const L4_FLY = [[0.545, [-0.7, 0.4, -0.4, 0]], [0.565, [-1.2, 0.5, -0.1, 0.3]], [0.59, [-1.3, 1.1, 0.6, 0.7]], [0.62, [-1.0, 1.7, 1.8, 1.2]], [0.655, [-0.3, 1.9, 3.4, 1.8]], [0.72, [0, 1.6, 4.8, 2.9]], [0.84, [0, 1.3, 5.5, 4.4]], [1.3, [0, 1.2, 5.6, 8]], [2.2, [0, 1.2, 5.6, 11.5]]];
const L4_TAKEN = 0.235, L4_THROWN = 0.545, L4_BACK = 2.18;
// `far`: where the blade spins as the strike begins ([right, up, ahead] of her), and `lead`: how far into the strike its body begins (a press out of the long stance is in it already)
const fourth = (t0, far, lead = 0) => {
  const t = sincePress(t0) + lead, body = lead ? mixPose(REACH, flow(L4_BODY, t), fade(t - lead, 0, 0.1)) : flow(L4_BODY, t);
  if (t >= L4_BACK) return { ...body, sword: { on: 'back' } };
  if (t >= L4_THROWN) { const o = { ...body, sword: flown(curve(L4_FLY, t)) }; if (t < 0.7) o.sword.cut = true; return o; }
  if (t < 0.20) return { ...body, sword: flown([far[0], far[1], far[2], 5 + t * 2]) };
  const o = wield(body, L4_BLADE, t, fade(t, 0.19, 0.235));
  if (t < L4_TAKEN) {      // flying in, hilt first, along its own line
    const k = (t - 0.20) / (L4_TAKEN - 0.20), g = bladeAt(L4_BLADE, t).grip, from = [far[0], far[1], far[2]], at = from.map((v, i) => v + (g[i] - v) * k * k);
    o.sword = { on: 'fly', grip: toBody(at, o.turn || 0), dir: o.sword.dir }; o.handR = OPEN;
  } else if (t > 0.49) o.sword.cut = true;
  return o;
};
const L4 = t => fourth(t, [-0.55, 1.0, 3.0]);
// (a press after the fourth begins the first strike again: HUMAN-FEEDBACK.md C6)
const SPREAD = (yaw, lean = 6) => ({ hips: [lean, yaw, 0], chest: [lean + 4, yaw, 0], head: [0, 0, 0], plant: true,
  armR: [[0.96, -0.18, 0.2], [0.98, -0.1, 0.15]], armL: [[-0.96, -0.18, 0.2], [-0.98, -0.1, 0.15]],
  legR: [[0.26, -0.95, 0.16], [0.08, -0.99, -0.1]], legL: [[-0.22, -0.96, -0.14], [-0.06, -0.98, -0.18]] });
// ---- the kicks: the heavy button never takes the blade off her back ------------------------------------------------------
// A body that tumbles is written in its own terms: `pyr` is how the trunk is turned ([pitch, yaw, roll]: 180 of pitch is
// upside down with her belly to the rear), `curl` rounds chest and head further forward, and arms and legs are lines
// [right, up, forward] of the trunk itself (a straight leg is [0, -1, 0] however she is turned).
const rot = (pyr, v) => {
  const a = pyr[2] * Math.PI / 180, p = pyr[0] * Math.PI / 180, w = pyr[1] * Math.PI / 180;
  let x = v[0] * Math.cos(a) + v[1] * Math.sin(a), y = -v[0] * Math.sin(a) + v[1] * Math.cos(a), z = v[2];
  [y, z] = [y * Math.cos(p) - z * Math.sin(p), y * Math.sin(p) + z * Math.cos(p)];
  return [x * Math.cos(w) + z * Math.sin(w), y, -x * Math.sin(w) + z * Math.cos(w)];
};
const NO_BLADE = { on: 'back', put: true };
const LEG = { straight: [[0.05, -1, 0], [0.05, -1, 0]], tuck: [[0.15, -0.25, 0.95], [0.05, -0.9, -0.4]], half: [[0.1, -0.75, 0.65], [0.05, -0.85, -0.5]], vee: [[0.6, -0.8, 0], [0.6, -0.8, 0]], trail: [[0.08, -0.9, -0.4], [0.05, -0.75, -0.65]] };
const ARM = { over: [[0.14, 1, 0.05], [0.1, 1, 0.05]], out: [[1, 0, 0], [1, 0.03, 0.05]], down: [[0.2, -0.95, 0.1], [0.15, -0.95, 0.25]], in: [[0.3, -0.8, 0.5], [-0.2, 0.2, 0.95]], low: [[0.7, -0.7, 0], [0.75, -0.6, 0.2]], vee: [[0.55, 0.83, 0], [0.6, 0.8, 0]], open: [[0.75, -0.6, 0.2], [0.8, -0.55, 0.2]], fore: [[0.2, 0.3, 0.93], [0.1, 0.6, 0.8]] };
const side = (l, s) => l.map(d => [d[0] * s, d[1], d[2]]);
// the body turned `pyr`, limbs by name or as lines of the trunk ({ R, L } where the two sides differ), the hips `at` from where they rest
function tumble(pyr, legs, arms, at = [0, 0, 0], curl = 0, extra = {}) {
  const pick = (T, v, s) => { const l = typeof v === 'string' ? T[v] : v; return side(l, s).map(d => rot(pyr, unit(d))); };
  const lr = v => v && v.R ? [v.R, v.L] : [v, v], [lR, lL] = lr(legs), [aR, aL] = lr(arms), toe = rot(pyr, unit([0, -0.85, 0.5]));
  return { hips: pyr, chest: [pyr[0] + curl, pyr[1], pyr[2]], head: [pyr[0] + curl * 1.4, pyr[1], pyr[2]], hipsAt: at, plant: 0,
    legR: [...pick(LEG, lR, 1), toe], legL: [...pick(LEG, lL, -1), toe], armR: [...pick(ARM, aR, 1), 0, 0], armL: [...pick(ARM, aL, -1), 0, 0],
    handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: NO_BLADE, ...extra };
}
// one foot held where it stands on the paving ([right, ahead] of the way the move goes, m) under a body turned `turn`
const held = (turn, at, pitch = 20) => ({ at: along(turn, at[1], at[0]), turn: 0, pitch, knee: [0, 0, 1] });

// The plain heavy (attack, pressed 40.84 s, from behind and above; again at 37.66 and 43.66 s; the frames one by one).
// The katana stands at her back throughout. She turns to her left all the way, twice round and a little more:
// - +0.13 to +0.21 a crouch in a wide stance, her back to the camera, and both arms thrown out to the sides.
// - +0.23 to +0.33 the arms go up and fold in; she turns onto the left leg, the right knee coming up (a quarter round
//   at +0.27, half at +0.33).
// - +0.34 to +0.48 the first kick, the left foot on the ground: the right leg straight out, toes pointed, sweeps round
//   low and level, the torso leaning away from it, the left arm going straight up (41.267 to 41.317 s).
// - +0.49 to +0.55 once round, her back to the camera again: she leaves the ground, both arms up, the right leg folding.
// - +0.56 to +0.66 in the air, the body tipped near level, face down, arms and legs spread, turning.
// - +0.68 to +0.76 the second kick, in the air: the left leg shoots out high, over the height of her head, the body
//   leaning back away from it, the right leg tucked, the arms spread.
// - +0.78 to +0.88 the leg swings down and round; she comes down upright, the left leg long under her.
// - +0.89 to +0.95 she lands on the left leg, the right knee up, still turning (twice round).
// - +0.96 to +1.13 on the left leg the right leg reaches out once more at her right, from high to low, with a low fan
//   of the air's distortion beside it.
// - +1.16 to +1.26 both feet down, she rises; the stance by +1.45.
// She travels 0.55 m by +0.4 s, 0.9 by +0.6, 3.0 by +1.0 and 4.2 in all (the camera's own way).
const H_L = [-0.36, -0.05], H_L2 = [-0.05, 0];      // where the left foot stands for the first kick, and where it lands
const hTorso = (turn, lean, o) => ({ turn, plant: 0, clavR: [0, 0], clavL: [0, 0], handR: OPEN, handL: OPEN, sword: NO_BLADE, hips: [4, 0, lean * 0.7], chest: [4, 0, lean], head: [0, 0, lean * 0.3], ...o });
const hArms = (R, L) => ({ armR: [...side(typeof R === 'string' ? ARM[R] : R, 1).map(unit), 0, 0], armL: [...side(typeof L === 'string' ? ARM[L] : L, -1).map(unit), 0, 0] });
const hOnLeft = (turn, at, drop, legR, lean, arms, pitch = 25) => hTorso(turn, lean, { hipsAt: hipsF(turn, [at[0] + 0.04, drop, at[1] - 0.02]), footL: held(turn, at, pitch), legR: [...legR.map(unit), unit([legR[1][0], legR[1][1] - 0.2, legR[1][2] + 0.3])], ...arms });
const H1_KEYS = [
  [0.00, { ...STANCE }],
  [0.14, hTorso(0, 0, { hips: [14, 0, 0], chest: [22, 0, 0], head: [6, 0, 0], hipsAt: [0, -0.3, 0], ...stand(0, [0.38, 0.05, 30], [H_L[0], H_L[1], -30]), ...hArms('low', 'low') })],
  [0.20, hTorso(0, 0, { hips: [12, 0, 0], chest: [18, 0, 0], head: [4, 0, 0], hipsAt: [0, -0.3, 0], ...stand(0, [0.38, 0.05, 30], [H_L[0], H_L[1], -30]), ...hArms([[0.97, 0.1, -0.1], [0.98, 0.15, 0]], [[0.97, 0.1, -0.1], [0.98, 0.15, 0]]) })],
  [0.24, hTorso(-20, 0, { hipsAt: hipsF(-20, [-0.2, -0.2, 0]), ...stand(-20, [0.36, 0.05, 10], [H_L[0], H_L[1], -40], 10), ...hArms('vee', 'vee') })],
  [0.28, hOnLeft(-85, H_L, -0.08, [[0.3, -0.3, 0.9], [0.1, -0.95, -0.2]], 0, hArms('in', 'in'))],
  [0.33, hOnLeft(-140, H_L, -0.06, [[0.4, -0.25, 0.88], [0.2, -0.9, -0.3]], -8, hArms('in', 'in'))],
  [0.37, hOnLeft(-180, H_L, -0.1, [[0.9, -0.4, 0.2], [0.92, -0.38, 0.1]], -34, hArms([[0.5, -0.2, 0.84], [0.3, 0, 0.95]], [[0.4, 0.85, 0.3], [0.2, 0.97, 0.1]]))],
  [0.42, hOnLeft(-225, H_L, -0.12, [[0.95, -0.3, 0], [0.96, -0.28, 0]], -44, hArms([[0.6, -0.3, 0.74], [0.5, -0.1, 0.86]], [[0.2, 0.97, 0.1], [0.1, 0.99, 0]]))],
  [0.47, hOnLeft(-275, H_L, -0.1, [[0.9, -0.28, -0.3], [0.92, -0.26, -0.28]], -40, hArms([[0.7, 0, 0.7], [0.6, 0.3, 0.74]], [[0.1, 0.99, 0], [0.05, 1, 0]]))],
  [0.515, hOnLeft(-330, H_L, -0.02, [[0.6, -0.6, -0.5], [0.3, -0.9, -0.3]], -14, hArms('vee', 'vee'), 45)],
  [0.56, { turn: -372, ...tumble([10, 0, 0], { R: 'half', L: 'straight' }, 'vee', [-0.3, 0.22, 0.05]) }],
  [0.61, { turn: -430, ...tumble([48, 0, 0], 'tuck', 'out', [-0.15, 0.5, 0.1]) }],
  [0.66, { turn: -495, ...tumble([55, 0, 15], 'tuck', 'out', [0, 0.62, 0.1]) }],
  [0.70, { turn: -548, ...tumble([10, 0, 58], { R: 'tuck', L: [[0.9, -0.4, 0.1], [0.92, -0.38, 0.1]] }, 'out', [0, 0.62, 0.05]) }],
  [0.76, { turn: -592, ...tumble([6, 0, 50], { R: 'tuck', L: [[0.86, -0.5, 0.15], [0.88, -0.46, 0.15]] }, 'out', [0, 0.5, 0.05]) }],
  [0.81, { turn: -628, ...tumble([4, 0, 20], { R: 'tuck', L: [[0.4, -0.9, 0.1], [0.3, -0.95, 0.05]] }, 'open', [0, 0.32, 0.02]) }],
  [0.87, { turn: -662, ...tumble([2, 0, 0], { R: 'half', L: 'straight' }, 'open', [0, 0.1, 0]) }],
  [0.92, hOnLeft(-692, H_L2, -0.06, [[0.3, -0.4, 0.86], [0.1, -0.95, -0.2]], 0, hArms('open', 'open'))],
  [0.99, hOnLeft(-712, H_L2, -0.05, [[0.5, 0.15, 0.85], [0.3, -0.7, 0.6]], -8, hArms('open', 'open'))],
  [1.04, hOnLeft(-722, H_L2, -0.06, [[0.72, 0.3, 0.6], [0.75, 0.32, 0.55]], -20, hArms('open', [[0.7, -0.2, 0.2], [0.8, 0, 0.3]]))],
  [1.08, hOnLeft(-729, H_L2, -0.1, [[0.97, -0.08, 0.15], [0.98, -0.06, 0.12]], -24, hArms('open', [[0.8, -0.1, 0.1], [0.85, 0.1, 0.2]]))],
  [1.125, hOnLeft(-735, H_L2, -0.16, [[0.75, -0.62, -0.1], [0.72, -0.68, -0.1]], -14, hArms('open', 'open'))],
  [1.17, hTorso(-730, 0, { hips: [10, 0, 0], chest: [14, 0, 0], hipsAt: hipsF(-730, [0.1, -0.22, 0]), ...stand(-730, [0.34, -0.06, 20], [H_L2[0], H_L2[1], -20]), ...hArms('open', 'open') })],
  [1.26, hTorso(-712, 0, { hipsAt: hipsF(-712, [0.08, -0.04, 0]), ...stand(-712, [0.22, -0.04, 15], [H_L2[0], H_L2[1], -15]), ...hArms('down', 'down') })],
  [1.45, { ...STANCE, turn: STANCE.turn - 720 }],
];
const kicking = (o, t, spans) => { for (const [a, b, leg] of spans) if (t >= a && t < b) o.kick = leg; return o; };
const H1 = t0 => { const t = sincePress(t0); return kicking({ ...flow(H1_KEYS, t), sword: NO_BLADE }, t, [[0.36, 0.52, 'R'], [0.68, 0.84, 'L'], [1.02, 1.15, 'R']]); };

// The jump heavy is two presses: one with the jump, which throws her up, and one in the air, which brings her down.
// The launch (attack, pressed 23.76 s from behind, 27.30 s from before, 32.72 s from the side): to +0.11 a deep crouch
// and a small hop, the arms rising; +0.14 to +0.21 the arms are thrown forward and she dives; +0.24 to +0.31 the body
// pitches over, the hands toward the ground; +0.34 to +0.41 half a front flip: upside down just over the ground,
// tucked, her head a hand over the paving; +0.44 to +0.51 the left leg whips straight up, the right bent, a band of the
// air's distortion upright beside it; from there she goes up, still upside down, and comes over (+0.54 to +0.67);
// +0.71 to +0.87 crouched upright in the air, the knees drawn up, still rising; +0.91 to +1.01 the body stretches out;
// +1.04 on, the top, at the height of the roofs: upright, the arms spread level, the legs together and straight.
const LAUNCH_KEYS = [
  [0.00, { ...STANCE, turn: 0 }],
  [0.08, { turn: 0, hips: [22, 0, 0], chest: [38, 0, 0], head: [10, 0, 0], plant: 0, hipsAt: [0, -0.36, 0], ...stand(0, [0.2, 0.05, 15], [-0.2, -0.05, -15]), ...hArms([[0.3, -0.7, -0.6], [0.2, -0.9, -0.3]], [[0.3, -0.7, -0.6], [0.2, -0.9, -0.3]]), handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: NO_BLADE }],
  [0.15, tumble([6, 0, 0], 'straight', 'fore', [0, 0.14, 0.02], 4)],
  [0.21, tumble([30, 0, 0], 'trail', 'fore', [0, 0.16, 0.12], 8)],
  [0.27, tumble([92, 0, 0], 'trail', 'over', [0, 0.1, 0.3], 10)],
  [0.32, tumble([142, 0, 0], 'half', 'over', [0, 0.05, 0.42], 12)],
  [0.375, tumble([180, 0, 0], 'tuck', 'over', [0, 0.02, 0.46], 12)],
  [0.47, tumble([188, 0, 0], { R: 'tuck', L: 'straight' }, 'over', [0, 0.06, 0.48], 6)],
  [0.52, tumble([200, 0, 0], { R: 'tuck', L: 'straight' }, 'over', [0, 0.06, 0.4], 6)],
  [0.60, tumble([268, 0, 0], 'half', 'open', [0, 0.04, 0.2], 14)],
  [0.69, tumble([345, 0, 0], 'tuck', 'in', [0, 0, 0.05], 26)],
  [0.84, tumble([352, 0, 0], 'tuck', 'in', [0, 0, 0], 22)],
  [0.95, tumble([360, 0, 0], 'straight', 'open', [0, 0, 0], -2)],
  [1.05, tumble([360, 0, 0], 'straight', 'out', [0, 0, 0], -4), 1], [1.3, tumble([360, 0, 0], 'straight', 'out', [0, 0, 0], -4), 1],
];
const LAUNCH = t0 => { const t = sincePress(t0); return kicking({ turn: 0, ...flow(LAUNCH_KEYS, t), sword: NO_BLADE }, t, [[0.41, 0.56, 'L']]); };
// The dive (the second press: 24.79, 28.46, 33.63 s): +0.14 she tucks; +0.21 she is over, head down; +0.28 to +0.34 a
// tucked ball, turning; +0.38 to +0.54 head down, the legs straight up and together, the arms down ahead of her head,
// falling fast; the hands strike 0.66 s after the press.
const DIVE_KEYS = [
  [0.00, tumble([0, 0, 0], 'straight', 'out', [0, 0, 0], -4), 1], [0.11, tumble([0, 0, 0], 'straight', 'out', [0, 0, 0], -4)],
  [0.16, tumble([24, 0, 0], 'tuck', 'in', [0, 0, 0], 30)],
  [0.21, tumble([150, 0, 0], 'tuck', 'in', [0, 0, 0], 30)],
  [0.27, tumble([196, 0, 0], 'tuck', 'in', [0, 0, 0], 34)],
  [0.34, tumble([184, 0, 0], 'tuck', 'in', [0, 0, 0], 24)],
  [0.39, tumble([180, 0, 0], 'straight', 'over', [0, 0, 0], 0), 1], [1.6, tumble([180, 0, 0], 'straight', 'over', [0, 0, 0], 0), 1],
];
const DIVE = t => ({ turn: 0, ...flow(DIVE_KEYS, t), sword: NO_BLADE });
// Out of it (the strike at 25.45 s): to +0.35 a handstand where her hands struck, the legs up together; +0.38 to +0.48
// the legs part to a wide V; +0.52 to +0.75 she goes over to her left as in a cartwheel, the left foot down first
// (+0.65 to +0.72) and then the right (+0.82 to +0.88); +0.92 to +1.08 she rises, turning back the way she faced;
// the stance at +1.12. (Upside down with her belly to the rear is the same as turned half round and rolled half over:
// from there the cartwheel is the roll coming back to nothing.)
const UP_ON_HANDS = 0.26;      // how far over their rest the hips are when she stands on her hands, m
const DIVELAND_KEYS = [
  [0.00, tumble([0, 180, 180], 'straight', [[0.14, 1, 0.05], [0.16, 0.95, 0.25]], [0, UP_ON_HANDS - 0.14, 0])],
  [0.08, tumble([0, 180, 180], 'straight', 'over', [0, UP_ON_HANDS, 0]), 1], [0.35, tumble([0, 180, 180], 'straight', 'over', [0, UP_ON_HANDS, 0]), 1],
  [0.46, tumble([0, 180, 180], 'vee', 'over', [0, UP_ON_HANDS, 0])],
  [0.53, tumble([0, 180, 225], { R: 'vee', L: [[0.75, -0.66, 0], [0.75, -0.66, 0]] }, 'over', [-0.15, UP_ON_HANDS - 0.1, 0])],
  [0.62, tumble([0, 180, 280], { R: 'vee', L: [[0.8, -0.6, 0], [0.6, -0.8, 0]] }, { R: 'vee', L: 'over' }, [-0.35, -0.12, 0])],
  [0.71, tumble([0, 180, 325], { R: [[0.5, -0.86, 0], [0.4, -0.9, 0]], L: [[0.5, -0.86, 0], [0.2, -0.98, 0]] }, 'vee', [-0.5, -0.14, 0])],
  [0.8, { turn: 0, hips: [16, 180, 0], chest: [30, 180, 0], head: [8, 180, 0], plant: 0, hipsAt: [-0.62, -0.36, 0], footL: { at: [-0.42, 0.02], turn: 200 }, footR: { at: [-0.95, -0.02], turn: 160 }, ...hArms('open', 'open'), handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: NO_BLADE }],
  [0.96, { turn: 0, hips: [12, 270, 0], chest: [22, 270, 0], head: [4, 300, 0], plant: 0, hipsAt: [-0.4, -0.3, 0], footL: { at: [-0.2, -0.06], turn: 300 }, footR: { at: [-0.5, 0.04], turn: 260 }, ...hArms('down', 'down'), handR: OPEN, handL: OPEN, clavR: [0, 0], clavL: [0, 0], sword: NO_BLADE }],
  [1.15, { ...STANCE, turn: STANCE.turn, hips: [STANCE.hips[0], STANCE.hips[1] + 360, STANCE.hips[2]], spine: STANCE.spine.map(q => [q[0], q[1] + 360, q[2]]), chest: [STANCE.chest[0], STANCE.chest[1] + 360, STANCE.chest[2]], neck: [STANCE.neck[0], STANCE.neck[1] + 360, STANCE.neck[2]], head: [STANCE.head[0], STANCE.head[1] + 360, STANCE.head[2]] }],
];
const DIVELAND = t => ({ ...flow(DIVELAND_KEYS, t), sword: NO_BLADE });
const AIRBASE = { hipsAt: [0, 0.02, 0], legR: [[0.12, -0.80, 0.58], [0.04, -0.72, -0.69]], legL: [[-0.10, -0.96, -0.26], [-0.04, -0.80, -0.6]] };
const A1 = [
  [0.00, { ...AIRBASE, hips: [0, 30, 0], chest: [0, 60, 0], head: [0, -20, 0], armR: [[0.86, 0.2, -0.46], [0.6, 0.5, -0.62]], armL: [[-0.6, -0.5, 0.6], [-0.3, -0.3, 0.9]], sword: HAND([0.7, 0.5, -0.5]) }],
  [0.14, { ...AIRBASE, hips: [10, -20, 0], chest: [16, -50, 0], head: [6, 14, 0], armR: [[-0.3, -0.2, 0.93], [-0.85, -0.2, 0.48]], armL: [[-0.75, -0.4, -0.5], [-0.7, -0.3, -0.64]], sword: HAND([-0.95, -0.1, 0.3]) }],
  [0.45, { ...AIRBASE, hips: [8, -30, 0], chest: [12, -60, 0], head: [4, 20, 0], armR: [[-0.6, -0.4, 0.7], [-0.9, -0.3, -0.3]], armL: [[-0.7, -0.5, -0.5], [-0.6, -0.5, -0.62]], sword: HAND([-0.75, -0.3, -0.6]) }],
];
const A2 = [
  [0.00, A1[2][1]],
  [0.14, { ...AIRBASE, hips: [0, 24, 0], chest: [-6, 56, 0], head: [-4, -18, 0], armR: [[0.7, 0.5, 0.5], [0.76, 0.64, 0.0]], armL: [[-0.6, -0.6, 0.5], [-0.4, -0.4, 0.82]], sword: HAND([0.6, 0.8, -0.1]) }],
  [0.45, { ...AIRBASE, hips: [2, 34, 0], chest: [0, 66, 0], head: [0, -24, 0], armR: [[0.86, 0.3, -0.4], [0.6, 0.5, -0.62]], armL: [[-0.6, -0.6, 0.5], [-0.4, -0.4, 0.82]], sword: HAND([0.5, 0.6, -0.62]) }],
];
const A3 = [
  [0.00, A2[2][1]],
  [0.20, { ...AIRBASE, ...SPREAD(-180, 0), plant: false, sword: flown([0, 1.1, 1.0, 0.6]) }],
  [0.42, { ...AIRBASE, ...SPREAD(-360, 0), plant: false, sword: flown([0, 1.1, 1.0, 1.8]) }],
  [0.60, { ...FALL, hips: [4, -360, 0], chest: [8, -360, 0], sword: HAND([0.2, -0.9, 0.35]) }],
];
const COUNTER = [
  [0.00, STANCE], [0.10, L1(0.15)], [0.22, L2(0.13)], [0.34, { ...SPREAD(-180), sword: flown([0, 1.2, 1.2, 0.6]) }],
  [0.46, { ...SPREAD(-360), sword: flown([0, 1.2, 1.2, 1.8]) }], [0.62, { ...FALL, hips: [-6, -610, 0], chest: [-14, -640, 0], sword: HAND([-0.3, 0.9, 0.3]) }], [0.90, { ...FALL, hips: [4, -720, 0], chest: [8, -720, 0], sword: HAND([0.3, 0.2, -0.93]) }],
];
export const STRIKES = { light1: L1, light2: L2, light3: L3, light4: L4, heavy1: H1, air1: A1, air2: A2, air3: A3, launcher: LAUNCH, dive: DIVE, diveLand: DIVELAND, counter: COUNTER };
export const strikePose = (name, t) => { const S = STRIKES[name]; return !S ? null : typeof S === 'function' ? S(t) : keyed(S, t); };

// 9S: one cut, repeated now and then
export const STRIKE_9S = [
  [0.00, { ...STANCE_9S, sword: HAND([0.3, -0.8, 0.5]) }],
  [0.18, { hips: [4, 30, 0], chest: [0, 60, 0], head: [0, -24, 0], plant: true, ...lunge(0.3, -1), armR: [[0.8, 0.4, -0.45], [0.5, 0.7, -0.5]], armL: [[-0.5, -0.7, 0.5], [-0.3, -0.5, 0.8]], sword: HAND([0.5, 0.7, -0.5]) }],
  [0.32, { hips: [14, -20, 0], chest: [22, -50, 0], head: [6, 14, 0], plant: true, ...lunge(0.8, 1), armR: [[-0.3, -0.3, 0.9], [-0.8, -0.35, 0.48]], armL: [[-0.7, -0.5, -0.5], [-0.6, -0.5, -0.62]], sword: HAND([-0.85, -0.4, 0.34]) }],
  [0.60, { hips: [12, -24, 0], chest: [18, -54, 0], head: [4, 18, 0], plant: true, ...lunge(0.6, 1), armR: [[-0.5, -0.5, 0.7], [-0.85, -0.45, -0.28]], armL: [[-0.7, -0.5, -0.5], [-0.6, -0.5, -0.62]], sword: HAND([-0.7, -0.5, -0.5]) }],
  [0.90, { ...STANCE_9S, sword: HAND([0.3, -0.8, 0.5]) }],
];
export { keyed, mixPose, mirrorPose, loop, flow, curve };
