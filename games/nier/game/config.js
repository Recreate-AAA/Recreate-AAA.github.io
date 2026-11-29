// Numbers of the game, in one place. Lengths in metres of the reconstructed place, angles in degrees unless a name
// says otherwise, times in seconds. Where a number was measured from the footage the note says where.
import { ROUTES } from './routes.js';
import { BLOWS } from './ally.js';
export const STEP = 1 / 60;

export const CAM = {
  hfov: 73.451,            // place: measured lens
  pivotY: 1.73,            // figure: the camera turns round a point this high over the player's feet
  dist: 3.87,              // figure: at this distance (fit over the whole orbit, 4 cm residual)
  // boss, boss-fight-1/2: the nearer the tank, the further back it stands [metres to the tank, arm]; its pivot rises with the arm
  zoom: [[5.5, 9.5], [8, 7.5], [12, 6.0], [22, 5.6], [34, 5.4], [44, 4.5], [49, 4.1], [53, 3.87]], zoomRate: 1.1, risePerMetre: 0.09, zoomIn: 42, zoomOut: 62,
  // The mouse is taken as a stick: its counts, gathered over a thirtieth of a second and spent over the two steps after
  // (sim.js), push it; each axis has a dead zone, the push follows a curve and has a limit, and the turn rates chase the
  // push. Fitted to imported-figure tracked at 30 fps: yaw within 0.72 degrees rms over the whole turn, pitch within 0.35.
  // (Tried and dropped: the same model on the counts of single 60 Hz steps, which fits figure as well but turns less in
  // attack's flicks and in boss; a joint fit with attack's flicks (tools/fitstick4.py), which loses movement and boss.)
  stick: { gx: 0.1164, gy: 0.2064, deadX: 0.133, deadY: 0.394, power: 1.30, rateX: 113.3, rateY: 64.3, up: 5.75, down: 4.78, lagFrames: 1 },
  keyYaw: 28.4,            // environment 3-10 s: ArrowRight turns the view at this rate
  keyPitch: 22.4,
  pitchMin: -55, pitchMax: 40,
  // The view keeps to a point that trails 2B: she is 0.75 m ahead of its middle while she runs across it, 1.2 m sprinting
  // and 1.5 m in an evade (movement 14-24.6 s, her place from the minimap against the tracked camera: 0.13 s behind her).
  followTau: 0.13,
  // movement: while a key sends her across the view it swings round after her: 27 degrees a second at a run, 38 in a
  // sprint (4.1 for each m/s of her pace). The rate is gathered steadily: from nothing to a run's 27 in a third of a
  // second (14.2-14.6 s), from one side's 27 to the other's in 0.7 s (16.6-17.3 s), and lost in a quarter of a second
  // (19.9-20.2 s). Not in an evade's first half second, not while the Pod fires (pod).
  swing: 4.1, swingSlew: 85, swingStop: 130, swingAhead: 0.6,   // (boss 16-21 s, 39-42 s: on a forward diagonal it still swings, at about a third of the rate)
  pitchRun: -3.8,          // movement: while she runs the view settles to this pitch...
  pitchSprint: 4.2,        // ...and to this one while she sprints
  pitchRate: 1.6,
  strikeGain: 1, strikeMax: 30, strikeFor: 1.0, strikeWithin: 9, strikeMiddle: true,      // (boss-fight-1 5 to 13 s, the mouse still: within a second of each strike the view has the tank's middle before it)
  // With the tank fought (both fights, the view's turning set against the mouse and the line from her to the tank, the mouse's
  // own share calibrated on figure and attack, where it comes out at 1.0): the mouse turns it 0.78 as much; it takes a small
  // share of the turning of the line to the tank; and it is drawn to the tank only faintly (the fit gives 0 +- 0.1 a second)
  lock: { follow: 0.15, gather: 4, max: 90, near: 3, rate: 0.2, mouse: 0.78, mouseY: 1 },
  pitchFight: 0.5,         // both fights: where the pitch settles beside the tank while she stands and strikes
  aerial: { up: [0, 30], down: [-36, 105], fightDown: [-12, 22], rest: [-10, 8] },      // attack: [pitch it goes to, degrees a second (rest: share a second)]
};

