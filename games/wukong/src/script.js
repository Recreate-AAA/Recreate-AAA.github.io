// Authored choreography of Kang-Jin Loong, timed against the fight clock (seconds since the encounter checkpoint).
// Head-path keys: [t, anchor, az, d, h, lead]
//   anchor 'P' = player's position when the key is resolved (lead seconds before t), 'K' = previous key, 'A' = arena origin
//   az = absolute azimuth in degrees (0 = north / -Z toward the V-gap, 90 = east), d = distance (m), h = height of the head seat (m)
// Tracks are keyframed parameters ([t, value] interpolated, or stepped for non-numbers / 'step').
// Events fire once when the clock passes them. Entries may carry {flag:'name'} / {notFlag:'name'}: gates decided at
// run time from real interactions (damage dealt), so knockdowns only happen when they were earned.

const K = (t, anchor, az, d, h, extra) => Object.assign({ t, anchor, az, d, h }, extra || {});

export const TRACK_DEFAULTS = {
  ground: 0, lie: 0, lieRoll: 1, undulate: 0, look: 'vel', lookPitch: 0, headPitch: 0, headRoll: 0, jaw: 0, turn: 5, claw: 0,
  focus: 0.08, contact: null, tailPin: 0, pose: 0, poseA: 55, poseLam: 20, posePh: 0, poseDrift: 0, bodyYawOff: 0, bodyTurn: 1.6,
  camDist: 7.0, camBeta: 16, camPitch: 0, camPitchAuto: 1, camYawOff: 0, camPitchOff: 0, camLag: 2.0, camMaxYaw: 48, camFov: 55,
  camPitchGain: 0.45, haze: 0, storm: 0, hang: 0, lowSweep: 0, rise: 0, rear: 0, flatLook: 0, headFocus: 0, headYaw: 0, headSocket: 1, hangA: 105, hangLam: 21, hangPh: 0.4,
};

// Gates: evaluated once when the clock passes `at`.
export const GATES = [
  { name: 'down1', at: 27.0, test: (boss) => boss.hp / boss.maxHp <= 0.86 },      // first knockdown after ~25-30% damage
  { name: 'down2', at: 100.2, test: (boss) => boss.hp / boss.maxHp <= 0.27 },     // second collapse when nearly spent
];

