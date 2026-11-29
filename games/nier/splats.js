// A recording's place, reconstructed as Gaussian splats, as one three.js object.
//
//   import { loadSplats } from './splats.js';
//   scene.add(await loadSplats(THREE, './'));          // the folder holding splats.pack and splats.json
//   scene.add(await loadSplats(THREE, './', (x, y, z) => !(x > 2 && x < 3 && z > -9 && z < -8 && y < 2)));
//
// The optional third argument says which splats to keep, by their centre: something that moved through the
// footage is baked in as a smear where it passed, and a game that puts the real thing there cuts the smear out.
//
// It is drawn like any transparent object in the scene: what stands in front of a splat hides it, and what is
// behind shows through where the reconstruction has nothing. So a game puts its own things (characters,
// pickups, doors, a sky) into the same scene and they sit in the place correctly. The splats are in metres in
// the game's frame (see controller.js); leave the object at the origin, unrotated and unscaled.
//
// A splat is only known to look right from about where it was filmed; from elsewhere it may be a streak.
// `mesh.material.uniforms.uTrust.value = 1` lets each splat fade as the view leaves the directions it was
// filmed from, so that what a game has built behind it shows instead (0, the default, always draws it).
//
// The splats are sorted far to near on the spot each time they are drawn, so a frame never shows a stale
// order however slowly it is produced (a replay filmed frame by frame stays exact).
//
// Where the place was trained with colours that change with the direction a splat is seen from (`sh` in
// splats.json: spherical harmonics, one or two degrees), each splat is drawn in the colour it has from where the
// camera is, as its trainer drew it: a wet floor keeps its shine and loses it as the trainer's did.
//
// The splats come packed (splats.pack: the numbers splats.bin held, bit for bit, in less room; splatpack.js), and are
// unpacked in a worker, or on the page where a worker cannot be had.
import { unpackSplats } from './splatpack.js';

const unpacking = new Set();          // the workers at work, held here so that none is cleared away before it answers
function unpacked(address) {
  const onPage = () => fetch(address).then(r => r.arrayBuffer()).then(unpackSplats);
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./splatpack.js', import.meta.url), { type: 'module' });
    const over = () => { worker.terminate(); unpacking.delete(worker); };
    unpacking.add(worker);
    worker.onmessage = event => { over(); if (event.data.error) reject(new Error(event.data.error)); else resolve(event.data); };
    worker.onerror = worker.onmessageerror = () => { over(); reject(new Error('no worker')); };
    worker.postMessage(address);
  }).catch(onPage);
}

