import { createBiteWindupLeader } from './bite-windup-leader.js';
import {prepareUpperGold} from './upper-gold.js';
import { spiritVisualPose } from './spirit-action.js';
// Game orchestration: loading, fixed-step simulation, boss events, spells, clones, victory/defeat, rendering.
import * as THREE from 'three';
import { GLTFLoader } from '../lib/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../lib/jsm/libs/meshopt_decoder.module.js';
import * as W from './world.js';
import { createRenderer, createPost } from './render.js';
import { Input } from './input.js';
import { HeroModel, prepareClips, makeSpectralMaterial } from './hero.js';
import { Player, P as PCONST } from './player.js';
import { Dragon, DR, radiusAt, prepareDragonMaterials } from './dragon.js';
import { Boss, azDir } from './boss.js';
import { IMMOBILIZE_SECONDS } from './script.js';
import { CameraRig } from './camera.js';
import { FX } from './fx.js';
import { HUD } from './hud.js';
import { Ending } from './ending.js';
import { prepareDragonMane } from './mane-presentation.js';
import { clamp, lerp, damp, smoothstep, mulberry32, hash2 } from './rng.js';
import { installSceneProbe, tagObject } from '../lib/render-kit/spatial.js';
import { loadBackdrop } from './backdrop.js';

const STEP = 1 / 60;
const FOG0 = 0.0013;        // base haze: the far lake whites out toward the shore, the massif bases stand in it
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class Game {
  constructor() {
    this.time = 0; this.tick = 0; this.t0 = null; this.ticksDone = 0;
    this.logs = []; this.state = 'loading';
    this.stopT = 0; this.flashA = 0; this.restartT = -1;
    this.clones = []; this.breath = null; this.iceLines = [];
    this.rng = mulberry32(1234567);
    const q = new URLSearchParams(location.search);
    this.checkpoint = q.get('checkpoint') || '';
    this.query = q;
  }

  log(type, data) { this.logs.push(Object.assign({ t: Math.round(this.time * 1000) / 1000, type }, data || {})); if (this.logs.length > 4000) this.logs.shift(); }
  bossRadius(u) { return radiusAt(u); }

  async load(progress) {
    const w = window.innerWidth, h = window.innerHeight;
    W.installHeightFog();
    const { renderer, canvas, tier } = createRenderer(w, h);
    this.renderer = renderer; this.canvas = canvas; this.tier = tier;
    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xd0dbf2, FOG0);
    this.camera = new THREE.PerspectiveCamera(39.4, w / h, 0.2, 9000);
    this.sky = W.buildSky(); scene.add(this.sky);
    this.ice = W.buildIce(); scene.add(this.ice);
    this.terrain = W.buildTerrain(); scene.add(this.terrain);
    this.hazeBand = W.buildHazeBand(); scene.add(this.hazeBand);
    this.backdropP = loadBackdrop(new URL('../assets/backdrop/', import.meta.url).href).catch((e) => { console.warn('backdrop unavailable', e); return null; });
    scene.add(W.buildIslets());
    this.snow = W.buildSnow(tier.software ? 1200 : 2600); scene.add(this.snow);
    const { sun, hemi } = W.buildLights(scene); this.sun = sun; this.hemi = hemi;
    sun.shadow.mapSize.set(2048, 2048);
    scene.environment = W.buildEnvironment(renderer, this.sky); scene.environmentIntensity = 1.0;
    this.post = createPost(renderer, scene, this.camera, w, h, tier);
    W.bindPhotographedIcePost(this.ice,this.post.grade.uniforms);

    // ---- assets ----
    const materialP = prepareDragonMaterials();
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const base = new URL('../assets/', import.meta.url).href;
    const pick = async (stem) => {       // full-quality hardware copy, lighter copy only under the software renderer
      if (tier.software) { try { return await loader.loadAsync(base + stem + '.sw.glb'); } catch (e) { /* fall through */ } }
      return loader.loadAsync(base + stem + '.web.glb');
    };
    let done = 0; const total = 14; const tickP = () => { done++; if (progress) progress(done / total); };
    const heroAsset = 'hero3';
    const heroP = pick(`tripo/${heroAsset}/rig`).then((g) => { tickP(); return g; });
    const spiritP = pick('tripo/spirit/rig').then((g) => { tickP(); return g; }).catch(() => null);
    const clawP = pick('tripo/dragon_claw/model').then((g) => { tickP(); return g; }).catch(() => null);
    const headP = pick('tripo/dragon_head3/model').then((g) => { g.scene.userData.refHead = 'head3'; tickP(); return g; }).catch(() => pick('tripo/dragon_head/model').then((g) => { tickP(); return g; }));
    const wolfP = pick('tripo/wolf/rig').then((g) => { tickP(); return g; }).catch(() => { tickP(); return null; });
    const names = ['idle', 'walk', 'run', 'slash', 'dive', 'jump', 'fall', 'hurt'];
    const animP = Promise.all(names.map((n) => loader.loadAsync(base + `tripo/${heroAsset}/anim-${n}.glb`).then((g) => { tickP(); return [n, g.animations[0]]; })));
    const wolfAnimP = Promise.all(['idle', 'walk', 'run', 'dive', 'jump', 'fall'].map((n) => loader.loadAsync(base + `tripo/wolf/anim-${n}.glb`).then((g) => [n, g.animations[0]]).catch(() => null)));
    const glyphP = new Promise((res) => { const img = new Image(); img.onload = () => res(img); img.onerror = () => res(null); img.src = base + 'ui/glyphs.png'; }).then((g) => { tickP(); return g; });
    const spiritAnimP = Promise.all(['idle', 'slash'].map((n) => loader.loadAsync(base + `tripo/spirit/anim-${n}.glb`).then((g) => [n, g.animations[0]]).catch(() => null)));
    const [heroG, headG, wolfG, anims, glyphs, wolfAnims, spiritG, clawG, spiritAnims] = await Promise.all([heroP, headP, wolfP, animP, glyphP, wolfAnimP, spiritP, clawP, spiritAnimP, materialP]);
    await this.ice.material.userData.materialReady;
    this.measuredLandscape=await W.loadMeasuredLandscape("/assets/refinement/v21/distant-static-inferred-v3");scene.add(this.measuredLandscape);W.configureMeasuredHaze(this.hazeBand,this.measuredLandscape);this.backdrop = await this.backdropP; if (this.backdrop) { this.backdrop.material.uniforms.uGain.value.set(0.74, 0.79, 0.92); scene.add(this.backdrop); }
    this.assetInfo = { tier: tier.tier, renderer: tier.renderer, hero: heroG.parser.options.path || '', heroModel: heroAsset, dragonHead: headG.scene.userData.refHead === 'head3' ? 'dragon_head3' : 'dragon_head', wolf: !!wolfG, spirit: !!spiritG, claw: !!clawG, backdrop: this.backdrop ? this.backdrop.geometry.instanceCount : 0 };
    const raw = {}; for (const [n, c] of anims) raw[n] = c;
    this.clips = prepareClips(raw, heroG.scene);
    await prepareDragonMane();

    // ---- actors ----
    this.input = new Input();
    this.cam = new CameraRig(this.camera);
    this.fx = new FX(this); scene.add(this.fx.group);
    this.hud = new HUD(this); this.hud.setGlyphs(glyphs);
    this.player = new Player(this);
    this.heroSrc = heroG.scene;
    this._tuneHeroMaterials(heroG.scene, false);
    this.upperGold = await prepareUpperGold(heroG.scene);
    const heroNativeHeight = new THREE.Box3().setFromObject(heroG.scene).getSize(new THREE.Vector3()).y;
    if (!(heroNativeHeight > 0)) throw new Error('Hero rig has no measurable standing height');
    this.heroScale = 1.728 / heroNativeHeight;
    const hero = new HeroModel(heroG.scene, this.clips, { scale: this.heroScale, faceRot: Math.PI / 2, gourd: true });
    scene.add(hero.root);
    let wolf = null;
    if (wolfG && wolfAnims.every((a) => a)) { const wr = {}; for (const [n, c] of wolfAnims) wr[n] = c; this.wolfClips = prepareClips(wr); this._tuneHeroMaterials(wolfG.scene, false); wolf = new HeroModel(wolfG.scene, this.wolfClips, { scale: 1.32, faceRot: Math.PI / 2 }); scene.add(wolf.root); this._makeGlaive(wolf); }
    // spirit: the hulking grey swordsman the hero briefly becomes (its own reference-conditioned model and rig)
    let spirit;
    if (spiritG && spiritAnims.every((a) => a)) {
      const sr = {}; for (const [n, c] of spiritAnims) sr[n] = c;
      for (const n of ['walk', 'run', 'dive', 'jump', 'fall']) sr[n] = sr.idle;
      this.spiritClips = prepareClips(sr); this._tuneHeroMaterials(spiritG.scene, false);
      spiritG.scene.traverse((o) => { if (o.isMesh) { o.material.color.setRGB(0.34, 0.34, 0.37); o.material.envMapIntensity = 0.3; } });      // dark stone-grey from head to hem
      spirit = new HeroModel(spiritG.scene, this.spiritClips, { scale: 1.27, staff: false, faceRot: Math.PI / 2 });
    } else { spirit = HeroModel.cloneFrom(hero, this.clips, { scale: 1.4, staff: false, faceRot: Math.PI / 2 }); }
    this._makeSpiritLook(spirit); scene.add(spirit.root);
    this.player.setModels({ hero, wolf, spirit });
    // soft contact shadow under the hero, laid along the sun's ground direction: it keeps him seated on dark ice,
    // where the shadow map alone has almost no diffuse light to take away
    { const sg = new THREE.PlaneGeometry(1, 1); sg.rotateX(-Math.PI / 2);
      this.heroShadow = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uOpacity: { value: 0.5 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vUv; uniform float uOpacity; void main(){ vec2 q = (vUv - 0.5) * 2.0; float a = (1.0 - smoothstep(0.1, 1.0, length(q))) * uOpacity; gl_FragColor = vec4(0.0, 0.015, 0.02, a); }' }));
      this.heroShadow.renderOrder = 2; this.heroShadow.frustumCulled = false; scene.add(this.heroShadow); }
    this._createFootContacts();
    this.ghostMats = null;
    this.boss = new Boss(this);
    this.dragon = new Dragon({ headScene: headG.scene, clawScene: clawG ? clawG.scene : null, tier, state: this.boss.state });      // feet: pale scaled toes with dark talons (the dark generated foot is kept on disk, not shown)
    scene.add(this.dragon.group);
    this.ending = new Ending(this);
    this.biteLeader = createBiteWindupLeader(this);
    tagObject(hero.root, 'destined_one', 'player'); tagObject(this.dragon.head, 'kang_jin_loong', 'boss');
    try { installSceneProbe({ getCamera: () => this.camera, scene, getShot: () => this.state, groundHeightAt: () => 0 }); } catch (e) { /* probe is optional */ }
    this.reset(true);
    // warm up shaders and skinning so the first frames after attach are already final
    this.cam.step(0, this); this.cam.apply();
    this.player.animate(0); this._updateDragon(0); this.fx.render(this.camera);
    renderer.compile(scene, this.camera);
    this.post.render(STEP);
    this.state = 'fight';
    window.__gameState = () => this.snapshot();
    window.__game = this;
  }

  // Additional near-contact occlusion. It follows actual posed sole vertices, never moving the character.
  _createFootContacts() {
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.footContacts = ['Left', 'Right'].map((side) => {
      const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
        uniforms: { uOpacity: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'varying vec2 vUv; uniform float uOpacity; void main(){ vec2 q=(vUv-.5)*2.; float a=exp(-dot(q,q)*3.5)*(1.-smoothstep(.65,1.,length(q)))*uOpacity; gl_FragColor=vec4(0.,.009,.012,a); }'
      });
      const mesh = new THREE.Mesh(geometry, material); mesh.name = side + 'FootContact';
      mesh.renderOrder = 3; mesh.frustumCulled = false; mesh.scale.set(.44, 1, .32);
      this.scene.add(mesh); return { side, mesh, point: new THREE.Vector3() };
    });
  }

  _updateFootContacts() {
    const pl = this.player, model = pl.spiritModel?.root.visible ? pl.spiritModel : pl.model;
    const visible = this.state !== 'cinematic' && !(pl.cloud > 0) && model?.root.visible;
    if (!visible) { for (const c of this.footContacts) c.mesh.visible = false; return; }
    // Cache a small sole sample selected by foot/toe skin weights in rest geometry. No per-frame whole-mesh scan.
    if (!model._contactSamples) {
      model._contactSamples = {};
      for (const { side } of this.footContacts) {
        const rows = [];
        for (const mesh of model.meshes) {
          if (!mesh.isSkinnedMesh) continue;
          const p = mesh.geometry.attributes.position, si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight;
          if (!p || !si || !sw) continue;
          const joints = new Set(mesh.skeleton.bones.map((b, i) => [b.name.replace(/^mixamorig:?/, ''), i])
            .filter(([name]) => name === side + 'Foot' || name.startsWith(side + 'Toe')).map(([,i]) => i));
          if (!joints.size) continue;
          const indices = [];
          for (let i=0; i<p.count; i++) {
            let weight=0; for (let k=0; k<4; k++) if (joints.has(si.getComponent(i,k))) weight += sw.getComponent(i,k);
            if (weight > .35) indices.push(i);
          }
          indices.sort((a,b) => p.getY(a)-p.getY(b));
          if (indices.length) rows.push({mesh, indices: indices.slice(0,64)});
        }
        model._contactSamples[side] = rows;
      }
    }
    model.root.updateMatrixWorld(true);
    const fade = 1 - smoothstep(.08, .55, Math.max(pl.pos.y, 0));
    for (const c of this.footContacts) {
      let minY=Infinity, count=0; c.point.set(0,0,0);
      const samples=[];
      for (const {mesh, indices} of model._contactSamples[c.side]) for (const i of indices) {
        const p = new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,i);
        mesh.applyBoneTransform(i,p); p.applyMatrix4(mesh.matrixWorld); minY=Math.min(minY,p.y); samples.push(p);
      }
      for (const p of samples) if (p.y <= minY+.035) { c.point.add(p); count++; }
      c.mesh.visible = count > 0 && Number.isFinite(minY);
      if (!c.mesh.visible) continue;
      c.point.multiplyScalar(1/count); c.mesh.position.set(c.point.x,.012,c.point.z); c.mesh.rotation.y=-pl.heading;
      c.mesh.material.uniforms.uOpacity.value = .42 * fade * (1-smoothstep(.025,.23,Math.max(minY,0)));
      c.mesh.userData.soleHeight = minY;
    }
  }

  _tuneHeroMaterials(scene, ochre = true) {
    scene.traverse((o) => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material];
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      for (const m of ms) {
      m.envMapIntensity = 0.75;
      if (ochre && !m.userData.ochre) {
        // Evidence-based corrections to the generated surface: (1) the footage shows a saturated ochre-gold silk jacket with
        // a sheen where the generated albedo is a duller tan; (2) the generator invented a bare human face on the side the
        // footage never shows - the Destined One is a monkey, so bare skin on the head is covered with the same brown fur.
        m.userData.ochre = true;
        m.userData.uniforms = { uHeadY: { value: new THREE.Vector2(bb.min.y, bb.max.y) } };
        m.onBeforeCompile = (sh) => {
          Object.assign(sh.uniforms, m.userData.uniforms);
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRestY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRestY = position.y;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRestY;\nuniform vec2 uHeadY;')
            .replace('#include <map_fragment>', `#include <map_fragment>
            { vec3 c0 = diffuseColor.rgb; float yel = clamp((min(c0.r, c0.g) - c0.b) * 5.0, 0.0, 1.0) * step(c0.g, c0.r * 1.08) * smoothstep(0.12, 0.3, c0.r);
              float hy = (vRestY - uHeadY.x) / max(uHeadY.y - uHeadY.x, 1e-5);
              float head = smoothstep(0.835, 0.86, hy);
              float skin = head * smoothstep(0.16, 0.30, c0.r) * step(c0.b, c0.r);
              vec3 fur = vec3(0.20, 0.115, 0.06) * (0.75 + 0.9 * dot(c0, vec3(0.33)));
              diffuseColor.rgb = mix(mix(c0, vec3(c0.r * 1.30, c0.g * 1.04, c0.b * 0.42), yel * 0.8 * (1.0 - head)), fur, skin * 0.92); }`)
            .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            { vec3 c1 = diffuseColor.rgb; float y2 = clamp((min(c1.r, c1.g) - c1.b) * 4.0, 0.0, 1.0); roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.62, y2); }`);
        };
        m.needsUpdate = true;
      }
    } } });
  }
  _makeSpiritLook(spirit) {
    // Bounds of metal plus handle: [-0.525, 2.7], centre 1.0875.
    // HeroModel places a weapon centred at zero; keep the visible hilt at its grip.
    const blade = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.7, 0.014), new THREE.MeshStandardMaterial({ color: 0x34363c, roughness: 0.32, metalness: 0.9 })); b.position.y = 0.2625; blade.add(b);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), new THREE.MeshStandardMaterial({ color: 0x4a3a1c, roughness: 0.6, metalness: 0.4 })); h.position.y = -1.3375; blade.add(h);
    blade.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    blade.userData.length = 3.225; spirit.staff = blade; spirit.root.add(blade);
    // The replacement hilt uses this authored grip from its first visible pose.
    spirit.staffPose.gripT = spirit.staffTarget.gripT = -0.44;
    spirit.staffTip = new THREE.Vector3(); spirit.staffTail = new THREE.Vector3();
  }
  _makeGlaive(wolf) {
    // twin-bladed glaive of the Red Tides form: dark haft, two curved blades wreathed in fire (flames are particles)
    const st = wolf.staff; while (st.children.length) st.remove(st.children[0]);
    const dark = new THREE.MeshStandardMaterial({ color: 0x23201e, roughness: 0.5, metalness: 0.7 });
    const hot = new THREE.MeshStandardMaterial({ color: 0x40200c, roughness: 0.4, metalness: 0.6, emissive: 0xff6a1a, emissiveIntensity: 2.2 });
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.3, 8), dark); st.add(haft);
    for (const s of [1, -1]) {
      const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.quadraticCurveTo(0.16, 0.25, 0.10, 0.62); shape.quadraticCurveTo(0.02, 0.36, -0.035, 0); shape.closePath();
      const bl = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false }), hot);
      bl.position.set(0, s * 0.65, -0.006); bl.scale.y = s; st.add(bl);
    }
    st.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    st.userData.length = 2.5;
  }

  attach(stage) {
    this.stage = stage;
    stage.appendChild(this.canvas); stage.appendChild(this.hud.canvas);
    this.canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;';
    this.input.attach(this.canvas);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => { this.t0 = null; });
    (window.__gameBeats = window.__gameBeats || []).push({ kind: 'checkpoint', id: this.checkpoint || 'kang-jin-loong-start' });
  }
  resize() {
    const w = Math.max(160, window.innerWidth), h = Math.max(120, window.innerHeight);
    this.renderer.setSize(w, h, false); this.post.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.hud.resize(w, h);
    this.snow.material.uniforms.uScale.value = h;
    this.fx.add.mesh.material.uniforms.uScale.value = h * 0.96; this.fx.alpha.mesh.material.uniforms.uScale.value = h * 0.96;
  }

  reset(first) {
    this.time = 0; this.tick = 0; this.state = 'fight'; this.stopT = 0; this.restartT = -1;
    this.player.reset();
    if (this.player.spiritModel) { this.fx.trails.delete(this.player.spiritModel); this.player.spiritModel.setVisible(false); }
    if (!first) {
      this.boss = new Boss(this); this.dragon.state = this.boss.state;
      for (const c of this.clones) { this.scene.remove(c.model.root); if (c.shadow) { this.scene.remove(c.shadow); c.shadow.material.dispose(); } } this.clones.length = 0;
      this.hud.victoryT = -1; this.hud.defeatT = -1; this.hud.setTransformed(false);
      this.player.model = this.player.heroModel; this.player.heroModel.setVisible(true); if (this.player.wolfModel) this.player.wolfModel.setVisible(false);
      this.ending.reset(); this.cam.reset();
      this.ice.material.userData.uniforms.uBreak.value.set(0, 0, 0, 0);
      this.breath = null; this.boltBreath = null; this.iceLines.length = 0; this.fx.telegraphs.length = 0; this.fx.resetBiteCoronas(); this.biteLeader?.reset();
      this._setGhost(false);
    }
    // the recording opens mid-stride: the hero is already sprinting at the dragon
    this.player.pos.set(0, 0, 0); this.player.heading = 0;
    const m = this.player.heroModel; m.play('run', { fade: 0, timeScale: 1.25 }); m.setStaffPose(0.24, 1.12, -0.12, -104, 36, { gripT: 0.06 }); m.snapStaff();
    for (const n in m.weights) m.weights[n] = n === 'run' ? 1 : 0;
    m.actions.run.time = 0.375; m.lean = 0;
    this.player.animate(0); this.dragon.resetVisuals(); this._updateDragon(0);
    this.cam.step(0, this); this.dragon.faceCamera(this._dragonView);
    this.log('start', { checkpoint: this.checkpoint });
  }

  start() { this.running = true; const loop = (ts) => { this.frame(ts); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }

  frame(ts) {
    // The encounter clock starts with the player's first input (or after a short wait when nobody touches anything),
    // never with how long the page has been open. Until then the checkpoint's opening frame is held on screen.
    if (!this.started) {
      this.frameCount = (this.frameCount || 0) + 1;
      // the wait is counted in smoothly presented time only: a stall (first-frame shader compilation, a slow or
      // software renderer, a hidden tab) must not use it up and start the fight behind the player's back
      if (this.waitLast !== undefined) this.waitAcc = (this.waitAcc || 0) + Math.min(Math.max(ts - this.waitLast, 0), 50);
      this.waitLast = ts;
      const active = this.input.hasActivity();
      if (this.frameCount > 2 && (active || (this.waitAcc || 0) > 4000)) { this.started = true; this.t0 = ts - (active ? 1000 * STEP * 2 : 0); this.ticksDone = 0; }
      else { this.render(0); return; }
    }
    if (this.t0 === null) { this.t0 = ts - this.ticksDone * 1000 * STEP; }
    let target = Math.floor((ts - this.t0) / 1000 * 60 + 1e-3);
    let n = target - this.ticksDone;
    if (n > 20) { // long stall or background tab: do not try to catch up, keep every actor on the same clock
      this.t0 += (n - 20) * 1000 * STEP; n = 20;
    }
    for (let i = 0; i < n; i++) this.step(STEP);
    this.ticksDone += Math.max(0, n);
    this.render(n * STEP);
  }

  // Impact weight is carried by the camera kick; the simulation clock never pauses, so every actor stays on one timeline.
  hitstop(s) { this.cam.addShake(Math.min(0.25, s * 2.5)); }
  flashScreen(a, col) { if (a >= this.flashA) { this.flashCol = col || null; } this.flashA = Math.max(this.flashA, a); }
  cameraFocus() { return this.boss.focus; }

  // ---- fixed simulation step ----------------------------------------------------------------------------
  step(dt) {
    this.tick++; this.time += dt;
    const pl = this.player, boss = this.boss;
    this.input.pollPad();
    this.input.drain((type, code) => { if (this.state === 'fight' || this.state === 'defeat') { if (type === 'down') pl.onDown(code); else pl.onUp(code); } });
    this.flashA = Math.max(0, this.flashA - dt * 2.2);
    this.hud.step(dt);
    if (this.restartT >= 0) { this.restartT -= dt; if (this.restartT <= 0) { this.reset(false); } }
    if (this.state === 'cinematic') { this.ending.step(dt); this.fx.step(dt); this._updateDragon(dt); this._ambient(dt); return; }
    if (this.state === 'fight' || this.state === 'victory' || this.state === 'defeat') {
      const slow = this.state === 'victory' ? 0.55 : 1;
      const sdt = dt * slow; this.slowNow = slow;
      boss.step(sdt);
      if (this.state === 'fight') pl.step(sdt); else pl.stepIdle ? pl.stepIdle(sdt) : this._victoryPlayer(sdt);
      this._breath(sdt); this._boltBreath(sdt); this._iceLines(sdt); this._shock(sdt);
      this._clones(sdt);
      this._combatFx(sdt);
      pl.animate(sdt);
      this._decoyAndGhost(sdt);
      this._updateDragon(dt);
      this.cam.step(dt, this);
      this.dragon.faceCamera(this._dragonView);
      this.fx.step(sdt);
      if (this.state === 'victory') this.ending.victoryStep(dt);
    }
    this._ambient(dt);
    if (window.__devTrack && this.tick % 30 === 0) { const b = this.boss, cp = b.closestBody(_v.copy(pl.pos).setY(1.2), _w); (this.trackLog = this.trackLog || []).push([Math.round(this.time * 10) / 10, +pl.pos.x.toFixed(1), +pl.pos.z.toFixed(1), +b.seat.x.toFixed(1), +b.seat.y.toFixed(1), +b.seat.z.toFixed(1), +cp.dist.toFixed(1), Math.round(b.hp), Math.round(pl.hp), pl.st, +(this.cam.yaw * 57.3).toFixed(0), +pl.speed.toFixed(1)]); }
  }

  // Dragon body/cloth are simulation state: advance once per fixed tick, never once per draw.
  _updateDragon(dt) {
    const tr = this.boss.tracks, gr = clamp(tr.ground || 0, 0, 1), lie = clamp(tr.lie || 0, 0, 1);
    this.dragon.wave = lerp(1.9, 0.32, gr) * (1 - 0.7 * lie) * (1 - 0.6 * clamp(tr.tailPin || 0, 0, 1));
    this.dragon.waveLift = 1 - gr; this.dragon.lie = lie;
    // Only whisker widths face the camera. Use the latest fixed-step rig/cut position rather than a stale draw camera.
    const view = this._dragonView || (this._dragonView = { position: this.cam.pos });
    view.position = this.cam.cut ? this.cam.cut.pos : this.cam.pos;
    this.dragon.update(dt, view);
    this.biteLeader?.step(dt);
  }

  _victoryPlayer(dt) {
    const pl = this.player; pl.stT += dt; pl.vel.set(0, 0, 0); pl.speed = 0;
    if (pl.st !== 'move' && pl.stT > (pl.sub.dur || 0.5)) pl._enter('move');
    if (pl.transformed && this.rng() < 0.6) this.fx.flame(pl.model.staffTip, 1, 0.7);
  }

  _ambient(dt) {
    const tr = this.boss.tracks;
    // changing visibility: spindrift kicked up by the dragon thickens the air for a while
    const cine = this.state === 'cinematic';
    const haze = cine ? 0.1 : (tr.haze || 0);              // the last sequence is shot in clear air under the sun
    this.scene.fog.density = damp(this.scene.fog.density, FOG0 * (1 + haze * 0.5), cine ? 30 : 2, dt);
    this.sky.material.uniforms.uStorm.value = damp(this.sky.material.uniforms.uStorm.value, tr.storm || 0, 1.2, dt);
    this.sky.material.uniforms.uSun.value = cine ? 1.0 : damp(this.sky.material.uniforms.uSun.value, 0.22, 1.5, dt);
    this.stormDim = damp(this.stormDim ?? 0, this.state === 'cinematic' ? 0 : (tr.storm || 0), 1.0, dt);
    this.sky.material.uniforms.uHaze.value = damp(this.sky.material.uniforms.uHaze.value, clamp((haze - 0.35) / 0.7, 0, 1), cine ? 30 : 1.0, dt);
    if ((tr.storm || 0) > 0.5 && this.state === 'fight' && this.fx.r() < dt * 3.4) this.fx.farBolt(this.player.pos.x, this.player.pos.z);
    if (this.player.transformed && this.state !== 'cinematic' && this.player.model.staff) { if (this.rng() < 0.9) this.fx.flame(this.player.model.staffTip, 1, 0.6); if (this.rng() < 0.4) this.fx.flame(this.player.model.staffTail, 1, 0.5); }
  }

  // ---- boss events ---------------------------------------------------------------------------------------
  bossEvent(e, boss) {
    const pl = this.player, fx = this.fx;
    const ground = (v) => _v.set(v.x, 0, v.z);
    switch (e.type) {
      case 'impact': fx.impact(ground(boss.seat).clone(), e.size || 1); if(e.electric) fx.diveDischarge.start(e.electric); break;
      case 'roar': this.cam.addShake(0.45); fx.mist(ground(boss.seat).clone().addScaledVector(boss.fwd, 4), 20, 3, 1.4, 0.25); break;
      case 'windupLeader': this.biteLeader.start(e.dur); break;
      case 'telegraph': {
        const tgt = (pl.decoy && pl.cloud > 0) ? pl.decoy.pos : pl.pos;
        let x = tgt.x, z = tgt.z;
        if (e.at === 'playerRing') { // one bolt on the hero's own position, the others scattered beside and behind his line of travel
          let a = hash2(e.seed, 11) * Math.PI * 2; const r = e.seed % 3 === 0 ? 0 : 9 + hash2(e.seed, 23) * 15;
          if (pl.speed > 2) a = Math.atan2(pl.vel.z, pl.vel.x) + (Math.PI / 3 + hash2(e.seed, 11) * Math.PI * 4 / 3);
          x += Math.cos(a) * r; z += Math.sin(a) * r; }
        if (e.off) { x += e.off[0]; z += e.off[1]; }
        fx.telegraph(x, z, e.r, e.delay, e.dmg || 95, { attack: e.attack });
        break;
      }
      case 'settle': { const mv = boss.settleNear(e.want ?? 3.0, e.max ?? 14, e.u ?? null); this.log('settle', { move: Math.round(mv * 10) / 10 }); break; }
      case 'pintail': { // where the tail comes down: beside the hero, lying across his front
        const f = this.cam.forward(new THREE.Vector3()), r = new THREE.Vector3(-f.z, 0, f.x);
        boss.pinPoint = pl.pos.clone().addScaledVector(f, e.back ?? -2).addScaledVector(r, e.side ?? -9); boss.pinPoint.y = 0;
        boss.pinDir = f.clone().multiplyScalar(e.df ?? 0.55).addScaledVector(r, e.dr ?? 0.85).normalize();
        break;
      }
      case 'tailslam': {
        const tip = boss._nodePos(0.9, new THREE.Vector3()); tip.y = 0;
        fx.impact(tip, 1.0); fx.spawnShards(tip, 16, 4.5, 0, 1.1, true);
        fx.strike(tip.x, tip.z, 3.5); this.lightningStrike({ x: tip.x, z: tip.z, r: 3.6, dmg: 110, id: 'tailbolt' });
        break;
      }
      case 'whirl': {
        const c = ground(boss._nodePos(0.06, new THREE.Vector3())).clone();
        fx.ring(c, 3, 30, 1.3, 0.75); fx.mist(c, 60, 9, 2.2, 0.4, 2.2); this.cam.addShake(0.5);
        { const dist = Math.hypot(pl.pos.x - c.x, pl.pos.z - c.z);       // the gale front sweeps the arena in about a second
          this.shock = { x: c.x, z: c.z, r: 3, r1: 42, speed: clamp((Math.min(dist, 40) - 3) / 0.9, 14, 42), dmg: 90, id: 'whirl' + Math.round(boss.clock) }; }
        for (const cl of this.clones) { cl.fling = 1.0; cl.vy = 7 + this.rng() * 4; }
        break;
      }
      case 'breath': this.breath = { t: 0, dur: e.dur, from: e.from, to: e.to, base: pl.pos.clone(), hitId: 'breath' + Math.round(boss.clock) }; break;
      case 'boltbreath': { // the jet first strikes the ice short of the hero, on the mouth's side
        const m = boss.seat, d = new THREE.Vector3(pl.pos.x - m.x, 0, pl.pos.z - m.z); const l = d.length() || 1; d.multiplyScalar(1 / l);
        const s0 = Math.min(l * 0.45, 4.5);
        this.boltBreath = { t: 0, dur: e.dur ?? 0.47, r: e.r ?? 4.4, dmg: e.dmg ?? 120, speed: e.speed ?? 12, p: new THREE.Vector3(m.x + d.x * s0, 0, m.z + d.z * s0), id: 'boltbreath' + Math.round(boss.clock) };
        break;
      }
      case 'clawhit': { const f = boss.state.legs[0].foot; fx.hitSpark(new THREE.Vector3(f.x, 0.6, f.z), 'gold', 0.8); break; }
      case 'clawplant': { const f = boss.state.legs[1].foot.clone(); f.y = 0; fx.impact(f, 0.6); for (let i = 0; i < 4; i++) fx.bolt(f.clone().setY(3.5), f.clone().add(new THREE.Vector3(fx.rs(3), 0.1, fx.rs(3))), 0.3, 0.2, 2); this.clawPoint = f; break; }
      case 'iceline': {
        const from = (this.clawPoint || boss.seat).clone(); from.y = 0;
        const to = pl.pos.clone(); to.y = 0; const d = to.clone().sub(from); const l = d.length() || 1; d.multiplyScalar(1 / l);
        this.iceLines.push({ from, dir: d, len: Math.min(26, l + 7), t: 0, delay: e.delay || 0.45, done: 0, dmg: 180 });
        break;
      }
      default: break;
    }
    this.log('bossEvent', { e: e.type });
  }

  lightningStrike(t) {
    const pl = this.player;
    const d = Math.hypot(pl.pos.x - t.x, pl.pos.z - t.z);
    if (d < t.r - 0.35 && pl.pos.y < 2.5) pl.takeHit(t.dmg || 95, 1, _v.set(t.x, 0, t.z), t.id || 'bolt');
    for (const c of this.clones) if (Math.hypot(c.pos.x - t.x, c.pos.z - t.z) < t.r) { c.fling = 0.6; c.vy = 4; }
  }

  threatSoon(pos, within) {
    for (const t of this.fx.telegraphs) if (!t.fired && t.delay - t.t < within && Math.hypot(pos.x - t.x, pos.z - t.z) < t.r + 0.6) return true;
    for (const hv of this.boss.hitVolumes) { const mx = (hv.a.x + hv.b.x) / 2, mz = (hv.a.z + hv.b.z) / 2; if (Math.hypot(pos.x - mx, pos.z - mz) < hv.r + 2.5) return true; }
    return false;
  }

  _breath(dt) {
    const b = this.breath; if (!b) return;
    const boss = this.boss, fx = this.fx, pl = this.player;
    b.t += dt; const k = b.t / b.dur;
    if (k >= 1) { this.breath = null; return; }
    // the torrent leaves the mouth and meets the ice along an arc that sweeps across the hero's side of the lake
    const mouth = boss.seat.clone().addScaledVector(boss.fwd, 3.4);
    const toBase = b.base.clone().sub(boss.seat).setY(0); const dist = toBase.length(); toBase.normalize();
    const side = new THREE.Vector3(-toBase.z, 0, toBase.x);
    const off = lerp(b.from, b.to, k * k * (3 - 2 * k));
    const hitP = b.base.clone().addScaledVector(side, off).addScaledVector(toBase, -6);
    b.hit = hitP;
    const dir = hitP.clone().sub(mouth); const len = dir.length(); dir.multiplyScalar(1 / len);
    const n = this.tier.software ? 8 : 18;
    for (let i = 0; i < n; i++) {
      const s = fx.r(); const p = mouth.clone().addScaledVector(dir, s * len * 0.2);
      const sp = 70 + fx.r() * 40; const spread = 0.045;
      fx.add.emit(p.x, p.y, p.z, (dir.x + fx.rs(spread)) * sp, (dir.y + fx.rs(spread)) * sp, (dir.z + fx.rs(spread)) * sp, len / sp * (0.8 + fx.r() * 0.3), 1.2, 5.5, 0.55, 0.75, 1.0, 0.5);
      fx.alpha.emit(p.x, p.y, p.z, (dir.x + fx.rs(spread * 1.4)) * sp * 0.9, (dir.y + fx.rs(spread * 1.4)) * sp * 0.9, (dir.z + fx.rs(spread * 1.4)) * sp * 0.9, len / sp * (0.8 + fx.r() * 0.4), 1.6, 8.0, 0.9, 0.95, 1.0, 0.35);
    }
    for (let i = 0; i < 5; i++) fx.alpha.emit(hitP.x + fx.rs(3), 0.3 + fx.r() * 2, hitP.z + fx.rs(3), fx.rs(7) + side.x * 6, 2 + fx.r() * 6, fx.rs(7) + side.z * 6, 1.2 + fx.r() * 1.5, 2.5, 8, 0.92, 0.96, 1.0, 0.42, 0, 0.8);
    if (fx.r() < 0.5) fx.add.emit(hitP.x + fx.rs(2), 0.4, hitP.z + fx.rs(2), fx.rs(6), 3 + fx.r() * 6, fx.rs(6), 0.4, 0.5, 0.1, 0.5, 0.75, 1.0, 0.9, 6, 1);
    if (Math.hypot(pl.pos.x - hitP.x, pl.pos.z - hitP.z) < 4.2) pl.takeHit(120, 1, hitP, b.hitId);
  }

  // Lightning breath: a jet from her mouth meets the ice and walks toward the hero at a limited pace, then bursts.
  // The burst is what hurts: be outside its radius or dodge through it.
  _boltBreath(dt) {
    const b = this.boltBreath; if (!b) return;
    const boss = this.boss, fx = this.fx, pl = this.player;
    b.t += dt;
    if (b.t < b.dur) {
      const dx = pl.pos.x - b.p.x, dz = pl.pos.z - b.p.z, l = Math.hypot(dx, dz);
      const st = Math.min(l, b.speed * dt); if (l > 1e-3) { b.p.x += dx / l * st; b.p.z += dz / l * st; }
      fx.breathJet(boss.seat.clone().addScaledVector(boss.fwd, 3.3).addScaledVector(UP, -0.3), b.p, this.tier.software);
      this.cam.addShake(0.06);
      return;
    }
    { const m = boss.seat, d = new THREE.Vector3(b.p.x - m.x, 0, b.p.z - m.z); if (d.lengthSq() > 1e-4) d.normalize();
      fx.breathBurst(b.p, b.r, this.tier.software, d); } this.cam.addShake(0.75); this.flashScreen(0.40, [0.22, 0.42, 1.0]);
    if (Math.hypot(pl.pos.x - b.p.x, pl.pos.z - b.p.z) < b.r && pl.pos.y < 3) pl.takeHit(b.dmg, 1, b.p, b.id);
    for (const c of this.clones) if (Math.hypot(c.pos.x - b.p.x, c.pos.z - b.p.z) < b.r + 1) { c.fling = 0.8; c.vy = 5; }
    this.boltBreath = null;
  }

  _shock(dt) {
    const s = this.shock; if (!s) return; const pl = this.player;
    const r0 = s.r; s.r += s.speed * dt; if (s.r > s.r1 + 10) { this.shock = null; return; }
    const d = Math.hypot(pl.pos.x - s.x, pl.pos.z - s.z);
    // the gale is a broad band behind the front: one dodge does not outlast it, backing off or jumping does
    if (d >= s.r - 10 && d <= s.r + 0.6 && pl.pos.y < 1.2 && !s.hit) { if (pl.takeHit(s.dmg, 2, _v.set(s.x, 0, s.z), s.id)) s.hit = true; }
  }

  _iceLines(dt) {
    const fx = this.fx, pl = this.player;
    for (let i = this.iceLines.length - 1; i >= 0; i--) {
      const L = this.iceLines[i]; L.t += dt;
      // crackling telegraph along the line, then the eruption races outward
      if (L.t < L.delay) { const s = fx.r() * L.len; fx.add.emit(L.from.x + L.dir.x * s + fx.rs(0.4), 0.15, L.from.z + L.dir.z * s + fx.rs(0.4), 0, 1 + fx.r() * 2, 0, 0.25, 0.12, 0.02, 0.6, 0.8, 1.0, 0.9); continue; }
      const prog = Math.min(L.len, (L.t - L.delay) * 60);
      while (L.done < prog) {
        const p = new THREE.Vector3(L.from.x + L.dir.x * L.done, 0, L.from.z + L.dir.z * L.done);
        fx.spawnShards(p, 3, 1.3, 0, 1.5, true); fx.snowPuff(p, 6, 1.2, 5, 1.2);
        if (fx.r() < 0.5) fx.bolt(p.clone().setY(5 + fx.r() * 4), p.clone().setY(0.1), 0.25, 0.2, 2);
        if (Math.hypot(pl.pos.x - p.x, pl.pos.z - p.z) < 2.3 && pl.pos.y < 1.5) pl.takeHit(L.dmg, 1, p, 'iceline' + i + Math.round(L.from.x));
        L.done += 1.4;
      }
      if (L.t > L.delay + 1.0) this.iceLines.splice(i, 1);
    }
  }

  // ---- spells ----------------------------------------------------------------------------------------------
  castImmobilize(pl) {
    const boss = this.boss;
    const cp = boss.closestBody(_v.copy(pl.pos).setY(1.5), new THREE.Vector3());
    if (cp.dist > 32 || !boss.alive || boss.dying) { this.log('immobilizeMiss', { dist: cp.dist }); return; }
    boss.immobilized = IMMOBILIZE_SECONDS;
    this.fx.immobilize(cp.point);
    this.immobFx = { t: 0, point: cp.point.clone() };
    this.log('immobilized', { dist: Math.round(cp.dist * 10) / 10 });
  }

  // Combat feedback that rides the live actors: spirit motes, burning staff ends with their warm spill, arcs
  // crawling over the dragon in close passes, powder and broken ice where she touches the lake, the cast streak.
  _combatFx(dt) {
    const pl = this.player, boss = this.boss, fx = this.fx, tr = boss.tracks, r = () => this.rng();
    if (!this.warmLight) { this.warmLight = new THREE.PointLight(0xff8a30, 0, 7.5, 1.6); this.scene.add(this.warmLight); }
    // spirit: a burst of gold sparks when the form takes hold and when the cut lands, motes in between
    if (pl.st === 'spirit') { const bt = pl.stT; if ((bt > 0.3 && !(this._spB1 > 0)) || (bt > 1.86 && !(this._spB2 > 0))) { if (bt > 1.86) this._spB2 = 1; else this._spB1 = 1; fx.goldRing(new THREE.Vector3(pl.pos.x, 1.3, pl.pos.z)); }
      if (bt > 0.25 && bt < 2.2 && r() < dt * 30) fx.hitSpark(new THREE.Vector3(pl.pos.x + (r() - 0.5) * 2.2, 0.3 + r() * 2.4, pl.pos.z + (r() - 0.5) * 2.2), 'gold', 0.22); } else { this._spB1 = 0; this._spB2 = 0; }
    // heavy blows: both staff ends burn - short-lived glow and embers that travel with the staff, nothing left on the ice
    if (pl.st === 'dodge' && !(this._dodgeFx > 0)) { this._dodgeFx = 1; fx.goldRing(new THREE.Vector3(pl.pos.x, 1.0, pl.pos.z)); } else if (pl.st !== 'dodge') this._dodgeFx = 0;       // golden glints burst at the dodge
    const m = pl.model;
    if ((pl.st === 'attack' || pl.st === 'heavy') && m && m.staff && pl.sub && ((pl.sub.idx ?? 0) >= 2 || pl.st === 'heavy')) {
      for (const e of [m.staffTip, m.staffTail]) { fx.add.emit(e.x, e.y, e.z, (r() - 0.5) * 0.6, 0.4 + r() * 0.8, (r() - 0.5) * 0.6, 0.14, 0.34, 0.10, 1.0, 0.42, 0.10, 0.9, 0, 1);
        if (r() < 0.5) fx.add.emit(e.x, e.y, e.z, (r() - 0.5) * 2.5, 0.5 + r() * 2.0, (r() - 0.5) * 2.5, 0.25 + r() * 0.2, 0.05, 0.015, 1.0, 0.5, 0.12, 1.0, 4, 1); } }
    if (this.hitWarm > 0) this.hitWarm = Math.max(0, this.hitWarm - dt * 9);
    this.warmLight.intensity = (this.hitWarm || 0) * 5; this.warmLight.distance = 2.2; this.warmLight.color.setHex(0xffb040); if (this.hitWarmPos) this.warmLight.position.copy(this.hitWarmPos); else this.warmLight.position.set(pl.pos.x, 1.4, pl.pos.z);        // brief warm spill on a hit
    // lightning filaments crawling over her and snapping to the ice in close passes
    const near = boss.closestBody(_v.copy(pl.pos).setY(1.2), _w);
    if (near.dist < 13 && !(tr.lie > 0.5) && r() < dt * 5) {
      const u = 0.02 + r() * 0.5, a = boss._nodePos(u, new THREE.Vector3()), rad = radiusAt(u);
      a.x += (r() - 0.5) * rad * 2; a.y = Math.max(0.3, a.y + (r() - 0.3) * rad); a.z += (r() - 0.5) * rad * 2;
      const b2 = a.clone().add(new THREE.Vector3((r() - 0.5) * 3.2, (r() - 0.6) * 2.4, (r() - 0.5) * 3.2)); if (b2.y < 0.05) b2.y = 0.05;
      fx.bolt(a, b2, 0.14, 0.022, 3, 2);
    }
    for (let i = 0; i < 4; i++) { const L = boss.state.legs[i], k = '_planted' + i;
      if (L.planted > 0.5 && !(this[k] > 0.5) && tr.ground > 0.3) { const f = new THREE.Vector3(L.foot.x, 0.05, L.foot.z); fx.snowPuff(f, 34, 2.6, 3.2, 1.0); fx.spawnShards(f, 16, 1.6, 8, 0.3); }
      this[k] = L.planted; }
    const v = boss.state.vel; const sp = v ? Math.hypot(v.x, v.z) : 0;
    // snow spray and ground mist wherever she lands, drags or sweeps low
    if (sp > 3 && !(tr.lie > 0.5) && r() < dt * 14) for (const u of [0.06, 0.2, 0.35, 0.55, 0.8]) { const q = boss._nodePos(u, new THREE.Vector3()); if (q.y - radiusAt(u) < 1.6) { q.y = 0.05; fx.snowPuff(q, 18, 3.0, 3.0, 1.1); if (r() < 0.6) fx.spawnShards(q, 6, 2.0, 9, 0.3); } }
    if (false) fx.mist(new THREE.Vector3(near.point.x + (r() - 0.5) * 6, 0, near.point.z + (r() - 0.5) * 6), 2, 4, 4.5, 0.16, 2.4);
    // the cast figure stands in a column of frost mist with a glow running down onto the ice
    if (pl.cloud > 0 && !pl.transformed && r() < 0.18) { fx.alpha.emit(pl.pos.x + (r() - 0.5) * 0.5, r() * 0.4, pl.pos.z + (r() - 0.5) * 0.5, 0, 1.6 + r() * 2.2, 0, 0.7 + r() * 0.5, 0.7, 1.5, 0.92, 0.96, 1.0, 0.16, 0, 0.4);
      fx.add.emit(pl.pos.x, 0.12, pl.pos.z, 0, 0, 0, 0.14, 0.9, 1.1, 0.55, 0.72, 0.9, 0.12); }
  }

  spawnClones(pl) {
    const n = 4;
    for (let i = 0; i < n; i++) {
      const model = HeroModel.cloneFrom(pl.heroModel, this.clips, { scale: this.heroScale, shadow: false, faceRot: Math.PI / 2 });
      const mats = new Map();
      for (const mesh of model.meshes) { let m = mats.get(mesh.material); if (!m) { m = makeSpectralMaterial(mesh.material, { color: 0xffc070, emissive: 0xa05a10, opacity: 0.88, emissiveIntensity: 0.55 }); mats.set(mesh.material, m); } mesh.material = m; }
      if (model.staff) model.staff.traverse((o) => { if (o.isMesh) { o.material = new THREE.MeshStandardMaterial({ color: 0xe08a1e, emissive: 0x9a4c08, emissiveIntensity: 0.6, roughness: 0.6 }); o.castShadow = false; } }); 
      const a = (i / n) * Math.PI * 2 + 0.6;
      const c = { model, pos: pl.pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.6, 0, Math.sin(a) * 1.6)), heading: pl.heading, life: 23.5, st: 'run', t: 0, atk: 0, chain: i % 3, cool: 0.2 + i * 0.25, fling: 0, vy: 0, seed: i };
      if (this.heroShadow) { c.shadow = this.heroShadow.clone(); c.shadow.material = this.heroShadow.material.clone(); c.shadow.visible = true; this.scene.add(c.shadow); }
      this.scene.add(model.root); this.clones.push(c);
      this.fx.spiritMorph({ pos: c.pos }, true);
    }
    this.log('clones', { n });
  }

  _clones(dt) {
    const boss = this.boss;
    for (let i = this.clones.length - 1; i >= 0; i--) {
      const c = this.clones[i]; c.life -= dt; c.t += dt; c.cool -= dt;
      const m = c.model;
      if (c.shadow) { const dx = -W.SUN_DIR.x, dz = -W.SUN_DIR.z, dl = Math.hypot(dx, dz) || 1; c.shadow.position.set(c.pos.x + dx / dl, 0.036, c.pos.z + dz / dl); c.shadow.rotation.y = -Math.atan2(dz, dx); c.shadow.scale.set(2.4, 1, 0.9); c.shadow.material.uniforms.uOpacity.value = .5 * (1-smoothstep(.05,2,Math.max(c.pos.y + (m.hop || 0),0))); }
      if (c.life <= 0) { this.fx.spiritMorph({ pos: c.pos }, false); this.scene.remove(m.root); if (c.shadow) { this.scene.remove(c.shadow); c.shadow.material.dispose(); } this.clones.splice(i, 1); continue; }
      if (c.fling > 0 || c.pos.y > 0) {
        c.fling -= dt; c.vy -= 19 * dt; c.pos.y = Math.max(0, c.pos.y + c.vy * dt);
        if (c.dir) { c.pos.x += c.dir.x * 6 * dt; c.pos.z += c.dir.z * 6 * dt; }
        m.play('fall', { fade: 0.1, loop: false, at: c.st !== 'fling' ? 1.0 : null }); c.st = 'fling'; m.armIK = 0;
        if (!c.dir) { const cp0 = boss.closestBody(_v.copy(c.pos).setY(1), _w); c.dir = c.pos.clone().sub(cp0.point).setY(0).normalize(); }
      } else {
        c.dir = null;
        // each clone works the stretch of flank beside the hero (a slot on an arc round him), not the nearest coil to itself
        { const sa = c.seed * 1.7 + 0.6; _v.set(this.player.pos.x + Math.cos(sa) * 3.2, 1.2, this.player.pos.z + Math.sin(sa) * 3.2); }
        const cpS = boss.closestBody(_v, _w); const cp = { point: cpS.point.clone(), u: cpS.u, dist: Math.hypot(cpS.point.x - c.pos.x, cpS.point.y - 1.2, cpS.point.z - c.pos.z) };
        const dx = cp.point.x - c.pos.x, dz = cp.point.z - c.pos.z; const flat = Math.hypot(dx, dz);
        const reachable = cp.point.y - (cp.u >= 0 ? radiusAt(cp.u) : 1.2) < 3.4;
        if (flat > 0.3) c.heading = Math.atan2(dx, -dz);
        if (c.st === 'atk') {
          const k = c.atk / 0.55; c.atk += dt;
          const e = smoothstep(0, 0.4, k);
          const v = c.chain % 3;
          if (v === 0) m.setStaffPose(0.2, lerp(1.15, 0.85, e), lerp(0.1, 0.75, e), lerp(25, -20, e), lerp(22, -14, e), { gripT: -0.18, twoHand: 1, leftT: -0.22, blend: 40 });
          else if (v === 1) m.setStaffPose(lerp(-0.4, 0.35, e), 1.08, 0.45, lerp(-90, 70, e), 2, { gripT: -0.18, twoHand: 1, leftT: -0.22, blend: 40 });
          else m.setStaffPose(0.05, lerp(1.35, 0.7, e), lerp(0.1, 0.95, e), 0, lerp(38, -10, e), { gripT: -0.2, twoHand: 1, leftT: -0.2, blend: 40 });
          m.lean = 0; m.crouch = 0; m.hop = v === 2 ? Math.sin(Math.min(1, k * 2.2) * Math.PI) * 0.7 : 0;
          // Each clone's existing attack clock drives the authored strike, exactly at its unchanged 0.22 s hit.
          const phase = clamp(c.atk / 0.6, 0, 1), hitPhase = 0.22 / 0.6;
          const poseTime = phase <= hitPhase ? lerp(1.45, 2.08, phase / hitPhase) : lerp(2.08, 2.42, (phase - hitPhase) / (1 - hitPhase));
          m.sampleClip('slash', poseTime, { fade: 0.065 }); m.armIK = 1;
          if (!c.hit && c.atk > 0.22) { c.hit = true; if (cp.dist < 2.6 && reachable) { boss.damage(10, "clone", cp.point); this.fx.hitSpark(cp.point.clone().lerp(_v.copy(c.pos).setY(1.2), 0.3), 'gold', 1.0); } }
          if (c.atk > 0.6) { c.st = 'run'; c.cool = 0.25 + hash2(c.seed, Math.floor(c.t * 3)) * 0.5; c.chain++; m.hop = 0; }
        } else if (flat > 2.0 || !reachable) {
          // run to the flank; if the dragon is out of reach, shadow it from below
          const sp = Math.min(6.5, flat * 3);
          c.pos.x += dx / (flat || 1) * sp * dt; c.pos.z += dz / (flat || 1) * sp * dt;
          m.play(sp > 1 ? 'run' : 'idle', { fade: 0.15, timeScale: 1.15 }); m.setStaffPose(0.36, 0.86, -0.02, -116, 47, { gripT: -0.1, blend: 9 }); m.lean = 0; m.crouch = 0; m.armIK = 1; c.st = 'run';
        } else if (c.cool <= 0) { c.st = 'atk'; c.atk = 0; c.hit = false; }
        else { m.play('idle', { fade: 0.2 }); m.setStaffPose(0.28, 1.05, 0.30, -40, 35, { blend: 12 }); }
      }
      m.root.position.copy(c.pos); m.setHeading(c.heading);
      const fade = clamp(c.life / 0.6, 0, 1) * clamp(c.t / 0.4, 0, 1);
      m.forEachMaterial((mm) => { mm.opacity = 0.74 * fade; });
      m.update(dt);
    }
    if (this.immobFx) { this.immobFx.t += dt; if (this.boss.immobilized > 0 && this.fx.r() < 0.5) { const p = this.boss._nodePos(this.fx.r() * 0.6, new THREE.Vector3()); this.fx.add.emit(p.x + this.fx.rs(1.2), p.y + this.fx.rs(1.2), p.z + this.fx.rs(1.2), 0, 0.4, 0, 0.6, 0.14, 0.03, 1.0, 0.84, 0.4, 0.95); } if (this.boss.immobilized <= 0) this.immobFx = null; }
  }

  _setGhost(on) {
    const hero = this.player.heroModel; if (!hero) return;
    if (on && !this.ghostOn) {
      this.ghostOn = true; this.ghostSave = hero.meshes.map((m) => m.material);
      const mats = new Map();
      for (const mesh of hero.meshes) { let g = mats.get(mesh.material); if (!g) { g = makeSpectralMaterial(mesh.material, { color: 0xcfe6f6, emissive: 0x7fb2d8, opacity: 0.55, emissiveIntensity: 1.0 }); mats.set(mesh.material, g); } mesh.material = g; mesh.castShadow = false; }
      if (hero.staff) hero.staff.visible = false;
    } else if (!on && this.ghostOn) {
      this.ghostOn = false; hero.meshes.forEach((m, i) => { m.material = this.ghostSave[i]; m.castShadow = true; });
      if (hero.staff) hero.staff.visible = true;
    }
  }
  _decoyAndGhost(dt) {
    const pl = this.player;
    this._setGhost(pl.cloud > 0 && !pl.transformed);
    // spirit swap
    const sp = pl.spiritModel, hero = pl.heroModel;
    if (sp) {
      const active = pl.st === 'spirit' && pl.stT > 0.45 && pl.stT < 2.15;
      const entering = active && !sp.root.visible;
      if (active !== sp.root.visible) { sp.setVisible(active); if (!pl.transformed) hero.setVisible(!active); }
      if (active) {
        sp.root.position.copy(pl.pos); sp.setHeading(pl.heading);
        const pose = spiritVisualPose(pl.stT / 2.45);
        sp.setStaffPose(...pose.grip, pose.yaw, pose.pitch, { gripT: -0.44, twoHand: 0, leftT: 0.06, blend: 40 });
        sp.sampleClip('slash', pose.clipTime, { fade: 0.06 });
        if (entering) { sp.snapStaff(); for (const name in sp.weights) sp.weights[name] = name === 'slash' ? 1 : 0; }
        // The sampled authored torso supplies the deep bow; avoid adding a
        // second 29-degree whole-body lean on top of its 57-degree cut.
        sp.crouch = 0; sp.lean = 0;
        // Preserve authored torso and foot orientation; solve only the existing
        // rig's small shoe-floor deficit with the shared two-bone leg solver.
        sp.bodyPose = { key: 'spirit-cut', phase: pose.phase, torsoWeight: 0, drop: 0, width: 0 };
        sp.update(dt);
        this.fx.spiritBladeTrail(sp, pose.trail, dt);
      }
    }
  }

  // ---- outcome ---------------------------------------------------------------------------------------------
  onBossDefeated(point) {
    if (this.state !== 'fight') return;
    this.state = 'victory'; this.victoryAt = this.time;
    this.hud.startVictory(); this.boss.startFinale();
    this.ending.beginVictory(point || this.boss.seat);
    this.log('victory', {});
    (window.__gameBeats = window.__gameBeats || []).push({ kind: 'notification', text: 'TRIOMPHE' });
  }
  onPlayerDead() { if (this.state !== 'fight') return; this.state = 'defeat'; this.hud.defeatT = 0; this.restartT = 5.0; this.log('defeat', {}); }
  requestRestart() { if (this.state === 'defeat' && this.restartT > 0.6) this.restartT = 0.6; }

  // ---- render ----------------------------------------------------------------------------------------------
  render(dt) {
    if (window.__devSkipRender) return;
    const g = this.post.grade.uniforms;
    this.cam.apply();
    W.followSun(this.sun, this.player.pos);
    const t = this.time;
    this.sky.material.uniforms.uTime.value = t; this.snow.material.uniforms.uTime.value = t; this.ice.material.userData.uniforms.uTime.value = t;
    if (this.heroShadow) { const dx = -W.SUN_DIR.x, dz = -W.SUN_DIR.z, dl = Math.hypot(dx, dz) || 1, p = this.player.pos;
      const height = Math.max(0, p.y + (this.player.model?.hop || 0)), air = clamp(height / 3, 0, 1);
      this.heroShadow.visible = this.state !== 'cinematic' && !(this.player.cloud > 0);
      this.heroShadow.material.uniforms.uOpacity.value = .5 * (1 - smoothstep(.05, 2.0, height));
      this.heroShadow.position.set(p.x + dx / dl * (1.45 + height * 1.2), 0.035, p.z + dz / dl * (1.45 + height * 1.2)); this.heroShadow.rotation.y = -Math.atan2(dz, dx); this.heroShadow.scale.set(3.3 * (1 - 0.3 * air), 1, 0.9); }
    this._updateFootContacts();
    this.fx.render(this.camera);
    this.ending.applyLook(g, dt);
    { const fc = this.flashCol || [1, 1, 1]; g.uFlash.value.set(fc[0], fc[1], fc[2], this.flashA); } g.uTime.value = t;
    this.biteLeader?.render(this.camera);
    this.post.render(dt);
    this.hud.render();
  }

  snapshot() {
    const pl = this.player, b = this.boss;
    return {
      time: this.time, state: this.state, tier: this.tier.tier, renderer: this.tier.renderer,
      player: { x: pl.pos.x, y: pl.pos.y, z: pl.pos.z, heading: pl.heading, hp: pl.hp, maxHp: PCONST.maxHp, mana: pl.mana, stamina: pl.stamina, focus: pl.focus, stance: pl.stance, state: pl.st, transformed: pl.transformed, cloud: pl.cloud > 0, gourds: pl.gourds, cooldowns: Object.assign({}, pl.cd), dead: pl.dead },
      boss: { hp: b.hp, maxHp: b.maxHp, x: b.seat.x, y: b.seat.y, z: b.seat.z, clock: b.clock, immobilized: b.immobilized > 0, flags: Object.assign({}, b.flags), dying: b.dying },
      camera: { mode: this.cam.mode, yaw: this.cam.yaw, pitch: this.cam.pitch, dist: this.cam.dist },
      clones: this.clones.length,
    };
  }
}