const keys = [
  // --- 0-6.3 s: distant flight in front of the V-gap, drifting left -> right, slowly closing
  K(-2.0, 'A', 3, 150, 19, { lead: 99 }),
  K(0.0, 'A', -9.844, 144, 14.335, { lead: 99 }),
  K(1.0, 'A', -11.302, 142, 18.983, { lead: 99 }),
  K(1.8, 'A', -9.226, 140, 17.796, { lead: 99 }),
  K(2.6, 'A', -7.525, 137, 13.869, { lead: 99 }),
  K(3.4, 'A', -4.878, 133, 11.731, { lead: 99 }),
  K(4.2, 'A', -2.346, 129, 12.263, { lead: 99 }),
  K(5.0, 'A', -3.198, 124, 13.616, { lead: 99 }),
  K(5.7, 'A', -2.452, 114, 8.965, { lead: 99 }),
  // --- 6.3-7.6: opening lunge: a fast dive that slams into the ice just in front of the running player
  K(6.4, 'P', 5, 84, 5, { lead: 1.0, pred: 1 }),
  K(7.05, 'P', 2, 48, 4.5, { lead: 1.2, pred: 1 }),
  K(7.65, 'P', 0, 31, 4.0, { lead: 1.4, pred: 1 }),
  // --- 7.9-9.7: squares up on four legs some thirty metres ahead, head lowered at the player
  K(8.5, 'P', 0, 30, 4.4, { lead: 0.8 }),
  K(9.6, 'P', 2, 25, 4.2, { lead: 1.2 }),
  // recoil from the spirit's slash: leaps back, turns side-on, roars, rears, hops away and crouches low
  K(10.0, 'P', 10, 17, 5.0, { lead: 0.4 }),
  K(10.3, 'P', 16, 16, 4.2, { lead: 0.4 }),
  K(10.8, 'P', 6, 13.5, 4.8, { lead: 0.5 }),
  K(11.3, 'P', 4, 27, 4.2, { lead: 0.5, pred: 1 }),
  K(12.0, 'K', 70, 2.5, 2.1, { lead: 0.2 }),
  K(13.5, 'K', 0, 0, 2.1, { lead: 0.2 }),
  // --- 14-20.6: stays in front of him the whole time (the recorded view never swings round): rears beside him, sweeps
  //     its head low across his left, squares up on its legs, rears over him, bites down with lightning, slides off to
  //     the right and climbs away to the north-west. Distances here are measured through the calibrated lens.
  K(14.2, 'P', -5, 13, 7.0, { lead: 0.5, raw: 1 }),
  K(15.0, 'P', -24, 6.5, 1.2, { lead: 0.4, raw: 1 }),
  K(15.6, 'P', -30, 12, 3.0, { lead: 0.4, raw: 1 }),
  K(16.3, 'P', -22, 13, 3.4, { lead: 0.5, raw: 1 }),
  K(17.0, 'P', -8, 8.5, 4.6, { lead: 0.5, raw: 1 }),
  K(17.8, 'P', -9, 8.5, 4.4, { lead: 0.5, raw: 1 }),
  K(18.3, 'P', -10, 6.0, 2.0, { lead: 0.4, raw: 1 }),
  K(19.0, 'P', 8, 12, 4.5, { lead: 0.5, raw: 1 }),
  K(19.5, 'P', -12, 19, 9.0, { lead: 0.5, raw: 1 }),
  K(20.0, 'P', -32, 30, 15.0, { lead: 0.6, raw: 1 }),
  K(20.6, 'P', -50, 38, 20.0, { lead: 0.6, raw: 1 }),
  // --- 21-21.8: loops back and brings the tail down (lightning tail slam)
  K(21.2, 'P', -20, 10, 12.0, { lead: 0.8 }),
  K(21.8, 'P', 50, 12, 16.0, { lead: 0.8 }),
  // --- 22-26: hangs above with its tail stuck in the ice beside the player
  K(23.0, 'P', 62, 17, 17.0, { lead: 1.0 }),
  K(24.5, 'P', 66, 18, 16.0, { lead: 1.0 }),
  K(25.8, 'P', 70, 16, 14.0, { lead: 1.0 }),
  // --- 26.3-27.4: wrenches free, snaps at the player and pulls away north
  K(26.5, 'P', 75, 6, 2.6, { lead: 0.6 }),
  K(27.1, 'P', 10, 22, 12.0, { lead: 0.6 }),
  // --- 27.5-38.5 (gate down1): climbs away, then plunges onto the ice some 17 m ahead (29.4 s) and lies stretched out
  K(27.7, 'P', -16, 30, 20.0, { lead: 0.5, flag: 'down1' }),
  K(28.5, 'P', -30, 24, 22.0, { lead: 0.6, flag: 'down1' }),
  K(29.0, 'P', -18, 15, 9.0, { lead: 0.6, flag: 'down1' }),
  K(29.38, 'P', 0, 11, 1.4, { lead: 0.7, flag: 'down1' }),
  K(29.9, 'P', 16, 13, 1.0, { lead: 1.2, flag: 'down1' }),
  K(30.4, 'P', 28, 16, 0.9, { lead: 1.8, flag: 'down1' }),
  K(37.6, 'K', 0, 0, 0.9, { lead: 0.2, flag: 'down1' }),
  //     alternative when she was not hurt enough: a wide low circle and another bite pass
  K(28.4, 'P', -50, 30, 9.0, { lead: 0.8, notFlag: 'down1' }),
  K(30.5, 'P', -130, 26, 7.0, { lead: 0.8, notFlag: 'down1' }),
  K(32.5, 'P', 140, 24, 8.0, { lead: 0.8, notFlag: 'down1' }),
  K(34.5, 'P', 60, 22, 6.0, { lead: 0.8, notFlag: 'down1' }),
  K(35.6, 'P', 20, 6, 1.8, { lead: 0.7, notFlag: 'down1' }),
  K(37.0, 'P', -60, 20, 8.0, { lead: 0.7, notFlag: 'down1' }),
  // --- 38-41: gets up and rears right over the player on its legs, then lifts away
  // --- 38.4-40.5: source-informed nearby rear ahead of the player, then lift/retreat; inferred3D authoring
  K(38.5, 'K', 0, 0, 2.4, { lead: 0.2 }),
  K(38.95, 'P', 0, 4, 3.4, { lead: 0.3, rel: 'cam' }),
  K(39.45, 'P', 0, 5, 7.0, { continuity: 'c1', lead: 0.3, rel: 'cam' }),
  K(40.3, 'P', 0, 12, 10.0, { continuity: 'c1', lead: 0.5, rel: 'cam' }),
  // --- 41-43 (az from the player's view): still looming over him, she drops her head to his right and breathes
  //     lightning onto the ice beside him; the jet walks onto the hero and bursts
  K(41.3, 'P', 48, 6.0, 7.5, { lead: 0.5, rel: 'cam' }),
  K(42.1, 'P', 62, 7.5, 3.6, { lead: 0.45, rel: 'cam' }),
  K(42.7, 'K', 0, 0, 3.6, { lead: 0.2 }),
  K(43.3, 'P', -15, 6.0, 4.6, { lead: 0.4, rel: 'cam' }),
  // --- 43.8-44.5: pulls back and hangs in a coil a dozen metres ahead
  K(44.0, 'P', -10, 13, 7.5, { lead: 0.5, rel: 'cam' }),
  K(44.45, 'K', 0, 0, 7.0, { lead: 0.2 }),
  K(44.75, 'P', 28, 8.0, 4.6, { lead: 0.3, rel: 'cam' }),
  // --- 45-46.3: strikes head-first past his left side, ending right by the viewer, then loops away round the left
  K(45.08, 'P', -98, 3.6, 3.0, { lead: 0.2, rel: 'cam' }),
  K(45.5, 'P', -140, 9, 3.3, { lead: 0.3, rel: 'cam' }),
  K(46.0, 'P', -118, 16, 6.0, { lead: 0.5, rel: 'cam' }),
  // --- 46.5-49: swings round to face him from fifteen metres, then rises into a coil for the whirlwind
  K(46.6, 'P', -45, 15, 5.0, { lead: 0.5, rel: 'cam' }),
  K(47.3, 'P', -6, 17, 4.6, { lead: 0.5, rel: 'cam' }),
  K(48.1, 'K', 0, 0, 6.5, { lead: 0.2 }),
  K(49.1, 'P', 0, 23, 11.5, { lead: 0.6, rel: 'cam' }),
  // --- 49.6-51.5: whirlwind: spins low ~18 m away and throws out a ring of wind and spindrift
  K(49.8, 'P', 8, 22, 5.0, { lead: 0.5, rel: 'cam' }),
  K(50.15, 'P', -8, 18, 2.6, { lead: 0.5, rel: 'cam' }),
  K(50.5, 'P', 12, 17, 2.4, { lead: 0.6, rel: 'cam' }),
  K(50.9, 'P', 28, 19, 2.6, { lead: 0.8, rel: 'cam' }),
  K(51.5, 'P', 0, 26, 9.0, { lead: 0.9, rel: 'cam' }),
  // --- 52-55: climbs away toward the east shore, turning broadside
  K(52.6, 'P', 66, 40, 18.0, { lead: 0.8 }),
  K(54.0, 'P', 86, 52, 23.0, { lead: 0.8 }),
  // --- 54.3-58.6: frost breath from range, sweeping across the lake
  K(55.0, 'P', 93, 55, 24.0, { lead: 0.5 }),
  K(57.0, 'P', 99, 55, 23.0, { lead: 2.0 }),
  K(58.8, 'P', 95, 56, 26.0, { lead: 2.0 }),
  // --- 59-63: hangs in front of the cliffs, drifting
  K(60.5, 'P', 89, 58, 29.0, { lead: 2.0 }),
  K(62.5, 'P', 97, 50, 30.0, { lead: 2.0 }),
  // --- 63.5-82: sky barrage: wheels slowly right over the hero while lightning rains on marked spots
  K(64.0, 'P', 100, 26, 22.0, { lead: 1.0 }),
  K(65.5, 'P', 92, 11, 17.0, { lead: 1.0 }),
  K(67.5, 'P', 120, 5, 17.0, { lead: 1.0 }),
  K(69.5, 'P', 60, 4, 16.0, { lead: 1.0 }),
  K(71.5, 'P', 130, 6, 17.0, { lead: 1.0 }),
  K(73.5, 'P', 40, 4, 16.0, { lead: 1.0 }),
  K(75.5, 'P', 110, 3, 16.0, { lead: 1.0 }),
  K(77.5, 'P', 20, 5, 17.0, { lead: 1.0 }),
  K(79.5, 'P', 100, 4, 16.0, { lead: 1.0 }),
  K(81.5, 'P', 50, 10, 18.0, { lead: 1.0 }),
  // --- 82.5-84: dives at the player, sweeps on past him and lands so that her hindquarters come down beside him
  K(82.6, 'P', 60, 24, 22.0, { lead: 0.8 }),
  K(83.3, 'P', 70, 4.5, 3.4, { lead: 0.7 }),
  K(84.0, 'P', -62, 12, 3.6, { lead: 0.7 }),
  // --- 84-89: stands on the ice, body stretched across the player's front
  K(85.2, 'P', -78, 19, 3.6, { lead: 1.2 }),
  K(87.5, 'K', -80, 1.5, 3.7, { lead: 0.2 }),
  K(88.8, 'K', -80, 1.0, 4.2, { lead: 0.2 }),
  // --- 89-94: lifts off away from the hero, wheels round his far side, plants a claw: lightning line and ice eruption
  K(89.8, 'P', -70, 22, 9.0, { lead: 0.8 }),
  K(90.8, 'P', -20, 24, 12.0, { lead: 0.8 }),
  K(91.8, 'P', 30, 20, 9.0, { lead: 0.8 }),
  K(92.6, 'P', 20, 13, 5.0, { lead: 0.8 }),
  K(93.4, 'P', 10, 11, 4.8, { lead: 0.8 }),
  K(94.3, 'P', 5, 28, 5.0, { lead: 0.8 }),
  // --- 95-98: stands off ~35 m away in profile, then lunges over the decoy
  K(95.2, 'P', 8, 34, 4.4, { lead: 1.0 }),
  K(96.8, 'P', 12, 33, 4.0, { lead: 1.6 }),
  K(97.6, 'P', 8, 16, 5.0, { lead: 0.8 }),
  K(98.1, 'P', 0, 2, 5.5, { lead: 0.6 }),
  K(98.9, 'P', -170, 16, 12.0, { lead: 0.6 }),
  K(99.8, 'P', 4, 30, 14.0, { lead: 0.8, rel: 'cam' }),       // coils up ahead, in view above the hero
  // --- 100.5-108 (gate down2): comes down hard and lies spent on the ice
  K(100.7, 'P', -30, 18, 12.0, { lead: 0.5, flag: 'down2' }),
  K(101.2, 'P', -8, 7, 1.2, { lead: 0.4, flag: 'down2' }),
  K(101.9, 'P', 48, 8, 0.9, { lead: 0.9, flag: 'down2' }),
  K(102.6, 'P', 70, 14, 0.9, { lead: 1.5, flag: 'down2' }),
  K(107.6, 'K', 0, 0, 0.85, { lead: 0.2, flag: 'down2' }),
  //     alternative: another low pass
  K(101.5, 'P', -60, 24, 8.0, { lead: 0.8, notFlag: 'down2' }),
  K(103.5, 'P', -150, 22, 7.0, { lead: 0.8, notFlag: 'down2' }),
  K(105.5, 'P', 110, 20, 6.0, { lead: 0.8, notFlag: 'down2' }),
  K(106.6, 'P', 60, 5, 1.8, { lead: 0.7, notFlag: 'down2' }),
  K(107.6, 'P', -20, 18, 8.0, { lead: 0.7, notFlag: 'down2' }),
  // --- 108-114 (az measured from the player's view, rel:'cam'): rises roaring, stands over the hero on her legs,
  //     swings her head down to his right and breathes lightning along the ice, then pulls back into an upright coil
  K(108.45, 'P', 168, 3.4, 3.5, { lead: 0.55, rel: 'cam' }),      // head swings up between the hero and the viewer, roaring
  K(108.8, 'K', 0, 0, 4.2, { lead: 0.2 }),
  K(109.3, 'P', -128, 4.6, 8.6, { lead: 0.45, rel: 'cam' }),      // towers over him: shoulders above the hero, head high to the viewer's left
  K(110.0, 'P', -122, 4.4, 8.0, { lead: 0.5, rel: 'cam' }),
  K(110.6, 'P', 42, 6.5, 5.2, { lead: 0.4, rel: 'cam' }),
  K(111.0, 'P', 60, 8.0, 4.6, { lead: 0.4, rel: 'cam' }),
  K(111.45, 'K', 0, 0, 5.0, { lead: 0.2 }),
  K(112.0, 'P', 22, 11, 9.0, { lead: 0.5, rel: 'cam' }),
  K(112.5, 'P', 6, 13, 9.5, { lead: 0.5, rel: 'cam' }),
  K(113.0, 'P', -8, 16, 10.5, { lead: 0.5, rel: 'cam' }),
  K(113.6, 'K', 0, 0, 11.0, { lead: 0.2 }),
  K(114.5, 'K', 0, 0, 11.0, { lead: 0.2 }),
  // --- loopable aerial pressure (also used after the recorded sequence when the fight goes on)
  K(116.0, 'P', 40, 30, 14.0, { lead: 0.8 }),
  K(118.0, 'P', 120, 26, 12.0, { lead: 0.8 }),
  K(120.0, 'P', -150, 24, 10.0, { lead: 0.8 }),
  K(121.4, 'P', -100, 6, 2.0, { lead: 0.7 }),
  K(123.0, 'P', -20, 24, 9.0, { lead: 0.7 }),
  K(125.0, 'P', 60, 28, 12.0, { lead: 0.8 }),
  K(126.6, 'P', 100, 6, 2.0, { lead: 0.7 }),
  K(128.0, 'P', 170, 26, 10.0, { lead: 0.7 }),
];

