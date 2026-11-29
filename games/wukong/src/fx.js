// Effects: pooled particles (additive + alpha), lightning, ground telegraphs, staff trails, ice shards, frost breath.
// All emission happens in fixed simulation steps with a cosmetic RNG, so density never depends on render rate.
import * as THREE from 'three';
import { mulberry32, clamp, lerp, smoothstep } from './rng.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _c = new THREE.Color();

class Particles {
  constructor(max, additive) {
    this.max = max; this.n = 0; this.additive = additive;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.grav = new Float32Array(max); this.drag = new Float32Array(max); this.a0 = new Float32Array(max);
    this.seed = new Float32Array(max); this.count = 0;      // integer part = sprite kind (0 puff/glow, 1 flame tongue), fraction = shape seed
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSeed', new THREE.BufferAttribute(this.seed, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false,
      uniforms: { uScale: { value: 700 } },
      vertexShader: `attribute vec4 aCol; attribute float aSize; attribute float aSeed; varying vec4 vCol; varying float vSeed; varying float vPx; uniform float uScale;
        void main(){ vCol = aCol; vSeed = aSeed; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(aSize * uScale / max(-mv.z, 0.2), 260.0); vPx = gl_PointSize; vCol.a *= smoothstep(1.2, 4.5, -mv.z); }`,
      fragmentShader: `varying vec4 vCol; varying float vSeed; varying float vPx;
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
        void main(){
          vec2 q = gl_PointCoord - 0.5; float d = length(q);
          float kind = floor(vSeed + 0.001), sd = fract(vSeed);
          float big = smoothstep(3.5, 13.0, vPx);                  // tiny sprites stay plain dots
          vec3 col = vCol.rgb; float a;
          if (kind > 0.5) {
            // flame tongue: a bent, eroding lick of fire - yellow heart, orange body, dark red fringe
            float t = clamp(1.0 - gl_PointCoord.y, 0.0, 1.0);        // 0 base .. 1 tip
            float x = q.x * (sd > 0.5 ? 1.0 : -1.0) + (fract(sd * 5.7) - 0.5) * 0.5 * t;      // every tongue leans its own way
            float n1 = vn(vec2(x * 4.0 + sd * 37.0, t * 3.0 - sd * 11.0));
            float n2 = vn(vec2(x * 9.0 - sd * 19.0, t * 7.0 + sd * 5.0));
            float cx = (n1 - 0.5) * 0.40 * t + 0.11 * sin(t * 4.5 + sd * 6.283) * t;
            float w = 0.33 * pow(1.0 - t, 0.75) * (0.45 + 0.9 * fract(sd * 7.3)) * (0.65 + 0.7 * n2) + 0.012;
            float body = 1.0 - abs(x - cx) / w;
            float shape = smoothstep(0.0, 0.85, body) * smoothstep(0.0, 0.12, t);
            shape *= smoothstep(0.05, 0.5, n2 + 0.64 - t * 0.8);
            float heat = shape * (1.0 - 0.65 * t) * (0.5 + 0.5 * n1);
            float plain = smoothstep(0.5, 0.05, d);
            a = mix(plain, shape, big); heat = mix(plain * 0.6, heat, big);
            vec3 fc = mix(vec3(0.60, 0.05, 0.01), vec3(1.35, 0.36, 0.03), smoothstep(0.04, 0.34, heat));
            fc = mix(fc, vec3(1.75, 0.95, 0.20), smoothstep(0.36, 0.72, heat));
            col = fc * vCol.r;
          } else {
            a = smoothstep(0.5, ${additive ? '0.05' : '0.16'}, d);
            ${additive ? '' : `float ang = sd * 6.2832; vec2 qr = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * q;
            float n = vn(qr * 4.5 + sd * 37.0) * 0.62 + vn(qr * 10.0 - sd * 19.0) * 0.38;
            a *= mix(1.0, smoothstep(0.18, 0.72, n + 0.62 - d * 1.55), big * 0.92);`}
          }
          if (a * vCol.a < 0.004) discard; gl_FragColor = vec4(col, vCol.a * a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new THREE.Points(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 30 : 25;
    g.setDrawRange(0, 0);
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 0, kind = 0) {
    let i = this.n;
    if (i >= this.max) { i = (this._wrap = ((this._wrap || 0) + 1) % this.max); } else this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.grav[i] = grav; this.drag[i] = drag; this.a0[i] = a;
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a; this.size[i] = s0;
    this.seed[i] = kind + ((this.count++ * 0.61803398875) % 1) * 0.998;
  }
  step(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const j = --this.n;
        if (i !== j) {
          for (let k = 0; k < 3; k++) { this.p[i * 3 + k] = this.p[j * 3 + k]; this.v[i * 3 + k] = this.v[j * 3 + k]; }
          for (let k = 0; k < 4; k++) this.col[i * 4 + k] = this.col[j * 4 + k];
          this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j]; this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j]; this.grav[i] = this.grav[j]; this.drag[i] = this.drag[j]; this.a0[i] = this.a0[j]; this.size[i] = this.size[j]; this.seed[i] = this.seed[j];
        }
        continue;
      }
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.v[i * 3] *= dr; this.v[i * 3 + 1] = this.v[i * 3 + 1] * dr - this.grav[i] * dt; this.v[i * 3 + 2] *= dr;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      if (this.p[i * 3 + 1] < 0.02 && this.grav[i] > 0) { this.p[i * 3 + 1] = 0.02; this.v[i * 3 + 1] *= -0.3; this.v[i * 3] *= 0.6; this.v[i * 3 + 2] *= 0.6; }
      const k = 1 - this.life[i] / this.maxLife[i];
      this.size[i] = lerp(this.s0[i], this.s1[i], k);
      this.col[i * 4 + 3] = this.a0[i] * (k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88);
      i++;
    }
  }
  commit() {
    const g = this.mesh.geometry; g.setDrawRange(0, this.n);
    g.attributes.position.needsUpdate = true; g.attributes.aCol.needsUpdate = true; g.attributes.aSize.needsUpdate = true; g.attributes.aSeed.needsUpdate = true;
  }
}

// Camera-facing ribbon polyline(s), additive: lightning, trails, beams.
class Ribbons {
  constructor(maxVerts, mat) {
    this.max = maxVerts; this.pos = new Float32Array(maxVerts * 3); this.col = new Float32Array(maxVerts * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.idx = new Uint32Array(maxVerts * 3); g.setIndex(new THREE.BufferAttribute(this.idx, 1).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, mat || new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: `attribute vec4 aCol; varying vec4 vCol; void main(){ vCol = aCol; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      // Straight RGB: AdditiveBlending applies SRC_ALPHA once (premultipliedAlpha is false).
      fragmentShader: `varying vec4 vCol; void main(){ gl_FragColor = vec4(vCol.rgb, vCol.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 32;
    this.nv = 0; this.ni = 0;
  }
  begin() { this.nv = 0; this.ni = 0; }
  // points: array of Vector3; width function w(i); colour r,g,b; alpha function a(i)
  strip(points, cam, wFn, r, g, b, aFn) {
    const n = points.length; if (n < 2 || this.nv + n * 2 > this.max) return;
    const base = this.nv;
    for (let i = 0; i < n; i++) {
      const p = points[i], pa = points[Math.max(0, i - 1)], pb = points[Math.min(n - 1, i + 1)];
      _v.set(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z); _w.set(cam.x - p.x, cam.y - p.y, cam.z - p.z);
      _u.crossVectors(_v, _w); const l = _u.length() || 1; const w = wFn(i) / l; const a = aFn(i);
      const k = this.nv * 3, c = this.nv * 4;
      this.pos[k] = p.x - _u.x * w; this.pos[k + 1] = p.y - _u.y * w; this.pos[k + 2] = p.z - _u.z * w;
      this.pos[k + 3] = p.x + _u.x * w; this.pos[k + 4] = p.y + _u.y * w; this.pos[k + 5] = p.z + _u.z * w;
      this.col[c] = r; this.col[c + 1] = g; this.col[c + 2] = b; this.col[c + 3] = a; this.col[c + 4] = r; this.col[c + 5] = g; this.col[c + 6] = b; this.col[c + 7] = a;
      this.nv += 2;
    }
    for (let i = 0; i < n - 1; i++) { const a = base + i * 2; const q = this.ni; this.idx[q] = a; this.idx[q + 1] = a + 1; this.idx[q + 2] = a + 2; this.idx[q + 3] = a + 1; this.idx[q + 4] = a + 3; this.idx[q + 5] = a + 2; this.ni += 6; }
  }
  commit() { const g = this.mesh.geometry; g.attributes.position.needsUpdate = true; g.attributes.aCol.needsUpdate = true; g.index.needsUpdate = true; g.setDrawRange(0, this.ni); }
}


// Ordinary staff-swing illumination, owned by the actual action and actual metal ends.
// This is a visual swing, never a successful-hit/charge assertion. Construction and
// emission use separate cosmetic streams; existing global/game/FX RNG stays untouched.
export class StaffSwingGlow {
  constructor(game) {
    this.game = game; this.group = new THREE.Group(); this.group.name = 'staff-swing-glow';
    this.points = new Particles(480, true); this.group.add(this.points.mesh);
    this.lights = []; // no added scene illumination: the source-supported flare is compact
    this.reset();
  }
  reset() {
    this.random = mulberry32(840731); this.owner = null; this.lastSampleTick = -1;
    this.nextSpark = 0; this.power = 0; this.points.n = 0; this.points.count = 0; this.points._wrap = 0;
    this.points.commit(); for (const light of this.lights) light.intensity = 0;
  }
  sample(model, kind) {
    const g = this.game, p = g.player, sub = p?.sub;
    if (!p || p.model !== model || p.transformed || p.st !== 'attack' || kind === 'fire' ||
        !Number.isInteger(sub?.idx) || sub.idx < 0 || sub.idx > 4 || !(sub.hit > 0) || !(sub.dur > sub.hit)) return;
    if (this.lastSampleTick === g.tick) return; // repeated/zero-time pose evaluation does not re-emit
    this.lastSampleTick = g.tick;
    if (this.owner !== sub) { this.owner = sub; this.nextSpark = 0; }
    const t = p.stT, hit = sub.hit;
    this.power = smoothstep(0.04, Math.max(0.06, hit * 0.5), t) *
      (1 - smoothstep(hit + 0.05, Math.min(sub.dur, hit + 0.26), t));
    const ends = [model.staffTip, model.staffTail];
    if (!(this.power > 0) || t < this.nextSpark) return;
    this.nextSpark = t + 1 / 30;
    const r = this.random;
    for (const tip of ends) {
      const a = this.power;
      this.points.emit(tip.x, tip.y, tip.z, 0, 0, 0, .075, .18, .035, 3.1, 1.7, .38, .85 * a);
      this.points.emit(tip.x, tip.y, tip.z, 0, 0, 0, .11, .70, .25, 1.5, .52, .06, .25 * a);
      for (let i = 0; i < 3; i++) {
        const angle = r() * Math.PI * 2, v = .5 + r() * 1.4;
        this.points.emit(tip.x, tip.y, tip.z, Math.cos(angle) * v, .2 + r() * 1.2, Math.sin(angle) * v,
          .10 + r() * .09, .035, .008, 2.8, 1.35, .20, .8 * a, 3, 1.4);
      }
    }
  }
  step(dt) {
    if (!(dt > 0)) return;
    const p = this.game.player;
    if (this.lastSampleTick > this.game.tick) this.reset();
    if (!p || p.st !== 'attack' || p.sub !== this.owner || p.transformed || this.lastSampleTick !== this.game.tick) {
      this.power = 0; for (const light of this.lights) light.intensity = 0;
    }
    this.points.step(dt);
  }
  render() { this.points.commit(); }
}
function createStaffSwingGlow(game) {
  const originalRandom = Math.random; Math.random = mulberry32(840732);
  try { return new StaffSwingGlow(game); } finally { Math.random = originalRandom; }
}

// The opening plunge releases charge along the live dragon and onto the ice.
// This owns a cosmetic RNG/pool and never calls damage, camera or gameplay RNG.
class DiveDischarge {
  constructor(game) {
    this.game = game; this.group = new THREE.Group(); this.group.name = 'dive-discharge';
    this.ribbons = new Ribbons(12000); this.glow = new Particles(480, true);
    this.light = new THREE.PointLight(0xb5d6ff, 0, 24, 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -3,
      uniforms: { power: { value: 0 } },
      vertexShader: `varying vec2 uv0; void main(){uv0=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 uv0; uniform float power;
        void main(){float d=length((uv0-.5)*2.); float a=exp(-5.*d*d)*smoothstep(1.,.6,d)*power;
        gl_FragColor=vec4(.28,.57,1.,a*.45);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    });
    this.reflection = new THREE.Mesh(new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI/2), mat);
    this.reflection.renderOrder = 9;
    this.group.add(this.ribbons.mesh, this.glow.mesh, this.light, this.reflection);
    this.reset();
  }
  reset() {
    this.random = mulberry32(417936); this.active = false; this.age = 0; this.arcs = [];
    this.glow.n = 0; this.glow.count = 0; this.glow._wrap = 0; this.glow.commit(); this.ribbons.begin(); this.ribbons.commit(); this.light.intensity = 0; this.reflection.visible = false;
  }
  start(duration) {
    if (!(duration > 0)) return;
    this.active = true; this.age = 0; this.duration = duration; this.nextPulse = 0; this.arcs = [];
  }
  _point(u, theta, extra = 0) {
    const boss = this.game.boss, p = boss._nodePos(u, new THREE.Vector3());
    const radius = (u < .04 ? 1.2 : .9) + extra;
    // World-up radial offsets are cosmetic; centreline comes from accepted live P.
    p.x += Math.cos(theta) * radius; p.y += Math.sin(theta) * radius;
    p.y = Math.max(.08, p.y); return p;
  }
  _pulse(power, skyPower) {
    const r = this.random, signed = n => (r()*2-1)*n;
    for (let j=0; j<5; j++) {
      const u = r()*.28, end = Math.min(.48, u+.035+r()*.09);
      this.arcs.push({kind:'body', u, end, theta:r()*Math.PI*2, twist:signed(2),
        seed:r()*100, width:.018+r()*.018, age:0, life:.075+r()*.055, power});
    }
    const foot = this.game.boss.seat.clone().setY(.09);
    for (let j=0; j<3; j++) {
      const theta=r()*Math.PI*2, length=2+r()*5;
      this.arcs.push({kind:'ground', origin:foot.clone(), theta, length, seed:r()*100,
        width:.016+r()*.018, age:0, life:.10+r()*.06, power});
    }
    // The source's cloud-to-dragon branches are thin, not a solid vertical beam.
    if (skyPower>.025 && r()<.65) this.arcs.push({kind:'sky', origin:foot.clone(), theta:r()*Math.PI*2,
      length:28+r()*22, seed:r()*100, width:.020+r()*.015, age:0, life:.09+r()*.07, power:skyPower});
    for (let j=0; j<10; j++) {
      const p=this._point(r()*.2,r()*Math.PI*2,.25);
      this.glow.emit(p.x,p.y,p.z,signed(.5),.3+r(),signed(.5),.10+r()*.12,
        .45+r()*.9,1.2, .7,1.05,1.65,power*.22);
    }
    this.glow.emit(foot.x,.5,foot.z,0,0,0,.12,4.5,6,.5,.9,1.6,power*.30);
  }
  step(dt) {
    if (!(dt>0)) return;
    this.glow.step(dt);
    for(let i=this.arcs.length-1;i>=0;i--){this.arcs[i].age+=dt;if(this.arcs[i].age>=this.arcs[i].life)this.arcs.splice(i,1);}
    let power=0;
    if(this.active){
      this.age+=dt;
      const phase=this.age/this.duration;
      power=smoothstep(0,.08,phase)*(1-smoothstep(.68,1,phase));
      const skyPower=smoothstep(.20,.40,phase)*(1-smoothstep(.60,.76,phase));
      while(this.nextPulse<=this.age&&this.nextPulse<this.duration){this.nextPulse+=.08;if(power>.01)this._pulse(power,skyPower);}
      if(this.age>=this.duration)this.active=false;
    }
    this.power=power;
    const p=this.game.boss.seat;
    this.light.position.copy(p); this.light.position.y=Math.max(1,p.y-1);
    this.light.intensity=power*90;
    this.reflection.position.set(p.x,.045,p.z); this.reflection.visible=power>0;
    this.reflection.material.uniforms.power.value=power;
  }
  render(camera) {
    this.glow.mesh.material.uniforms.uScale.value=this.game.fx.add.mesh.material.uniforms.uScale.value;
    this.glow.commit(); const rib=this.ribbons; rib.begin();
    for(const a of this.arcs){
      const points=[], n=a.kind==='sky'?32:14;
      for(let i=0;i<=n;i++){
        const u=i/n, env=Math.sin(Math.PI*u), h=k=>Math.sin(k*17.73+a.seed)*Math.sin(k*41.13+a.seed*.7);
        let p;
        if(a.kind==='body')p=this._point(lerp(a.u,a.end,u),a.theta+a.twist*u);
        else if(a.kind==='ground')p=a.origin.clone().add(new THREE.Vector3(Math.cos(a.theta)*a.length*u,.03,Math.sin(a.theta)*a.length*u));
        else p=a.origin.clone().add(new THREE.Vector3(Math.cos(a.theta)*a.length*.25*u,a.length*u,Math.sin(a.theta)*a.length*.25*u));
        const jag=a.kind==='sky'?.55:a.kind==='ground'?.24:.18;
        p.x+=h(i)*jag*env;p.z+=h(i+27)*jag*env;
        p.y=Math.max(.07,p.y+h(i+13)*jag*.5*env);points.push(p);
      }
      const fade=a.power*Math.pow(Math.max(0,1-a.age/a.life),.5);
      rib.strip(points,camera.position,()=>a.width*5,.25,.55,1.5,()=>fade*.25);
      rib.strip(points,camera.position,()=>a.width,1.8,2.0,2.3,()=>fade*.95);
      if(a.kind==='sky')for(const side of [-1,1]){
        const start=points[Math.round(n*(side<0?.34:.52))],end=points[n].clone();
        end.x+=Math.cos(a.theta+side)*a.length*.32*side;
        end.z+=Math.sin(a.theta+side)*a.length*.32*side;end.y-=a.length*.12;
        const fork=[];
        for(let i=0;i<=13;i++){
          const u=i/13,p=start.clone().lerp(end,u),env=Math.sin(Math.PI*u);
          p.x+=Math.sin(i*16.3+a.seed)*.75*env;p.z+=Math.sin(i*37.7+a.seed)*.75*env;
          fork.push(p);
        }
        rib.strip(fork,camera.position,()=>a.width*3,.25,.55,1.5,()=>fade*.18);
        rib.strip(fork,camera.position,()=>a.width*.55,1.8,2.0,2.3,()=>fade*.8);
      }
    }
    rib.commit();
  }
}

