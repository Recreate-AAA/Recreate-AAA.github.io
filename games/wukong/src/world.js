// Frozen lake at Mirrormere: sky dome, ice surface, surrounding snowy massifs, light, haze, wind-blown snow.
import * as THREE from 'three';
import { fbm, ridged, vnoise, clamp, smoothstep, lerp, mulberry32 } from './rng.js';

export const SUN_DIR = new THREE.Vector3(0.74, 0.62, 0.26).normalize(); // right and slightly behind the opening view (hero shadow falls left/away)
export const WIND = new THREE.Vector2(-1.0, 0.18).normalize();           // snow blows right -> left in the opening view

const GLSL_NOISE = /* glsl */`
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n = h21(p); return vec2(n, h21(p+n+17.17)); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm2(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,3.7); a*=0.5; } return s; }
float fbm3(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<3;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,3.7); a*=0.5; } return s; }
// long straight-ish fracture segments in several directions (returns 0..1 line mask); w = half width in metres
float crackLines(vec2 p, float freq, float w, float seed){
  float m = 0.0;
  for (int k = 0; k < 5; k++) {
    float a = float(k) * 1.2566 + seed * 3.1 + 0.4;
    vec2 d = vec2(cos(a), sin(a));
    vec2 q = vec2(dot(p, d), dot(p, vec2(-d.y, d.x)));
    q.x += (vn(q.yy * 0.045 * freq * 8.0 + seed + float(k) * 7.0) - 0.5) * 1.6 / freq * 0.12;
    float u = q.x * freq + float(k) * 0.37;
    float id = floor(u);
    float seg = floor(q.y * freq * 0.33 + h21(vec2(id, seed + float(k))) * 5.0);
    float on = step(0.52, h21(vec2(id * 1.7 + float(k) * 13.0, seg + seed)));
    float dist = abs(fract(u) - 0.5) / freq;
    m = max(m, on * (1.0 - smoothstep(w * 0.4, w, dist)));
  }
  return m;
}
// distance to nearest voronoi cell border (crack lines)
float voroEdge(vec2 x){ vec2 n=floor(x), f=fract(x); vec2 mg, mr; float md=8.0;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)); vec2 o=h22(n+g); vec2 r=g+o-f; float d=dot(r,r); if(d<md){ md=d; mr=r; mg=g; } }
  md=8.0;
  for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec2 g=mg+vec2(float(i),float(j)); vec2 o=h22(n+g); vec2 r=g+o-f; if(dot(mr-r,mr-r)>0.00001) md=min(md, dot(0.5*(mr+r), normalize(r-mr))); }
  return md; }
`;

// ---- global height-aware fog for every built-in material -------------------------------------------
export function installHeightFog() {
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif`;
  THREE.ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  uniform float fogDensity;
  uniform float fogNear;
  uniform float fogFar;
#endif`;
  THREE.ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  {
    float kh = 0.012 * max(vFogWorld.y, 0.0) + 0.0001;
    float hf = (1.0 - exp(-kh)) / kh;               // mean density along a ray rising to this height
    float fd = vFogDepth * fogDensity * mix(0.12, 1.0, hf);
    float fogFactor = 1.0 - exp(-fd);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(fogFactor, 0.0, 1.0));
  }
#endif`;
}

// ---- terrain ring --------------------------------------------------------------------------------
// azimuth phi: 0 = north (-Z), +90deg = east (+X).  dir(phi) = (sin phi, 0, -cos phi)
const DEG = Math.PI / 180;
function gauss(x, c, w) { const d = (x - c) / w; return Math.exp(-d * d); }
function wrapDeg(a) { a = ((a + 180) % 360 + 360) % 360 - 180; return a; }

// Main-crest height (metres) as a function of azimuth; authored from the footage panorama.
// The panorama below was first authored through a 55 deg lens. Under the measured lens (hfov 64.9 deg) the same
// picture positions are 0.688x as far off axis and the same picture sizes are 1.454x as far away: the northern sector
// is re-mapped accordingly, easing back to the old azimuths toward the south, and the ring is moved out to the
// 1.4-2.1 km at which the reconstruction finds the massif faces.
export const RING = 1.454;
export function oldAz(phiDeg) {
  const a = wrapDeg(phiDeg), s = Math.sign(a), m = Math.abs(a);
  if (m <= 50.0) return s * Math.atan(Math.tan(m * DEG) / 0.688) / DEG;
  if (m <= 110) return s * (60 + (m - 50) * (50 / 60));
  return a;
}
export function skyline(phiDeg) {
  const a = oldAz(phiDeg);
  let h = 640;
  // north: two broad massifs with a V-shaped gap between them (opening view)
  h += 640 * gauss(a, -30, 17) + 420 * gauss(a, -64, 22);    // left massif: long snowy shoulder falling to the gap
  h += 760 * gauss(a, 21, 11) + 520 * gauss(a, 47, 18);      // right massif: taller, steep dark face beside the gap
  h *= 1 - 0.42 * gauss(a, -1.0, 5.0);                       // the gap
  // east: rocky cliffs close to the shore with one bright snow peak behind
  h += 130 * gauss(a, 95, 34) + 300 * gauss(a, 103, 5);
  // south: lower and farther
  h -= 130 * gauss(a, 180, 45) + 130 * gauss(a, -180, 45);
  // west: sharp crags
  h += 420 * gauss(a, -112, 6) + 300 * gauss(a, -88, 4.5) + 240 * gauss(a, -140, 8);
  return Math.max(90, h);
}
// inner radius of the shore (m) per azimuth: nearer in the east and west
export function shoreRadius(phiDeg) {
  const a = oldAz(phiDeg);
  return RING * (700 - 300 * gauss(a, 95, 42) - 260 * gauss(a, -105, 36) + 60 * gauss(a, 180, 50) + 60 * gauss(a, -180, 50));
}
const TERRAIN_DEPTH = 2100 * RING;
function ridgeProfile(u) { // u<0 lake side (steep face), u>0 back side
  if (u < 0) { const v = 1 - u * u; return v > 0 ? Math.pow(v, 1.6) : 0; }
  return Math.exp(-u * u * 1.6);
}
// Upper bound on the backing relief's elevation (degrees above the horizon, seen from the opening eye) inside the
// sector the recording registered: the reconstructed massifs own the silhouette there (assets/backdrop/skyline.json),
// so the procedural ring may fill behind them but never stand in front of recorded sky (the V-gap, the left shoulder).
const CAP = [[-37, 90], [-36, 30], [-12, 30], [-9.5, 17], [-8, 14], [-6.2, 12.4], [-3, 9.6], [0.6, 8.6], [2.2, 11.5], [3.6, 15], [5, 30], [8, 90]];      // (no cap east of the gap: the ring stands whole behind the reconstruction's edge)
export function capElevation(phiDeg) {
  const a = wrapDeg(phiDeg);
  if (a <= CAP[0][0] || a >= CAP[CAP.length - 1][0]) return 90;
  for (let i = 1; i < CAP.length; i++) if (a <= CAP[i][0]) { const p = CAP[i - 1], q = CAP[i]; return lerp(p[1], q[1], (a - p[0]) / (q[0] - p[0])); }
  return 90;
}
export function terrainHeight(phiDeg, t) {
  const env = skyline(phiDeg);
  const a = oldAz(phiDeg);
  const jag3 = 0.60 + 0.40 * ridged(a * 0.085 + 3.3, 0.37, 4);
  const jag2 = 0.50 + 0.50 * ridged(a * 0.13 + 21.7, 4.11, 4);
  const jag1 = 0.35 + 0.65 * ridged(a * 0.21 + 43.1, 9.3, 3);
  const h3 = env * jag3 * ridgeProfile((t - 0.44) / 0.30);
  const h2 = (0.36 * env + 40) * (0.7 + 0.3 * jag2) * ridgeProfile((t - 0.22) / 0.17);
  const h1 = (0.02 * env + 14) * (0.6 + 0.4 * jag1) * ridgeProfile((t - 0.06) / 0.07);
  let h = Math.max(h3, h2, h1) + 0.35 * Math.min(h3, h2);
  // gullies and buttresses running down the faces
  const g1 = ridged(a * 0.15 + t * 2.6 + 5.0, t * 4.2 - a * 0.045 + 1.3, 4);
  const g2 = ridged(a * 0.5 - t * 6.0 + 15.0, t * 11.0 + a * 0.1 + 7.7, 3);
  h *= 0.72 + 0.36 * g1 + 0.12 * g2;
  h += 30 * (fbm(a * 0.9, t * 30, 3) - 0.5) * smoothstep(0.03, 0.2, t);
  h += 6 * smoothstep(0, 0.03, t);
  return h;
}

