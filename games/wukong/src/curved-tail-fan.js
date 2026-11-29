import * as THREE from 'three';

// V2: source35 ribbon width/length about .12 (conditional visible ratio);
// floor contact projects decorative centres above their complete section radius.
const halfWidth = (f,u) => f.w * .80 * Math.pow(Math.max(0,Math.sin(Math.PI*Math.pow(u,.75))),.70) + .015*(1-u) + .0025;

// Authored from the visible opening/rest tail: five open, rising curved tines.
// This changes decorative tail geometry only. It does not own the physical spine.
export class CurvedTailFan {
  constructor(count, material) {
    this.count = count; this.seg = 20; this.sides = 6; this.webRows = 4;
    const ribVertices = count * (this.seg + 1) * this.sides;
    const webVertices = (count - 1) * (this.webRows + 1) * 2;
    this.pos = new Float32Array((ribVertices + webVertices) * 3);
    this.centres = new Float64Array(count * (this.seg + 1) * 3);
    const uv = new Float32Array((ribVertices + webVertices) * 2);
    const part = new Float32Array(ribVertices + webVertices), ids = [];
    for (let i = 0; i < count; i++) for (let s = 0; s <= this.seg; s++) for (let j = 0; j < this.sides; j++) {
      const k = (i * (this.seg + 1) + s) * this.sides + j;
      uv[k * 2] = j / this.sides; uv[k * 2 + 1] = s / this.seg; part[k] = 1;
      if (s < this.seg) { const b = k - j + (j + 1) % this.sides, c = k + this.sides;
        ids.push(k, b, c, b, b + this.sides, c); }
    }
    for (let i = 0; i < count - 1; i++) for (let s = 0; s <= this.webRows; s++) {
      const k = ribVertices + (i * (this.webRows + 1) + s) * 2;
      uv[k * 2] = 0; uv[(k + 1) * 2] = 1;
      uv[k * 2 + 1] = uv[(k + 1) * 2 + 1] = s / this.webRows;
      if (s < this.webRows) ids.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aTailPart', new THREE.BufferAttribute(part, 1)); g.setIndex(ids);
    // One existing material and mesh: no added procedural RNG calls.
    material.roughness = .46; material.metalness = 0; material.alphaTest = .015;
    material.depthWrite = false; material.opacity = 1;
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute float aTailPart; varying float vTailPart; varying vec2 vTailUv;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvTailPart=aTailPart; vTailUv=uv;');
      shader.fragmentShader = 'varying float vTailPart; varying vec2 vTailUv;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec3 pearl = mix(vec3(.55,.43,.58), vec3(.88,.79,.87), smoothstep(0.,.8,vTailUv.y));
        diffuseColor.rgb *= pearl;
        float webAlpha = .22 * (1. - smoothstep(.45,1.,vTailUv.y));
        diffuseColor.a *= mix(webAlpha,1.,vTailPart);`);
    };
    material.customProgramCacheKey = () => 'curved-tail-tines-v2';
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false;
    this._p = new THREE.Vector3(); this._t = new THREE.Vector3();
    this._n = new THREE.Vector3(); this._b = new THREE.Vector3();
  }

  update(dragon, time, drag) {
    const {seg, sides, pos, centres} = this;
    for (let i = 0; i < this.count; i++) {
      const f = dragon.tailFins[i], p = this._p, t = this._t, n = this._n, b = this._b;
      dragon.frameAt(Math.min(.995, f.u), p, t, n, b);
      const fan = Math.PI / 3 + f.spread * .62, length = f.len * 1.35;
      const x1 = Math.cos(fan - .50) * length * .30, y1 = Math.sin(fan - .50) * length * .30;
      const x3 = Math.cos(fan) * length * .94, y3 = Math.sin(fan) * length * .94;
      const x2 = x3 - Math.cos(fan + .40) * length * .30, y2 = y3 - Math.sin(fan + .40) * length * .30;
      for (let s = 0; s <= seg; s++) {
        const u = s / seg, v = 1 - u;
        const x = 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x3;
        const y = 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y3;
        const wave = Math.sin(time * 2 + f.ph + u * 3) * .12 * u;
        const k = (i * (seg + 1) + s) * 3;
        centres[k] = p.x - t.x * x + n.x * y + b.x * wave + drag.x * .25 * length * u * u;
        // Bound the whole elliptical section, not just its centre/zero-thickness strip.
        const desiredY = p.y - t.y * x + n.y * y + b.y * wave + drag.y * .25 * length * u * u;
        centres[k + 1] = Math.max(desiredY, Math.max(halfWidth(f,u), .011*(1-u)+.002) + .04);
        centres[k + 2] = p.z - t.z * x + n.z * y + b.z * wave + drag.z * .25 * length * u * u;
      }
      for (let s = 0; s <= seg; s++) {
        const k = (i * (seg + 1) + s) * 3;
        const prev = (i * (seg + 1) + Math.max(0, s - 1)) * 3;
        const next = (i * (seg + 1) + Math.min(seg, s + 1)) * 3;
        let tx = centres[next] - centres[prev], ty = centres[next + 1] - centres[prev + 1], tz = centres[next + 2] - centres[prev + 2];
        const inv = 1 / Math.hypot(tx,ty,tz); tx *= inv; ty *= inv; tz *= inv;
        let mx = b.y * tz - b.z * ty, my = b.z * tx - b.x * tz, mz = b.x * ty - b.y * tx;
        const im = 1 / Math.hypot(mx,my,mz); mx *= im; my *= im; mz *= im;
        const u = s / seg, width = halfWidth(f,u);
        const thickness = .011 * (1 - u) + .002;
        for (let j = 0; j < sides; j++) {
          const a = j * 2 * Math.PI / sides, c = Math.cos(a) * width, d = Math.sin(a) * thickness;
          const o = ((i * (seg + 1) + s) * sides + j) * 3;
          pos[o] = centres[k] + mx * c + b.x * d;
          pos[o + 1] = centres[k + 1] + my * c + b.y * d;
          pos[o + 2] = centres[k + 2] + mz * c + b.z * d;
        }
      }
    }
    // Only the first fifth is webbed; the long distal tines have open spaces.
    const ribVertices = this.count * (seg + 1) * sides;
    for (let i = 0; i < this.count - 1; i++) for (let s = 0; s <= this.webRows; s++) for (let j = 0; j < 2; j++) {
      const from = ((i + j) * (seg + 1) + s) * 3;
      const to = (ribVertices + (i * (this.webRows + 1) + s) * 2 + j) * 3;
      pos[to] = centres[from]; pos[to + 1] = centres[from + 1]; pos[to + 2] = centres[from + 2];
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}