const C = (id, dmg, extra) => Object.assign({ id, dmg }, extra || {});
const tracks = {
  // 1 = walking / standing on the ice (legs planted, height profile), 0 = flying
  ground: [[0, 0], [7.2, 0], [7.7, 1], [9.9, 1], [10.15, 0], [11.2, 0], [11.6, 1], [13.6, 1], [16.0, 1], [16.5, 0], [28.9, 0], [29.5, 1, { flag: 'down1' }], [38.3, 1, { flag: 'down1' }], [38.9, 0], [83.2, 0], [83.9, 1], [89.0, 1], [89.8, 0], [94.3, 0], [94.9, 1], [97.2, 1], [97.7, 0], [100.9, 0], [101.3, 1, { flag: 'down2' }], [108.3, 0, { notFlag: 'down2' }], [108.6, 1, { flag: 'down2' }], [109.0, 1], [110.2, 1], [110.8, 0]],
  // 1 = lying spent on the ice
  tailPin: [[0, 0], [21.2, 0], [21.5, 1], [26.1, 1], [26.5, 0]],
  pose: [[0, 0], [7.1, 0], [7.7, 1], [9.9, 1], [10.15, 0], [11.25, 0], [11.65, 1], [13.7, 1], [16.0, 1], [16.5, 0], [29.25, 0], [29.7, 1, { flag: 'down1' }], [38.3, 1, { flag: 'down1' }], [38.9, 0], [83.3, 0], [84.0, 1], [89.0, 1], [89.9, 0], [94.4, 0], [95.0, 1], [97.2, 1], [97.8, 0], [100.9, 0], [101.4, 1, { flag: 'down2' }], [108.3, 0, { notFlag: 'down2' }], [108.6, 1, { flag: 'down2' }], [109.0, 1], [110.2, 1], [110.9, 0]],
  // 1 = hanging upright below the head (airborne coil facing the hero)
  hang: [[0, 0], [9.95, 0], [10.25, 0], [11.0, 0], [11.35, 0], [43.6, 0], [44.1, 1], [44.45, 1], [44.75, 0], [46.3, 0], [46.9, 1], [49.5, 1], [49.9, 0], [111.5, 0], [112.3, 1], [113.9, 1], [114.6, 0]],
  // Action support, rather than replayed body transforms: an open low S, then a vertical rear.
  lowSweep: [[0, 0], [13.4, 0], [14.6, 1], [16.0, 1], [16.5, 0], [40, 0]],
  rise: [[0, 0], [16.35, 0], [17.0, 1], [18.5, 1], [19.15, 0], [40, 0]],
  rear: [[0, 0], [38.9, 0], [39.5, 1], [40.0, 1], [40.8, 0]],
  flatLook: [[0, 0], [13.65, 0], [14.2, 1], [16.1, 1], [16.5, 0], [40, 0]],
  // Lightning-bite preparation turns aside, then returns toward the live player before impact.
  headPitch: [[0, 0], [16.6, 0], [17.0, -50], [17.5, 45], [18.0, 0], [18.45, -50], [19.0, 0], [40, 0]],
  headYaw: [[0, 0], [17.1, 0], [17.6, -55], [18.1, -55], [18.55, 0], [40, 0]],
  headFocus: [[0, 0], [13.7, 0], [14.2, 1], [16.0, 1], [16.6, 0], [40, 0]],
  hangA: [[0, 108], [12, 108], [40, 122], [50, 122], [111.5, 128], [112.5, 128], [113.1, 104]],
  poseA: [[0, 60], [10.0, 60], [10.4, 75], [12.0, 62], [28, 34], [38, 34], [84, 26], [89, 26], [95, 55], [101, 58], [108, 58], [109, 50]],
  poseLam: [[0, 19], [28, 30], [38, 30], [40, 19], [84, 40], [89, 40], [95, 20], [101, 25], [108, 25], [109, 22]],
  posePh: [[0, 0.4], [28, 2.2], [38, 2.2], [84, 0.5], [95, 0.6], [101, 1.6], [109, 0.8]],
  poseDrift: [[0, 0], [101.0, 0], [101.6, 2.4, { flag: 'down2' }], [107.8, 2.4, { flag: 'down2' }], [108.8, 0]],     // spent, she lies curled round on herself
  bodyYawOff: [[0, 0], [9.9, 0], [10.25, -70], [10.7, -20], [11.4, -75], [13.5, -75], [28, 0], [108.9, 0], [109.4, 52], [110.2, 52], [110.9, 0]],
  lie: [[0, 0], [29.3, 0], [29.8, 1, { flag: 'down1' }], [37.4, 1, { flag: 'down1' }], [38.4, 0], [101.0, 0], [101.5, 1, { flag: 'down2' }], [107.5, 1, { flag: 'down2' }], [108.4, 0]],
  undulate: [[0, 1.0], [5.8, 1.0], [6.4, 0.0], [14.5, 0], [15.5, 0.4], [27.0, 0.4], [27.6, 0], [40.5, 0], [41.5, 0.5], [51.5, 0.5], [53, 1.0], [55, 0.3], [59, 0.8], [63, 1.0], [82, 1.0], [83, 0], [89.5, 0], [90.5, 0.4], [94, 0], [98, 0], [99, 0.6], [100.6, 0], [114.6, 0], [116, 0.6]],
  look: [[0, 'vel'], [7.3, 'player'], [10.05, 75], [10.75, 'player'], [11.5, 80], [13.2, 'player'], [13.9, 'vel'], [16.0, 'player'], [16.9, 'vel'], [17.4, 'player'], [19.0, 'vel'], [22.0, 'player'], [26.9, 'vel'], [29.5, 86, { flag: 'down1' }], [38.2, 'player'], [43.4, 'vel'], [43.9, 'player'], [44.5, 'vel'], [46.5, 'player'], [49.7, 'vel'], [53.9, 'player'], [59.0, 'vel'], [82.9, 'vel'], [85.0, -80], [89.0, 'vel'], [92.0, 'player'], [94.0, 'vel'], [94.9, 95], [97.3, 'player'], [98.4, 'vel'], [101.4, 100, { flag: 'down2' }], [107.75, 'camera'], [110.15, 'player'], [115.5, 'vel'], [121.0, 'player'], [122.0, 'vel'], [126.2, 'player'], [127.2, 'vel']],
  lookPitch: [[0, 0], [10.0, 0], [10.2, 35], [10.7, 0], [11.4, -8], [13.4, 0], [28.6, -4], [38, 0], [85, 5], [89, 0], [94.9, 6], [97, 0], [107.6, 0], [108.1, 20], [108.9, 20], [109.3, -24], [110.1, -24], [110.4, 0]],
  headRoll: [[0, 0], [29.5, 0], [30.0, 28, { flag: 'down1' }], [37.2, 28, { flag: 'down1' }], [38.2, 0], [101.2, 0], [101.8, -58, { flag: 'down2' }], [107.4, -58, { flag: 'down2' }], [108.2, 0]],
  jaw: [[0, 0], [9.9, 0], [10.2, 1], [11.0, 1], [11.4, 0], [18.0, 0], [18.3, 1], [18.8, 0], [42.0, 0], [42.15, 1], [42.75, 1], [43.0, 0], [44.65, 0], [44.85, 1], [45.3, 1], [45.6, 0], [54.0, 0], [54.3, 1], [58.6, 1], [59.0, 0], [108.2, 0], [108.4, 1], [108.9, 1], [109.2, 0], [110.8, 0], [110.95, 1], [111.45, 1], [111.7, 0], [117.0, 0], [117.8, 1]],
  turn: [[0, 5], [6.2, 5], [6.4, 12], [8, 5], [42, 9], [44, 5], [54.5, 3], [59, 5], [107.5, 5], [107.8, 11], [109.0, 11], [109.5, 5]],
  claw: [[0, 0], [89.6, 0], [90.1, 1], [90.7, 0], [92.0, 0], [92.6, 1], [93.9, 1], [94.3, 0]],
  // lock-on focus (body parameter; negative = the head itself)
  focus: [[0, 0.65], [3.0, 0.65], [5.0, 0.45], [6.5, 0.18], [7.5, 0.02], [8.5, 0.10], [14.0, 0.12], [15.0, 0.3], [16.0, -1], [17.2, 0.04], [20.5, 0.04], [21.6, 0.77], [26.2, 0.77], [26.5, -1], [27.5, 0.04], [29.4, 0.30, { flag: 'down1' }], [32.6, 'near', { flag: 'down1' }], [38.3, 0.34], [40.6, 0.30], [41.0, 0.12], [43.2, 0.10], [44.2, 0.05], [44.55, 0.24], [46.2, 0.24], [46.8, 0.06], [51.5, 0.10], [53.0, 0.02], [63.0, 0.05], [64.5, 0.16], [82.5, 0.16], [83.6, 0.30], [84.4, 0.52], [89.0, 0.45], [90.0, 0.15], [93.0, 0.15], [94.4, 0.10], [98.0, 0.10], [99.0, 0.30], [101.0, 0.20], [101.6, 'near', { flag: 'down2' }], [109.0, 0.30], [110.7, 0.30], [111.7, 0.05], [116, 0.1]],
  // dangerous body parts (step track)
  contact: [[0, null],
    [35.5, C('pass', 110, { head: true, u0: 0, u1: 0.1, notFlag: 'down1' })], [36.0, null],
    [121.2, C('loopbite', 110, { head: true, u0: 0, u1: 0.1 })], [121.7, null],
    [126.4, C('loopbite2', 110, { head: true, u0: 0, u1: 0.1 })], [126.9, null]].map((e) => [e[0], e[1], 'step']),
  // camera framing hints (action reframing while locked on)
  // Opening source hero is about 80-98 px tall in a 360 px-high frame; the 3.9 hint made him about 120-132 px.
  // 5.6 gives an 8.72 m boom through CameraRig's existing lens scale; ease into the combat framing over 6.5-8.5 s.
  camDist: [[0, 5.72], [6.5, 5.72], [8.5, 5.7], [20.5, 5.7], [21.8, 4.4], [26, 4.4], [27.5, 4.8], [32, 4.8], [33.6, 8.2], [37.5, 8.4], [38.6, 5.4], [40.6, 5.4], [42, 9], [45, 9], [47, 9.5], [49, 11], [51, 11], [53, 12], [63, 12], [66, 11], [82, 11], [84, 9], [86, 8.2], [89, 8.5], [91, 10], [94, 9], [95.5, 10], [98, 10], [99.5, 19], [100.6, 13], [101.6, 10], [102.6, 14.5], [107.8, 14.5], [109, 10], [110.5, 9.5], [113, 10.5], [114, 9]],
  camBeta: [[0, 17.65], [1.0, 18.3], [6.5, 18.3], [7.4, 17], [8.6, 23.3], [18.8, 23.3], [20.0, 23], [21.8, 29], [26.0, 29], [27.2, 25], [28.2, 27], [32.3, 27], [33.6, 47], [37.5, 47], [38.6, 26], [39.3, 21], [43.5, 28], [44.5, 26], [48.0, 26], [49.5, 22], [52.0, 17], [83.4, 17], [84.6, 31], [93.6, 31], [95.0, 24], [98.6, 21], [100.6, 19], [101.6, 40], [107.6, 42], [108.6, 23], [109.6, 26], [110.0, 32], [110.6, 30], [111.1, 23], [114, 21]],
  camPitchOff: [[0, 1.5], [6.5, 1.5], [8.5, 1.5], [20.5, 1.5], [21.8, 0], [26, 0], [27, 0], [98.6, 0], [99.2, -6], [100.3, -6], [101, 0]],
  camPitchAuto: [[0, 1]],
  camPitchGain: [[0, 0.45], [13.5, 0.45], [14.5, 0.12], [38, 0.12], [38.9, 0.5], [41.0, 0.5], [41.6, 0.15], [51, 0.15], [53, 0.6], [62.5, 0.6], [64.5, 1.0], [82.0, 1.0], [83.5, 0.3]],
  haze: [[0, 0.0], [6.5, 0.0], [7.2, 0.3], [9, 0.12], [14, 0.1], [17, 0.15], [20, 0.25], [22, 0.1], [28.9, 0.1], [29.5, 0.2], [30.3, 0.08], [38, 0.08], [40, 0.85], [52, 0.85], [54.5, 0.45], [62, 0.45], [64, 0.25], [83, 0.25], [85, 0.8], [100, 1.0], [108, 1.2], [114, 1.3]],
  storm: [[0, 0], [62, 0], [64, 1], [82, 1], [84, 0.2], [108, 0.2], [110, 0.6], [114, 0.3]],
};

