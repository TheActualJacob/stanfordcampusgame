/** Effects: installs `g.fx`. See docs/notes/fx-visual.md. Particles live on the GPU (pool.ts), recipes.ts says what each kind is made of. */
import * as THREE from 'three';
import type { FxApi, FxKind, Quality, SystemFactory } from '../core/types';
import './contract';
import { Ambient } from './ambient';
import { sceneDepth } from './depth';
import { Glows, type HeldGlow } from './glow';
import { Marks } from './marks';
import { cardMaterial, glowMaterial, smokeMaterial, sparkMaterial, waterMaterial } from './materials';
import { Pool } from './pool';
import { Recipes } from './recipes';
import { Debris, Sticky } from './solids';

/** Default size of a burst, and how far away it is still worth drawing. */
const COUNT: Record<FxKind, number> = { dust: 6, smoke: 6, tireSmoke: 4, sparks: 14, fire: 6, steam: 6, splash: 20, glass: 14, debris: 10, leaves: 10, confetti: 60, foam: 10, water: 16, stars: 6, explosion: 1, paint: 16, money: 14 }, RANGE: Partial<Record<FxKind, number>> = { explosion: 420, smoke: 420, fire: 420, tireSmoke: 220, dust: 220, water: 200, splash: 160, confetti: 160 };
const RATE: Partial<Record<FxKind, number>> = { fire: 18, smoke: 8, steam: 9, water: 42, foam: 34, dust: 10 }, DENSITY: Record<Quality, number> = { low: .45, medium: .7, high: 1, ultra: 1.25 };
interface Emitter { kind: FxKind; pos: THREE.Vector3; dir: THREE.Vector3; rate: number; scale: number; color: number | undefined; acc: number; last: THREE.Vector3; aimed: boolean; glow: HeldGlow | null; dead: boolean; /** game time when it ends by itself */ until: number; born: number; /** fire only: somebody is close */ shy: boolean; look: number; stop(): void }