export function buildTerrain() {
  const NA = 900, NR = 130;
  const pos = new Float32Array(NA * NR * 3);
  const hgt = new Float32Array(NA * NR);
  for (let ia = 0; ia < NA; ia++) {
    const phiDeg = (ia / NA) * 360 - 180;
    const phi = phiDeg * DEG;
    const sx = Math.sin(phi), sz = -Math.cos(phi);
    const R0 = shoreRadius(phiDeg);
    const capEl = capElevation(phiDeg);
    for (let ir = 0; ir < NR; ir++) {
      const t = ir / (NR - 1);
      const r = R0 + (t * t * 0.55 + t * 0.45) * TERRAIN_DEPTH;
      let h = terrainHeight(phiDeg, t);
      { const hc = Math.tan(capEl * DEG) * Math.hypot(sx * r - 0.4, sz * r - 10.7) + 2; if (h > hc) h = hc - 6 * (1 - Math.exp(-(h - hc) / 40)); }
      if (ir === 0) h = -2;
      const k = (ia * NR + ir);
      pos[k * 3] = sx * r; pos[k * 3 + 1] = Math.max(h, -2); pos[k * 3 + 2] = sz * r;
      hgt[k] = pos[k * 3 + 1];
    }
  }
  // sun visibility bake (soft shadowing of massifs onto themselves)
  const vis = new Float32Array(NA * NR);
  const sunXZ = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z); const sunLen = sunXZ.length(); sunXZ.normalize();
  const slope = SUN_DIR.y / sunLen;
  function heightAt(x, z) {
    const r = Math.hypot(x, z);
    let phiDeg = Math.atan2(x, -z) / DEG; const fa = ((phiDeg + 180) / 360) * NA;
    let ia0 = Math.floor(fa); const ta = fa - ia0; ia0 = ((ia0 % NA) + NA) % NA; const ia1 = (ia0 + 1) % NA;
    const R0 = shoreRadius(phiDeg);
    const u = (r - R0) / TERRAIN_DEPTH; if (u <= 0) return 0; if (u >= 1) return 0;
    // invert r = R0 + (0.55 t^2 + 0.45 t) * TERRAIN_DEPTH
    const t = (-0.45 + Math.sqrt(0.2025 + 2.2 * u)) / 1.1;
    const fr = t * (NR - 1); const ir0 = Math.min(NR - 2, Math.floor(fr)); const tr = fr - ir0;
    const h00 = hgt[ia0 * NR + ir0], h01 = hgt[ia0 * NR + ir0 + 1], h10 = hgt[ia1 * NR + ir0], h11 = hgt[ia1 * NR + ir0 + 1];
    return lerp(lerp(h00, h01, tr), lerp(h10, h11, tr), ta);
  }
  for (let k = 0; k < NA * NR; k++) {
    const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2];
    let occ = 0;
    for (let s = 1; s <= 14; s++) {
      const d = s * s * 7.0 + 14;
      const hh = heightAt(x + sunXZ.x * d, z + sunXZ.y * d);
      const ray = y + slope * d;
      occ = Math.max(occ, clamp((hh - ray) / (0.08 * d + 6), 0, 1));
    }
    vis[k] = 1 - occ;
  }
  const idx = [];
  for (let ia = 0; ia < NA; ia++) {
    const ib = (ia + 1) % NA;
    for (let ir = 0; ir < NR - 1; ir++) {
      const a = ia * NR + ir, b = ib * NR + ir, c = ib * NR + ir + 1, d = ia * NR + ir + 1;
      idx.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('sunVis', new THREE.BufferAttribute(vis, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSunDir = { value: SUN_DIR };
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 q = vWP.xz * 0.05 + vWP.y * 0.04; float e = 0.6; float n0 = fbm3(q); float nx = fbm3(q + vec2(e, 0.0)); float nz = fbm3(q + vec2(0.0, e));
        vec3 bump = vec3(n0 - nx, 0.0, n0 - nz) * 2.2; normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz); }`);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sunVis;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying float vVis;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position; vWN = normal; vVis = sunVis;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvFogDepth *= 0.30;');      // the massifs keep their dark rock: only a light blue haze, the white band is the shore curtain
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying float vVis;\n' + GLSL_NOISE)
      .replace('#include <map_fragment>', /* glsl */`
        vec3 wn = normalize(vWN);
        float nA = fbm2(vWP.xz * 0.006 + vWP.y * 0.004);
        float nB = fbm2(vWP.xz * 0.035 + vec2(vWP.y * 0.03, 0.0));
        float nC = fbm3(vWP.xz * 0.16 + vWP.y * 0.12);
        float nD = vn(vWP.xz * 0.7 + vWP.y * 0.6);
        float strata = 0.5 + 0.5 * sin(vWP.y * 0.075 + nA * 11.0 + vWP.x * 0.003);
        float stri = 0.5 + 0.5 * sin(atan(vWP.x, -vWP.z) * 900.0 + nB * 9.0 + vWP.y * 0.01);                   // vertical striations
        vec3 rock = mix(vec3(0.030, 0.038, 0.060), vec3(0.105, 0.120, 0.155), strata * 0.45 + nB * 0.45) * (0.72 + 0.4 * stri);
        rock *= 0.65 + 0.7 * nC;
        float slopeSnow = wn.y + (nA - 0.5) * 0.50 + (nB - 0.5) * 0.42 + (nC - 0.5) * 0.30 + (nD - 0.5) * 0.12;
        float azT = atan(vWP.x, -vWP.z);
        float eastRock = exp(-pow((azT - 1.66) / 0.75, 2.0));       // the eastern cliffs carry far less snow
        float highRock = smoothstep(140.0, 460.0, vWP.y) * 0.16;       // upper faces are wind-scoured rock
        float snowAmt = smoothstep(0.38 + eastRock * 0.34 + highRock, 0.56 + eastRock * 0.34 + highRock, slopeSnow);
        snowAmt = max(snowAmt, smoothstep(0.52, 0.56, nB) * smoothstep(0.35, 0.6, wn.y) * 0.85);  // snow caught in gullies
        snowAmt = max(snowAmt, smoothstep(45.0, 6.0, vWP.y) * 0.95);                               // snow banks at the shore
        vec3 snow = vec3(0.66, 0.69, 0.78) * (0.88 + 0.16 * nC);
        diffuseColor.rgb = mix(rock, snow, snowAmt);
        diffuseColor.rgb *= mix(0.46, 1.0, vVis);      // baked massif self-shadowing (sky fill keeps the blue)
      `);
  };
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'terrain';
  mesh.frustumCulled = false; mesh.renderOrder = -9;
  return mesh;
}

// ---- sky dome ---------------------------------------------------------------------------------------
export function buildSky() {
  const g = new THREE.SphereGeometry(7000, 48, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSunDir: { value: SUN_DIR }, uTime: { value: 0 }, uStorm: { value: 0.0 }, uDim: { value: 1.0 }, uHaze: { value: 0.0 }, uSun: { value: 0.22 } },
    vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: /* glsl */`
      varying vec3 vDir; uniform vec3 uSunDir; uniform float uTime; uniform float uStorm; uniform float uDim; uniform float uHaze; uniform float uSun;
      ${GLSL_NOISE}
      void main(){
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        // haze is thicker toward the north where the storm sits, thinner in the east where the sky opens up
        float az = atan(d.x, -d.z);
        float north = 0.5 + 0.5 * cos(az);
        vec3 zen = mix(vec3(0.13, 0.27, 0.60), vec3(0.28, 0.38, 0.60), north * 0.7);
        vec3 hor = mix(vec3(0.46, 0.62, 0.86), vec3(0.60, 0.65, 0.80), north);
        vec3 col = mix(hor, zen, pow(h, mix(0.55, 0.45, north)));
        // cumulus layer: towering white heaps with blue-grey bases, clearest in the east and overhead
        vec2 uv = d.xz / (d.y + 0.22) * 1.25 + vec2(uTime * 0.004, 0.0);
        float c = fbm2(uv * 1.1 + 3.0) * 0.62 + fbm2(uv * 2.9 + 7.0) * 0.26 + fbm3(uv * 7.0) * 0.12;
        float cov = mix(0.47, 0.50, north);
        float cl = smoothstep(cov, cov + 0.13, c) * smoothstep(0.0, 0.10, d.y);
        float dens = smoothstep(cov, cov + 0.35, c);
        float lit = clamp(0.55 + 0.9 * (fbm2(uv * 1.1 + 3.0 + uSunDir.xz * 0.10) - fbm2(uv * 1.1 + 3.0)) * 3.0, 0.0, 1.0);
        vec3 ccol = mix(vec3(0.42, 0.50, 0.66), vec3(1.0, 1.0, 1.0), clamp(lit * (1.0 - dens * 0.55) + 0.25, 0.0, 1.0));
        col = mix(col, ccol, cl * mix(0.95, 0.5, north));
        float sd = max(dot(d, uSunDir), 0.0);
        col += vec3(1.0, 0.97, 0.90) * (pow(sd, 900.0) * 6.0 + pow(sd, 40.0) * 0.35 + pow(sd, 6.0) * 0.12) * uSun;     // the disc only burns through in the last sequence
        // low horizon fog band
        col = mix(col, vec3(0.62, 0.66, 0.80), smoothstep(0.12, 0.0, d.y) * 0.95);
        if (d.y < 0.0) col = vec3(0.62, 0.66, 0.80);
        col = mix(col, vec3(0.81, 0.83, 0.905), clamp(uHaze, 0.0, 1.0) * smoothstep(0.62, 0.02, d.y) * 0.94);     // spindrift whites out the lower sky
        col = mix(col, col * vec3(0.66, 0.71, 0.82), uStorm * 0.75);
        col *= mix(0.80, 1.0, north) * mix(1.0, 0.88, smoothstep(0.3, 0.9, h));     // the open sky in the east and overhead is deeper than the hazy north
        gl_FragColor = vec4(col * uDim, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'sky'; mesh.frustumCulled = false; mesh.renderOrder = -10;
  return mesh;
}

// ---- far-shore haze ---------------------------------------------------------------------------------
// The recording shows a soft pale band standing over the far shore: the massif bases dissolve into it while the lake
// surface stays dark right up to the horizon. A tall translucent curtain around the lake carries that band over both
// the backing relief and the reconstructed (unlit, unfogged) massifs; everything live in front of it is unaffected.
export function buildHazeBand() {
  // a wall just inside the shoreline, following it round the lake
  const NA = 180, NY = 20, H = 760; const pos = new Float32Array(NA * (NY + 1) * 3); const idx = [];
  for (let ia = 0; ia < NA; ia++) { const phi = (ia / NA) * 360 - 180; const r = shoreRadius(phi) - 36; const sx = Math.sin(phi * DEG), sz = -Math.cos(phi * DEG);
    for (let iy = 0; iy <= NY; iy++) { const k = (ia * (NY + 1) + iy) * 3; const y = H * Math.pow(iy / NY, 1.6); pos[k] = sx * r; pos[k + 1] = y; pos[k + 2] = sz * r; }
    const ib = (ia + 1) % NA; for (let iy = 0; iy < NY; iy++) { const p0 = ia * (NY + 1) + iy, p1 = ib * (NY + 1) + iy; idx.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uColor: { value: new THREE.Color(0xdce3f7) }, uAmount: { value: 1.0 } },
    vertexShader: /* glsl */`varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying float vY; uniform vec3 uColor; uniform float uAmount;
      void main(){
        float a = 0.97 * exp(-pow(max(vY, 0.0) / 62.0, 1.3)) + 0.20 * exp(-vY / 700.0);       // opaque only in the first few tens of metres: the walls stand clear above it on every bearing
        gl_FragColor = vec4(uColor, clamp(a * uAmount, 0.0, 1.0));
      }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'hazeBand'; mesh.frustumCulled = false; mesh.renderOrder = -6;
  return mesh;
}

// Static planar photogrammetry. RGB is photographed radiance, not recovered
// albedo; compensate the live composer base grade and apply new dynamic shadows.
function addPhotographedIce(ice,baseMaterial) {
  const uniforms=THREE.UniformsUtils.clone(THREE.ShaderLib.shadow.uniforms);
  uniforms.uPhoto={value:null};uniforms.uPhotoAmount={value:1};uniforms.uPhotoBloomBlack={value:false};
  uniforms.uPhotoPostExposure={value:1};uniforms.uPhotoPostContrast={value:1};
  uniforms.uPhotoPostSaturation={value:1};uniforms.uPhotoPostTint={value:new THREE.Vector3(1,1,1)};
  uniforms.uPhotoPostLift={value:new THREE.Vector3()};uniforms.uPhotoPostVignette={value:0};
  uniforms.uPhotoToneExposure={value:1};uniforms.uPhotoResolution={value:new THREE.Vector2(1,1)};
  uniforms.uPhotoBounds={value:new THREE.Vector4(-34,26,-160,16)};
  const vertexShader=THREE.ShaderLib.shadow.vertexShader
    .replace('#include <common>','#include <common>\nvarying vec3 vPhotoWorld;')
    .replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvPhotoWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
  const fragmentShader=THREE.ShaderLib.shadow.fragmentShader
    .replace('uniform vec3 color;',`uniform vec3 color;
      uniform sampler2D uPhoto;uniform bool uPhotoBloomBlack;uniform float uPhotoAmount;uniform vec4 uPhotoBounds;uniform vec4 uPhotoBreak;varying vec3 vPhotoWorld;
      uniform float uPhotoPostExposure,uPhotoPostContrast,uPhotoPostSaturation,uPhotoPostVignette,uPhotoToneExposure;
      uniform vec3 uPhotoPostTint,uPhotoPostLift;uniform vec2 uPhotoResolution;
      // ShaderMaterial toneMapped:false does not bypass the composer's later
      // OutputPass. Undo that live base grade/Neutral conversion here so the
      // photographed radiance is not treated as new surface reflectance.
      vec3 photoSceneRadiance(vec3 c){
        c=clamp(c,vec3(0.),vec3(.995));
        float n=max(c.r,max(c.g,c.b));
        if(n>=.76){
          // LDR saturation has no unique HDR inverse. Finite peak4 bounds it.
          float p=min(4.,.0576/max(1.-n,.000001)+.52);
          float g=1.-1./(.15*(p-n)+1.);
          c=(c-vec3(n*g))/max(1.-g,.000001)*p/max(n,.000001);
        }
        float m=min(c.r,min(c.g,c.b));
        float originalMin=m<.04?.4*sqrt(max(m,0.)):m+.04;
        c+=vec3(originalMin-m);
        c/=max(uPhotoToneExposure,.0001);
        float r=length((gl_FragCoord.xy/uPhotoResolution-.5)*vec2(1.,.72));
        c/=max(1.-uPhotoPostVignette*smoothstep(.35,.85,r),.0001);
        c=(c-uPhotoPostLift)/max(uPhotoPostTint,vec3(.0001));
        c=(c-.18)/max(uPhotoPostContrast,.0001)+.18;
        float l=dot(c,vec3(.2126,.7152,.0722));
        c=(c-vec3((1.-uPhotoPostSaturation)*l))/max(uPhotoPostSaturation,.0001);
        return max(c/max(uPhotoPostExposure,.0001),vec3(0.));
      }`)
    .replace('gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );',`
      vec2 uv=(vPhotoWorld.xz-uPhotoBounds.xz)/(uPhotoBounds.yw-uPhotoBounds.xz);
      vec4 photograph=texture2D(uPhoto,clamp(uv,0.,1.));
      float domain=step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);
      float range=length(cameraPosition.xz-vPhotoWorld.xz);
      float confidence=photograph.a*domain*(1.-smoothstep(24.,60.,range));
      // The base ice still owns the ending's water/fracture animation.
      confidence*=1.-clamp(uPhotoBreak.w,0.,1.);
      gl_FragColor=vec4(photoSceneRadiance(photograph.rgb)*mix(.60,1.,getShadowMask()),confidence*uPhotoAmount);
      if(uPhotoBloomBlack)gl_FragColor.rgb=vec3(0.);
    `)
    .replace('#include <tonemapping_fragment>','')
    .replace('#include <fog_fragment>','');
  const material=new THREE.ShaderMaterial({uniforms,vertexShader,fragmentShader,
    lights:true,fog:false,toneMapped:false,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  material.uniforms.uPhotoBreak=baseMaterial.userData.uniforms.uBreak;
  const geometry=new THREE.PlaneGeometry(60,176);
  geometry.rotateX(-Math.PI/2);geometry.translate(-4,0,-72);
  const mesh=new THREE.Mesh(geometry,material);mesh.name='static-photographed-ice';
  mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.renderOrder=-5;ice.add(mesh);
  baseMaterial.userData.photographedIceAmount=material.uniforms.uPhotoAmount;
  return new THREE.TextureLoader().loadAsync('/assets/materials/ice-source-photo-confidence.png').then(texture=>{
    texture.flipY=false;texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=16;
    texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;material.uniforms.uPhoto.value=texture;
  });
}

// Bind live grade uniforms, not any recorded presentation trajectory.
export function bindPhotographedIcePost(ice,grade){
  const mesh=ice.children.find(child=>child.name==='static-photographed-ice');
  if(!mesh)throw Error('Photographed ice must exist before post binding');
  const u=mesh.material.uniforms;
  for(const [photo,key] of Object.entries({uPhotoPostExposure:'uExposure',uPhotoPostContrast:'uContrast',uPhotoPostSaturation:'uSaturation',uPhotoPostTint:'uTint',uPhotoPostLift:'uLift',uPhotoPostVignette:'uVignette'}))u[photo]=grade[key];
  mesh.onBeforeRender=renderer=>{
    renderer.getDrawingBufferSize(u.uPhotoResolution.value);
    u.uPhotoToneExposure.value=renderer.toneMappingExposure;
  };
}

// ---- ice surface -----------------------------------------------------------------------------------
export function buildIce() {
  const g = new THREE.CircleGeometry(1750, 128);
  g.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.0, envMapIntensity: 0.18 });
  mat.userData.uniforms = { uIceDetail: {value:null}, uIceDetailAmount: {value:.65}, uWind: { value: WIND }, uTime: { value: 0 }, uBreak: { value: new THREE.Vector4(0, 0, 0, 0) } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, mat.userData.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position, 1.0)).xyz;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvFogDepth *= 2.0;');      // the haze stands over the far shore; the lake surface itself stays dark far out
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nuniform sampler2D uIceDetail;\nuniform float uIceDetailAmount;\nuniform vec2 uWind;\nuniform float uTime;\nuniform vec4 uBreak;\nfloat gSnow; float gCrack; float gHeight;\n' + GLSL_NOISE)
      .replace('#include <map_fragment>', /* glsl */`
        vec2 p = vWP.xz;
        float dCam = length(vWP - cameraPosition);
        float lod = smoothstep(260.0, 60.0, dCam);
        float lod2 = smoothstep(110.0, 22.0, dCam);
        float lod3 = smoothstep(40.0, 9.0, dCam);
        float pw = 0.0010 * dCam;                                        // one screen pixel in metres at this range (measured lens)
        // wind frame: x along the wind, y across; the wind's line wanders a little so drifts are never ruled parallels
        vec2 w = vec2(dot(p, uWind), dot(p, vec2(-uWind.y, uWind.x)));
        w.y += (fbm3(p * 0.012 + 40.0) - 0.5) * 30.0; w.x += (fbm3(p * 0.017 + 12.0) - 0.5) * 22.0;       // domain warp: no streak is ruler-straight
        // --- coverage: drifts a few metres wide lying along the wind (1:6), interleaved with bare ice everywhere;
        //     a very low-frequency term moves the share of snow between about 30% and 70% across the lake ---
        float region = fbm3(p * 0.0052 + 90.0);
        float fieldD = length((p - vec2(-10.0, -110.0)) * vec2(0.9, 1.0)) + (fbm2(p * 0.05 + 3.0) - 0.5) * 14.0;
        float field = 1.0 - smoothstep(17.0, 31.0, fieldD);          // one snowfield off the centre; clear ice is the default
        float d1 = fbm2(vec2(w.x * 0.045, w.y * 0.158) + 2.3);             // drifts ~6 m across, about 3.5:1 along the wind
        float d2 = fbm2(vec2(w.x * 0.115, w.y * 0.41) + 9.1);              // streaks
        float d3 = fbm3(vec2(w.x * 0.34, w.y * 1.3) + 4.0);                // wisps
        float d4 = fbm3(p * 2.6 + 31.0);                                   // speckle at the margins
        float drift = d1 * 0.38 + d2 * 0.30 + d3 * 0.22 + d4 * 0.10 * lod2;
        float th = 0.512 - (region - 0.47) * 0.12 - field * 0.135;
        float edge = 0.085 + pw * 0.02;                                   // wide feathered margin: wisps and streaks, never a line
        float snow = smoothstep(th - edge * 0.35, th + edge, drift);
        snow = clamp(snow + (d4 - 0.5) * 0.9 * snow * (1.0 - snow) * 4.0 * lod2, 0.0, 1.0);
        float meanCov = clamp(0.5 + (0.48 - th) * 6.0, 0.15, 0.85);
        snow = mix(snow, meanCov, smoothstep(45.0, 210.0, dCam) * 0.72);   // far off the pattern averages out instead of banding
        // thin blown dusting beside the drifts with hair-fine ripple lines near the eye
        float thin = smoothstep(th - 0.085, th - 0.02, drift) * (1.0 - snow);
        float rph = w.x * 2.3 + fbm3(vec2(w.x * 0.22, w.y * 0.07) + 5.0) * 7.0 + fbm3(p * 0.9 + 2.0) * 1.5;
        float ripple = smoothstep(0.80, 0.97, 1.0 - abs(fract(rph) - 0.5) * 2.0) * smoothstep(0.40, 0.60, fbm3(p * 0.21 + 17.0)) * smoothstep(22.0, 6.0, dCam);
        float dust = thin * 0.30;        // (no ripple-line layer: it read as a printed grid from above)
        // ground-level blowing snow: translucent streaks sliding along the wind
        float blow = smoothstep(0.56, 0.78, fbm2(vec2(w.x * 0.045 - uTime * 0.55, w.y * 0.42 + uTime * 0.03) + 60.0)) * smoothstep(0.45, 0.62, fbm3(vec2(w.x * 0.2 - uTime * 1.3, w.y * 1.7))) * 0.30 * lod2;
        // --- ice: grey-green, cloudy with trapped frost, satin (not a mirror); thin pale fractures at two cell sizes ---
        float depthN = fbm3(p * 0.019 + 4.0);
        vec3 deep = mix(vec3(0.014, 0.052, 0.049), vec3(0.027, 0.096, 0.090), depthN);
        float cloudy = fbm2(p * 0.33 + 1.0) * 0.6 + fbm3(p * 1.3 + 7.0) * 0.4;
        deep = mix(deep, vec3(0.060, 0.125, 0.130), smoothstep(0.44, 0.74, cloudy) * 0.5);
        // fractures: domain-warped ridged noise - wandering, branching, open-ended veins of varying width at two depths
        vec2 wq = p + vec2(fbm3(p * 0.21 + 3.0), fbm3(p * 0.21 + 9.0)) * 5.0;
        float v1 = abs(fbm2(wq * 0.16 + 13.0) - 0.5) * 2.0;
        float c1 = (1.0 - smoothstep(0.0, 0.016 + 0.02 * fbm3(p * 0.4) + pw * 0.05, v1)) * smoothstep(0.34, 0.54, fbm3(p * 0.06 + 71.0)) * 0.22 * lod2;
        vec2 wq2 = p * 1.0 + vec2(fbm3(p * 0.9 + 5.0), fbm3(p * 0.9 + 1.0)) * 1.2 + 0.35;      // the deeper layer sits offset, as if seen through the ice
        float v2 = abs(fbm2(wq2 * 0.55 + 3.0) - 0.5) * 2.0;
        float c2 = (1.0 - smoothstep(0.0, 0.03 + pw * 0.2, v2)) * smoothstep(0.45, 0.65, fbm3(p * 0.3 + 33.0)) * 0.15 * lod3;
        float crack = clamp(c1 + c2, 0.0, 1.0) * (1.0 - snow);
        vec3 iceCol = mix(deep, vec3(0.36, 0.44, 0.44), crack * 0.5);
        // dense fine scratches near the eye, and a finer layer of wind-combed frost streaks over the bare ice
        iceCol = mix(iceCol, vec3(0.40, 0.48, 0.49), smoothstep(0.70, 0.80, fbm3(vec2(w.x * 0.9, w.y * 14.0) + 3.0)) * 0.34 * smoothstep(24.0, 5.0, dCam) * (1.0 - snow));
        iceCol = mix(iceCol, vec3(0.36, 0.44, 0.45), smoothstep(0.52, 0.74, fbm3(vec2(w.x * 0.30, w.y * 3.2) + 15.0)) * 0.26 * lod2 * (1.0 - snow));
        iceCol = mix(iceCol, vec3(0.40, 0.46, 0.47), clamp(dust + blow, 0.0, 1.0) * 0.6);
        // --- snow: light grey-white with a blue-grey cast, granular, ridged along the wind; never a flat fill ---
        float grain = fbm3(p * 6.0 + 3.0);
        float comb = fbm2(vec2(w.x * 0.22, w.y * 1.9) + 23.0);
        float sast = fbm2(vec2(w.x * 0.07, w.y * 0.62) + 51.0);
        vec3 snowCol = vec3(0.50, 0.515, 0.54) * (0.80 + 0.26 * comb) * (0.86 + 0.24 * grain * lod3 + 0.12 * (1.0 - lod3)) * (0.84 + 0.30 * sast);
        snowCol = mix(vec3(0.20, 0.25, 0.26), snowCol, smoothstep(0.08, 0.7, snow));                       // thin translucent margins
        diffuseColor.rgb = mix(iceCol, snowCol, smoothstep(0.05, 0.6, snow));
        gSnow = clamp(snow + dust * 0.6, 0.0, 1.0); gCrack = crack;
        gHeight = snow * (0.6 + 0.5 * comb + 0.35 * sast + 0.18 * grain) + dust * 0.1;
        // Static, inferred sub-metre material detail. Broad snow coverage and
        // color remain the procedural field above. This map contains only
        // locally normalized scalar detail, never footage or an actor image.
        vec2 detailUV=vec2(dot(p,uWind),dot(p,vec2(-uWind.y,uWind.x)))/6.4;
        float iceDetail=(texture2D(uIceDetail,detailUV).r*255.0-128.0)/127.0;
        float detailWeight=uIceDetailAmount*(1.0-smoothstep(28.0,65.0,dCam));
        float detailSnowAttenuation=mix(1.0,.35,smoothstep(.1,.8,gSnow));
        diffuseColor.rgb*=1.0+iceDetail*detailWeight*detailSnowAttenuation;
        // An inferred <=5.1 mm relief proxy affects normals only. The actual
        // floor and live collision surface stay exactly planar and unchanged.
        gHeight+=iceDetail*.012*detailWeight*(1.0-gSnow)*lod3;
        // Millimetre-scale frost on exposed ice breaks a perfectly planar reflection without moving the surface.
        gHeight += (1.0 - gSnow) * (fbm3(p * 7.0 + 71.0) - 0.5) * 0.024 * lod3;
        { float farF = smoothstep(70.0, 420.0, dCam); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.75, 0.88), farF * 0.93); gSnow = max(gSnow, farF); }      // the lake brightens into the shore mist with distance
        // fracture / open water after the dragon's final dive (uBreak: xz centre, radius, amount)
        if (uBreak.w > 0.0) {
          float bd = length(p - uBreak.xy);
          float hole = (1.0 - smoothstep(uBreak.z * 0.55, uBreak.z, bd + (fbm3(p * 0.25) - 0.5) * 9.0)) * uBreak.w;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.035, 0.045), hole);
          float rad = (1.0 - smoothstep(0.0, 0.03, abs(fract(atan(p.y - uBreak.y, p.x - uBreak.x) * 2.2 + fbm3(p * 0.1) * 2.0) - 0.5))) * smoothstep(uBreak.z * 2.6, uBreak.z * 0.8, bd) * uBreak.w;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.88, 0.92), rad * 0.7);
          gSnow = mix(gSnow, 0.0, hole);
        }
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        { // drifts have thickness: the height of the snow tilts the surface so lips catch light and cast a shaded edge
          vec3 dpx = dFdx(vWP), dpy = dFdy(vWP); float hx = dFdx(gHeight), hy = dFdy(gHeight);
          vec3 up = vec3(0.0, 1.0, 0.0); vec3 r1 = cross(dpy, up), r2 = cross(up, dpx); float det = dot(dpx, r1);
          vec3 grad = sign(det) * (hx * r1 + hy * r2);
          vec3 nw = normalize(abs(det) * up - grad * 0.16 * smoothstep(90.0, 10.0, length(vWP - cameraPosition)));
          normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
        }`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`
        // Sparse translucent dust remains satin; only substantial snow becomes fully diffuse.
        float roughnessFactor = mix(0.30, 0.90, smoothstep(0.10, 0.80, gSnow));
        roughnessFactor = mix(roughnessFactor, 0.5, gCrack * 0.5);
      `);
  };
  const mesh = new THREE.Mesh(g, mat);
  mat.userData.materialReady=new THREE.TextureLoader().loadAsync('/assets/materials/ice-detail-linear-v2.png').then(texture=>{
    texture.flipY=false;texture.colorSpace=THREE.NoColorSpace;texture.anisotropy=16;
    texture.wrapS=texture.wrapT=THREE.MirroredRepeatWrapping;
    mat.userData.uniforms.uIceDetail.value=texture;
  });
  mat.userData.materialReady=Promise.all([mat.userData.materialReady,addPhotographedIce(mesh,mat)]);
  mesh.name = 'ice'; mesh.receiveShadow = true; mesh.frustumCulled = false;
  return mesh;
}

// ---- wind-blown snow --------------------------------------------------------------------------------
export function buildSnow(count = 2600) {
  const rnd = mulberry32(20240913);
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) { pos[i * 3] = rnd(); pos[i * 3 + 1] = rnd(); pos[i * 3 + 2] = rnd(); seed[i] = rnd(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uWind: { value: WIND }, uBox: { value: new THREE.Vector3(46, 22, 46) }, uScale: { value: 720 }, uAmount: { value: 1.0 } },
    vertexShader: /* glsl */`
      attribute float aSeed; uniform float uTime; uniform vec2 uWind; uniform vec3 uBox; uniform float uScale; uniform float uAmount;
      varying float vA; varying float vStreak;
      void main(){
        vec3 p = position * uBox;
        float sp = 5.5 + aSeed * 7.0;
        p.x += uWind.x * uTime * sp + sin(uTime * 0.7 + aSeed * 40.0) * 0.6;
        p.z += uWind.y * uTime * sp + cos(uTime * 0.5 + aSeed * 31.0) * 0.6;
        p.y -= uTime * (0.9 + aSeed * 1.4);
        p = mod(p - cameraPosition + uBox * 0.5, uBox) - uBox * 0.5 + cameraPosition;
        p.y = max(p.y, 0.03);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float size = (0.05 + 0.17 * pow(fract(aSeed * 7.31), 2.0));
        gl_PointSize = clamp(size * uScale / max(-mv.z, 0.3), 2.0, 11.0);
        vA = (0.55 + 0.45 * fract(aSeed * 3.7)) * smoothstep(0.4, 2.0, -mv.z) * step(aSeed, uAmount);
        vStreak = fract(aSeed * 13.3);
      }`,
    fragmentShader: /* glsl */`
      varying float vA; varying float vStreak;
      void main(){
        vec2 q = gl_PointCoord - 0.5; q = vec2(q.x * 0.42 + q.y * 0.16, q.y * (2.8 + 2.2 * vStreak) - q.x * 0.55);      // wind-drawn streaks, not dots
        float a = smoothstep(0.5, 0.12, length(q)) * vA;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.96, 0.98, 1.0), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.name = 'snow'; pts.frustumCulled = false; pts.renderOrder = 20;
  return pts;
}

