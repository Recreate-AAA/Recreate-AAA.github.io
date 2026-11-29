// The place's own light on what the game adds. assets/light/probes.json holds, for a grid of points 1.1 m over the
// paving, what the place's picture shows around each on every side (tools/bakeprobes.py: the sky, the orange pavilion,
// the strings of lamps, the dark paving), as second-order spherical harmonics. The figures are lit from every side by
// what is around the spot 2B stands on: the sun apart, nothing here chooses a colour for them.
import * as THREE from 'three';

export function createPlaceLight(table) {
  const probe = new THREE.LightProbe(), c = probe.sh.coefficients, { x0, z0, step, nx, nz, sh } = table;
  const mix = new Float64Array(27);
  // the light at (x, z): between the four points around it
  function at(x, z) {
    const u = Math.min(nx - 1.001, Math.max(0, (x - x0) / step)), v = Math.min(nz - 1.001, Math.max(0, (z - z0) / step));
    const i = Math.floor(u), k = Math.floor(v), a = u - i, b = v - k;
    const w = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b], s = [sh[k * nx + i], sh[k * nx + i + 1], sh[(k + 1) * nx + i], sh[(k + 1) * nx + i + 1]];
    for (let n = 0; n < 27; n++) mix[n] = s[0][n] * w[0] + s[1][n] * w[1] + s[2][n] * w[2] + s[3][n] * w[3];
    for (let n = 0; n < 9; n++) c[n].set(mix[3 * n], mix[3 * n + 1], mix[3 * n + 2]);
  }
  return { probe, at };
}
