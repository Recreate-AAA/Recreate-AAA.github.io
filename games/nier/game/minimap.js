// The minimap: a square in the lower right corner (x 1600-1855, y 844-1099), the map turning with the camera so
// that what the camera faces is up, 2B's arrow in the middle, the story marker on the edge toward its place.
import { clamp } from './util.js';

const X0 = 1600, Y0 = 844, S = 256, CX = X0 + S / 2, CY = Y0 + S / 2;
const PPM = 0.8175;                  // map pixels a metre (the footage's minimap against the tracked camera: tools/mm.py)
const BASE = '#686351', CREAM = '#d9d4bc';
// The footage's map is flat: its ground tone and three tones on it, laid out in squares that stay upright on the screen
// whichever way the map is turned (boss-fight-2 70 s: sixty squares across).
const TONES = [[104, 99, 81], [159, 157, 135], [134, 129, 110], [75, 74, 62]], CELLS = 60;
// The map itself is the footage's own: its minimap frames laid together north up at twice their size (tools/mm.py build,
// verification/crops/mm_map.png), cut to what they cover; it is put into the map's flat tones when the page loads. MAP says where the place's
// metres fall in that picture: pixel = K * metre + O.
const MAP = { src: 'assets/hud/minimap.png', k: 1.6349, ox: 875.70 - 601, oy: 817.08 - 511, up: 2 };
const picture = (() => { if (typeof Image === 'undefined') return null; const im = new Image(); im.src = MAP.src; return im; })();
let flat = null, low = null;
function tones() {                   // the picture, each point of it in the nearest of the map's tones
  const c = document.createElement('canvas'); c.width = picture.naturalWidth; c.height = picture.naturalHeight;
  try {
    const x = c.getContext('2d'); x.drawImage(picture, 0, 0); const im = x.getImageData(0, 0, c.width, c.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      let best = 0, err = 1e9; if (d[i + 3] > 127) for (let t = 0; t < TONES.length; t++) { const e = (d[i] - TONES[t][0]) ** 2 + (d[i + 1] - TONES[t][1]) ** 2 + (d[i + 2] - TONES[t][2]) ** 2; if (e < err) { err = e; best = t; } }
      d[i] = TONES[best][0]; d[i + 1] = TONES[best][1]; d[i + 2] = TONES[best][2]; d[i + 3] = 255;
    }
    x.putImageData(im, 0, 0);
  } catch (e) { return picture; }
  return c;
}
const OBJECTIVE = [-104, -100];     // where the story marker lies, beyond the rides (boss-fight-1 30 s: 36 px right and 101 px below the map's middle, the view heading -207)
const ICONS = [[-82, 91, 'access']];      // (the same frame: 91 px right of the middle, 46 px above it)

export function drawMap(ctx, G, alpha) {
  const p = G.player, c = G.camera, yaw = c.yaw;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  // place -> map: the camera's forward is up
  const to = (x, z) => { const dx = x - p.pos[0], dz = z - p.pos[2]; return [CX + (dx * cos + dz * sin) * PPM, CY + (dz * cos - dx * sin) * PPM]; };
  ctx.save(); ctx.globalAlpha = alpha * 0.94;
  ctx.beginPath(); ctx.rect(X0 + 8, Y0 + 8, S - 16, S - 16); ctx.clip();
  ctx.fillStyle = BASE; ctx.fillRect(X0, Y0, S, S);
  if (picture && picture.complete && picture.naturalWidth) {
    if (!flat) { flat = tones(); low = document.createElement('canvas'); low.width = low.height = CELLS; }
    const l = low.getContext('2d'), u = CELLS / S / MAP.up;
    l.setTransform(1, 0, 0, 1, 0, 0); l.fillStyle = BASE; l.fillRect(0, 0, CELLS, CELLS); l.imageSmoothingEnabled = false;
    l.translate(CELLS / 2, CELLS / 2); l.rotate(-yaw); l.scale(u, u); l.translate(-(MAP.k * p.pos[0] + MAP.ox), -(MAP.k * p.pos[2] + MAP.oy)); l.drawImage(flat, 0, 0);
    ctx.imageSmoothingEnabled = false; ctx.drawImage(low, X0, Y0, S, S); ctx.imageSmoothingEnabled = true;
  }
  // the story marker: a warm glow with a diamond, held at the edge when its place is off the map
  let [ox, oy] = to(OBJECTIVE[0], OBJECTIVE[1]); const k = Math.max(Math.abs(ox - CX), Math.abs(oy - CY)) / (S / 2 - 26);
  if (k > 1) { ox = CX + (ox - CX) / k; oy = CY + (oy - CY) / k; }
  const g = ctx.createRadialGradient(ox, oy + 8, 3, ox, oy + 8, 31); g.addColorStop(0, 'rgba(222,112,78,0.7)'); g.addColorStop(0.55, 'rgba(222,112,78,0.42)'); g.addColorStop(1, 'rgba(222,112,78,0)');
  ctx.fillStyle = g; ctx.fillRect(ox - 34, oy - 26, 68, 68);
  ctx.save(); ctx.translate(ox, oy); ctx.rotate(Math.PI / 4); ctx.fillStyle = '#efe6d6'; ctx.fillRect(-8, -8, 16, 16); ctx.fillStyle = '#d86a4c'; for (const [a, b] of [[-6, -6], [1, -6], [-6, 1], [1, 1]]) ctx.fillRect(a, b, 5, 5); ctx.restore();
  for (const [x, z, kind] of ICONS) { const [mx, my] = to(x, z); ctx.strokeStyle = CREAM; ctx.lineWidth = 1.6; ctx.strokeRect(mx - 8, my, 7, 6); ctx.strokeRect(mx, my, 7, 6); ctx.strokeRect(mx - 4, my - 7, 7, 6); }
  // 9S: a small dark diamond pair
  const mark = (x, z) => { const [mx, my] = to(x, z); ctx.save(); ctx.translate(mx, my); ctx.fillStyle = '#2f2c26'; ctx.strokeStyle = CREAM; ctx.lineWidth = 1; for (const dy of [-4, 3]) { ctx.beginPath(); ctx.moveTo(0, dy - 5); ctx.lineTo(5, dy); ctx.lineTo(0, dy + 5); ctx.lineTo(-5, dy); ctx.closePath(); ctx.fill(); ctx.stroke(); } ctx.restore(); };
  mark(G.companion.pos[0], G.companion.pos[2]);
  // 2B: an arrow where she faces, two dots at its foot
  ctx.save(); ctx.translate(CX, CY); ctx.rotate(p.facing - yaw);
  ctx.fillStyle = '#f2efe4'; ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(7, 9); ctx.lineTo(0, 4); ctx.lineTo(-7, 9); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3b382f'; ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(3, 0); ctx.lineTo(0, 4); ctx.lineTo(-3, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2efe4'; ctx.fillRect(-11, 10, 3, 3); ctx.fillRect(8, 10, 3, 3);
  ctx.restore();
  ctx.restore();
  // the frame: thin lines that overshoot the corners, a small square on each
  ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = '#3d3a31'; ctx.lineWidth = 5; ctx.strokeRect(X0 + 6.5, Y0 + 6.5, S - 13, S - 13);
  ctx.strokeStyle = CREAM; ctx.lineWidth = 1.6; ctx.strokeRect(X0 + 2, Y0 + 2, S - 4, S - 4);
  ctx.fillStyle = CREAM; for (const [x, y] of [[X0, Y0], [X0 + S, Y0], [X0, Y0 + S], [X0 + S, Y0 + S]]) ctx.fillRect(x - 1, y - 1, 5, 5);
  ctx.restore();
}