// Small rocky islets and shore details that give the horizon something to parallax against.
export function buildIslets() {
  const grp = new THREE.Group(); grp.name = 'islets';
  const rnd = mulberry32(77);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x4b453e, roughness: 0.95 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xc4ccd4, roughness: 0.95 });
  const spots = [[150, -292, 7.0]];      // one outcrop at two o'clock of the opening view
  for (const [x, z, s] of spots) {
    for (let i = 0; i < 4; i++) {
      const g = new THREE.DodecahedronGeometry(s * (0.4 + rnd() * 0.5), 1);
      const pa = g.attributes.position;
      for (let k = 0; k < pa.count; k++) { const n = 0.75 + 0.5 * vnoise(pa.getX(k) * 0.3 + i, pa.getZ(k) * 0.3 + k * 0.01); pa.setXYZ(k, pa.getX(k) * n, pa.getY(k) * n * 1.15, pa.getZ(k) * n); }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, rockMat); m.position.set(x + (rnd() - 0.5) * s * 2.2, s * 0.05, z + (rnd() - 0.5) * s * 1.2); m.rotation.y = rnd() * 6; grp.add(m);
      const cap = new THREE.Mesh(g, snowMat); cap.position.copy(m.position); cap.position.y += s * 0.07; cap.scale.set(0.93, 0.9, 0.93); cap.rotation.y = m.rotation.y; grp.add(cap);
    }
  }
  return grp;
}