export class FX {
  constructor(game) {
    this.game = game; this.rnd = mulberry32(31337);
    this.staffRnd = mulberry32(61731); // tip cosmetics must not consume the existing effects' random sequence
    this.group = new THREE.Group(); this.group.name = 'fx';
    const soft = game.tier.software;
    this.add = new Particles(soft ? 2500 : 7000, true); this.alpha = new Particles(soft ? 2000 : 6000, false);
    this.group.add(this.alpha.mesh); this.group.add(this.add.mesh);
    this.rib = new Ribbons(9000); this.group.add(this.rib.mesh);
    this.bolts = []; this.telegraphs = []; this.trails = new Map(); this.shards = []; this.rings = []; this.beams = []; this.lights = [];
    // ground decals (telegraph discs, scorch, frost) as instanced additive quads
    const dg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.decalMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -4,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `attribute vec4 aParm; varying vec2 vUv; varying vec4 vParm; void main(){ vUv = uv; vParm = aParm; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv; varying vec4 vParm; uniform float uTime;
        void main(){ vec2 q = vUv - 0.5; float d = length(q) * 2.0; float k = vParm.x;   // k: 0..1 charge
          float ang = atan(q.y, q.x);
          float crack = pow(0.5 + 0.5 * sin(ang * 7.0 + vParm.z * 3.0 + sin(d * 9.0 + vParm.z) * 1.5), 10.0) * smoothstep(1.0, 0.1, d);
          float glow = smoothstep(1.0, 0.0, d); glow *= glow;
          float a = (glow * (0.10 + 0.55 * k * k) + crack * (0.15 + 0.6 * k)) * vParm.y * step(d, 1.0);
          vec3 col = mix(vec3(0.30, 0.55, 1.0), vec3(0.85, 0.93, 1.0), glow * k + crack);
          // Straight RGB; the additive blend applies this opacity once.
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.decals = new THREE.InstancedMesh(dg, this.decalMat, 64);
    this.decalParm = new THREE.InstancedBufferAttribute(new Float32Array(64 * 4), 4); dg.setAttribute('aParm', this.decalParm);
    this.decals.count = 0; this.decals.frustumCulled = false; this.decals.renderOrder = 8; this.group.add(this.decals);
    // ice shards
    const sg = new THREE.DodecahedronGeometry(0.2, 0); sg.scale(1.2, 0.7, 0.9);      // broken ice: small dark chunks, not crystals
    this.shardMat = new THREE.MeshStandardMaterial({ color: 0xbcd4da, roughness: 0.25, metalness: 0, envMapIntensity: 0.9 });
    this.shardMesh = new THREE.InstancedMesh(sg, this.shardMat, 220); this.shardMesh.count = 0; this.shardMesh.frustumCulled = false; this.shardMesh.castShadow = true; this.group.add(this.shardMesh);
    this.dummy = new THREE.Object3D();
    this.time = 0;
    this.diveDischarge = new DiveDischarge(game); this.group.add(this.diveDischarge.group);
    // fireball: one large camera-facing burst (victory blow); premultiplied so its dark red rim occludes the scene
    this.fireMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uT: { value: 0 }, uSeed: { value: 1.7 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv; uniform float uT; uniform float uSeed;
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
        float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
        void main(){
          vec2 q = (vUv - 0.5) * 2.0; float d = length(q); float ang = atan(q.y, q.x);
          float n = fbm(q * 5.5 + vec2(0.0, -uT * 2.2) + uSeed);
          float n2 = fbm(vec2(ang * 3.0, d * 4.0 - uT * 4.5) + uSeed * 3.1);        // streaks flung outward
          float r = mix(0.14, 0.92, smoothstep(0.0, 0.62, uT));
          float body = smoothstep(r, r * 0.1, d + (n - 0.5) * 0.6 + (n2 - 0.5) * 0.45);
          float fade = 1.0 - smoothstep(0.55, 1.0, uT);
          float core = pow(max(1.0 - d / max(r, 0.05), 0.0), 1.5);
          float heat = body * fade * (0.10 + 0.95 * n + 0.55 * core) * smoothstep(1.0, 0.8, d);
          vec3 col = mix(vec3(0.40, 0.03, 0.004), vec3(1.15, 0.28, 0.03), smoothstep(0.05, 0.30, heat));
          col = mix(col, vec3(1.5, 0.98, 0.20), smoothstep(0.32, 0.60, heat));
          col = mix(col, vec3(1.9, 1.7, 1.1), smoothstep(0.58, 0.95, heat) * (1.0 - smoothstep(0.45, 0.95, uT)));   // white-hot heart
          float a = smoothstep(0.02, 0.2, heat);
          gl_FragColor = vec4(col * a * 1.55, a * 0.92);
          #include <colorspace_fragment>
        }`,
    });
    this.fireball = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.fireMat); this.fireball.visible = false; this.fireball.frustumCulled = false; this.fireball.renderOrder = 28; this.group.add(this.fireball);
    this.fb = null;
    // a point light that flashes with lightning
    this.flash = new THREE.PointLight(0xbcd6ff, 0, 140, 1.6); this.group.add(this.flash);
    this.flashT = 0;
    this.coronaRnd = mulberry32(991733); this.coronas = []; this.coronaTick = 0;
    this.coronaAdd = new Particles(1600, true); this.coronaMist = new Particles(320, false);
    this.coronaRibbon = new Ribbons(5200);
    this.coronaLight = new THREE.PointLight(0xdbeaff, 0, 16, 2);
    this.group.add(this.coronaAdd.mesh, this.coronaMist.mesh, this.coronaRibbon.mesh, this.coronaLight);
    this.staffSwing = createStaffSwingGlow(game); this.group.add(this.staffSwing.group);
  }

  r() { return this.rnd(); }
  rs(a = 1) { return (this.rnd() * 2 - 1) * a; }

  // ---- bursts -------------------------------------------------------------------------------------------
  // dodge / spirit feedback: a ring of small gold streak particles flying outward, no glow sprite
  goldRing(p, n = 44) { for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + this.rs(0.2), e = this.rs(0.7), sp = 3.5 + this.r() * 4.5;
      this.add.emit(p.x + Math.cos(a) * 0.5, p.y + this.rs(0.6), p.z + Math.sin(a) * 0.5, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 1.0, Math.sin(a) * Math.cos(e) * sp, 0.30 + this.r() * 0.22, 0.075, 0.02, 1.0, 0.80, 0.30, 1.0, 5, 1.6); } }
  hitSpark(p, kind = 'gold', scale = 1) {
    const n = Math.round(26 * scale);
    for (let i = 0; i < n; i++) {
      const sp = 3 + this.r() * 9 * scale; const a = this.r() * 6.283, e = this.rs(1.1);
      const vx = Math.cos(a) * Math.cos(e) * sp, vy = Math.sin(e) * sp + 2, vz = Math.sin(a) * Math.cos(e) * sp;
      if (kind === 'fire') this.add.emit(p.x, p.y, p.z, vx, vy, vz, 0.25 + this.r() * 0.45, 0.10, 0.02, 1.0, 0.36 + this.r() * 0.25, 0.05, 1.0, 7, 1.5);
      else if (kind === 'unveil') this.add.emit(p.x, p.y, p.z, vx * 1.3, vy * 1.3, vz * 1.3, 0.3 + this.r() * 0.4, 0.14, 0.02, 1.0, 0.25, 0.2, 1.0, 5, 2);
      else this.add.emit(p.x, p.y, p.z, vx, vy, vz, 0.45 + this.r() * 0.5, 0.12, 0.03, 1.0, 0.56 + this.r() * 0.25, 0.14, 1.0, 9, 1.2);
    }
    this.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.14, 0.7 * scale, 1.2 * scale, 1.0, kind === 'fire' ? 0.4 : 0.58, kind === 'fire' ? 0.08 : 0.16, kind === 'fire' ? 0.6 : 0.9);       // small orange flash at the contact      // orange-white flare at the contact
    if (scale >= 0.9 && this.game) { this.game.hitWarm = 1; this.game.hitWarmPos = p.clone(); }
    if (kind === 'fire') for (let i = 0; i < 8; i++) this.alpha.emit(p.x + this.rs(0.5), p.y + this.rs(0.5), p.z + this.rs(0.5), this.rs(1.5), 1.5 + this.r() * 3, this.rs(1.5), 0.3 + this.r() * 0.4, 1.2 * scale, 0.6 * scale, 1.0, 0, 0, 0.9, -2, 1.5, 1);
    if (kind === 'unveil') { for (let i = 0; i < 16; i++) this.add.emit(p.x + this.rs(1), p.y + this.rs(1), p.z + this.rs(1), this.rs(6), this.rs(6), this.rs(6), 0.35, 1.6, 0.4, 1.0, 0.2, 0.18, 0.8, 0, 3); this.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.25, 5, 9, 1, 0.75, 0.7, 0.9); }
  }
  snowPuff(p, n = 20, spread = 1.5, up = 2.5, size = 0.9, lifeK = 1) {
    for (let i = 0; i < n; i++) {
      const a = this.r() * 6.283, sp = this.r() * spread * 3;
      this.alpha.emit(p.x + Math.cos(a) * this.r() * spread, 0.1 + this.r() * 0.4, p.z + Math.sin(a) * this.r() * spread, Math.cos(a) * sp, this.r() * up, Math.sin(a) * sp, (0.8 + this.r() * 1.3) * lifeK, size * (0.35 + this.r() * 0.8), size * (1.3 + this.r() * 1.6), 0.92, 0.95, 0.98, 0.12 + this.r() * 0.08, 1.2, 1.4);       // many faint overlapping puffs build a plume; no single disc reads
    }
  }
  impact(p, size = 1) {
    this.snowPuff(p, Math.round(55 * size), 3.5 * size, 7 * size, 0.9 * size, 0.38);
    for (let i = 0; i < 160 * size; i++) { const a = this.r() * 6.283, sp = 4 + this.r() * 15 * size; this.alpha.emit(p.x + this.rs(1.5), 0.3, p.z + this.rs(1.5), Math.cos(a) * sp, 3 + this.r() * 15 * size, Math.sin(a) * sp, 0.7 + this.r() * 1.1, 0.25, 1.1 * size, 0.95, 0.97, 1.0, 0.34, 11, 0.9); }
    for (let i = 0; i < 12 * size; i++) { const a = this.r() * 6.283, sp = 2 + this.r() * 6; this.alpha.emit(p.x + this.rs(2.5 * size), 0.4 + this.r() * 1.5, p.z + this.rs(2.5 * size), Math.cos(a) * sp, 1 + this.r() * 3, Math.sin(a) * sp, 1.2 + this.r() * 1.2, 1.6 * size, 3.6 * size, 0.93, 0.95, 0.99, 0.10, 0, 0.9); }
    this.spawnShards(p, Math.round(7 * size), 4.5 * size, 9 * size, 0.45 * size);
    this.ring(p, 2, 16 * size, 0.9, 0.5);
    this.game.cam.addShake(0.5 * Math.min(1.6, size));
  }
  // view: {D, drop} keeps the burst centred in front of the lens at depth D (the victory blow fills the frame wherever the camera settles)
  burstFire(p, size, dur, view = null) { this.fb = { p: p.clone(), size, dur, t: 0, view }; this.fireMat.uniforms.uSeed.value = 1 + this.r() * 9; }
  ring(p, r0, r1, life, alpha = 0.5) { /* no ground rings: the recording shows spray and shards, never a drawn ring */ }
  spawnShards(p, n, spread, speed, scale = 1, stuck = false) {
    if (stuck) return;                       // nothing is left lying on the ice: shards fly, fall and fade
    for (let i = 0; i < n && this.shards.length < 210; i++) {
      const a = this.r() * 6.283, d = this.r() * spread;
      const s = { x: p.x + Math.cos(a) * d * (stuck ? 1 : 0.3), y: stuck ? -0.2 : 0.2, z: p.z + Math.sin(a) * d * (stuck ? 1 : 0.3), vx: Math.cos(a) * speed * this.r(), vy: stuck ? 0 : 2 + this.r() * speed * 0.45, vz: Math.sin(a) * speed * this.r(), rx: this.rs(3), ry: this.r() * 6, rz: this.rs(3), wx: stuck ? 0 : this.rs(6), wz: stuck ? 0 : this.rs(6), sc: scale * (0.4 + this.r() * 1.2), life: stuck ? 2.2 + this.r() : 1.0 + this.r() * 0.8, t: 0, stuck, grow: stuck ? 0 : 1 };
      if (stuck) { s.rx = this.rs(0.9); s.rz = this.rs(0.9); }
      this.shards.push(s);
    }
  }

  // The claw's visible charging discharge belongs to this attack wind-up, not its damage callback.
  startBiteCorona(duration) {
    const boss = this.game.boss, player = this.game.player;
    const feet = boss?.state?.legs?.slice(0, 2).map(leg => leg.foot).filter(Boolean) || [];
    let point = boss?.seat || player.pos;
    for (const foot of feet) if (point === boss.seat || foot.distanceToSquared(player.pos) < point.distanceToSquared(player.pos)) point = foot;
    this.coronas.push({ p: point.clone().setY(0.08), duration, t: 0, nextPulse: 0, arcs: [], random: mulberry32(Math.floor(this.coronaRnd() * 4294967296)) });
  }
  resetBiteCoronas() {
    this.diveDischarge.reset();
    this.staffSwing?.reset();
    this.coronas.length = 0; this.coronaAdd.n = 0; this.coronaMist.n = 0;
    this.coronaRnd = mulberry32(991733); this.coronaLight.intensity = 0;
  }
  _stepBiteCoronas(dt) {
    if (this.coronaTick > this.game.tick) this.resetBiteCoronas();
    this.coronaTick = this.game.tick;
    this.coronaAdd.step(dt); this.coronaMist.step(dt);
    let intensity = 0;
    for (let n = this.coronas.length - 1; n >= 0; n--) {
      const c = this.coronas[n]; c.t += dt;
      const phase = c.t / c.duration, power = smoothstep(0.02, 0.25, phase) * (1 - smoothstep(0.30, 0.68, phase));
      for (let i = c.arcs.length - 1; i >= 0; i--) { c.arcs[i].t += dt; if (c.arcs[i].t >= c.arcs[i].life) c.arcs.splice(i, 1); }
      if (phase > 1.2) { this.coronas.splice(n, 1); continue; }
      if (power > intensity) { intensity = power; this.coronaLight.position.copy(c.p); this.coronaLight.position.y = 1.7; }
      while (c.nextPulse <= c.t) {
        c.nextPulse += 1 / 30;
        if (power < 0.015) continue;
        const random = c.random, signed = amount => (random() * 2 - 1) * amount;
        const height = 5.2 + random() * 1.6;
        for (let strand = 0; strand < 5; strand++) {
          const theta = random() * Math.PI * 2, radius = 0.25 + random() * 0.55, points = [];
          for (let i = 0; i <= 14; i++) {
            const u = i / 14, angle = theta + u * (3.5 + strand * 0.4), envelope = Math.sin(Math.PI * u);
            points.push(new THREE.Vector3(c.p.x + Math.cos(angle) * radius * envelope + signed(0.12),
              0.08 + u * height + signed(0.09), c.p.z + Math.sin(angle) * radius * envelope + signed(0.12)));
          }
          c.arcs.push({ points, width: 0.025 + random() * 0.025, life: 0.09 + random() * 0.07, t: 0, power });
        }
        for (let branch = 0; branch < 5; branch++) {
          const theta = random() * Math.PI * 2, length = 1.2 + random() * 1.7, points = [];
          for (let i = 0; i <= 9; i++) {
            const u = i / 9, bend = Math.sin(u * Math.PI) * signed(0.45);
            points.push(new THREE.Vector3(c.p.x + Math.cos(theta) * length * u - Math.sin(theta) * bend,
              0.10 + Math.sin(u * Math.PI) * (0.1 + random() * 0.35), c.p.z + Math.sin(theta) * length * u + Math.cos(theta) * bend));
          }
          c.arcs.push({ points, width: 0.02, life: 0.10 + random() * 0.06, t: 0, power });
        }
        for (let i = 0; i < 9; i++) {
          const y = random() * height, spread = 0.25 + (1 - y / height) * 0.4;
          this.coronaAdd.emit(c.p.x + signed(spread), 0.2 + y, c.p.z + signed(spread), signed(0.8), 0.8 + random() * 1.3, signed(0.8),
            0.10 + random() * 0.12, 0.5 + random() * 0.6, 1.3, 1.4, 1.65, 2.0, power * 0.18);
        }
        for (let i = 0; i < 6; i++) {
          const angle = random() * Math.PI * 2, speed = 2 + random() * 6;
          this.coronaAdd.emit(c.p.x + signed(0.5), 0.15, c.p.z + signed(0.5), Math.cos(angle) * speed, 1 + random() * 3, Math.sin(angle) * speed,
            0.15 + random() * 0.18, 0.07, 0.015, 1.5, 1.75, 2.0, power * 0.9, 8, 1.5);
        }
        this.coronaMist.emit(c.p.x + signed(0.6), 0.3, c.p.z + signed(0.6), signed(1.5), 0.6, signed(1.5),
          0.25 + random() * 0.3, 1.0, 2.4, 0.65, 0.80, 1.0, power * 0.20, 0, 1);
      }
    }
    this.coronaLight.intensity = intensity * 45;
  }
  _renderBiteCoronas(camera) {
    this.coronaAdd.mesh.material.uniforms.uScale.value = this.add.mesh.material.uniforms.uScale.value;
    this.coronaMist.mesh.material.uniforms.uScale.value = this.alpha.mesh.material.uniforms.uScale.value;
    this.coronaAdd.commit(); this.coronaMist.commit();
    const ribbon = this.coronaRibbon; ribbon.begin();
    for (const c of this.coronas) for (const arc of c.arcs) {
      const fade = arc.power * Math.pow(Math.max(0, 1 - arc.t / arc.life), 0.6);
      ribbon.strip(arc.points, camera.position, () => arc.width * 5, 0.38, 0.68, 1.5, () => fade * 0.24);
      ribbon.strip(arc.points, camera.position, () => arc.width, 1.5, 1.75, 2.2, () => fade * 0.90);
    }
    ribbon.commit();
  }

  // ---- lightning -----------------------------------------------------------------------------------------
  telegraph(x, z, r, delay, dmg = 95, opts = {}) { this.telegraphs.push({ x, z, r, delay, t: 0, dmg, seed: this.r() * 10, fired: false, opts }); if (opts.attack === 'lightningBite') this.startBiteCorona(delay); }
  bolt(from, to, life = 0.32, width = 0.5, branches = 5, jag = 1) {
    const mk = (a, b, disp, depth) => {
      const pts = [a.clone()]; const n = Math.max(4, Math.round(a.distanceTo(b) / (jag > 1 ? 0.9 : 2.2)));
      for (let i = 1; i < n; i++) { const t = i / n; const p = a.clone().lerp(b, t); const j = disp * Math.sin(t * Math.PI) + disp * 0.3; p.x += this.rs(j); p.y += this.rs(j * 0.4); p.z += this.rs(j); pts.push(p); }
      pts.push(b.clone()); return pts;
    };
    const main = mk(from, to, Math.min(5, from.distanceTo(to) * 0.07) * jag, 0);
    const b = { strips: [{ pts: main, w: width }], life, t: 0 };
    for (let k = 0; k < branches; k++) {
      const i = 1 + Math.floor(this.r() * (main.length - 2)); const s = main[i];
      const len = 4 + this.r() * 12; const e = s.clone().add(new THREE.Vector3(this.rs(1), -0.3 - this.r() * 0.9, this.rs(1)).normalize().multiplyScalar(len));
      if (e.y < 0.1) e.y = 0.1;
      b.strips.push({ pts: mk(s, e, len * 0.12, 1), w: width * 0.4 });
    }
    this.bolts.push(b);
  }
  strike(x, z, r) {
    const top = new THREE.Vector3(x + this.rs(14), 150, z + this.rs(14)), g = new THREE.Vector3(x, 0.05, z);
    this.bolt(top, g, 0.5, 0.34, 8);
    this.bolt(top.clone().add(new THREE.Vector3(this.rs(4), 0, this.rs(4))), g, 0.32, 0.16, 4);
    // ground arcs crawling out from the contact point
    for (let k = 0; k < 6; k++) { const a = this.r() * 6.283, l = r * (0.8 + this.r() * 1.6); this.bolt(g.clone().setY(0.25), new THREE.Vector3(x + Math.cos(a) * l, 0.15, z + Math.sin(a) * l), 0.3, 0.07, 2); }
    for (let i = 0; i < 46; i++) { const a = this.r() * 6.283, sp = 4 + this.r() * 12; this.add.emit(x, 0.3, z, Math.cos(a) * sp, 2 + this.r() * 9, Math.sin(a) * sp, 0.25 + this.r() * 0.4, 0.12, 0.02, 0.7, 0.85, 1.0, 1.0, 12, 1.5); }
    this.add.emit(x, 1.2, z, 0, 0, 0, 0.16, 4, 7, 0.75, 0.86, 1.0, 0.55);       // local contact glow, never a screen-filling flash
    this.snowPuff(g, 26, r * 0.7, 5, 1.3);
    this.ring(g, 0.5, r * 2.6, 0.5, 0.6);
    this.flash.position.set(x, 6, z); this.flashT = 1;
    const dc = Math.hypot(x - this.game.player.pos.x, z - this.game.player.pos.z);
    if (dc < 30) { this.game.cam.addShake(0.3 * (1 - dc / 30)); this.game.flashScreen(0.06 * (1 - dc / 30)); }
  }

  // distant strike with no gameplay effect: the storm keeps flickering around the arena
  // Lightning breath: a restless bundle of thin bolts from the jaws to the ice, violet-white at the mouth
  breathJet(mouth, hit, lite) {
    const g = hit.clone().setY(0.15);
    this.bolt(mouth, g, 0.06, 0.2, 0, 1.6);
    this.bolt(mouth.clone().add(new THREE.Vector3(this.rs(0.3), this.rs(0.3), this.rs(0.3))), g.clone().add(new THREE.Vector3(this.rs(1.4), 0, this.rs(1.4))), 0.05 + this.r() * 0.04, 0.07 + this.r() * 0.06, this.r() < 0.3 ? 1 : 0, 2.2);
    if (this.r() < 0.5) this.add.emit(mouth.x, mouth.y, mouth.z, 0, 0, 0, 0.07, 0.8, 1.2, 0.6, 0.45, 1.0, 0.4);
    if (this.r() < 0.5) this.add.emit(g.x, 0.4, g.z, 0, 0, 0, 0.08, 1.0, 1.7, 0.4, 0.6, 1.0, 0.4);
    const n = lite ? 4 : 9;
    for (let i = 0; i < n; i++) { const a = this.r() * 6.283, sp = 5 + this.r() * 13; this.add.emit(g.x, 0.25, g.z, Math.cos(a) * sp, 1.5 + this.r() * 8, Math.sin(a) * sp, 0.2 + this.r() * 0.35, 0.13, 0.03, 0.6, 0.8, 1.0, 1.0, 14, 1.2); }
    if (this.r() < 0.7) this.alpha.emit(g.x + this.rs(1.0), 0.4 + this.r(), g.z + this.rs(1.0), this.rs(4), 1 + this.r() * 3, this.rs(4), 0.6 + this.r() * 0.5, 1.0, 3.0, 0.7, 0.84, 1.0, 0.26, 0, 0.8);
    this.flash.position.set(g.x, 2.5, g.z); this.flashT = Math.max(this.flashT, 0.07);
  }
  // The burst: spray and arcs race along the ice, mostly onward in the jet's direction
  breathBurst(p, r, lite, dir) {
    const g = new THREE.Vector3(p.x, 0.2, p.z); const dx = dir ? dir.x : 0, dz = dir ? dir.z : 0;
    this.ring(g, 1.5, r * 2.2, 0.45, 0.6);
    this.add.emit(g.x, 1.0, g.z, 0, 0, 0, 0.16, r * 0.7, r * 1.7, 0.35, 0.55, 1.0, 0.5);
    const n = lite ? 22 : 54;
    for (let i = 0; i < n; i++) {
      const a = this.r() * 6.283, sp = 6 + this.r() * 16, rr = this.r() * r * 0.5, on = 10 + this.r() * 18;
      const vx = Math.cos(a) * sp + dx * on, vz = Math.sin(a) * sp + dz * on;
      this.alpha.emit(g.x + Math.cos(a) * rr, 0.3 + this.r() * 1.2, g.z + Math.sin(a) * rr, vx, 0.5 + this.r() * 4, vz, 0.5 + this.r() * 0.6, 0.9, 3.4, 0.66, 0.82, 1.0, 0.36, 2, 1.5);
      this.add.emit(g.x, 0.4, g.z, vx * 1.3, 1 + this.r() * 9, vz * 1.3, 0.25 + this.r() * 0.4, 0.16, 0.03, 0.6, 0.8, 1.0, 1.0, 12, 1.4);
    }
    for (let k = 0; k < (lite ? 3 : 6); k++) { const a = this.r() * 6.283, l = r * (0.5 + this.r() * 1.0); const e = new THREE.Vector3(p.x + Math.cos(a) * l + dx * l, 0.15 + this.r() * 2.2, p.z + Math.sin(a) * l + dz * l); this.bolt(g.clone().setY(0.4 + this.r() * 2.5), e, 0.16 + this.r() * 0.2, 0.05 + this.r() * 0.05, 0, 3.4); }
    this.spawnShards(g, lite ? 6 : 14, r * 0.7, 6, 0.9, false);
    this.flash.position.set(p.x, 5, p.z); this.flashT = 0.5;
  }
  farBolt(cx, cz) { const a = this.r() * 6.283, d = 45 + this.r() * 110; const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; const top = new THREE.Vector3(x + this.rs(20), 160, z + this.rs(20)); this.bolt(top, new THREE.Vector3(x, 0.05, z), 0.42, 0.7, 6); this.add.emit(x, 2, z, 0, 0, 0, 0.2, 14, 22, 0.75, 0.86, 1.0, 0.8); }

  // ---- staff trail ----------------------------------------------------------------------------------------
  staffTrail(model, width, kind) {
    if (!model.staffTip || !model.staffTail || ![...model.staffTip, ...model.staffTail].every(Number.isFinite)) return;
    this.staffSwing.sample(model, kind);
    let tr = this.trails.get(model);
    if (!tr) { tr = { pts: [], kind, nextSpark: this.time }; this.trails.set(model, tr); }
    if (tr.kind !== kind) tr.pts.length = 0; // do not recolour an older ordinary swing when focus changes
    tr.kind = kind; tr.w = Number.isFinite(width) ? clamp(width, 0.25, 3) : 1;
    tr.keep = kind === 'white' ? 0.10 : 0.13;
    const previous = tr.pts[0];
    tr.pts.unshift({ a: model.staffTip.clone(), b: model.staffTail.clone(), t: 0, w: tr.w });
    if (tr.pts.length > 14) tr.pts.length = 14;
    // Source attacks have compact hot gold tip flashes. Emit only for a moving, focused weapon;
    // this is a cosmetic fixed-step throttle, unrelated to encounter timestamps or collision/hit logic.
    if (kind === 'focus' && previous && model.staffTip.distanceToSquared(previous.a) > 0.0001 && this.time >= tr.nextSpark) {
      tr.nextSpark = this.time + 1 / 30;
      const p = model.staffTip, random = this.staffRnd;
      this.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.07, 0.09 * tr.w, 0.015, 2.7, 1.55, 0.48, 0.72);
      for (let i = 0; i < 2; i++) {
        const a = random() * Math.PI * 2, vy = random() * 1.2 - 0.2, speed = 0.5 + random() * 0.8;
        this.add.emit(p.x, p.y, p.z, Math.cos(a) * speed, vy, Math.sin(a) * speed,
          0.07 + random() * 0.07, 0.035, 0.008, 2.1, 1.25, 0.35, 0.75, 2, 2);
      }
    }
    if (kind === 'fire') { // the whole blade end burns: tongues along the last third of the glaive
      const p = model.staffTip, q = model.staffTail || p; for (let i = 0; i < 4; i++) { const t = this.r() * 0.35; this.alpha.emit(p.x + (q.x - p.x) * t + this.rs(0.15), p.y + (q.y - p.y) * t + this.rs(0.15), p.z + (q.z - p.z) * t + this.rs(0.15), this.rs(1.0), 1.0 + this.r() * 2, this.rs(1.0), 0.2 + this.r() * 0.28, 0.75 + this.r() * 0.5, 0.4, 0.85 + this.r() * 0.3, 0, 0, 0.9, -1.5, 1, 1); } }
  }
  chargeGlow(pl, t) { if (this.r() < 0.5) { const a = this.r() * 6.283; this.add.emit(pl.pos.x + Math.cos(a) * 1.2, 0.4 + this.r() * 1.6, pl.pos.z + Math.sin(a) * 1.2, -Math.cos(a) * 2.5, 0.5, -Math.sin(a) * 2.5, 0.4, 0.12, 0.03, 1.0, 0.85, 0.45, 0.9, 0, 0); } }
  thrust(pl) { const f = pl.forward; for (let i = 0; i < 18; i++) { const d = 1 + this.r() * 4.5; this.add.emit(pl.pos.x + f.x * d, 1.2 + this.rs(0.15), pl.pos.z + f.z * d, f.x * 6, this.rs(1), f.z * 6, 0.18 + this.r() * 0.2, 0.3, 0.05, 1.0, 0.9, 0.7, 0.8); } }

  // ---- spells ---------------------------------------------------------------------------------------------
  cloudStep(pl) { for (let i = 0; i < 40; i++) { const a = this.r() * 6.283; this.alpha.emit(pl.pos.x + Math.cos(a) * 0.4, 0.3 + this.r() * 1.5, pl.pos.z + Math.sin(a) * 0.4, Math.cos(a) * 2.2, this.r() * 1.2, Math.sin(a) * 2.2, 0.7 + this.r() * 0.7, 0.5, 1.6, 0.95, 0.97, 1.0, 0.5, 0, 2); } }
  cloudEnd(pl) { this.cloudStep(pl); }
  unveil(pl) { for (let i = 0; i < 30; i++) { const a = this.r() * 6.283; this.add.emit(pl.pos.x, 1 + this.rs(0.6), pl.pos.z, Math.cos(a) * 7, this.rs(3), Math.sin(a) * 7, 0.3, 0.5, 0.1, 1.0, 0.2, 0.15, 0.9, 0, 3); } }
  afterimage(pl) { for (let i = 0; i < 16; i++) this.add.emit(pl.pos.x + this.rs(0.3), 0.3 + this.r() * 1.5, pl.pos.z + this.rs(0.3), 0, 0.3, 0, 0.45, 0.35, 0.1, 0.6, 0.8, 1.0, 0.6); }
  spiritMorph(pl, enter) { for (let i = 0; i < 70; i++) { const a = this.r() * 6.283, h = this.r() * 2.4; this.add.emit(pl.pos.x + Math.cos(a) * 0.5, h, pl.pos.z + Math.sin(a) * 0.5, Math.cos(a) * (enter ? 1.5 : 3), 1 + this.r() * 3, Math.sin(a) * (enter ? 1.5 : 3), 0.5 + this.r() * 0.8, 0.09, 0.02, 1.0, 0.82, 0.4, 1.0, -0.5, 1.2); } this.add.emit(pl.pos.x, 1.2, pl.pos.z, 0, 0, 0, 0.3, 2.5, 4.5, 1.0, 0.85, 0.5, 0.7); }
  // Gameplay still calls this on the same real attack; its visual follows the
  // rendered blade below, rather than drawing the entire abstract dash ray.
  spiritSlash(pl, a, b) {}
  spiritBladeTrail(model, active, dt) {
    if (!(dt > 0) || !active || !model?.staff) return;
    const blade = model.staff.children.find(o => o.isMesh && o.geometry.type === 'BoxGeometry');
    if (!blade) return;
    if (!blade.geometry.boundingBox) blade.geometry.computeBoundingBox();
    const box = blade.geometry.boundingBox;
    const tip = new THREE.Vector3(0, box.max.y, 0).applyMatrix4(blade.matrixWorld);
    const base = new THREE.Vector3(0, box.min.y, 0).applyMatrix4(blade.matrixWorld);
    if (![...tip, ...base].every(Number.isFinite)) return;
    let tr = this.trails.get(model);
    if (!tr || tr.kind !== 'spirit' || (tr.gameTime ?? Infinity) > this.game.time) {
      tr = { kind: 'spirit', pts: [], keep: 0.13 }; this.trails.set(model, tr);
    }
    const previous = tr.pts[0];
    if (previous && previous.a.distanceToSquared(tip) > 16) tr.pts.length = 0; // teleport/reset, never a road
    tr.gameTime = this.game.time;
    tr.pts.unshift({ a: tip, b: base, t: 0, w: 1 });
    if (tr.pts.length > 12) tr.pts.length = 12;
  }
  transformPuff(pl) { for (let i = 0; i < 60; i++) { const a = this.r() * 6.283; this.alpha.emit(pl.pos.x + Math.cos(a) * 0.5, 0.2 + this.r() * 1.8, pl.pos.z + Math.sin(a) * 0.5, Math.cos(a) * 3, this.r() * 2.5, Math.sin(a) * 3, 0.7 + this.r() * 0.8, 0.8, 2.6, 0.92, 0.92, 0.94, 0.6, 0, 2); } for (let i = 0; i < 30; i++) this.add.emit(pl.pos.x + this.rs(0.6), 0.3 + this.r() * 1.6, pl.pos.z + this.rs(0.6), this.rs(3), 1 + this.r() * 4, this.rs(3), 0.4 + this.r() * 0.5, 0.5, 0.1, 1.0, 0.5, 0.1, 0.9, -1, 1); }
  playerHit(pl, knock) { for (let i = 0; i < 18; i++) this.add.emit(pl.pos.x + this.rs(0.3), 1 + this.rs(0.5), pl.pos.z + this.rs(0.3), this.rs(5), this.rs(5) + 1, this.rs(5), 0.3, 0.3, 0.05, 1.0, 0.15, 0.12, 0.9, 4, 2); }
  immobilize(p) { for (let i = 0; i < 80; i++) { const a = this.r() * 6.283, rr = 1 + this.r() * 3; this.add.emit(p.x + Math.cos(a) * rr, p.y + this.rs(2.5), p.z + Math.sin(a) * rr, 0, 0.3, 0, 0.8 + this.r() * 1.5, 0.12, 0.03, 1.0, 0.84, 0.4, 1.0, 0, 0); } this.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.5, 6, 10, 1.0, 0.85, 0.45, 0.5); }
  ember(p, n = 1) { for (let i = 0; i < n; i++) this.add.emit(p.x + this.rs(1.5), p.y + this.r() * 0.6, p.z + this.rs(1.5), this.rs(1.5), 1 + this.r() * 3.5, this.rs(1.5), 0.8 + this.r() * 1.6, 0.07, 0.02, 1.0, 0.4 + this.r() * 0.3, 0.06, 1.0, -0.6, 0.6); }
  flame(p, n = 2, size = 1) {
    for (let i = 0; i < n; i++) {
      // licking tongues (shaped and coloured in the sprite shader), dark smoke above, sparks
      this.alpha.emit(p.x + this.rs(0.4 * size), p.y + 0.3 * size + this.r() * 0.3, p.z + this.rs(0.4 * size), this.rs(0.7), 1.4 + this.r() * 2.4 * size, this.rs(0.7), 0.28 + this.r() * 0.36, (0.9 + this.r() * 0.7) * size, 0.6 * size, 0.8 + this.r() * 0.35, 0, 0, 0.92, -1, 0.8, 1);
      if (this.r() < 0.22) this.alpha.emit(p.x + this.rs(0.5 * size), p.y + 0.5 + this.r() * 0.5, p.z + this.rs(0.5 * size), this.rs(0.6), 1.6 + this.r() * 2, this.rs(0.6), 0.6 + this.r() * 0.6, 0.6 * size, 1.7 * size, 0.16, 0.07, 0.05, 0.4, -0.6, 0.6);
      if (this.r() < 0.5) this.add.emit(p.x + this.rs(0.4 * size), p.y + this.r() * 0.5, p.z + this.rs(0.4 * size), this.rs(2.5), 2 + this.r() * 4, this.rs(2.5), 0.4 + this.r() * 0.6, 0.06, 0.02, 1.0, 0.45, 0.08, 1.0, 3, 1.0);
    }
  }
  fireSheet(p, n, spread, size) {
    for (let i = 0; i < n; i++) { // a rolling wall of fire: tall tongues in front of dark red smoke
      const x = p.x + this.rs(spread), y = p.y + this.rs(spread * 0.5), z = p.z + this.rs(spread);
      if (i % 3 === 0) this.alpha.emit(x, y + 0.4, z, this.rs(1.2), 1.5 + this.r() * 2.5, this.rs(1.2), 0.6 + this.r() * 0.6, size * 0.8, size * 2.0, 0.22, 0.06, 0.03, 0.5, -0.4, 0.5);
      this.alpha.emit(x, y, z, this.rs(1.5), 2 + this.r() * 3.5, this.rs(1.5), 0.35 + this.r() * 0.45, size * (0.9 + this.r() * 0.8), size * 0.7, 0.8 + this.r() * 0.4, 0, 0, 0.95, -0.5, 0.5, 1);
    }
  }
  mist(p, n, spread, size, alpha = 0.3, life = 1.6) { for (let i = 0; i < n; i++) this.alpha.emit(p.x + this.rs(spread), 0.2 + this.r() * 1.4, p.z + this.rs(spread), this.rs(1.5) - 1.2, this.r() * 0.8, this.rs(1.5), life * (0.6 + this.r() * 0.8), size, size * 2.4, 0.93, 0.96, 1.0, alpha, 0, 0.6); }

  // ---- per step / per frame --------------------------------------------------------------------------------
  step(dt) {
    const g = this.game; this.time += dt;
    this.add.step(dt); this.alpha.step(dt);
    this._stepBiteCoronas(dt);
    this.diveDischarge.step(dt);
    this.staffSwing.step(dt);
    // telegraphs -> strikes
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const t = this.telegraphs[i]; t.t += dt;
      if (!t.fired && t.t >= t.delay) { t.fired = true; this.strike(t.x, t.z, t.r); g.lightningStrike(t); }
      if (t.t > t.delay + 0.5) this.telegraphs.splice(i, 1);
      else if (!t.fired && this.r() < 0.4) this.add.emit(t.x + this.rs(t.r), 0.1, t.z + this.rs(t.r), 0, 1.5 + this.r() * 3, 0, 0.35, 0.10, 0.02, 0.6, 0.8, 1.0, 0.9);
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) { const b = this.bolts[i]; b.t += dt; if (b.t >= b.life) this.bolts.splice(i, 1); }
    for (let i = this.beams.length - 1; i >= 0; i--) { const b = this.beams[i]; b.t += dt; if (b.t >= b.life) this.beams.splice(i, 1); }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt; const k = r.t / r.life; if (k >= 1) { this.rings.splice(i, 1); continue; }
      const rad = lerp(r.r0, r.r1, 1 - (1 - k) * (1 - k)); const n = Math.ceil(rad * 1.4);
      for (let j = 0; j < n; j++) if (this.r() < 0.5) { const a = this.r() * 6.283; this.alpha.emit(r.x + Math.cos(a) * rad, 0.15 + this.r() * 0.5, r.z + Math.sin(a) * rad, Math.cos(a) * 3, 0.6 + this.r(), Math.sin(a) * 3, 0.5 + this.r() * 0.5, 0.7, 2.0, 0.93, 0.96, 1.0, r.alpha * (1 - k), 0, 1.5); }
    }
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i]; s.t += dt; if (s.t >= s.life || (!s.stuck && s.t > 0.25 && s.y <= 0.04)) { this.shards.splice(i, 1); continue; }      // shards fly and vanish on landing: none rest on the ice
      if (s.stuck) { s.grow = Math.min(1, s.grow + dt * 9); }
      else { s.vy -= 20 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.rx += s.wx * dt; s.rz += s.wz * dt; if (s.y < 0.05) { s.y = 0.05; s.vy *= -0.25; s.vx *= 0.5; s.vz *= 0.5; s.wx *= 0.4; s.wz *= 0.4; } }
    }
    for (const [m, tr] of this.trails) { for (const p of tr.pts) p.t += dt; while (tr.pts.length && tr.pts[tr.pts.length - 1].t > tr.keep) tr.pts.pop(); if (!tr.pts.length) this.trails.delete(m); }
    if (this.fb) { this.fb.t += dt / (this.game.slowNow || 1); if (this.fb.t >= this.fb.dur) this.fb = null; }      // the burst runs in real time
    this.flashT = Math.max(0, this.flashT - dt * 6);
  }

  render(camera) {
    this.add.commit(); this.alpha.commit();
    this._renderBiteCoronas(camera);
    this.diveDischarge.render(camera);
    this.staffSwing.render();
    if (this.fb) { const k = this.fb.t / this.fb.dur, m = this.fireball; m.visible = true; m.position.copy(this.fb.p);
      if (this.fb.view) { camera.getWorldDirection(_v); m.position.copy(camera.position).addScaledVector(_v, this.fb.view.D); m.position.y -= this.fb.view.drop; } m.quaternion.copy(camera.quaternion); m.scale.setScalar(this.fb.size); this.fireMat.uniforms.uT.value = k; }
    else this.fireball.visible = false;
    const cam = camera.position, rib = this.rib; rib.begin();
    for (const b of this.bolts) {
      const k = b.t / b.life; const fl = (Math.sin(b.t * 90) > -0.3 ? 1 : 0.35) * (1 - k * k);
      for (const s of b.strips) {
        // Preserve thin world-space filaments as charge rises. The old widths
        // made nearby strikes opaque sheets across the actor instead of arcs.
        // Emission, centreline, lifetime and the seeded FX stream are unchanged.
        rib.strip(s.pts, cam, () => Math.min(0.06, s.w * 2.6), 0.26, 0.52, 1.2, () => 0.24 * fl);
        rib.strip(s.pts, cam, () => Math.min(0.012, s.w * 0.55), 0.92, 1.15, 1.55, () => fl);
      }
    }
    for (const b of this.beams) { const k = b.t / b.life; rib.strip(b.pts, cam, (i) => b.w * (1 - k) * Math.sin((i / (b.pts.length - 1)) * Math.PI + 0.2), b.col[0], b.col[1], b.col[2], () => 1 - k); }
    for (const [m, tr] of this.trails) {
      if (tr.pts.length < 2) continue;
      if (tr.kind === 'spirit') {
        // A narrow curve through measured, fixed-step metal-tip poses. The
        // centreline is world-space; clipping prevents a near-camera sheet.
        const forward = camera.getWorldDirection(new THREE.Vector3());
        const near = Math.max(0.08, camera.near * 2);
        const points = tr.pts.map(p => p.a);
        const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
        const sampled = curve.getPoints(Math.max(6, (points.length - 1) * 3));
        for (let i = 1; i < sampled.length; i++) {
          const a = sampled[i - 1].clone(), b = sampled[i].clone();
          let da = a.clone().sub(cam).dot(forward), db = b.clone().sub(cam).dot(forward);
          if (da < near && db < near) continue;
          if (da < near) a.lerp(b, (near - da) / (db - da));
          else if (db < near) b.lerp(a, (near - db) / (da - db));
          const age = (i - 0.5) / (sampled.length - 1);
          const t = tr.pts[Math.min(tr.pts.length - 1, Math.round(age * (tr.pts.length - 1)))].t;
          const fade = Math.pow(Math.max(0, 1 - t / tr.keep), 2);
          const taper = Math.sin(Math.PI * (0.06 + 0.88 * age));
          rib.strip([a, b], cam, () => 0.024 * taper, 1.15, 1.06, 0.87, () => 0.18 * fade);
          rib.strip([a, b], cam, () => 0.006 * taper, 1.55, 1.40, 1.10, () => 0.56 * fade);
        }
        continue;
      }
      const hot = tr.kind === 'focus' || tr.kind === 'fire';
      const col = tr.kind === 'fire' ? [1.5, 0.36, 0.04] : tr.kind === 'focus' ? [1.25, 0.58, 0.16] : [0.75, 0.82, 0.95];
      const core = tr.kind === 'fire' ? [2.8, 1.20, 0.18] : tr.kind === 'focus' ? [2.5, 1.65, 0.65] : [1.0, 0.97, 0.90];
      const points = tr.pts.map((p) => p.a);
      const fade = (i) => Math.pow(1 - clamp(tr.pts[i].t / tr.keep, 0, 1), 2);
      // A narrow camera-facing tip path, not a sheet spanning nearly half the shaft.
      // Requested width scales the light band; measured endpoints also bound it to the actual weapon.
      const halfWidth = (i) => Math.min(0.035 * tr.pts[i].w, tr.pts[i].a.distanceTo(tr.pts[i].b) * 0.05) * (0.35 + 0.65 * fade(i));
      rib.strip(points, cam, halfWidth, col[0], col[1], col[2], (i) => (hot ? 0.25 : 0.10) * fade(i));
      rib.strip(points, cam, (i) => halfWidth(i) * 0.24, core[0], core[1], core[2], (i) => (hot ? 0.82 : 0.30) * fade(i));
    }
    rib.commit();
    // decals
    let n = 0;
    for (const t of this.telegraphs) {
      if (n >= 64) break;
      const k = clamp(t.t / t.delay, 0, 1); const fade = t.fired ? Math.max(0, 1 - (t.t - t.delay) / 0.35) : smoothstep(0, 0.25, t.t);
      this.dummy.position.set(t.x, 0.04, t.z); this.dummy.rotation.set(0, 0, 0); this.dummy.scale.set(t.r * 2, 1, t.r * 2); this.dummy.updateMatrix();
      this.decals.setMatrixAt(n, this.dummy.matrix); this.decalParm.setXYZW(n, k, fade * (t.fired ? 1.6 : 0.9), t.seed, 0); n++;
    }
    this.decals.count = n; this.decals.instanceMatrix.needsUpdate = true; this.decalParm.needsUpdate = true; this.decalMat.uniforms.uTime.value = this.time;
    // shards
    let m = 0;
    for (const s of this.shards) {
      const fade = clamp((s.life - s.t) / 0.5, 0, 1);
      this.dummy.position.set(s.x, s.y - (1 - fade) * 1.2 * (s.stuck ? 1 : 0), s.z); this.dummy.rotation.set(s.rx, s.ry, s.rz); const sc = s.sc * (s.stuck ? s.grow : fade * 0.6 + 0.4);
      this.dummy.scale.set(sc * (s.stuck ? 0.9 : 0.8), sc * (s.stuck ? 0.6 : 0.9), sc * (s.stuck ? 0.8 : 0.8)); this.dummy.updateMatrix(); this.shardMesh.setMatrixAt(m++, this.dummy.matrix);
    }
    this.shardMesh.count = m; this.shardMesh.instanceMatrix.needsUpdate = true;
    this.flash.intensity = this.flashT * 170;
  }
}