const E = (t, type, o) => Object.assign({ t, type }, o || {});
const events = [
  E(6.95, 'impact', { size: 1.4, electric: 1.8 }),
  E(10.15, 'roar'),
  // Sparse cosmetic leader during the ordinary lightning-bite windup; damage/telegraph remain later.
  E(17.2, 'windupLeader', { dur: 0.5 }),
  E(17.6, 'telegraph', { at: 'player', r: 3.2, delay: 1.58, attack: 'lightningBite' }),                 // lightning bite: bolt lands on the marked spot
  E(18.45, 'telegraph', { at: 'player', r: 3.0, delay: 0.65, off: [-5, 2] }),
  E(20.9, 'pintail', { side: -6, back: 0, df: 0.55, dr: 0.85 }),
  E(21.5, 'tailslam'),
  E(26.9, 'telegraph', { at: 'player', r: 3.0, delay: 0.5, off: [14, -8] }),
  E(28.55, 'telegraph', { at: 'player', r: 3.0, delay: 0.5, off: [-12, -14] }),
  E(28.8, 'telegraph', { at: 'player', r: 3.0, delay: 0.45, off: [6, -17] }),
  E(29.4, 'impact', { size: 1.5, flag: 'down1' }),
  E(30.6, 'settle', { want: 12.0, max: 8, flag: 'down1' }),
  E(32.0, 'settle', { want: 5.0, max: 8, flag: 'down1' }),
  E(42.12, 'boltbreath', { dur: 0.5, r: 4.4, dmg: 90, speed: 12 }),         // the lightning breath that catches him at ~42.7 s in the recording
  E(43.3, 'telegraph', { at: 'player', r: 3.0, delay: 0.5, off: [-4, 3] }),
  E(45.25, 'telegraph', { at: 'player', r: 3.0, delay: 0.6, off: [1.5, -1.0] }),
  E(50.03, 'whirl'),
  E(54.25, 'breath', { dur: 4.35, from: 70, to: -46 }),      // sweeps from the hero's left to his right as seen from behind him
  // sky barrage: waves of marked strikes around the player
  ...(() => { const out = []; let k = 0; for (let t = 63.2; t < 82.3; t += 0.42) { out.push(E(t, 'telegraph', { at: 'playerRing', seed: k++, r: 3.0, delay: 1.25 })); } return out; })(),
  E(83.3, 'impact', { size: 1.6 }),
  E(84.2, 'settle', { want: 2.6, max: 12, u: 0.5 }),
  E(86.4, 'settle', { want: 2.4, max: 6, u: 0.5 }),
  E(87.7, 'settle', { want: 2.4, max: 5 }),                 // still within the hero's reach while she is held
  E(90.2, 'clawhit'),
  E(92.6, 'clawplant'),
  E(92.95, 'iceline', { delay: 0.45 }),
  E(98.05, 'impact', { size: 1.0 }),
  E(101.2, 'impact', { size: 2.2, flag: 'down2' }),
  E(101.8, 'settle', { want: 2.5, max: 12, flag: 'down2' }),
  E(103.5, 'settle', { want: 2.5, max: 6, flag: 'down2' }),
  E(105.6, 'settle', { want: 2.4, max: 7, u: 0.17, flag: 'down2' }),       // the hero ends up at her shoulder, the head a few metres off
  E(108.45, 'roar'),
  E(110.9, 'boltbreath', { dur: 0.47, r: 4.4, dmg: 120, speed: 12 }),    // a jet of lightning walks along the ice onto the hero, then bursts
  E(117.0, 'telegraph', { at: 'player', r: 3.2, delay: 0.9 }),
  E(119.0, 'telegraph', { at: 'player', r: 3.2, delay: 0.9, off: [3, 2] }),
  E(123.5, 'telegraph', { at: 'player', r: 3.2, delay: 0.9 }),
  E(125.5, 'telegraph', { at: 'player', r: 3.2, delay: 0.9, off: [-3, 1] }),
];