export const PLAYER = {
  height: 1.78,            // what the model's own build stands to at its top joint: it sets the size of everything above her hips (environment first frame; figure: the top of her hair is 1.50 m up in her fighting stance)
  // Her build where it is not the model's (figure, her joints found from twelve sides with her feet and her right knee where
  // the footage has them): the model's legs are a twentieth too long for her and its waist 8 cm too long, which
  // sank the hips and bent both knees deep where her left leg is one long line. legs: thigh and shin against the model's;
  // waist: the stretch from hips to the lowest spine joint and from there to the next; arms: upper arm and forearm (rig.js).
  legs: 0.955, waist: [0.76, 0.62], arms: [0.96, 0.96],
  radius: 0.35,
  // Paces, from where the minimap puts her in every frame (tools/mm.py; a metre is 0.82 of its pixels):
  walk: 1.02,              // movement 1.6-3.6 s: 2.04 m in 2.0 s
  run: 6.6,                // movement 15.0-16.5 s: 9.8 m in 1.5 s; pod 2.7-4.9 s: 14.8 m in 2.2 s
  sprint: 9.6,             // movement 22.7-23.2 s, pod 6.7-7.7 s and 12.3-13.5 s
  accelTau: 0.21,          // movement 14.2-14.9 s: 3.2 m/s a tenth of a second after the press, 5.8 after three, 6.4 after seven
  decelTau: 0.07,          // movement 16.6 s, 19.9 s: standing within 0.15 s of the release, 0.6 m on
  stopFrom: 4, stopTurn: 58,      // let go above this pace she ends turned to her right of the way she was going: a quarter turn with the stance's own 32 degrees (poses.js)
  skidTau: 0.23,           // movement 23.3-23.8 s: out of a sprint she slides 2.2 m to a stand
  // She goes the way she faces and comes round to a new heading in a moment. movement 29.5-33.5 s (under way, 45 degrees
  // asked): 28 off after 0.05 s, 16 after 0.15 s, 9 after 0.25 s; 16.6-17.2 s (right to left): round by 118 degrees after
  // 0.2 s and 150 after 0.3 s, braking to 1.2 m/s on the way. pod 2.24 s (from a stand, 90 degrees): turned within a
  // tenth of a second and at 6.2 m/s 0.45 s after the press; pod 14.5 s (from a stand, right round): 0.9 m on after 0.5 s
  squareWithin: 30, squareLeft: 9,      // a tank not yet fought counts as faced while it is this near the middle of the view (degrees; the span lies this far to its left): Pod 042 then comes up beside her
  turnTau: 0.17, turnMax: 600, brakeAngle: 100, brakeFrom: 2.5, turnSlow: 1, startTime: 0.3, startTurnTau: 0.06, startTurnMax: 900, aboutTurn: 120, aboutTurnMax: 430,
  tapWindow: 0.34,         // two presses of one direction key this close are an evade (traces: 0.06-0.29 s)
  // The evade, timed from the second tap (eight of them in movement and pod): she is 1.7 m on after 0.3 s, 4.6 m after
  // 0.5 s, 7.4 m after 0.7 s and 10.9 m after a second, by then at the sprint's pace. The view begins to swing after
  // her 0.6 s into it, and she can be steered from then (movement 21.45 s, 34.7 s).
  // With the key let go she stops short: pod 9.1 s (held 0.64 s) 7.2 m in all.
  evade: { rampFrom: 0.17, rampTo: 0.27, speed: 14.0, hold: 0.80, time: 0.98, steer: 0.5, brakeTau: 0.06,
    // a perfect one (sim.js): a blow of the tank's limbs or its charge due where she is within perfectFor seconds of the
    // evade's start (a limb coming down within perfectNear metres); its effect begins as the blow lands, no sooner than
    // perfectFrom; she is then held perfectWait seconds, drifting at perfectDrift m/s,
    // and goes on at perfectSpeed for the rest of the evade's own time
    // (by the map: 2.1 m on 0.53 s after the taps at 22.40 s, 3.7 m at 0.66 s, 4.4 m at 0.80 s; 1.8, 3.0 and 4.4 m after those at 27.75 s) (a sweeping limb reaches her perfectSweep after it starts round)
    perfectFrom: 0.1, perfectFor: 0.36, perfectNear: 4.0, perfectWait: 0.29, perfectDrift: 1.5, perfectSpeed: 10, perfectSweep: 0.08 },
  jumpV: 9.2, gravity: 26, glideFall: 1.6,
  hp: 800, level: 9,
};