export function buildLights(scene) {
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.7);
  sun.position.copy(SUN_DIR).multiplyScalar(120);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera; c.left = -46; c.right = 46; c.top = 46; c.bottom = -46; c.near = 1; c.far = 320;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04; sun.shadow.radius = 2.4;      // soft-edged shadows under an overcast sun
  scene.add(sun); scene.add(sun.target);
  const hemi = new THREE.HemisphereLight(0xc2d6e6, 0xd4dce0, 0.62);      // cool sky fill; pale teal-grey bounce off snow and ice lights undersides      // lilac bounce from below: shaded undersides go pink-lilac      // overcast sky over snow and ice: the fill is pale and nearly neutral
  scene.add(hemi);
  return { sun, hemi };
}

export function followSun(sun, focus) {
  // snap to shadow texels so edges do not shimmer
  const texel = 92 / 2048;
  const fx = Math.round(focus.x / texel) * texel, fz = Math.round(focus.z / texel) * texel;
  sun.target.position.set(fx, 0, fz);
  sun.position.set(fx + SUN_DIR.x * 150, SUN_DIR.y * 150, fz + SUN_DIR.z * 150);
  sun.target.updateMatrixWorld();
}

// Environment map from the sky (for PBR reflections on ice, scales, armour).
export function buildEnvironment(renderer, sky) {
  const envScene = new THREE.Scene();
  const s2 = sky.clone(); s2.material = sky.material; envScene.add(s2);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(6500, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8fa3ad }));
  ground.position.y = -2; envScene.add(ground);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(envScene, 0.02, 1, 8000);
  pm.dispose();
  return rt.texture;
}