// The recording contains two Immobilize casts (32.9 s and 85.9 s). While the dragon is frozen her clock stops, so
// everything above is written in recording time and converted here to her own clock.
export const IMMOBILIZE_SECONDS = 3.0;
const FREEZES = [33.3, 86.3];
export function toScriptClock(t) {
  let out = t;
  for (const f of FREEZES) { if (t > f + IMMOBILIZE_SECONDS) out -= IMMOBILIZE_SECONDS; else if (t > f) out -= (t - f); }
  return out;
}
for (const k of keys) k.t = toScriptClock(k.t);
for (const name in tracks) for (const e of tracks[name]) e[0] = toScriptClock(e[0]);
for (const e of events) e.t = toScriptClock(e.t);
for (const g of GATES) g.at = toScriptClock(g.at);

// The close-quarters keys between the spirit's slash and the knockdown were fitted on screen through a 55 deg lens with
// a 6.2 m boom. Seen through the measured lens (focal x1.454, boom 10.7 m) the same picture size puts her further out:
// d' = 1.454 (d + 6.2) - 10.7.
for (const k of keys) { if (k.t > 9.7 && k.t < 27.6 && !k.raw) { if (k.anchor === 'P') k.d = Math.max(k.d, 1.454 * k.d - 1.7); else if (k.anchor === 'K') k.d *= 1.4; } }
export const SCRIPT = { keys, tracks, events };
export const LOOP_FROM = toScriptClock(114.6), LOOP_TO = toScriptClock(128.5);