// 9S (figure, sighted in eleven of its moments: the top of his hair 1.49 m up in his stance over feet 0.76 m apart).
// head: his head with its hair against the model's. It is larger than the model's, not smaller: hair top to chin and the
// hair's width at 0.0, 19.0 and 20.0 s are 73/62, 82/96 and 91/85 px in the footage against 61/54, 75/79 and 77/67 with the
// head at 0.9 on a figure 1.64 m tall; measured against his height, not his shoulders (the model's are too wide).
// arms: his upper arm and forearm against the model's, which are long for him (with his wrists where the footage has them
// the model's arms bowed out at the elbow; his hang in one line).
export const COMPANION = { height: 1.56, head: 1.1, arms: [0.96, 0.96], blow: [[101, 109], [23, 26], [23, 26]], every: [2.2, 3.4], blastEvery: 4 };      // what 9S's cuts take off the tank, and how often he makes one

// The tank's limbs, one a side (tank.js draws them, boss.js moves them). `x`, `ahead`: the hull's nose corner, where a limb
// turns out, from the tank's middle; `pod`: from a limb's pod's turning point (0.9 m from its rear end) to its front end,
// `tip`: the piece before it, which carries the drum. A pose is [the arm's pitch in degrees, how far ahead of the nose corner
// and how high the pod's turning point is, the pod's own direction (0 ahead, 90 up), the whole limb's swing out to the
// side, how far it is drawn in, the pod's lean outward, how far its drum stands open as a gear (0 to 1), the pod's roll
// about its own length at the knuckle]:
//   rest    drawn in (boss-fight-2 10 and 40 s)               off     stood a little off the hull while the other sweeps
//   reach   slid forward, closed (boss-fight-1 21.05 s)       ready   the same, its gear open (21.47 s)
//   top     steep over the hull's corner (22.2 s)             lifted  its nose lifted where it lies, arm and all, gear open
//   up      the same, closed (37.2 s)                         eased   lying where it rests, gear open
//   raised  lifted less, and leaning out (boss-fight-2 54.5 s)
//   fore0   thrust out ahead (boss-fight-2 64 s)              fore    the same, its gear open
//   high    stood near upright at the nose corner (boss-fight-1 58.6 to 59.0 s: both, side by side)
//   stand   stood on its rear end at the nose corner (boss-fight-2 58.8 s)
//   out     lying out to the side, 120 degrees round, turned a quarter about its own length (boss-fight-1 71.5 to 73.2 s)
//   swept   come round along the ground to before the nose (73.8 s)       aside   come half the way round (64.0 s)
export const LIMB = {
  x: 3.43, ahead: 4.3, pod: 4.6, tip: 1.9,      // (pod, tip: from its turning point to where its prow leaves the ground, and on to its drum's front: tank.js, LIMBM)
  rest: [0, -3.7, 0.93, 0, 0, 1, 0, 0, 0], off: [3, -1.9, 0.93, 0, 16, 0.75, 0, 0, 0],
  reach: [10, 0.5, 0.93, 0, 0, 0.42, 0, 0, 0], ready: [10, 0.5, 0.93, 0, 0, 0.42, 0, 1, 0], top: [50, 0.2, 1.3, 66, 0, 0.42, 14, 1, 0],
  lifted: [55, -3.7, 0.95, 58, 0, 1, 5, 1, 0], raised: [30, -3.7, 0.95, 30, 0, 1, 14, 1, 0], up: [55, -3.7, 0.95, 58, 0, 1, 5, 0, 0], eased: [0, -3.7, 0.93, 0, 0, 1, 0, 1, 0],
  fore0: [22, 3.6, 0.93, 0, 0, 0, 0, 0, 0], fore: [22, 3.6, 0.93, 0, 0, 0, 0, 1, 0], high: [40, 0.8, 1.6, 86, 0, 0.4, 4, 1, 0],
  stand: [50, 0.5, 0.95, 75, 0, 0.42, 6, 1, 0], out: [25, 3.6, 0.93, 0, 120, 0, 0, 1, 90], swept: [22, 3.6, 0.93, 0, -18, 0, 0, 1, 90], aside: [22, 3.6, 0.93, 0, 62, 0, 0, 1, 90],
};

