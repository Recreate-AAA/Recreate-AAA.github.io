// NieR:Automata, Attraction Square: the page's start. Loads the place and what the game adds to it, enters the
// requested checkpoint and runs the game on a fixed step.
import * as THREE from 'three';
import { loadSplats } from '../splats.js';
import { loadController } from '../controller.js';
import { createInput } from './input.js';
import { createSim } from './sim.js';
import { loadAssets, createView } from './view.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { createSound } from './sound.js';
import { createPost } from './post.js';
import { createExposure } from './exposure.js';
import { createPace } from './pace.js';
import { sortFor } from './splatsort.js';
import { towerBurst } from './sky.js';
import { createLook } from '../lib/render-kit/look.js';
import { exportState } from './state.js';
import { CHECKPOINTS, DEFAULT_CHECKPOINT, STEP, CAM } from './config.js';

const query = new URLSearchParams(location.search);
const checkpoint = CHECKPOINTS[query.get('checkpoint')] ? query.get('checkpoint') : DEFAULT_CHECKPOINT;
const cp = CHECKPOINTS[checkpoint];
const DEBUG = query.get('debug') !== null;

const audio = createAudio('./');
// The place is drawn as it is given, but for two things the sky now draws itself (sky.js): the burst of dark points the
// reconstruction made of the far tower some 350 m off, and its far, high pieces of sky that are paler and bluer than the
// sky is (assets/sky/strays.json lists them by their number in splats.bin; tools/skystrays.py). The splats stay whole, and in splats.bin's order (splats.pack holds them).
function placeKeeps(strays) {
  const steps = strays ? strays.steps : []; let i = -1, k = 0, next = steps.length ? steps[0] : -1;
  return (x, y, z) => {
    i++;
    if (i === next) { k++; next = k < steps.length ? next + steps[k] : -1; return false; }
    return !towerBurst(x, y, z);
  };
}
const [splats, controller, assets, wallData, about] = await Promise.all([
  fetch('./assets/sky/strays.json').then(r => r.ok ? r.json() : null).catch(() => null).then(strays => loadSplats(THREE, './', placeKeeps(strays))), loadController(), loadAssets('./'),
  fetch('./walls.json').then(r => r.ok ? r.json() : null).catch(() => null),
  fetch('./splats.json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
]);
await audio.ready;

// what stands in a walker's way in the place (walls.json), as a push out of its solid cells
const walls = (() => {
  if (!wallData) return null;
  const cell = wallData.cell, solid = new Set(wallData.solid.map(([i, j]) => i + ',' + j));
  return {
    solid, cell,
    push(pos, radius) {
      for (let pass = 0; pass < 2; pass++)
        for (let i = Math.floor((pos[0] - radius) / cell); i <= Math.floor((pos[0] + radius) / cell); i++)
          for (let j = Math.floor((pos[2] - radius) / cell); j <= Math.floor((pos[2] + radius) / cell); j++) {
            if (!solid.has(i + ',' + j)) continue;
            const nx = Math.min(Math.max(pos[0], i * cell), (i + 1) * cell), nz = Math.min(Math.max(pos[2], j * cell), (j + 1) * cell), gap = Math.hypot(pos[0] - nx, pos[2] - nz);
            if (gap > 1e-9 && gap < radius) { pos[0] = nx + (pos[0] - nx) / gap * radius; pos[2] = nz + (pos[2] - nz) / gap * radius; }
          }
    },
  };
})();

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight);
const scene = new THREE.Scene(); scene.add(splats);
const aspect = innerWidth / innerHeight;
const camera = new THREE.PerspectiveCamera(2 * Math.atan(Math.tan(CAM.hfov * Math.PI / 360) / aspect) * 180 / Math.PI, aspect, 0.05, 2000);
// The render kit's look lights what the game adds (look.json: the sun, how much of the place's own light, the far haze).
// Of the kit only lights and shadows are used (`low`: no pass over the finished frame), and no tone mapping: the place's
// colours are the recording's own and nothing is laid over them.
const look = await createLook({ renderer, scene, camera, width: innerWidth, height: innerHeight, maxPixelRatio: 1, quality: 'low', look: './look.json' });
renderer.toneMapping = THREE.NoToneMapping;
// (`look_fit` fits how strong the sun and the place's own light are on what the game adds. Where the sun stands is read
// from the footage's shadows and the haze from how the far tank fades: a fit of whole small frames moves those wrongly.)
const fitAll = look.fitSpace.bind(look); look.fitSpace = () => fitAll().filter(p => p.path === 'sky.brightness' || p.path === 'sky.ambient');