// Static, measured environment surface. Camera calibration and source images
// are offline evidence; this mesh has no animation or connection to the trace.
export async function loadMeasuredLandscape(base) {
  const [data,texture]=await Promise.all([
    fetch(base+'/distant-mesh.json').then(response=>{if(!response.ok)throw Error('Landscape mesh unavailable');return response.json();}),
    new THREE.TextureLoader().loadAsync(base+'/distant-atlas.png')
  ]);
  texture.flipY=false;texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=16;
  const {columns:nx,rows:ny,depths,bounds_degrees:b,origin:o}=data;
  const positions=new Float32Array(nx*ny*3),uv=new Float32Array(nx*ny*2),indices=[];
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
    const i=y*nx+x,a=THREE.MathUtils.degToRad(b[0]+(b[1]-b[0])*x/(nx-1));
    const e=THREE.MathUtils.degToRad(b[2]+(b[3]-b[2])*y/(ny-1)),r=depths[i];
    positions.set([o[0]+r*Math.sin(a)*Math.cos(e),o[1]+r*Math.sin(e),o[2]-r*Math.cos(a)*Math.cos(e)],i*3);
    uv.set([x/(nx-1),y/(ny-1)],i*2);
    if(x<nx-1&&y<ny-1){const j=i+nx;indices.push(i,i+1,j,i+1,j+1,j);}
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=new THREE.ShaderMaterial({
    depthTest:false,depthWrite:false,transparent:false,side:THREE.FrontSide,
    blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
    blendEquation:THREE.AddEquation,uniforms:{map:{value:texture},gain:{value:1},viewport:{value:new THREE.Vector2(1280,720)}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:`uniform sampler2D map;uniform float gain;uniform vec2 viewport;varying vec2 vUv;
      void main(){vec4 texel=texture2D(map,vUv);if(texel.a<.002)discard;
        vec3 c=texel.rgb*gain;
        // Convert baked display-referred scenery through the inverse FIXED
        // output transform. Dynamic weather, flashes and fades still apply.
        float peak=max(c.r,max(c.g,c.b));
        if(peak>.76){float before=.0576/max(1.0-peak,.004)+.52;
          float desat=1.0-1.0/(.15*(before-peak)+1.0);
          c=(c-vec3(peak)*desat)/(1.0-desat)*(before/peak);}
        float low=min(c.r,min(c.g,c.b));float offset=low<.04?.4*sqrt(max(low,0.0))-low:.04;
        c+=offset;
        vec2 screenUV=gl_FragCoord.xy/viewport;
        float radial=length((screenUV-.5)*vec2(1.0,.72));
        c/=1.0-.2*smoothstep(.35,.85,radial);
        c/=vec3(1.025,1.0,.965);c=(c-.18)/1.09+.18;
        float l=dot(c,vec3(.2126,.7152,.0722));c=vec3(l)+(c-vec3(l))/.80;
        c/= .82;gl_FragColor=vec4(max(c,0.0),texel.a);
      }`
  });
  const mesh=new THREE.Mesh(geometry,material);mesh.name='measured-distant-landscape';mesh.frustumCulled=false;mesh.renderOrder=-7;
  mesh.onBeforeRender=renderer=>renderer.getDrawingBufferSize(material.uniforms.viewport.value);
  mesh.userData.coverage=texture;mesh.userData.bounds=b;mesh.userData.origin=o;
  return mesh;
}

export function configureMeasuredHaze(haze,landscape){
  // These distant photographs already contain their source atmospheric veil.
  // Keep live haze only where the reconstruction has no trusted coverage.
  const material=haze.material;
  material.uniforms.measuredCoverage={value:landscape.userData.coverage};
  material.uniforms.measuredBounds={value:new THREE.Vector4().fromArray(landscape.userData.bounds)};
  material.uniforms.measuredOrigin={value:new THREE.Vector3().fromArray(landscape.userData.origin)};
  material.vertexShader=material.vertexShader.replace('varying float vY;', 'varying float vY;varying vec3 hazeWorld;')
    .replace('vY = position.y;', 'vY=position.y;hazeWorld=(modelMatrix*vec4(position,1.)).xyz;');
  material.fragmentShader=material.fragmentShader.replace('varying float vY;',
    'varying float vY;varying vec3 hazeWorld;uniform sampler2D measuredCoverage;uniform vec4 measuredBounds;uniform vec3 measuredOrigin;');
  material.fragmentShader=material.fragmentShader.replace('gl_FragColor = vec4(uColor, clamp(a * uAmount, 0.0, 1.0));',`
    vec3 ray=normalize(hazeWorld-measuredOrigin);
    float az=degrees(atan(ray.x,-ray.z)),el=degrees(asin(clamp(ray.y,-1.,1.)));
    vec2 uv=(vec2(az,el)-measuredBounds.xz)/(measuredBounds.yw-measuredBounds.xz);
    float domain=step(0.,uv.x)*step(0.,uv.y)*step(uv.x,1.)*step(uv.y,1.);
    float known=domain*smoothstep(.35,.95,texture2D(measuredCoverage,clamp(uv,0.,1.)).a);
    gl_FragColor=vec4(uColor,clamp(a*uAmount,0.,1.)*(1.-known));`);
  material.needsUpdate=true;
}
