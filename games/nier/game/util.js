// Small maths shared by the simulation and the view.
export const TAU = Math.PI * 2, DEG = Math.PI / 180;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (k) => k * k * (3 - 2 * k);
export const ease = (rate, dt) => 1 - Math.exp(-rate * dt);                 // share of a gap closed in dt at `rate` per second
export const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };      // into -pi..pi
export const turnTo = (a, b, max) => { const d = wrap(b - a); return a + clamp(d, -max, max); };
export const hyp = Math.hypot;
// headings: 0 looks along -z, positive turns right (as controller.js has the camera)
export const fwd = yaw => [Math.sin(yaw), -Math.cos(yaw)];
export const rgt = yaw => [Math.cos(yaw), Math.sin(yaw)];
export const heading = (dx, dz) => Math.atan2(dx, -dz);
export function rng(seed) {                                                  // mulberry32: the same run every time
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.pick = list => list[Math.floor(f() * list.length)];
  f.state = () => a; f.seed = s => { a = s >>> 0; };
  return f;
}
export const r3 = v => Math.round(v * 1000) / 1000;