export const BOSS = {
  // its moves in the footage's fights (boss.js followRoute): routeAnchor is how far, at each move, the view the move is laid out
  // before is drawn to the footage's own view of that moment [its heading, its place]: with none the fight goes as it did
  // before the view but wanders round the plaza (the view a quarter turn and more off the footage's by 40 s of boss-fight-1);
  // with a fifth of the heading it keeps within some 25 degrees of it and 2B as near her place about the tank as before.
  // routeTurn: degrees a second it can turn at most along a move.
  // routePlaces: how far each knot is drawn from its place before the view to its own place of the plaza (an entrance may
  // set its own: boss-fight-1's tank keeps to the footage's places, so that 2B meets its hull and its limbs where the
  // footage's did and her way does not drift from the footage's: by the map 4.3 m off on average for 8.8).
  routePlaces: 0, routeAnchor: [0.2, 0], routeTurn: 220,
  // its bar is 244 px long; one beam's 391 takes 8.5 px of it (boss-fight-1 17.8 s) and one of 407 takes 8.5 (pod 30.0 s): some
  // 11500. A little more than that, as the human asked on 2026-11-27, and such that under each complete fight's own presses
  // it falls to the blow the footage's fell to (boss-fight-1: the press at 75.33 s, its lamps out at 75.6 s; boss-fight-2: the
  // press at 80.77 s, the bands up at 81.1 s). 9S never takes the last of it, so it must be more than all it has lost when
  // her blow before that one has landed and no more than all it has lost with that one: tools/_dwin.sh prints both for
  // each fight. With four strikes to the chain (2026-11-27) boss-fight-1 wants 12460 to 12919 and boss-fight-2 11650 to 11800:
  // the two no longer meet, so boss-fight-2 begins with `health` of this (its entrance below). Which of the build's blows
  // take more or less than the footage's is FIN1's to read off the bar in both fights.
  hp: 12560,
  level: 10, name: 'Amusement Park Goliath Tank',
  // boss 22 s and 31 s (its lit skirts on the floor, end to end): 14.4 m long; boss 8 s (seen end on): about 7 m wide;
  // boss 31 s: its deck 3 m up, the turret's top 5.6 m (the hats on it reach 6.5 m)
  length: 14.4, width: 8.3, height: 5.6, deck: 3.0, aimHeight: 3.3,
  cruise: 1.4,             // pod 0-25 s, boss 8-43 s, boss-fight-1 0-6 s: 1.2 to 1.8 m/s along its round
  turnRate: 34,
  rush: 13.5, rushFrom: 16,          // boss-fight-2 1.5-3.3 s: hit from 45 m off it closes 30 m in two seconds
  charge: 12.5, chargeRun: 22,       // boss-fight-1 13.7-15.5 s: it breaks away straight ahead, some 22 m
  engageIn: 30, engageOut: 44,       // pod: hit from 35 m and beyond it keeps to its way and does not attack
  firstHold: 9.2, holdAfterRush: 17.5, hold: [3, 16],
  // both complete fights: it drives on at 2 to 3 m/s to a place 8 to 22 m off; now and then it charges 2B instead; and
  // when she has gone more than some metres off for a moment it comes after her
  shift: [8, 22], shiftSpeed: 2.4, chargeShare: 0.25, follow: 11, followAfter: 1.5, followSpeed: 3.3, followTo: 4.5, planSeed: 136,
  decorEvery: 3.0, decorFought: 4.0,
  // its turret: degrees a second, and how far either side of the hull's nose (boss-fight-2 43.6 to 44.8 s, 53.8 to 56.05 s)
  turretRate: 35, turretSpan: 90, turretSlow: 12,      // (slow while it fires its rows of dark rounds: boss-fight-1 35.2 to 36.6 s, 2B gone round to its flank and the gun still ahead)
  // its main gun (boss-fight-2 53.8 to 56.8 s): the seconds it aims, those of them its thin line shows, the seconds the beam lasts,
  // how near the gun the beam may meet the ground, and how far from its middle it burns
  // (These two lines were lost from this file between 09:02 and 14:07 on 2026-11-27 while boss.js went on reading them: the
  // turret then snapped to 2B at once and all the way round, and a beam, once begun, never fired and never ended.)
  gunAim: 1.0, gunShown: 0.9, gunLasts: 2.0, gunReach: 8, gunWide: 1.6,
  // its hovering orbs (boss.js `waves`). guns: its secondary turrets, the clown-headed machines on its deck: [metres to the
  // tank's right of its middle line, behind its middle, the way the tub faces at rest (degrees from the nose, to the right),
  // the pitch its barrel keeps when idle]: one at either shoulder of the main turret (boss-fight-1 19.6 s from the front,
  // 27.0 s from above), one either side at the boom's foot and one either side by the ball (11.5 s, boss 31.0 s from the
  // side). foot: the deck they stand on; pivot: where a barrel is hinged [out from the tub's middle, over its foot]; barrel:
  // from there to its mouth; pitch: how far a barrel goes down and up; swing: how far a tub turns either way; turn:
  // degrees a second; lead: how long before a wave's first orb the barrels begin to come onto their lines; born: how far
  // past the mouth an orb's middle is as it appears.
  // round: the waves it sends, [seconds since the first hit, kind, how many, over how many seconds], as boss-fight-1's
  // footage has them (first hit at 4.25 s there: up and out at 11.5, 37.5, 51.0 and 70.0 s of the recording; rows at 22.0
  // and 64.0 s; twin chains ahead at 19.5, 30.3, 36.3, 60.2 and 74.3 s); `every`: how long after the last wave began the
  // round begins again from its second. kinds: for each kind of wave its guns, its barrels' pitch from first orb to last,
  // `fan` (how far the machines' pitches differ), `sweep` (how far a tub turns meanwhile), the speed an orb leaves at.
  // An orb that hangs loses its speed at `slows` a second down to a drift of `drift` m/s the way it left, comes to hang
  // `carry` seconds of its first climb over its mouth (the orbs of one string leave at `pace` times their kind's speed and
  // drift up to `apart` degrees to either side of their barrel's line, so that a string draws apart: 12.0 to 12.3 s), lives `life` seconds and sinks to `low` through its last `sink`.
  orbs: {
    guns: [[-2.1, -3.1, -28, 48], [2.1, -3.1, 28, -12], [-1.75, 1.45, -100, 20], [1.75, 1.45, 100, 55], [-1.95, 4.3, -138, 35], [1.95, 4.3, 138, 5]],
    foot: 3.08, pivot: [0.82, 0.6], barrel: 0.69, born: 0.2, pitch: [-25, 62], swing: 75, turn: 150, lead: 0.5,
    round: [[7.25, 'burst', 45, 0.75], [15.25, 'twin', 10, 2.0], [17.75, 'rows', 51, 2.5], [26.05, 'twin', 8, 1.5], [32.05, 'twin', 10, 1.0], [33.25, 'burst', 33, 1.2, { guns: [2, 3, 4, 5, 0] }],
      [46.75, 'burst', 30, 1.2, { pitch: [60, 50] }], [55.95, 'twin', 6, 1.0], [59.75, 'rows', 30, 2.0], [65.75, 'burst', 24, 0.8, { guns: [1, 3, 5], speed: 7 }], [70.05, 'twin', 6, 0.8]],
    kinds: {
      burst: { guns: [0, 1, 2, 3, 4, 5], pitch: [58, 44], fan: 22, sweep: 24, speed: 6.0 },
      rows: { guns: [0, 1, 2, 3, 4, 5], pitch: [26, 34], fan: 26, sweep: 120, speed: 5.6 },
      twin: { guns: [0, 1], pitch: [-20, -20], fan: 0, sweep: 0, yaw: 0, speed: 4.2, stream: true, pairs: true, level: 1.7, reach: 21 },
      chain: { guns: [2, 3, 4, 5], pitch: [2, -6], fan: 6, sweep: 130, speed: 5.2, stream: true, level: 2.5 },
    },
    every: 12, life: [7.6, 10.4], sink: 3.2, low: [1.6, 2.6], slows: 2.2, drift: [0.3, 1.4], carry: 0.55, pace: [0.6, 1.2], apart: 32,
  },
  // its dark rounds, balls (boss.js; counted 12 to 14 to a row at boss-fight-1 35.6 s, each as wide as the gun's mouth, a fifth of
  // its width from the next): so many rows to a burst and discs to a row, a row every so often; how fast a row leaves the mouth
  // and how steeply down, each disc's size and how far apart they leave, how fast a row widens and how much faster after
  // each bounce (per place from its middle), how far its ends hang back, what a bounce keeps of the fall, and how long a disc lasts
  dark: { rows: 5, discs: 13, every: 0.68, speed: 18, down: 3, gravity: 46, r: 0.44, gap: 0.16, spread: 0.06, widen: 0.1, bow: 0.03, bounce: 0.72, life: 4.8 },
  // its moves by its own rules, one at a time: the first so long after it is roused, the next so long after the last has ended
  // with 2B within its limbs' reach and out of it; none while it drives faster than this
  moveFirst: 1.5, moveGap: [1.0, 2.2], moveSlow: 1.5,
  // Played by a person it draws lots for each move, by how far off she is (a replay keeps the footage's own fight and the
  // rules after it). Before it and within a limb's reach: a limb's blow so often and a burst of dark rounds so often, the
  // beam the rest; both limbs together so often where either that or a sweep fits. Further off, no limb reaching her: its
  // gun only, the beam so often against dark rounds. Beyond so many metres from its hull it does not use its gun at all:
  // it drives at her to ram her, and only its hovering orbs, which never stop, are in the air.
  chance: { limb: 0.70, dark: 0.15, both: 0.5, beamMid: 0.5, far: 24 },
  alert: 24,               // boss-fight-1 1.7 s, boss 6.3 s: 2B's health bar comes up about this far from it
  remark: 28.5,            // boss 5.63 s: 9S begins his first remark about this far from it
};

