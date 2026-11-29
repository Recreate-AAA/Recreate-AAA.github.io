// What is drawn over the picture: health, minimap, the companion's tag, the tank's label, the warning banner,
// subtitles, numbers, the Pod's ring and marks, the dark bands. Laid out in the recordings' own pixels (1920 x 1200)
// on a 2D canvas that the page puts over the scene as one texture. Of that texture only what changed since the frame
// before goes to the card (all of it, every frame, took as long as drawing the place).
import * as THREE from 'three';
import { BOSS, PLAYER, TEXT, CAM } from './config.js';
import { clamp } from './util.js';
import { drawMap } from './minimap.js';

const W = 1920, H = 1200;
const CREAM = '#d9d4bc', CREAM_RGB = '217,212,188', INK = 'rgba(30,26,22,0.85)';
const BOLD = '"Arial Rounded MT Bold", "Segoe UI Semibold", "Segoe UI", Arial, sans-serif';
const THIN = '"Century Gothic", "Segoe UI Light", "Segoe UI", Arial, sans-serif';

export function createHud(renderer) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });        // (its pixels are read back piece by piece: kept in the page's own memory)
  const tex = new THREE.DataTexture(new Uint8Array(W * H * 4), W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const whole = new THREE.PlaneGeometry(2, 2), upright = whole.clone(); upright.attributes.uv.array.set([0, 0, 1, 0, 0, 1, 1, 1]);     // the texture's first row is the canvas's top one
  const layer = (order, geometry, look) => { const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, ...look })); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m; };
  // what covers the picture in one colour is no part of the canvas: under its elements the fade to black and the dark
  // bands, over them the veil of a game that is over
  const fade = layer(0, whole, { color: 0x000000 });
  const bands = [1, -1].map(side => { const b = layer(1, whole, { color: 0x000000 }); b.scale.y = 96 / H; b.position.y = side * (1 - 96 / H); return b; });
  layer(2, upright, { map: tex, premultipliedAlpha: false });
  const veil = layer(3, whole, { color: new THREE.Color('rgb(20,20,20)'), opacity: 0.35 });
  const _v = new THREE.Vector3();
  const state = {};        // what each element shows, for the game's state record

  // An element is drawn between begin() and end(name): what it drew on lies in a box, which the drawing calls below
  // widen. After the last one, send() reads each box's pixels back and sends them to the card where they are not what
  // the element had there the frame before; where an element was and no longer is, is sent as well. So a still
  // element costs a comparison, and a moving one its own few pixels.
  let box = null, now = new Map(), was = new Map();
  const part = new THREE.DataTexture(null, 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType), partAt = new THREE.Vector2();
  const grow = (x0, y0, x1, y1) => { if (!box) return; if (x0 < box[0]) box[0] = x0; if (y0 < box[1]) box[1] = y0; if (x1 > box[2]) box[2] = x1; if (y1 > box[3]) box[3] = y1; };
  const begin = () => { box = [W, H, 0, 0]; };
  const end = name => { now.set(name, { x: clamp(Math.floor(box[0]), 0, W), y: clamp(Math.floor(box[1]), 0, H), x1: clamp(Math.ceil(box[2]), 0, W), y1: clamp(Math.ceil(box[3]), 0, H), data: null }); box = null; };
  const put = (r, data) => {
    const w = r.x1 - r.x, h = r.y1 - r.y; if (!(w > 0 && h > 0)) return;
    part.image = { data: data || ctx.getImageData(r.x, r.y, w, h).data, width: w, height: h };
    renderer.copyTextureToTexture(part, tex, null, partAt.set(r.x, r.y));
  };
  const alike = (a, b) => {
    if (a.length !== b.length) return false;
    const p = new Uint32Array(a.buffer, a.byteOffset, a.length >> 2), q = new Uint32Array(b.buffer, b.byteOffset, b.length >> 2);
    for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return false;
    return true;
  };
  function send() {
    for (const [name, r] of now) {
      const o = was.get(name), there = !!o && o.x === r.x && o.y === r.y && o.x1 === r.x1 && o.y1 === r.y1;
      if (r.x1 > r.x && r.y1 > r.y) r.data = ctx.getImageData(r.x, r.y, r.x1 - r.x, r.y1 - r.y).data;
      if (there && (!r.data || (o.data && alike(o.data, r.data)))) continue;
      if (o && !there) put(o);
      if (r.data) put(r, r.data);
    }
    for (const [name, o] of was) if (!now.has(name)) put(o);
    [now, was] = [was, now]; now.clear();
  }

  const text = (s, x, y, font, fill = CREAM, { align = 'left', spacing = 0, stroke = 0, strokeStyle = INK, alpha = 1, shadow = 0 } = {}) => {
    ctx.save(); ctx.font = font; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.globalAlpha *= alpha;
    try { ctx.letterSpacing = spacing + 'px'; } catch (e) { /* older canvases have no tracking */ }
    if (align === 'center' && spacing) x += spacing / 2;
    if (shadow) { ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = shadow; }
    if (stroke) { ctx.lineWidth = stroke; ctx.strokeStyle = strokeStyle; ctx.lineJoin = 'round'; ctx.strokeText(s, x, y); }
    ctx.fillStyle = fill; ctx.fillText(s, x, y);
    if (box) {
      const m = ctx.measureText(s), wide = m.width, pad = 4 + stroke + 2 * shadow;
      const left = Math.max(m.actualBoundingBoxLeft, align === 'left' ? 0 : align === 'center' ? wide / 2 : wide), right = Math.max(m.actualBoundingBoxRight, align === 'left' ? wide : align === 'center' ? wide / 2 : 0);
      grow(x - left - pad, y - m.actualBoundingBoxAscent - pad, x + right + pad, y + m.actualBoundingBoxDescent + pad);
    }
    ctx.restore();
  };
  const dot = (x, y, r, fill = CREAM) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); grow(x - r - 2, y - r - 2, x + r + 2, y + r + 2); };
  const line = (x0, y0, x1, y1, w = 2, style = CREAM) => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineWidth = w; ctx.strokeStyle = style; ctx.stroke(); grow(Math.min(x0, x1) - w - 2, Math.min(y0, y1) - w - 2, Math.max(x0, x1) + w + 2, Math.max(y0, y1) + w + 2); };

  // a world point in the picture's pixels (null behind the camera)
  function project(camera, p, out = {}) {
    _v.set(p[0], p[1], p[2]).project(camera);
    if (_v.z > 1 || _v.z < -1) return null;
    out.x = (_v.x * 0.5 + 0.5) * W; out.y = (-_v.y * 0.5 + 0.5) * H; return out;
  }

  function playerHealth(G, a) {
    const p = G.player; begin(); grow(62, 88, 436, 186); ctx.save(); ctx.globalAlpha = a;
    const x0 = 92, x1 = 410, frac = clamp(p.hp / p.hpMax, 0, 1), lag = clamp(p.hpLag / p.hpMax, 0, 1);
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 3;
    ctx.fillStyle = `rgba(${CREAM_RGB},0.28)`; ctx.fillRect(x0, 121, x1 - x0, 10);                    // the empty bar
    if (lag > frac) { ctx.fillStyle = '#c0453a'; ctx.fillRect(x0 + (x1 - x0) * frac, 121, (x1 - x0) * (lag - frac), 10); }      // what was just lost
    ctx.fillStyle = CREAM; ctx.fillRect(x0, 121, (x1 - x0) * frac, 10);
    ctx.fillRect(x0, 99, 5, 5); ctx.fillRect(x1 - 5, 99, 5, 5);
    ctx.fillRect(x0, 135, x1 - x0, 2.5); ctx.fillRect(x0, 140.5, x1 - x0, 1.5);
    dot(421, 141, 3.6);
    ctx.beginPath(); ctx.arc(78, 140, 6.5, 0, Math.PI * 2); ctx.lineWidth = 2.6; ctx.strokeStyle = CREAM; ctx.stroke();
    text('Lv:', 94, 171, `17px ${BOLD}`, CREAM, { spacing: 1.2, shadow: 3 }); text(String(p.level), 131, 172, `24px ${BOLD}`, CREAM, { shadow: 3 });
    ctx.restore(); end('health');
    state.playerHealth = { shown: a > 0.5, value: Math.round(p.hp), max: p.hpMax, level: 'Lv:' + p.level };
  }

  // (figure 0, 5, 13.5 and 15 s: its dot stands straight over the joint his head turns on, 0.26 m above it, whichever way
  // the head is turned or bowed: found where the four sightings meet, 2 cm apart; the key is a light grey square 22 across, its middle 50 right of the dot and 45 above it, inside a
  // translucent ring 38 across; his name in bold capitals 14 high begins 8 past the ring)
  function tag9S(G, camera, head) {
    const n = G.companion, at = project(camera, head ? [head.x, head.y + 0.26, head.z] : [n.pos[0], n.pos[1] + 1.55, n.pos[2]]);
    state.companionTag = { text: '9S', shown: !!at };
    if (!at) return;
    const cx = at.x + 50, cy = at.y - 45;
    begin(); grow(cx - 23, cy - 23, cx + 23, cy + 23);
    line(at.x, at.y, cx - 11, cy + 9, 2); dot(at.x, at.y, 3.4);
    ctx.fillStyle = 'rgba(34,30,30,0.5)'; ctx.beginPath(); ctx.arc(cx, cy, 19, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(132,124,102,0.6)'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.arc(cx, cy, 17.4, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = `rgba(${CREAM_RGB},0.93)`; ctx.beginPath(); ctx.roundRect(cx - 11, cy - 11, 22, 22, 3.5); ctx.fill();
    text('E', cx, cy + 5.5, `bold 15px ${BOLD}`, '#4a4640', { align: 'center' });
    text('9S', cx + 27, cy + 7, `900 20px ${BOLD}`, CREAM, { spacing: 0.6, stroke: 0.7, strokeStyle: CREAM, shadow: 4 });
    end('tag');
  }

  function bossLabel(G, camera, a) {
    const b = G.boss; if (!b || !b.present) { state.bossLabel = { shown: false }; return; }
    const at = project(camera, b.aimPoint());
    state.bossLabel = { shown: !!at && a > 0.5, text: BOSS.name, level: 'Lv:' + b.level, value: Math.round(b.hp), max: b.hpMax };
    if (!at) return;
    // the label keeps one height on the screen (its bar at y 308 in every frame of the recordings) and follows the tank sideways
    const x = clamp(at.x, 240, W - 240), y = 308, wBar = 244;
    ctx.save(); ctx.globalAlpha = a;
    begin(); grow(x - wBar / 2 - 6, y - 10, x + wBar / 2 + 6, y + 14);
    text(BOSS.name, x, y - 28, `21px ${BOLD}`, CREAM, { align: 'center', spacing: 2.6, stroke: 3.5, strokeStyle: 'rgba(40,34,30,0.55)' });
    line(x - wBar / 2 - 10, y - 14, x + wBar / 2 + 10, y - 14, 1.6); dot(x - wBar / 2 - 12, y - 14, 3); dot(x + wBar / 2 + 12, y - 14, 3);
    ctx.fillStyle = 'rgba(40,34,30,0.5)'; ctx.fillRect(x - wBar / 2, y - 6, wBar, 9);
    const lost = clamp((b.hp - b.hpShown) / b.hpMax, -1, 0);
    ctx.fillStyle = CREAM; ctx.fillRect(x - wBar / 2, y - 6, wBar * clamp(b.hp / b.hpMax, 0, 1), 9);
    if (lost < 0) { ctx.fillStyle = '#c56549'; ctx.fillRect(x - wBar / 2 + wBar * clamp(b.hp / b.hpMax, 0, 1), y - 6, wBar * -lost, 9); }
    ctx.fillRect(x - wBar / 2 - 2, y + 7, 3, 3); ctx.fillRect(x + wBar / 2 - 1, y + 7, 3, 3);
    text('Lv:' + b.level, x, y + 33, `26px ${BOLD}`, CREAM, { align: 'center', spacing: 2, stroke: 3.5, strokeStyle: 'rgba(40,34,30,0.55)' });
    end('boss');
    // the mark on the tank itself
    begin(); grow(at.x - 11, at.y - 131, at.x + 11, at.y - 109);
    ctx.beginPath(); ctx.arc(at.x, at.y - 120, 7, 0, Math.PI * 2); ctx.lineWidth = 1.6; ctx.strokeStyle = CREAM; ctx.stroke(); dot(at.x, at.y - 120, 1.8);
    end('bossMark'); ctx.restore();
  }

  function banner(G) {
    const bn = G.hud.banner; state.banner = { shown: bn.phase !== 'none', headline: TEXT.warning, name: BOSS.name, phase: bn.phase };
    if (bn.phase === 'none') return;
    let open = 1, alpha = 1, lineOnly = 0;
    if (bn.phase === 'open') { open = clamp(bn.time / 0.22, 0, 1); alpha = open; }
    else if (bn.phase === 'close') { open = clamp(1 - bn.time / 0.12, 0.06, 1); lineOnly = clamp((bn.time - 0.12) / 0.18, 0, 1); }
    const h = 180 * open, cy = 600;
    begin(); grow(0, cy - 94, W, cy + 94); end('banner');          // (all of it lies in this strip)
    ctx.save();
    if (lineOnly > 0) { ctx.fillStyle = CREAM; ctx.fillRect(0, cy - 4 - lineOnly * 60, W, 7); ctx.restore(); return; }
    ctx.globalAlpha = 0.97 * alpha; ctx.fillStyle = 'rgb(77,72,65)'; ctx.fillRect(0, cy - h / 2, W, h);
    ctx.beginPath(); ctx.rect(0, cy - h / 2, W, h); ctx.clip(); ctx.globalAlpha = alpha;
    text(TEXT.warning.split('').join(' '), 960, 588, `300 54px ${THIN}`, CREAM, { align: 'center', spacing: 9 });
    line(408, 618, 1512, 618, 1.6); dot(397, 618, 3.4); dot(1523, 618, 3.4);
    text(BOSS.name, 960, 658, `21px ${BOLD}`, CREAM, { align: 'center', spacing: 2.6 });
    ctx.restore();
  }

  function subtitles(G) {
    const d = G.dialogue; state.subtitle = { text: d.line, elapsed: d.line ? +d.elapsed.toFixed(2) : 0 }; state.notice = { text: d.notice };
    if (d.line) { const a = clamp(Math.min(d.elapsed / 0.15, (d.hold - d.elapsed) / 0.2), 0, 1); begin(); text(d.line, 960, 1109, `27px ${BOLD}`, '#e8e6dc', { align: 'center', spacing: 2.2, shadow: 5, alpha: a }); end('subtitle'); }
    if (d.notice) {
      const a = clamp(d.noticeElapsed / 0.2, 0, 1), blink = Math.floor(d.noticeElapsed * 2.5) % 2 === 0;
      begin(); grow(1828, 1056, 1845, 1084);
      text(d.notice, 1826, 1078, `20px ${BOLD}`, '#e8e6dc', { align: 'right', spacing: 1.6, shadow: 4, alpha: a });
      if (blink) { ctx.fillStyle = '#e8e6dc'; ctx.globalAlpha = a; ctx.fillRect(1832, 1060, 9, 20); ctx.globalAlpha = 1; }
      end('notice');
    }
  }

  // each number falls from where it was dealt, and one that would lie on a later one goes on down under it: a run of
  // blows on one spot reads as a column, the latest on top (boss-fight-2 1.5 s, 70 s)
  // What she is healed by stays with her (boss-fight-1 14.5 to 14.9 s, 16.0 to 17.0 s): each number comes up at one place a
  // third of her height over her head, the one before it steps down a line and is fainter, and those of one moment lie on
  // one another; none travels, and no more than three lines of them show.
  function numbers(G, camera) {
    const shown = [], placed = [], p = G.player, over = project(camera, [p.pos[0], p.pos[1] + PLAYER.height * 1.16, p.pos[2]]);      // (her head in the stance is a little under her standing height: a third of her height over it)
    let slot = 0, newer = null;
    for (let i = G.hud.numbers.length - 1; i >= 0; i--) {
      const n = G.hud.numbers[i], k = n.age / n.life, heal = n.kind === 'heal';
      if (heal) {
        if (newer !== null && n.age - newer > 0.06) slot++;
        newer = n.age; if (!over || slot > 2) continue;
        const a = (k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3) * [1, 0.5, 0.28][slot];
        begin(); text(n.text, over.x, over.y + slot * 31, `24px ${BOLD}`, '#f1eee4', { align: 'center', stroke: 4, strokeStyle: 'rgba(50,44,40,0.75)', alpha: a, spacing: 1 }); end('number' + shown.length);
        shown.unshift(n.text); continue;
      }
      const at = project(camera, n.pos); if (!at) continue;
      const a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3, x = at.x; let y = at.y + n.age * 70;
      for (let again = true, tries = 0; again && tries < 16; tries++) { again = false; for (const q of placed) if (Math.abs(q[0] - x) < (n.text.length + q[2]) * 7.5 + 4 && Math.abs(q[1] - y) < 26.5) { y = q[1] + 27; again = true; } }
      placed.push([x, y, n.text.length]);
      begin(); text(n.text, x, y, `25px ${BOLD}`, '#f1eee4', { align: 'center', stroke: 4, strokeStyle: 'rgba(50,44,40,0.75)', alpha: a, spacing: 1 }); end('number' + shown.length);
      shown.unshift(n.text);
    }
    state.numbers = shown;
  }

  function podMarks(G, camera) {
    const pod = G.pods.pod042, at = project(camera, pod.pos);
    state.firingRing = { shown: pod.firing }; state.aimMarker = { shown: !!G.hud.aim }; state.skillRing = { shown: pod.cooldown > 0, label: 'SKL', value: pod.cooldown > 0 ? Math.ceil(pod.cooldown) : 0 };
    if (pod.firing && at) {
      // As it begins to fire, four corners of a square stood on its point close in round the Pod (pod 0.70 s: 110 px out
      // and thick; 1.00 s: 55 px out), and where they meet the ring forms: two arcs, four small rings on it, a turning tick
      // (1.10 s the small rings, 1.30 s the arcs, whole by 3.0 s)
      const f = pod.firedFor ?? 9, close = Math.min(1, f / 0.5), ringIn = Math.min(1, Math.max(0, (f - 0.45) / 0.35));
      ctx.save(); ctx.strokeStyle = `rgba(${CREAM_RGB},0.9)`; ctx.lineWidth = 2;
      const r = 54, rot = G.time * 2.4, cy = at.y + 8;
      const reach = f < 0.62 ? 132 : r + 8; begin(); grow(at.x - reach, cy - reach, at.x + reach, cy + reach); end('ring');
      if (f < 0.62) {
        const R = 118 - 62 * close, c = R * 0.42, k = Math.SQRT1_2; ctx.globalAlpha = Math.min(1, f / 0.08) * Math.min(1, (0.62 - f) / 0.1); ctx.lineWidth = 7 - 3.5 * close; ctx.lineJoin = 'miter'; ctx.strokeStyle = `rgba(${CREAM_RGB},0.95)`;
        for (let i = 0; i < 4; i++) { const ux = Math.cos(i * Math.PI / 2), uy = Math.sin(i * Math.PI / 2), px = at.x + ux * R, py = cy + uy * R; ctx.beginPath(); ctx.moveTo(px + (-ux - uy) * k * c, py + (-uy + ux) * k * c); ctx.lineTo(px, py); ctx.lineTo(px + (-ux + uy) * k * c, py + (-uy - ux) * k * c); ctx.stroke(); }
        ctx.globalAlpha = 1; ctx.lineWidth = 2; ctx.strokeStyle = `rgba(${CREAM_RGB},0.9)`;
      }
      if (ringIn > 0) {
        ctx.globalAlpha = ringIn;
        for (let i = 0; i < 4; i++) { if (f > 0.75) { ctx.beginPath(); ctx.arc(at.x, cy, r, rot + i * Math.PI / 2 + 0.22, rot + (i + 1) * Math.PI / 2 - 0.22); ctx.stroke(); } ctx.beginPath(); ctx.arc(at.x + Math.cos(rot + i * Math.PI / 2) * r, cy + Math.sin(rot + i * Math.PI / 2) * r, 4, 0, Math.PI * 2); ctx.stroke(); }
        if (f > 0.75) { ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(at.x, cy, r - 12, -rot, -rot + Math.PI * 1.3); ctx.stroke(); }
      }
      ctx.restore();
    }
    if (G.hud.aim) {
      const t = project(camera, G.hud.aim);
      if (t) { begin(); grow(t.x - 30, t.y - 30, t.x + 30, t.y + 30); end('aim'); ctx.save(); ctx.strokeStyle = CREAM; ctx.lineWidth = 2.4; const s = 26, c = 9; for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.beginPath(); ctx.moveTo(t.x + sx * s, t.y + sy * (s - c)); ctx.lineTo(t.x + sx * s, t.y + sy * s); ctx.lineTo(t.x + sx * (s - c), t.y + sy * s); ctx.stroke(); } dot(t.x, t.y, 2.5); ctx.restore(); }
    }
    if (pod.cooldown > 0) {
      const p = project(camera, [pod.pos[0], pod.pos[1] - 0.72, pod.pos[2]]);
      if (p) {
        const x = clamp(p.x, 70, W - 70), y = clamp(p.y, 70, H - 70);
        begin(); grow(x - 48, y - 48, x + 48, y + 48);
        ctx.save(); ctx.beginPath(); ctx.arc(x, y, 43, 0, Math.PI * 2); ctx.fillStyle = 'rgba(58,52,46,0.55)'; ctx.fill();
        ctx.lineWidth = 5; ctx.strokeStyle = CREAM; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 35, 0, Math.PI * 2); ctx.lineWidth = 1.2; ctx.strokeStyle = `rgba(${CREAM_RGB},0.7)`; ctx.stroke(); ctx.restore();
        text('SKL', x, y - 9, `15px ${BOLD}`, CREAM, { align: 'center', spacing: 1 });
        text(String(Math.ceil(pod.cooldown)), x, y + 20, `25px ${BOLD}`, CREAM, { align: 'center', spacing: 0.5 });
        end('skill');
      }
    }
  }

  function draw(G, camera, marks = {}) {
    ctx.clearRect(0, 0, W, H);
    const h = G.hud;
    fade.visible = G.fade > 0; fade.material.opacity = clamp(G.fade, 0, 1);
    for (const b of bands) { b.visible = h.bands > 0.01; b.material.opacity = 0.5 * h.bands; }
    state.bands = { shown: h.bands > 0.5 };
    if (!h.hidden) {
      numbers(G, camera);
      if (h.bossLabel > 0.01 && G.fight.marked && h.banner.phase === 'none') bossLabel(G, camera, h.bossLabel); else state.bossLabel = { shown: false };
      podMarks(G, camera);
      // (his tag is a prompt: it is up while nothing fights, and gone from the first blow to the end)
      if (h.tag9S > 0.01 && !(G.boss && G.boss.present && G.boss.engaged) && !G.fight.ended) tag9S(G, camera, marks.head9S); else state.companionTag = { text: '9S', shown: false };
      if (h.hpBar > 0.01) playerHealth(G, h.hpBar); else state.playerHealth = { shown: false, value: Math.round(G.player.hp), max: G.player.hpMax, level: 'Lv:' + G.player.level };
      if (h.minimap > 0.01) { begin(); grow(1594, 838, 1864, 1108); drawMap(ctx, G, h.minimap); end('map'); state.minimap = { shown: h.minimap > 0.5 }; } else state.minimap = { shown: false };
      banner(G);
    } else { state.numbers = []; state.bossLabel = { shown: false }; state.playerHealth = { shown: false }; state.minimap = { shown: false }; state.companionTag = { shown: false }; state.banner = { shown: false }; state.firingRing = { shown: false }; state.aimMarker = { shown: false }; state.skillRing = { shown: false }; }
    subtitles(G);
    veil.visible = !!G.gameOver;
    send();
  }

  function render() { const keep = renderer.autoClear; renderer.autoClear = false; renderer.render(scene, cam); renderer.autoClear = keep; }
  return { draw, render, state, canvas, texture: tex };
}