if (!cp.path) controller.path = null;                       // a game played by its keys moves the camera itself
controller.numbers.orbit_m = CAM.dist; controller.numbers.pivot_m = CAM.pivotY;      // measured in imported-figure (see config.js)
const input = createInput(renderer.domElement);
// Played by a person (no harness is there to replay a recording) the tank fights by chance, each play its own; a replay
// begins the simulation over as the recording has it (restart, below).
const sim = createSim({ checkpoint, controller, walls, live: typeof window.__gamegymStartReplay !== 'function' && !window.__gamegymReplayState, seed: (Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0 });
const view = createView({ scene, renderer, assets, splats, look });
const hud = createHud(renderer);
const post = createPost(renderer);
const exposure = createExposure(renderer);
const pace = createPace(renderer);
if (query.get('exposure') === 'off') exposure.state.on = false;      // (to hold the picture against one drawn at the place's own brightness)
const sound = createSound(audio, sim);
const G = sim.G;

function placeCamera() {
  const c = G.camera, st = controller.state, n = controller.numbers;
  if (G.mode !== 'path') {
    const shake = c.shake > 0 ? c.shake * c.shake : 0, t = G.time * 61;
    const v = c.shown || c;
    st.x = v.pivot[0]; st.z = v.pivot[2]; st.y = v.pivot[1] - n.pivot_m; n.orbit_m = v.dist;
    st.yaw = v.yaw + Math.sin(t * 1.3) * 0.006 * shake; st.pitch = v.pitch + Math.sin(t * 1.7 + 1) * 0.006 * shake;
  }
  controller.apply(camera);                                 // the one thing that places the camera (and honours ?pose=)
  camera.updateMatrixWorld(true);
}

const facing = new THREE.Euler(0, 0, 0, 'YXZ');
window.__gbbSceneProbe = () => { facing.setFromQuaternion(camera.quaternion, 'YXZ'); return { camera: { hfov_deg: CAM.hfov, position: camera.position.toArray(), yaw_deg: -facing.y * 180 / Math.PI, pitch_deg: facing.x * 180 / Math.PI } }; };
(window.__gameBeats = window.__gameBeats || []).push({ kind: 'checkpoint', id: checkpoint });

function publish() { window.__gameState = exportState(G, hud.state, audio.names()); }

// The simulation's steps lie on the page's clock, STEP apart from where the game began (a replay's own beginning), and
// each takes the inputs that happened up to its moment. A step is made one display frame after its moment (LATE), by
// when every input up to it has certainly arrived: so a run depends on when its inputs happened and on nothing else.
const LATE = 16;
let last = null, acc = 0, stepMoment = null, replay = window.__gamegymReplayState;
function restart() { last = null; acc = 0; stepMoment = null; input.reset(); if (cp.path) controller.restart(); sim.reset(); sound.reset(); }

// A harness that replays recorded inputs stops the page's clock once the canvas is there and starts it again with
// the replay. Until then the game waits on its first frame and leaves the page's thread free (drawing the place costs
// a whole frame of it, and the harness has to get its calls in). A key, a click on the picture or ten seconds end the
// wait as well, so a page somebody simply opens under such a harness still plays.
let waiting = typeof window.__gamegymStartReplay === 'function', waitFrom = null;
const WAIT_MAX_MS = 10000;
addEventListener('keydown', () => { waiting = false; });
addEventListener('mousedown', e => { if (e.target === renderer.domElement) waiting = false; });

// A clock that is stepped from outside (a replay filmed frame by frame) stands still while a frame is made, and
// its frames come in pairs of which only the later one is ever filmed: there the earlier one is not drawn. The
// simulation runs the same either way.
let stepped = 0, viewDt = 0, replayStart = null;
const STEP_MS = 1000 / 30, RAF_MS = 16;
function filmedNext(now) {                                    // will another frame come before the next picture is taken?
  if (stepped < 2 || replayStart === null) return false;
  const since = now - replayStart, shot = Math.round(Math.ceil(since / STEP_MS - 1e-9) * STEP_MS);
  return since + RAF_MS <= shot + 1e-6;
}

// The place sorts its splats in its own onBeforeRender, which three.js calls after it has already sent this frame's
// buffers to the card: the order drawn would be the frame before's. They are put in order here instead, before the
// frame is put together, so every picture has its own order, and only those the camera can see (splatsort.js;
// splats.js itself is left as it is, and ?sort=file still has its own sort do it, to compare the two).
const fileSort = splats.onBeforeRender; splats.onBeforeRender = () => {};
const sortSplats = query.get('sort') === 'file' ? fileSort : sortFor(splats, about);
// (the look draws through its kit, also when `look_fit` has it draw from a pose of its own: the order is made there)
const kitRender = look.kit.render.bind(look.kit);
look.kit.render = delta => { sortSplats(renderer, scene, camera); kitRender(delta); };
const sortAhead = query.get('sort') === 'file' ? () => {} : sortSplats;      // (the place's own sort starts over at every call: it is left to the draw)

// A frame's work for the page comes before its work for the card. The HUD's canvas is read back, and a reading waits
// until the card has done all it was sent: taken after the scene was sent, it held the page for the whole of the
// scene's drawing while the splats' order had been made with the card idle. So the order and the HUD's canvas are made
// first, while the card is still on the frame before; then the scene is sent, and handed to the card at once (flush:
// left to itself the browser hands it over only at the next reading). What is drawn, and in what order, is the same.
function draw(dt) {
  const before = performance.now();
  placeCamera();
  if (DEBUG && window.__dbg && window.__dbg.pose) window.__dbg.pose(camera, G);      // (?debug only: a view set by hand, for checking against a frame of the footage)
  view.update(G, viewEvents, dt, camera); viewEvents.length = 0;
  sortAhead(renderer, scene, camera);                       // (the look's own call then finds the camera where it was, and keeps the order)
  hud.draw(G, camera, { head9S: view.s9.skull });
  pace.wait();                                              // (one frame at the card at a time: pace.js)
  look.render(dt, view.focus);
  view.fx.warp(camera);
  exposure.render(dt);
  post.render(G, camera, dt);
  hud.render();
  pace.mark();
  renderer.getContext().flush();
  stepped = performance.now() === before ? stepped + 1 : 0;
}

function frame(now) {
  requestAnimationFrame(frame);
  // a replay begins the recording over: its time zero is the moment it started
  if (window.__gamegymReplayState !== replay) {
    replay = window.__gamegymReplayState; waiting = false;
    if (!window.__gamegymClock) { restart(); if (replay && Number.isFinite(replay.start)) { replayStart = stepMoment = replay.start; last = replay.start + LATE; } }
  }
  if (waiting) { if (waitFrom === null) waitFrom = now; if (now - waitFrom < WAIT_MAX_MS) return; waiting = false; }
  if (stepMoment === null) stepMoment = now - LATE;
  if (last === null) last = now;
  const gone = Math.max(0, now - last) / 1000, dt = Math.min(0.25, gone); if (now > last) last = now; acc += dt; viewDt += dt;
  stepMoment += (gone - dt) * 1000;                          // (time a stalled page lost is not played: the steps' moments move on by it)
  const due = Math.min(20, Math.floor((acc + 1e-6) / STEP));
  audio.begin(now);
  for (let steps = 0; steps < due; steps++) {
    stepMoment += STEP * 1000; sim.step(input, stepMoment); sound.step(sim.events);
    for (const e of sim.events) { const beat = BEATS[e.type]; if (beat) window.__gameBeats.push(beat(e)); }
    acc -= STEP; viewEvents.push(...sim.events); sim.events.length = 0; publish();
  }
  sound.frame(); audio.end();
  if (filmedNext(now)) return;
  draw(viewDt); viewDt = 0;
}
const viewEvents = [];

// The picture follows its window. The size was taken once, as the page loaded: a page that gave the game more room
// afterwards (the harness's focus mode, a window made larger) kept the small picture in a corner of it. Now the canvas,
// the look and the camera are set again as they are at the start, for the size the window has.
addEventListener('resize', () => {
  const wide = innerWidth, high = innerHeight; if (!(wide > 0 && high > 0)) return;
  renderer.setPixelRatio(1); renderer.setSize(wide, high); look.setSize(wide, high, 1);
  camera.aspect = wide / high; camera.fov = 2 * Math.atan(Math.tan(CAM.hfov * Math.PI / 360) / camera.aspect) * 180 / Math.PI; camera.updateProjectionMatrix();
});
// the story's moments as the page reports them: a line beginning, the notice, the tank's end, the quiet after it, the fragment taken up
const BEATS = {
  subtitle: e => ({ kind: 'subtitle', text: e.text }), notice: e => ({ kind: 'prompt', text: e.text }),
  bossDestroyed: () => ({ kind: 'interaction', id: 'boss_destroyed' }), aftermathStart: () => ({ kind: 'interaction', id: 'aftermath_start' }),
  coreReached: () => ({ kind: 'interaction', id: 'item_pickup' }),
  swing: e => ({ kind: 'interaction', id: 'strike_' + e.name }),      // (which strike each press began)
  tankMove: e => ({ kind: 'interaction', id: 'tank_' + e.move + (e.side ? (e.side < 0 ? '_left' : '_right') : '') }),      // (each of the tank's moves as it begins)
  // (and what else the fight is made of, each as it happens: a limb landing, a row of discs leaving the gun, a wave of orbs
  // leaving the secondary turrets, the Pod's program begun and its beam out, an evade made as a blow arrives, the tank down)
  slam: () => ({ kind: 'interaction', id: 'tank_limb_lands' }), darkVolley: () => ({ kind: 'interaction', id: 'tank_disc_row' }),
  orbWave: e => ({ kind: 'interaction', id: 'tank_orbs_' + e.kind }), laserCharge: () => ({ kind: 'interaction', id: 'pod_program' }),
  laserFire: () => ({ kind: 'interaction', id: 'pod_beam' }), perfectEvade: () => ({ kind: 'interaction', id: 'perfect_evade' }), bossDown: () => ({ kind: 'interaction', id: 'tank_down' }),
};

placeCamera(); view.update(G, [], 0, camera); publish();
if (DEBUG) {
  window.__dbg = { G, sim, view, controller, camera, scene, renderer, hud, audio, THREE, sortSplats, fileSort, splats, post, look, exposure };
  // ?debug&cam=yaw,pitch looks from another side (degrees), for checking a figure against the footage
  const cam = (query.get('cam') || '').split(',').map(Number);
  if (cam.length === 2 && cam.every(Number.isFinite)) { G.camera.yaw = G.camera.yawGoal = cam[0] * Math.PI / 180; G.camera.pitch = G.camera.pitchGoal = cam[1] * Math.PI / 180; }
}
document.title = 'NieR:Automata';
draw(0); draw(0);                                           // everything is compiled and on the card before the picture shows (twice: the first frame of a new program may come out blank)
// three.js makes a material's program for the lights that are there, and the tank's lamps are among them while it is
// there: when it went (destroyed), or came, every other model's program was made anew in that one frame, a halt of up to
// a second. So the programs for the scene without the tank (or with it, where it is not there yet) are asked for now;
// the card makes them while the game runs, and nothing is drawn by this.
{ const there = view.tank.visible; view.tank.visible = !there; renderer.compile(scene, camera); view.tank.visible = there; }
document.body.appendChild(renderer.domElement);             // only now: the first frame anyone sees is the checkpoint's
sound.start();
requestAnimationFrame(frame);