export async function loadSplats(THREE, base = './', keep = null) {
  const [packed, about] = await Promise.all([unpacked(new URL(base + 'splats.pack', location.href).href),
    fetch(base + 'splats.json').then(r => r.ok ? r.json() : {}).catch(() => ({}))]);
  let N = packed.count;
  const { position, scale, quat, rgba, filmed } = packed;                 // (filmed: mean direction each was filmed from)
  const degree = about.sh || 0, terms = (degree + 1) ** 2 - 1;            // colours by direction: per splat the colour from everywhere, then 3 bytes a term
  const flat = degree ? packed.flat : null, rest = degree ? packed.rest : null;
  if (keep) {
    let n = 0;
    for (let i = 0; i < N; i++) if (keep(position[3 * i], position[3 * i + 1], position[3 * i + 2])) {
      for (let k = 0; k < 3; k++) { position[3 * n + k] = position[3 * i + k]; scale[3 * n + k] = scale[3 * i + k]; filmed[3 * n + k] = filmed[3 * i + k]; }
      for (let k = 0; k < 4; k++) { quat[4 * n + k] = quat[4 * i + k]; rgba[4 * n + k] = rgba[4 * i + k]; }
      if (degree) { flat.copyWithin(3 * n, 3 * i, 3 * i + 3); rest.copyWithin(3 * terms * n, 3 * terms * i, 3 * terms * (i + 1)); }
      n++;
    }
    N = n;
  }

  // Per splat: centre, and the six distinct entries of its 3D covariance R S S^T R^T.
  const WIDE = 2048, rows = Math.ceil(N / WIDE);
  const centre = new Float32Array(WIDE * rows * 4), covA = new Float32Array(WIDE * rows * 4), covB = new Float32Array(WIDE * rows * 4), colour = new Uint8Array(WIDE * rows * 4);
  for (let i = 0; i < N; i++) {                             // (the rotation's nine entries R, and M = R S, each a number of its own: no lists made a splat)
    const p = 3 * i, q = 4 * i, w = quat[q], x = quat[q + 1], y = quat[q + 2], z = quat[q + 3];
    const R0 = 1 - 2 * (y * y + z * z), R1 = 2 * (x * y - w * z), R2 = 2 * (x * z + w * y), R3 = 2 * (x * y + w * z), R4 = 1 - 2 * (x * x + z * z),
      R5 = 2 * (y * z - w * x), R6 = 2 * (x * z - w * y), R7 = 2 * (y * z + w * x), R8 = 1 - 2 * (x * x + y * y);
    const s0 = scale[p], s1 = scale[p + 1], s2 = scale[p + 2];
    const M0 = R0 * s0, M1 = R1 * s1, M2 = R2 * s2, M3 = R3 * s0, M4 = R4 * s1, M5 = R5 * s2, M6 = R6 * s0, M7 = R7 * s1, M8 = R8 * s2;
    centre[q] = position[p]; centre[q + 1] = position[p + 1]; centre[q + 2] = position[p + 2]; centre[q + 3] = filmed[p];
    covA[q] = M0 * M0 + M1 * M1 + M2 * M2; covA[q + 1] = M0 * M3 + M1 * M4 + M2 * M5; covA[q + 2] = M0 * M6 + M1 * M7 + M2 * M8; covA[q + 3] = filmed[p + 1];
    covB[q] = M3 * M3 + M4 * M4 + M5 * M5; covB[q + 1] = M3 * M6 + M4 * M7 + M5 * M8; covB[q + 2] = M6 * M6 + M7 * M7 + M8 * M8; covB[q + 3] = filmed[p + 2];
  }
  colour.set(rgba.subarray(0, 4 * N));
  const texture = (data, type, wide = WIDE) => { const t = new THREE.DataTexture(data, wide, data.length / 4 / wide, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
  // By direction: the colour from everywhere (it may lie outside 0 to 1, the rest making up for it), and the rest, a
  // splat's bytes in so many texels one after the other (128 is none, 127 steps to `sh_reach` either way).
  const TEXELS = Math.ceil(3 * terms / 4), LONG = 4096;
  const fromAll = new Float32Array(degree ? WIDE * rows * 4 : 4), byWay = new Uint8Array(degree ? LONG * Math.ceil(N * TEXELS / LONG) * 4 : 4).fill(128);
  for (let i = 0; degree && i < N; i++) { fromAll[4 * i] = flat[3 * i]; fromAll[4 * i + 1] = flat[3 * i + 1]; fromAll[4 * i + 2] = flat[3 * i + 2]; }
  if (degree && 4 * TEXELS === 3 * terms) byWay.set(rest.subarray(0, 3 * terms * N));      // (a splat's bytes fill its texels: the whole run at once)
  else for (let i = 0; degree && i < N; i++) byWay.set(rest.subarray(3 * terms * i, 3 * terms * (i + 1)), 4 * TEXELS * i);
  const turn = about.turn || [[1, 0, 0], [0, 1, 0], [0, 0, 1]];           // game = scale * turn @ reconstruction + shift: a direction goes back by its transpose
  const term = k => `vec3(${[0, 1, 2].map(c => `q${(3 * k + c) >> 2}[${(3 * k + c) & 3}]`).join(', ')})`;
  const byDirection = !degree ? '' : `
  ${Array.from({ length: TEXELS }, (_, j) => `vec4 q${j} = (texelFetch(uRest, ivec2((index * ${TEXELS} + ${j}) % ${LONG}, (index * ${TEXELS} + ${j}) / ${LONG}), 0) * 255. - 128.) / 127. * uReach;`).join('\n  ')}
  vec3 d = normalize(uTurn * (centre.xyz - cameraPosition));               // from the camera to the splat, in the frame the place was trained in
  vec3 lit = texelFetch(uBase, uv, 0).rgb + 0.4886025119029199 * (-d.y * ${term(0)} + d.z * ${term(1)} - d.x * ${term(2)});
  ${degree < 2 ? '' : `lit += 1.0925484305920792 * (d.x * d.y * ${term(3)} - d.y * d.z * ${term(4)} - d.x * d.z * ${term(6)})
    + (0.9461746957575601 * d.z * d.z - 0.3153915652525201) * ${term(5)} + 0.5462742152960396 * (d.x * d.x - d.y * d.y) * ${term(7)};`}
  vColour.rgb = max(lit, 0.);`;

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-2.4, -2.4, 0, 2.4, -2.4, 0, 2.4, 2.4, 0, -2.4, 2.4, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const sorted = new Float32Array(N), order = new THREE.InstancedBufferAttribute(sorted, 1);
  order.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute('splat', order); geometry.instanceCount = N;

  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uCentre: { value: texture(centre, THREE.FloatType) }, uCovA: { value: texture(covA, THREE.FloatType) }, uCovB: { value: texture(covB, THREE.FloatType) },
      uColour: { value: texture(colour, THREE.UnsignedByteType) }, uView: { value: new THREE.Vector2(1, 1) }, uDilate: { value: 0.3 }, uCompensate: { value: about.antialiased ? 1 : 0 },
      uTrust: { value: 0 }, uBase: { value: texture(fromAll, THREE.FloatType, degree ? WIDE : 1) }, uRest: { value: texture(byWay, THREE.UnsignedByteType, degree ? LONG : 1) },
      uReach: { value: about.sh_reach || 0 }, uTurn: { value: new THREE.Matrix3().set(turn[0][0], turn[1][0], turn[2][0], turn[0][1], turn[1][1], turn[2][1], turn[0][2], turn[1][2], turn[2][2]) } },
    vertexShader: `precision highp float; precision highp int;
uniform sampler2D uCentre, uCovA, uCovB, uColour, uBase, uRest;
uniform mat4 viewMatrix, projectionMatrix;
uniform vec3 cameraPosition;
uniform mat3 uTurn; uniform float uReach;
uniform vec2 uView; uniform float uDilate, uCompensate, uTrust;
in vec3 position; in float splat;
out vec4 vColour; out vec2 vAt;
void main() {
  int index = int(splat); ivec2 uv = ivec2(index % ${WIDE}, index / ${WIDE});
  vec4 centre = texelFetch(uCentre, uv, 0);
  vec4 seen = viewMatrix * vec4(centre.xyz, 1.);                           // three.js camera: x right, y up, looking along -z
  vec3 t = vec3(seen.x, -seen.y, -seen.z);                                  // x right, y down, z ahead
  if (t.z < 0.05) { gl_Position = vec4(0., 0., 2., 1.); return; }
  mat3 turn = mat3(1., 0., 0., 0., -1., 0., 0., 0., -1.) * mat3(viewMatrix);
  vec2 focal = vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * uView * 0.5;
  vec4 a4 = texelFetch(uCovA, uv, 0), b4 = texelFetch(uCovB, uv, 0); vec3 a = a4.xyz, b = b4.xyz;
  // the mean direction it was filmed from, and (in the vector's length) the widest angle any camera made with it:
  // looked at from 10 degrees outside that cone it starts to fade, from 30 degrees outside it is gone
  vec3 from = vec3(centre.w, a4.w, b4.w); float reach = length(from);
  float outside = acos(clamp(dot(normalize(centre.xyz - cameraPosition), from / max(reach, 1e-6)), -1., 1.)) - acos(clamp(2. * reach - 1., -1., 1.));
  float known = uTrust > 0.5 ? 1. - smoothstep(0.17, 0.52, outside) : 1.;
  if (known <= 0.) { gl_Position = vec4(0., 0., 2., 1.); return; }
  mat3 V = mat3(a.x, a.y, a.z, a.y, b.x, b.y, a.z, b.y, b.z);
  // keep the projection's linearisation sane for splats far off to the side
  vec2 lim = 1.3 * uView / (2. * focal); vec2 q = clamp(t.xy / t.z, -lim, lim) * t.z;
  mat3 J = mat3(focal.x / t.z, 0., 0.,  0., focal.y / t.z, 0.,  -focal.x * q.x / (t.z * t.z), -focal.y * q.y / (t.z * t.z), 0.);
  mat3 T = J * turn; mat3 S = T * V * transpose(T);
  float A = S[0][0] + uDilate, B = S[0][1], D = S[1][1] + uDilate;
  // a splat smaller than a pixel is drawn a pixel wide; trained that way with its light kept the same, it is dimmed to match
  float dim = uCompensate > 0.5 ? sqrt(max(0., (S[0][0] * S[1][1] - B * B) / (A * D - B * B))) : 1.;
  float mid = 0.5 * (A + D), rad = length(vec2(0.5 * (A - D), B));
  float l1 = mid + rad, l2 = max(mid - rad, 0.1);
  vec2 dir = normalize(vec2(B, l1 - A) + vec2(1e-7, 0.));
  vec2 major = min(sqrt(2. * l1), 1024.) * dir, minor = min(sqrt(2. * l2), 1024.) * vec2(dir.y, -dir.x);
  vec2 offset = position.x * major + position.y * minor;                   // pixels, y down
  vColour = texelFetch(uColour, uv, 0); vColour.a *= dim * known; vAt = position.xy;${byDirection}
  vec4 clip = projectionMatrix * seen; clip.z = min(clip.z, 0.9999 * clip.w);          // what lies beyond the far plane is drawn on it
  gl_Position = vec4(clip.xy + vec2(offset.x, -offset.y) * 2. / uView * clip.w, clip.z, clip.w);
}`,
    fragmentShader: `precision highp float;
in vec4 vColour; in vec2 vAt; out vec4 o;
void main() { float A = -dot(vAt, vAt); if (A < -5.55) discard;      // down to 1/255 of the splat's own opacity, as the trainer draws it
  float B = exp(A) * vColour.a; o = vec4(B * vColour.rgb, B); }`,
  });

  const depth = new Float32Array(N), bins = new Uint32Array(65536), keysOf = new Uint16Array(N), size = new THREE.Vector2();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false; mesh.renderOrder = 1;
  mesh.onBeforeRender = (renderer, _scene, camera) => {
    const m = camera.matrixWorld.elements, ax = -m[8], ay = -m[9], az = -m[10], ex = m[12], ey = m[13], ez = m[14];
    let lo = Infinity, hi = -Infinity;                    // counting sort on the distance along the view direction, far first;
    for (let i = 0; i < N; i++) {                         // on its logarithm, so a sky shell kilometres out leaves the place its share of the bins
      const d = Math.log(Math.max(0.05, (position[3 * i] - ex) * ax + (position[3 * i + 1] - ey) * ay + (position[3 * i + 2] - ez) * az));
      depth[i] = d; if (d < lo) lo = d; if (d > hi) hi = d;
    }
    const k = 65535 / Math.max(hi - lo, 1e-6); bins.fill(0);
    for (let i = 0; i < N; i++) { const b = 65535 - ((depth[i] - lo) * k | 0); keysOf[i] = b; bins[b]++; }
    let sum = 0; for (let b = 0; b < 65536; b++) { const c = bins[b]; bins[b] = sum; sum += c; }
    for (let i = 0; i < N; i++) sorted[bins[keysOf[i]]++] = i;
    order.needsUpdate = true;
    renderer.getDrawingBufferSize(size); material.uniforms.uView.value.copy(size);
    // the pixel-wide floor of a splat is in the pixels it was trained at
    const focal = camera.projectionMatrix.elements[0] * size.x / 2;
    material.uniforms.uDilate.value = 0.3 * (about.focal ? focal / about.focal : size.x / (about.width || 1280)) ** 2;
  };
  return mesh;
}