export const POD = {
  fireRate: 14,            // shots a second
  shotSpeed: 70, shotDamage: 6,
  laserDelay: 0.75,        // boss-fight-1: Q at 17.06 s, the beam out at 17.80 s; Q at 46.70 s, out at 47.47 s (pod: Q at 29.24 s, out at about 30.1 s)
  laserDamage: 391,        // boss-fight-1 at 18.0 s
  // the skill (boss-fight-1 17.06 to 18.5 s): the beam shows this long (17.80 to 18.25 s); the Pod keeps at her left this
  // long from the press; her own move ends this long after it (poses.js laserPose); beamDark: how long the beam is the dark lance, beamWide m across at the Pod
  // (17.80 to 18.03 s), before it is a bright line thinning out (to 18.23 s)
  beamLasts: 0.43, beamDark: 0.23, beamWide: 0.7, skillAside: 1.7, skillEnds: 1.75,
  cooldown: 690,           // pod: 583 at 31.0 s and 283 at 36.0 s
  cooldownRate: 54.4,
  // Each Pod hovers behind its owner, above the head: how far back along the way the owner faces, how high and how far
  // right, m (figure: Pod 042 found from 0 and 5 s and again from 20 and 22.5 s, Pod 153 from eight moments between 0 and
  // 22.5 s, through all of which it does not stir)
  behind: { pod042: [1.15, 2.23, 0.05], pod153: [1.25, 2.20, 0.37] },      // (heights are the Pod's own middle, 0.11 m under its box's)
  // With the tank before the view, Pod 042 comes up on her right as seen toward the tank: how far right, how far on, how
  // high, m (figure 10 to 13 s) and keeps there this long after, sunk to the height it idles at (15 s; it is back behind
  // by 20 s). Pod 153 keeps its place behind 9S through all of that. Fought, both come up.
  abreast: { pod042: [1.02, 0.51, 2.29], pod153: [1.38, -0.26, 2.8] }, alertHold: 3.3, alertAfter: 1.5,
  // going round its owner (sim.js): the turn it must make before it does, how far ahead on the round it steers (radians),
  // how far out and how much lower the round back takes it (m), and coming forward how much of that lead it takes and how
  // close it keeps (of the place's own distance); and how near the two Pods come before one shoves the other
  round: { within: 0.15, lead: 0.14, out: 0.62, dip: 0.27, forward: 1.45, close: 0.8, rush: 16 }, clear: 0.8, shove: 14, fireCome: [70, 15],
  out: { pod042: [-0.23, 2.0, 2.14], pod153: [-0.71, 2.8, 1.94] },      // [to the right of the line to the tank, along it, up] where both stand out on the tank's side unfought (attack 0.3 s: each box's place and size in the picture from the tracked camera; one moment, not fitted over several),
  // firing (the fights at 2.8, 16.0, 36.8 and 48.8 s): level with 2B, a metre to her left, at the height of her head
  fireLead: 0.0, fireSide: -1.0, fireHeight: 1.65, fought: [1.3, -1.9, 1.6],      // (fought: [ahead of her along the view, to its right, up] while the tank is fought)
};