// Defeat sequence (clock restarts at the killing blow): the dragon recoils, coils overhead, then makes her last
// lunge at the hero before the lake breaks (ending.js takes over for the cinematic).
export const FINALE = {
  keys: [
    K(0.6, 'P', 8, 12, 13, { lead: 99, rel: 'cam' }),
    K(1.6, 'P', -50, 9, 15, { lead: 99, rel: 'cam' }),
    K(2.8, 'P', -128, 8, 12, { lead: 99, rel: 'cam' }),
    K(3.7, 'P', -105, 9, 6.5, { lead: 99, rel: 'cam' }),
    K(4.5, 'P', -66, 5.5, 2.7, { lead: 99, rel: 'cam' }),
    K(5.4, 'P', 15, 9, 5, { lead: 99, rel: 'cam' }),
  ],
  tracks: {
    ground: [[0, 0]], lie: [[0, 0]], lowSweep: [[0, 0]], rise: [[0, 0]], flatLook: [[0, 0]], headFocus: [[0, 0]], headYaw: [[0, 0]], headPitch: [[0, 0]], undulate: [[0, 0.3]], look: [[0, 'vel'], [3.2, 'player']], jaw: [[0, 0], [3.4, 0], [4.0, 1]], focus: [[0, 0.1]],
    contact: [[0, null, 'step']], camDist: [[0, 7.5], [1.0, 6.6], [5, 6.2]], camBeta: [[0, 16], [1, 14]], haze: [[0, 1.0], [3, 0.6]], storm: [[0, 0.5]], headRoll: [[0, 0]], claw: [[0, 0]], lookPitch: [[0, 0]], turn: [[0, 6]],
    camMaxYaw: [[0, 6]], camPitchAuto: [[0, 0, 'step']], camPitch: [[0, -3]], bodyYawOff: [[0, 0]], poseDrift: [[0, 0]],
  },
  events: [],
};
