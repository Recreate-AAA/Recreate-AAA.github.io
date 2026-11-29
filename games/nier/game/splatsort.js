// The place's splats put in order for a picture, far to near: only those its camera can have in view, and cheaply.
//
// splats.js sorts every splat at each draw and takes a logarithm of each: with 3.5 million of them that was half of a
// frame's time, and all of them went to the card whichever way the camera looked. Here they are grouped once by where
// they lie, in cells a few metres across; a picture's order leaves out the cells its view cannot reach, and a splat's
// place in it comes from the bits of its distance (a float's bits rise with the number: 4096 steps to each doubling,
// as fine as the 65536 steps the logarithm was given). The picture is the same one: what is left out is what it has
// nothing of. splats.js is left as it is: this fills the `splat` attribute it made and says how many to draw.
const CELLS = [[1, 2], [8, 8]], NEAR = 0.05, REACH = 3.4, MARGIN = 1.08, SPAN = 512;   // [a splat reaching up to this far, lies in cells this wide] (m)

// centre: x, y, z and one more number for each splat; covA, covB: its covariance (xx, xy, xz, -) and (yy, yz, zz, -),
// as splats.js lays them in its textures.
export function createSorter(centre, covA, covB, N) {
  // How far from its centre a splat is drawn at all: 3.33 standard deviations along its longest axis, which is at
  // most the root of the covariance's norm. Small splats lie in small cells and wider ones in wide cells (a cell
  // reaches as far as its widest splat does); one that reaches further than any of CELLS goes with the ones always drawn.
  const cellOf = new Int32Array(N), reach = new Float32Array(N), index = new Map(), counts = [0];
  for (let i = 0; i < N; i++) {
    const a = covA[4 * i], b = covA[4 * i + 1], c = covA[4 * i + 2], d = covB[4 * i], e = covB[4 * i + 1], f = covB[4 * i + 2];
    const r = REACH * Math.sqrt(Math.sqrt(a * a + d * d + f * f + 2 * (b * b + c * c + e * e)));
    reach[i] = r;
    let cell = 0, kind = 0;
    while (kind < CELLS.length && r > CELLS[kind][0]) kind++;
    if (kind < CELLS.length) {
      const wide = CELLS[kind][1], at = v => Math.max(-SPAN, Math.min(SPAN - 1, Math.floor(v / wide))) + SPAN;
      const key = ((kind * 2 * SPAN + at(centre[4 * i])) * 2 * SPAN + at(centre[4 * i + 1])) * 2 * SPAN + at(centre[4 * i + 2]);
      cell = index.get(key);
      if (cell === undefined) { cell = counts.length; index.set(key, cell); counts.push(0); }
    }
    cellOf[i] = cell; counts[cell]++;
  }
  const cells = counts.length, start = new Uint32Array(cells + 1), box = new Float32Array(6 * cells);
  for (let c = 0; c < cells; c++) { start[c + 1] = start[c] + counts[c]; box.fill(Infinity, 6 * c, 6 * c + 3); box.fill(-Infinity, 6 * c + 3, 6 * c + 6); }
  // the splats again, cell after cell: where each is, and which one it is
  const gx = new Float32Array(N), gy = new Float32Array(N), gz = new Float32Array(N), gid = new Float32Array(N), next = start.slice(0, cells);
  for (let i = 0; i < N; i++) {
    const c = cellOf[i], g = next[c]++, x = centre[4 * i], y = centre[4 * i + 1], z = centre[4 * i + 2], r = reach[i];
    gx[g] = x; gy[g] = y; gz[g] = z; gid[g] = i;
    if (x - r < box[6 * c]) box[6 * c] = x - r; if (y - r < box[6 * c + 1]) box[6 * c + 1] = y - r; if (z - r < box[6 * c + 2]) box[6 * c + 2] = z - r;
    if (x + r > box[6 * c + 3]) box[6 * c + 3] = x + r; if (y + r > box[6 * c + 4]) box[6 * c + 4] = y + r; if (z + r > box[6 * c + 5]) box[6 * c + 5] = z + r;
  }
  const keyOf = new Uint16Array(N), bins = new Uint32Array(65536), ranges = new Uint32Array(2 * cells);
  const zf = new Float32Array(1), zi = new Int32Array(zf.buffer);
  zf[0] = NEAR; const K0 = zi[0] >> 11;

  // m: the camera's world matrix (three.js: x right, y up, looking along -z); tanX, tanY: half the view's width and
  // height at distance 1; out: the attribute's array. Fills out with the splats to draw, far first, and says how many.
  function sort(m, tanX, tanY, out) {
    const ax = -m[8], ay = -m[9], az = -m[10], ex = m[12], ey = m[13], ez = m[14], tx = tanX * MARGIN, ty = tanY * MARGIN;
    // the view's four sides as planes through the eye, pointing inward, and the plane just ahead of it
    const P = [ax * tx - m[0], ay * tx - m[1], az * tx - m[2], 0, ax * tx + m[0], ay * tx + m[1], az * tx + m[2], 0,
      ax * ty - m[4], ay * ty - m[5], az * ty - m[6], 0, ax * ty + m[4], ay * ty + m[5], az * ty + m[6], 0, ax, ay, az, NEAR];
    const ed = ex * ax + ey * ay + ez * az;
    bins.fill(0);
    let nr = 0;
    for (let c = 0; c < cells; c++) {
      if (c > 0) {                                            // (cell 0 holds the big ones: always in)
        const o = 6 * c; let gone = false;
        for (let p = 0; p < 20 && !gone; p += 4) {            // a box is out of view when its corner furthest into a side is still outside it
          const nx = P[p], ny = P[p + 1], nz = P[p + 2];
          gone = nx * ((nx > 0 ? box[o + 3] : box[o]) - ex) + ny * ((ny > 0 ? box[o + 4] : box[o + 1]) - ey) + nz * ((nz > 0 ? box[o + 5] : box[o + 2]) - ez) < P[p + 3];
        }
        if (gone) continue;
      }
      const s = start[c], e = start[c + 1];
      if (nr && ranges[nr - 1] === s) ranges[nr - 1] = e; else { ranges[nr++] = s; ranges[nr++] = e; }
      for (let g = s; g < e; g++) {
        const z = gx[g] * ax + gy[g] * ay + gz[g] * az - ed;
        zf[0] = z > NEAR ? z : NEAR;
        const k = (zi[0] >> 11) - K0, b = k < 65535 ? 65535 - k : 0;
        keyOf[g] = b; bins[b]++;
      }
    }
    let n = 0;
    for (let b = 0; b < 65536; b++) { const c = bins[b]; bins[b] = n; n += c; }
    for (let r = 0; r < nr; r += 2) for (let g = ranges[r], e = ranges[r + 1]; g < e; g++) out[bins[keyOf[g]]++] = gid[g];
    return n;
  }
  return { sort, cells, big: counts[0] };
}