const factory: SystemFactory = g => {
  const uNow = { value: 0 }, uBlow = { value: new THREE.Vector3() }, u = { uNow, uBlow }, depth = sceneDepth(), group = new THREE.Group(); group.name = 'fx';
  const smoke = new Pool(1400, true), water = new Pool(1100, false), spark = new Pool(900, false), card = new Pool(800, false), pools = [smoke, water, spark, card];
  const quad = (p: Pool, m: THREE.Material, order: number) => { const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0]), 3)); q.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3)); q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); q.setIndex([0, 1, 2, 0, 2, 3]); q.setAttribute('slot', p.order); q.instanceCount = 0; const o = new THREE.Mesh(q, m); o.frustumCulled = false; o.renderOrder = order; o.visible = false; return o; };
  const lit = (m: THREE.MeshStandardMaterial, p: Pool) => { (m as unknown as { uniforms?: object }).uniforms = undefined; return withData(m, p); };
  const withData = <M extends THREE.Material>(m: M, p: Pool): M => { const prev = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { prev.call(m, s, r); s.uniforms.uData = { value: p.tex }; }; return m; };
  const meshes = [quad(card, lit(cardMaterial(g, u), card), 6), quad(water, lit(waterMaterial(g, u, depth), water), 7), quad(smoke, lit(smokeMaterial(g, u, depth), smoke), 8), quad(spark, withData(sparkMaterial(u, depth), spark), 9)], order = [card, water, smoke, spark]; meshes[2].receiveShadow = meshes[0].receiveShadow = true;
  const glows = new Glows(g, glowMaterial(depth)), debris = new Debris(g), marks = new Marks(g, uNow), sticky = new Sticky(uNow); glows.mesh.renderOrder = 5; group.add(marks.skids, marks.decals, debris.mesh, sticky.mesh, glows.mesh, ...meshes);
  for (const m of [glows.mesh, ...meshes]) m.onBeforeRender = (r, _s, cam) => depth.capture(r as THREE.WebGLRenderer, cam);
  const recipes = new Recipes(g, { smoke, water, spark, card, debris, glow: glows }, uNow), ambient = new Ambient(g, recipes), emitters: Emitter[] = [], eye = new THREE.Vector3(), look = new THREE.Vector3(), at = new THREE.Vector3(), ok = (p: THREE.Vector3) => Number.isFinite(p.x + p.y + p.z); let trauma = 0;
  /** Flames never burn next to anybody: with a person within 4 m they turn to steam (docs/PLAY.md, rule 5). */
  const people = (p: THREE.Vector3) => { for (const c of g.characters.all) if (Math.abs(c.pos.x - p.x) < 4 && Math.abs(c.pos.z - p.z) < 4 && !c.dead) return true; return false; };
  const far = (p: THREE.Vector3) => { const c = g.camera.position, f = g.focus; return Math.min(Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z), Math.hypot(p.x - f.x, p.z - f.z)); };

  const api: FxApi = {
    get trauma() { return trauma; },
    burst(kind, pos, o = {}) { if (!ok(pos)) return; const d = far(pos); if (d > (RANGE[kind] ?? 110)) return; const n = o.count ?? COUNT[kind]; recipes.emit(kind, pos, o.dir ?? null, d > 70 && kind !== 'explosion' ? n * .5 : n, Math.min(4, o.scale ?? 1), o.color, false); if (kind === 'explosion') { api.shake(Math.min(.4, .3 * (o.scale ?? 1)), pos); const e = api.emitter(kind, pos, { rate: 64, scale: Math.min(2, o.scale ?? 1), color: o.color }) as Emitter; e.until = g.time.now + 1.7; } },
    emitter(kind, pos, o = {}) {
      const e: Emitter = { kind, pos: pos.clone(), dir: o.dir?.clone() ?? new THREE.Vector3(), rate: o.rate ?? RATE[kind] ?? 10, scale: o.scale ?? 1, color: o.color, acc: Math.random(), last: pos.clone(), aimed: !!o.dir, glow: null, dead: false, until: Infinity, born: g.time.now, shy: false, look: 0, stop() { this.dead = true; if (this.glow) { this.glow.held = false; this.glow.t = 0; this.glow.life = .4; this.glow = null; } } };
      if (kind === 'water' && !o.dir) e.dir.set(0, 9, 0); if (kind === 'fire') e.glow = glows.hold(pos, 0xff7424, 8 * e.scale, .42); emitters.push(e); return e;
    },
    skid(key, p, n, w, k) { if (ok(p) && k > 0) marks.skid(key, p, n, w, Math.min(1, k)); },
    decal(kind, p, n, size, color) { if (!ok(p) || far(p) > 180) return; if (kind === 'scorch') marks.decal('puddle', p, n, size * .85, color); /* nothing burns here: what used to scorch now leaves a wet patch */ else marks.decal(kind, p, n, size, color); },
    shake(k, p) { if (!(k > 0)) return; if (p) { const d = far(p); k *= Math.max(0, 1 - d / (18 + k * 60)); } trauma = Math.min(1, trauma + k); },
    stick(o) { if (ok(o.pos) && far(o.pos) < 140) sticky.add(o.kind, o.pos, o.normal, o.size, o.color, o.life ?? 14, o.to ?? null); },
    flash(p, color, r, k, s) { glows.add(p, color, r, k, s); }, air(p, v, s = 1) { if (Number.isFinite(p.x + p.y + p.z)) recipes.air(p, v, s); },
    stats() { let live = debris.n + sticky.n, draws = 0, tris = marks.tris + debris.n * 20 + sticky.n * 80 + glows.n * 80, dropped = 0; for (const p of pools) { live += p.n; tris += p.n * 2; dropped += p.dropped; } for (const m of group.children) if (m.visible) draws++; return { live, draws, tris, dropped }; },
  };
  g.fx = api; g.scene.add(group);

  return {
    id: 'fx',
    /** Hidden until used, so their programs are built behind the loading screen instead of at the first skid or splash. */
    init() { (g as { shaders?: { warm(o: THREE.Object3D, scene?: THREE.Scene, later?: boolean): void } }).shaders?.warm(group, undefined, true); },
    start() { g.events.on('vehicleRemove', v => sticky.shed(v.object)); },
    update(dt) {
      uNow.value = g.time.now; recipes.density = DENSITY[g.settings.quality] ?? 1; trauma = Math.max(0, trauma - dt * 1.35); const w = g.env.uniforms.uWind.value; uBlow.value.set(w.x, 0, w.z).multiplyScalar(1.1); const l = uBlow.value.length(); if (l > 5) uBlow.value.multiplyScalar(5 / l); if (dt <= 0) return; ambient.update(dt);
      for (let i = emitters.length - 1; i >= 0; i--) {
        const e = emitters[i]; if (e.until < g.time.now) e.dead = true; if (e.kind === 'explosion') e.dir.y = Math.max(.2, 1 - .75 * (g.time.now - e.born) / 1.7); if (e.kind === 'fire' && (e.look -= dt) <= 0) { e.look = .4; e.shy = people(e.pos); if (e.glow) e.glow.k = e.shy ? 0 : .42; } if (e.dead) { emitters[i] = emitters[emitters.length - 1]; emitters.pop(); continue; } if (e.glow) { e.glow.x = e.pos.x; e.glow.y = e.pos.y + .5; e.glow.z = e.pos.z; } const d = far(e.pos); if (d > (RANGE[e.kind] ?? 110)) { e.last.copy(e.pos); continue; }
        e.acc += e.rate * dt * recipes.density * (d > 80 ? .5 : 1); const n = Math.min(12, e.acc | 0); if (n) { e.acc -= n; for (let k = 0; k < n; k++) { at.lerpVectors(e.last, e.pos, (k + 1) / n); recipes.emit(e.shy ? 'steam' : e.kind, at, e.aimed || e.dir.lengthSq() > 0 ? e.dir : null, 1, e.scale, e.color, true); } e.last.copy(e.pos); } if (e.acc > 2) e.acc = 0;
      }
    },
    late(dt) {
      const c = g.camera; eye.copy(c.position); look.set(0, 0, -1).applyQuaternion(c.quaternion); for (let i = 0; i < 4; i++) { const p = order[i]; p.update(uNow.value, uBlow.value, eye, look); meshes[i].geometry.instanceCount = p.n; meshes[i].visible = p.n > 0; } if (dt > 0) debris.update(dt); sticky.update(); glows.update(dt); marks.update();
    },
    dispose() { g.scene.remove(group); for (const p of pools) p.tex.dispose(); for (const m of group.children) { const q = m as THREE.Mesh; q.geometry.dispose(); (q.material as THREE.Material).dispose(); } },
  };
};
export default factory;
