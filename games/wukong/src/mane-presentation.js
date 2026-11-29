// Presentation only: original visual cloth centers drive source-conditioned hair cards and
// fine edge fibres. Skull anchors are actual original-face exterior vertices in scene units.
import * as THREE from 'three';
import { MANE_ANCHORS } from './mane-anchors.js';
import { sampleManeRowSupport } from './mane-row-support.js';
let atlas = null, atlasPromise = null;
export function prepareDragonMane({ cpuGeometryOnly = false } = {}) {
  if (cpuGeometryOnly) {
    if (typeof window !== 'undefined' || typeof document !== 'undefined' || !globalThis.process?.versions?.node)
      throw new Error('CPU geometry texture placeholders are forbidden in a browser');
    if (!atlasPromise) {
      const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
      texture.colorSpace = THREE.SRGBColorSpace; texture.flipY = false;
      texture.userData.gbbCpuGeometryOnly = true; texture.needsUpdate = true;
      atlas = texture; atlasPromise = Promise.resolve(texture);
    }
    return atlasPromise;
  }
  if (!atlasPromise) atlasPromise = new THREE.TextureLoader().loadAsync(new URL('../assets/materials/kangjinlong-mane-cards-v1.png', import.meta.url).href).then(texture => {
    texture.colorSpace = THREE.SRGBColorSpace; texture.flipY = false;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping; texture.anisotropy = 8;
    atlas = texture; return texture;
  });
  return atlasPromise;
}
const UP = new THREE.Vector3(0, 1, 0), FORWARD = new THREE.Vector3(Math.SQRT1_2, 0, Math.SQRT1_2);
function hairMaterial(texture) {
  const material = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: texture, roughness: .50, metalness: 0,
    side: THREE.DoubleSide, transparent: true, opacity: .96, alphaTest: .015, depthWrite: false,
    sheen: .9, sheenRoughness: .45, sheenColor: new THREE.Color(0xfff0f6), clearcoat: .05, envMapIntensity: .65 });
  material.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aManeCard; varying float vManeCard; varying vec2 vManeUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvManeCard = aManeCard; vManeUv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vManeCard; varying vec2 vManeUv;')
      .replace('#include <map_fragment>', `{
        vec2 hairUv = vec2((clamp(vManeUv.x, .015, .985) + vManeCard) * .25, vManeUv.y);
        diffuseColor *= texture2D(map, hairUv);
        float edge = smoothstep(0.0, .04, vManeUv.x) * (1.0 - smoothstep(.96, 1.0, vManeUv.x));
        diffuseColor.a *= edge * smoothstep(.8, 3.0, length(vViewPosition));
      }`);
  };
  return material;
}
function fibreGeometry(locks, strands, segments) {
  const n = locks * strands * (segments + 1) * 2, position = new Float32Array(n * 3), uv = new Float32Array(n * 2), indices = [];
  for (let r = 0; r < locks * strands; r++) {
    for (let q = 0; q <= segments; q++) for (let e = 0; e < 2; e++) { const k = (r * (segments + 1) + q) * 2 + e; uv[k * 2] = e; uv[k * 2 + 1] = q / segments; }
    for (let q = 0; q < segments; q++) { const k = (r * (segments + 1) + q) * 2; indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geometry.setIndex(indices); return geometry;
}
export class SkullManePresentation {
  constructor({ headMesh, veilSet, finSet, bodyFinCount, veils, soft = false, texture = atlas }) {
    if (!texture) throw new Error('Mane atlas must be preloaded before construction');
    if (texture.userData.gbbCpuGeometryOnly && (typeof window !== 'undefined' || typeof document !== 'undefined' || !globalThis.process?.versions?.node))
      throw new Error('CPU geometry mane texture cannot be rendered in a browser');
    this.headMesh = headMesh; this.veils = veils; this.strands = 6; this.simSegments = veilSet.seg;
    const segments = soft ? 24 : 48, cardGeometry = fibreGeometry(veils.length, 1, segments); this.cardPositions = cardGeometry.attributes.position.array;
    this.cardMesh = new THREE.Mesh(cardGeometry, hairMaterial(texture)); this.cardMesh.frustumCulled = false; this.cardMesh.renderOrder = 6;
    veilSet.mesh.visible = false;
    this.veilSet = { seg: segments, geometry: cardGeometry, mesh: this.cardMesh, row: (i, q, x, y, z, wx, wy, wz) => { const k = (i * (segments + 1) + q) * 6; this.cardPositions.set([x - wx, y - wy, z - wz, x + wx, y + wy, z + wz], k); } };
    this.samples = new Float32Array((segments + 1) * 3); this.curves = [];
    this.root = new THREE.Vector3(); this.forward = new THREE.Vector3(); this.rootNormal = new THREE.Vector3();
    this.tangent = new THREE.Vector3(); this.side = new THREE.Vector3(); this.previousSide = new THREE.Vector3();
    this.width = new THREE.Vector3(); this.center = new THREE.Vector3(); this.lastRoot = new THREE.Vector3();
    const cards = new Float32Array(cardGeometry.attributes.position.count), vertsPerLock = (segments + 1) * 2;
    for (let i = 0; i < cards.length; i++) cards[i] = Math.floor(i / vertsPerLock) % 4;
    cardGeometry.setAttribute('aManeCard', new THREE.BufferAttribute(cards, 1));
    // Only the six extra head fin-plumes are replaced; all six actual dorsal/tail sail blades remain.
    finSet.geometry.setDrawRange(0, bodyFinCount * finSet.seg * 6);
    const geometry = fibreGeometry(veils.length, this.strands, segments);
    const material = new THREE.MeshStandardMaterial({ color: 0xf5eef5, roughness: .5, metalness: 0, transparent: true,
      opacity: .48, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: .65 });
    material.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFibreUv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFibreUv = uv;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFibreUv;').replace('#include <map_fragment>', 'diffuseColor.a *= (1.0 - smoothstep(.78, 1.0, vFibreUv.y)) * smoothstep(.8, 3.0, length(vViewPosition));');
    };
    this.fibreMesh = new THREE.Mesh(geometry, material); this.fibreMesh.frustumCulled = false; this.fibreMesh.renderOrder = 7;
    this.fibrePositions = geometry.attributes.position.array;
    this.fibreSupport = 1; this._rowSupport = new Float64Array(2);
  }
  begin() {
    this.headMesh.updateWorldMatrix(true, false);
    this.forward.copy(FORWARD).transformDirection(this.headMesh.matrixWorld);
  }
  anchor(i, p, tangent, out, side) {
    const a = MANE_ANCHORS[i % MANE_ANCHORS.length];
    p.fromArray(a.position).addScaledVector(this.rootNormal.fromArray(a.normal), .0018).applyMatrix4(this.headMesh.matrixWorld);
    tangent.copy(this.forward); out.fromArray(a.normal).transformDirection(this.headMesh.matrixWorld);
    side.crossVectors(tangent, out); if (side.lengthSq() < 1e-8) side.crossVectors(tangent, UP); side.normalize();
    this.previousSide.copy(side);
  }
  integrate(i, q, P, O, h2, time, drag, out, forward) {
    const f = this.veils[i], k = q * 3, y = q / this.simSegments, stiff = (1 - y) * (1 - y);
    const vx = (P[k] - O[k]) * .93, vy = (P[k + 1] - O[k + 1]) * .93, vz = (P[k + 2] - O[k + 2]) * .93;
    O[k] = P[k]; O[k + 1] = P[k + 1]; O[k + 2] = P[k + 2];
    const gust = Math.sin(time * 1.6 * f.sp + f.ph + y * 3.2);
    // A combed hair bundle trails the skull and real motion; it is not a flag lifted above antlers.
    P[k] += vx + (-.35 + .3 * gust + out.x * 1.2 * stiff - forward.x * (1.2 + 1.4 * stiff) + drag.x * 3) * h2;
    P[k + 1] += vy + (-1.6 + (f.rise ? .9 * stiff : 0) + out.y * .6 * stiff + drag.y * 2) * h2;
    P[k + 2] += vz + (.1 * gust + out.z * 1.2 * stiff - forward.z * (1.2 + 1.4 * stiff) + drag.z * 3) * h2;
  }
  constrain(q, P, length, out, forward) {
    const k = q * 3, j = k - 3;
    this.tangent.set(P[k] - P[j], P[k + 1] - P[j + 1], P[k + 2] - P[j + 2]);
    if (this.tangent.lengthSq() < 1e-10) this.tangent.copy(forward).negate(); this.tangent.normalize();
    this.width.copy(forward).multiplyScalar(-.72).addScaledVector(out, .70).normalize();
    if (q > 1) this.width.set(P[j] - P[j - 3], P[j + 1] - P[j - 2], P[j + 2] - P[j - 1]).normalize();
    const dot = Math.max(-1, Math.min(1, this.width.dot(this.tangent))), limit = 25 * Math.PI / 180;
    if (dot < Math.cos(limit)) {
      this.center.copy(this.tangent).addScaledVector(this.width, -dot);
      if (this.center.lengthSq() < 1e-10) this.center.crossVectors(this.width, out);
      if (this.center.lengthSq() < 1e-10) this.center.crossVectors(this.width, UP);
      this.center.normalize(); this.tangent.copy(this.width).multiplyScalar(Math.cos(limit)).addScaledVector(this.center, Math.sin(limit));
    }
    let x = P[j] + this.tangent.x * length, y = P[j + 1] + this.tangent.y * length, z = P[j + 2] + this.tangent.z * length;
    if (y < .06) {
      y = .06; const dy = y - P[j + 1], h = Math.sqrt(Math.max(0, length * length - dy * dy));
      let tx = this.tangent.x, tz = this.tangent.z, d = Math.hypot(tx, tz);
      if (d < 1e-6) { tx = -forward.x; tz = -forward.z; d = Math.hypot(tx, tz) || 1; }
      x = P[j] + tx / d * h; z = P[j + 2] + tz / d * h;
    }
    P[k] = x; P[k + 1] = y; P[k + 2] = z;
  }
  writeLock(i, P, out, fallbackSide) {
    let curve = this.curves[i];
    if (!curve) curve = this.curves[i] = new THREE.CatmullRomCurve3(Array.from({ length: this.simSegments + 1 }, () => new THREE.Vector3()), false, 'centripetal');
    for (let q = 0; q <= this.simSegments; q++) curve.points[q].fromArray(P, q * 3);
    for (let q = 0; q <= this.veilSet.seg; q++) { curve.getPoint(q / this.veilSet.seg, this.center); this.center.y = Math.max(.045, this.center.y); this.center.toArray(this.samples, q * 3); }
    this.previousSide.copy(fallbackSide);
    for (let q = 0; q <= this.veilSet.seg; q++) this.row(i, q, this.samples, out, fallbackSide);
    this.smoothLockWidth(i);
  }
  // The pointwise curvature cap is an upper bound, not a desired width.
  // Its rapid row-to-row variation can create a zipper silhouette. A two-pass
  // Lipschitz lower envelope smooths widths without exceeding any original cap.
  // Positions/velocities of the real visual cloth centres stay untouched.
  smoothLockWidth(i) {
    const S = this.veilSet.seg, count = S + 1, start = i * count * 6;
    const widths = this._smoothWidths ||= new Float64Array(count);
    const original = this._originalWidths ||= new Float64Array(count);
    const arcs = this._widthArc ||= new Float64Array(count);
    for (let q = 0; q <= S; q++) {
      const k = start + q * 6;
      widths[q] = original[q] = .5 * Math.hypot(this.cardPositions[k+3]-this.cardPositions[k], this.cardPositions[k+4]-this.cardPositions[k+1], this.cardPositions[k+5]-this.cardPositions[k+2]);
      const a = q * 3, b = (q-1) * 3;
      arcs[q] = q ? arcs[q-1] + Math.hypot(this.samples[a]-this.samples[b],this.samples[a+1]-this.samples[b+1],this.samples[a+2]-this.samples[b+2]) : 0;
    }
    const slope = .30;
    for (let q = 1; q <= S; q++) widths[q] = Math.min(widths[q], widths[q-1]+slope*(arcs[q]-arcs[q-1]));
    for (let q = S-1; q >= 0; q--) widths[q] = Math.min(widths[q], widths[q+1]+slope*(arcs[q+1]-arcs[q]));
    for (let q = 0; q <= S; q++) {
      const ratio = original[q] > 1e-10 ? widths[q]/original[q] : 1;
      const center = q * 3, k = start + q * 6;
      for (let e = 0; e < 2; e++) for (let c = 0; c < 3; c++) {
        const offset=k+e*3+c, origin=this.samples[center+c];
        this.cardPositions[offset]=origin+(this.cardPositions[offset]-origin)*ratio;
      }
      for (let strand=0; strand<this.strands; strand++) {
        const j=((i*this.strands+strand)*count+q)*6;
        for(let e=0;e<2;e++)for(let c=0;c<3;c++){
          const offset=j+e*3+c,origin=this.samples[center+c];
          this.fibrePositions[offset]=origin+(this.fibrePositions[offset]-origin)*ratio;
        }
      }
    }
  }
  row(i, q, P, out, fallbackSide) {
    const f = this.veils[i], S = this.veilSet.seg, y = q / S, k = q * 3, lo = Math.max(0, q - 1) * 3, hi = Math.min(S, q + 1) * 3;
    this.tangent.set(P[hi] - P[lo], P[hi + 1] - P[lo + 1], P[hi + 2] - P[lo + 2]);
    if (this.tangent.lengthSq() < 1e-10) this.tangent.copy(this.forward); this.tangent.normalize();
    // Width is parallel transported down the evaluated centerline instead of staying one flat neck plane.
    this.side.copy(this.previousSide).addScaledVector(this.tangent, -this.previousSide.dot(this.tangent));
    if (this.side.lengthSq() < 1e-8) this.side.crossVectors(this.tangent, out);
    if (this.side.lengthSq() < 1e-8) this.side.copy(fallbackSide); this.side.normalize();
    if (this.side.dot(this.previousSide) < 0) this.side.negate();
    if (P[k + 1] < .65) {
      const h = Math.max(0, Math.min(1, (P[k + 1] - .10) / .55)), blend = 1 - h * h * (3 - 2 * h);
      this.rootNormal.set(-this.tangent.z, 0, this.tangent.x);
      if (this.rootNormal.lengthSq() < 1e-8) this.rootNormal.copy(fallbackSide).setY(0);
      if (this.rootNormal.lengthSq() < 1e-8) this.rootNormal.set(1, 0, 0);
      this.rootNormal.normalize(); if (this.rootNormal.dot(this.side) < 0) this.rootNormal.negate();
      this.side.lerp(this.rootNormal, blend).normalize();
    }
    this.previousSide.copy(this.side);
    let hw = f.w * 1.45 * (.66 + .34 * Math.sin(Math.PI * y));
    const cq = Math.max(1, Math.min(S - 1, q)), ca = (cq - 1) * 3, cc = cq * 3, cb = (cq + 1) * 3;
    this.center.set(P[cc] - P[ca], P[cc + 1] - P[ca + 1], P[cc + 2] - P[ca + 2]);
    this.width.set(P[cb] - P[cc], P[cb + 1] - P[cc + 1], P[cb + 2] - P[cc + 2]);
    const arc = Math.max(.001, (this.center.length() + this.width.length()) * .5);
    this.center.normalize(); this.width.normalize().sub(this.center);
    const curvatureAcrossWidth = Math.abs(this.width.dot(this.side)) / arc;
    // A card offset cannot be wider than its local bend radius; otherwise its inner edge reverses.
    hw = Math.min(hw, .60 / Math.max(.001, curvatureAcrossWidth));
    const maxVertical = Math.min(1, Math.max(0, (P[k + 1] - .045) / hw));
    if (Math.abs(this.side.y) > maxVertical) {
      const sy = Math.sign(this.side.y) * maxVertical, horizontal = Math.hypot(this.side.x, this.side.z);
      if (horizontal > 1e-6) { const scale = Math.sqrt(1 - sy * sy) / horizontal; this.side.set(this.side.x * scale, sy, this.side.z * scale); }
      else this.side.set(-this.tangent.z, 0, this.tangent.x).normalize();
      this.previousSide.copy(this.side);
    }
    // Ground contact may rotate the width frame, so enforce its final projected curvature too.
    hw = Math.min(hw, .45 / Math.max(.001, Math.abs(this.width.dot(this.side)) / arc));
    this.width.copy(this.side).multiplyScalar(hw);
    this.veilSet.row(i, q, P[k], P[k + 1], P[k + 2], this.width.x, this.width.y, this.width.z);
    if (this.fibreSupport) sampleManeRowSupport(i % 4, y, this._rowSupport);
    for (let strand = 0; strand < this.strands; strand++) {
      const sign = strand < 3 ? -1 : 1, spread = y < .18 ? (y / .18) ** 2 * (3 - 2 * y / .18) : 1;
      const lateral = sign * (.77 + (strand % 3) * .13) + Math.sin(f.ph + y * 6 + strand) * .11 * y;
      const supportedLateral = this.fibreSupport ? this._rowSupport[0] + this._rowSupport[1] * lateral : lateral;
      this.center.set(P[k], P[k + 1], P[k + 2]).addScaledVector(this.side, hw * supportedLateral * spread).addScaledVector(out, .008);
      const radius = .0007 + .0030 * Math.pow(1 - y, .6), j = ((i * this.strands + strand) * (S + 1) + q) * 6;
      for (let e = 0; e < 2; e++) { const s = e ? 1 : -1; this.fibrePositions[j + e * 3] = this.center.x + this.side.x * radius * s; this.fibrePositions[j + e * 3 + 1] = Math.max(.035, this.center.y + this.side.y * radius * s); this.fibrePositions[j + e * 3 + 2] = this.center.z + this.side.z * radius * s; }
    }
  }
  commit() { this.cardMesh.geometry.attributes.position.needsUpdate = true; this.cardMesh.geometry.computeVertexNormals(); this.fibreMesh.geometry.attributes.position.needsUpdate = true; this.fibreMesh.geometry.computeVertexNormals(); }
}