// Puts the sorter in the place of the sort splats.js does before each draw: returns what to call before a frame is
// put together (three.js calls onBeforeRender after it has already sent the frame's buffers: the order would be the
// frame before's). A camera that has not moved keeps its order.
export function sortFor(splats, about) {
  const u = splats.material.uniforms, order = splats.geometry.attributes.splat, N = order.count;
  const sorter = createSorter(u.uCentre.value.image.data, u.uCovA.value.image.data, u.uCovB.value.image.data, N);
  const was = new Float64Array(18).fill(NaN);
  splats.onBeforeRender = () => {};
  return (renderer, _scene, camera) => {
    const m = camera.matrixWorld.elements, p = camera.projectionMatrix.elements;
    let same = was[16] === p[0] && was[17] === p[5];
    for (let i = 0; i < 16 && same; i++) same = was[i] === m[i];
    if (!same) {
      was.set(m); was[16] = p[0]; was[17] = p[5];
      const n = sorter.sort(m, 1 / p[0], 1 / p[5], order.array);
      order.clearUpdateRanges(); order.addUpdateRange(0, n); order.needsUpdate = true;
      splats.geometry.instanceCount = n;
    }
    const wide = renderer.domElement.width, focal = p[0] * wide / 2;
    u.uView.value.set(wide, renderer.domElement.height);
    // the pixel-wide floor of a splat is in the pixels it was trained at (as splats.js sets it)
    u.uDilate.value = 0.3 * (about.focal ? focal / about.focal : wide / (about.width || 1280)) ** 2;
  };
}