// Where each recording's first frame has the camera (tracked in the pictures against the place) and who stands where.
// boss.at/face: where the tank is then and which way it heads; boss.way: the places it goes on to ([x, z, seconds it stands there]);
// boss.route: the moves it made once it was fought, in the footage of that entrance's own fight (routes.js: timed from the first
// hit and laid out before the view, from the way read off the pictures). The tank acts on its own, so this is the one thing here
// that is read off a recording and not derived: with it the fight goes as the footage's did; without it the tank fights by boss.js's rules.
// boss.decor: seconds to its next volley of decorations. boss.turret: how far its gun is turned to its right, degrees.
// What follows is in seconds after the first hit (boss-fight-1's at 4.25 s, boss-fight-2's at 1.05 s); an entrance that gives
// none of it has the tank choose its moves by boss.js's rules from the start, and one that does, when these have run out.
// boss.gun: its main gun in that entrance's fight, each [when its aiming line comes on, degrees off 2B the gun leads her by,
// seconds before the line that it begins to].
// boss.dark: its bursts of disc rows, each [when the first row leaves, how many rows, seconds from one to the next (or each gap),
// degrees off 2B the gun aims meanwhile].
// boss.limbs: its limbs' blows, each [when it begins, which blow (boss.js), the tank's left (-1) or right (1) limb or both (0),
// the seconds of those of its stages that differ from the blow's usual ones, and under `to` the poses of those that go elsewhere].
// cam: [x, y, z, yaw, pitch]; the player stands under the camera's pivot. Positions are [x, z]; `face` is a heading
// in degrees (0 looks along -z, positive to the right).
export const CHECKPOINTS = {
  'environment-start': { recording: 'imported-environment', path: true, boss: null, hud: {}, combatStance: false, remarks: false },
  // (figure: the camera goes round the point [-14.695, 14.788] to within a centimetre or two from 2 s on, and she stands on it;
  // her shoulders and her feet face 28 degrees and his -34, each found from its two ends sighted from ten sides: 62 degrees
  // apart. `face` is the heading each has for play, which the stance stands turned against: poses.js)
  'figure-start': { recording: 'imported-figure', cam: [-17.226, 0.866, 11.907, 139.95, 12.64], dist: 3.87, at: [-14.695, 14.788], face: -4, comp: { at: [-13.858, 14.18], face: -40 },
    boss: { at: [-8.01, -27.93], face: 138, turret: 35, way: [[1.59, -17.26, 60]], decor: 2.6 }, hud: {}, combatStance: true, remarks: true },
  'movement-start': { recording: 'imported-movement', cam: [-15.653, 1.937, 11.986, 151.73, -3.11], dist: 3.87, face: -4, comp: { at: [-12.2, 15.7], face: -40 },
    boss: { at: [10, -30], face: 0, way: [[9, -38], [6, -46, 40]], decor: 2.7 }, hud: {}, combatStance: true, remarks: true },
  'attack-start': { recording: 'imported-attack', cam: [-22.655, 2.623, 15.064, 72.42, -12.81], dist: 4.01, face: 72.4, comp: { at: [-20.5, 14.0], face: 72 }, podsOut: true, stanceTurn: 75,      // (0.3 to 0.7 s: seen from behind she shows her right side, near to in profile, and faces picture-right with her blade at picture-left: her stance is turned that far to her right of the way she will strike)
   
    // (it keeps to the far side of its round all through: seen 37 degrees right of the view at 0.2 s, at about [-2, -47] at 33 s and [-13, -39] at 45 s)
    boss: { at: [10, -30], face: -7, way: [[9, -38], [6, -46], [2, -50], [-5, -45], [-13, -39], [-12.7, -32, 30]], speed: 0.87, decor: 0.3 }, hud: {}, combatStance: true, remarks: true },
  'pod-start': { recording: 'imported-pod', cam: [-20.216, 2.241, 23.459, 16.92, -7.85], dist: 3.8, face: 17, comp: { at: [-17.49, 19.10], face: 17 },
    boss: { at: [2, -50], face: -55, way: [[-5, -45], [-13, -39], [-12.7, -32], [-10, -25.5], [-5.4, -20], [1, -10, 30]], speed: 1.6, decor: 2.1, marked: true }, marked: true, hud: { minimapFading: true }, combatStance: true, remarks: false },
  'boss-start': { recording: 'imported-boss', cam: [-15.457, 2.044, 20.226, 9.16, -4.65], dist: 3.87, face: 9, comp: { at: [-12.79, 15.05], face: 9 },
    boss: { at: [-10.3, -45.5], face: -30, way: [[-12.5, -38], [-12, -28], [-11.6, -18.4], [-7, -8.5], [4, -9.5], [10, -10], [11, -24]], speed: 1.3, decor: 0.2 }, hud: {}, combatStance: true, remarks: true },
  'boss-fight-1-start': { recording: 'imported-boss-fight-1', cam: [-12.358, 2.546, 3.536, 0.96, -7.055], dist: 5.35, pivotY: 1.89, face: 1, comp: { at: [-14.0, -2.0], face: 1, blows: BLOWS['boss-fight-1'] },
    boss: { at: [-12.0, -31.0], face: 182, way: [[-12.35, -21], [-10, -13], [-6, -8.5], [4, -9.5]], speed: 0.9, decor: 0.5,
      // (20.88 s: the right limb's slam; 25.2 s: the left sweeps (held out two seconds while the hull turns, the pass at 27.6 to 28.1 s),
      // lies to 29.65 s, turns back about its own length to 30.1 s and is drawn in to the hull's corner by 30.9 s (28.6 to 31.2 s
      // read at 0.11 s spacing: its highest point stays at the deck's height; NO second blow there, part H / BL1); 35.2 to 37.3 s: five rows of discs, the right limb lifted under them from 36.6 s;
      // 50.58 to 53.15 s: five rows; 56.55 s: the left lifts a moment; 57.9 s: both; 62.3 and 65.05 s: the left sweeps twice,
      // the first time standing up first; 67.6 s: it lifts slowly and comes down; 71.17 s: the right sweeps and lies ahead after)
      route: ROUTES['boss-fight-1'], routePlaces: 1, gun: [], dark: [[30.95, 5, 0.52], [46.33, 5, [0.74, 0.63, 0.62, 0.58], 40]],
      limbs: [[16.63, 'slam', 1], [20.95, 'sweep', -1, { hold: 2.0, lie: 1.55, turn: 0.45, back: 0.8 }],
        [32.35, 'lift', 1, { rise: 0.45, top: 1.4, lower: 0.9, lie: 0.2 }], [52.3, 'lift', -1, { rise: 0.3, top: 0.2, lower: 0.4, lie: 0.05 }], [53.65, 'double', 0],
        [58.05, 'sweep', -1, { lift: 0.3, stood: 0.3, reach: 0.3, hold: 0.45, pass: 0.35, lie: 0.05, turn: 0.15, back: 0.25, to: { lift: 'lifted', stood: 'lifted', pass: 'aside', lie: 'aside' } }], [60.9, 'sweep', -1, { reach: 0.3, hold: 0.1, pass: 0.35, lie: 0.9, turn: 0.2, back: 0.4 }],
        [63.35, 'chop', -1, { rise: 1.2, top: 0.4 }], [66.92, 'sweep', 1, { reach: 0.38, hold: 1.72, lie: 1.9 }]] }, hud: {}, combatStance: true, remarks: false },
  'boss-fight-2-start': { recording: 'imported-boss-fight-2', cam: [-10.011, 2.324, 5.574, -0.97, -5.78], dist: 5.05, pivotY: 1.82, face: -1, comp: { at: [-11.74, 0.21], face: -1, blows: BLOWS['boss-fight-2'] },
    boss: { at: [-12.6, -29.8], face: 178, way: [[-12.3, -23], [-10, -13], [-6, -8.5]], speed: 1.7, decor: 1.3,
      // (53.8 s: the aiming line, the near limb lifted under it from 53.9 s and down as the beam begins at 54.8 s, then still
      // to the beam's end; 58.3 s: the right limb stands up at the corner, goes out at 59.8 s, sweeps at 62.2 s and lies ahead to 64.3 s)
      route: ROUTES['boss-fight-2'], health: 0.9554, gun: [[52.75, 50, 0.5]], dark: [],
      // (its orbs as its own footage has them: forty-five up from the deck 7.6 s after the first hit, chains and bent rows from 18.5 to 34 s, closest together at 20.5 to 25 s, and again from 51.6 s)
      orbs: [[7.6, 'burst', 45, 1.1], [18.5, 'chain', 8, 2.0], [20.5, 'chain', 40, 4.5], [25.0, 'chain', 45, 9.0], [51.6, 'burst', 45, 1.1], [62.5, 'chain', 46, 15.5]],
      limbs: [[52.85, 'chop', -1, { rise: 0.4, top: 0.6, fall: 0.12, lie: 1.8, to: { rise: 'raised', top: 'raised' } }], [57.25, 'sweep', 1, { lift: 0.35, stood: 1.15, hold: 2.0, lie: 1.6, turn: 0.25, back: 0.35 }]] }, hud: {}, combatStance: true, remarks: false },
};
export const DEFAULT_CHECKPOINT = 'boss-fight-1-start';

export const TEXT = {
  warning: '- WARNING -',
  open1: 'These machines are heavily armed.',
  open2: "We'll regret it later if we let them escape, so let's take 'em out!",
  close1: "What's this? Some kind of crystal?",
  close2: 'Analysis: It is a core fragment from the machine lifeform.',
  close3: 'It is similar in structure to a plant cell.',
  notice: 'Unit data has been updated.',
};
