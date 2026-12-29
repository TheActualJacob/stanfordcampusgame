import * as THREE from 'three'; import RAPIER from '@dimforge/rapier3d-compat'; import { G, groups } from '../../core/physics'; import type { Game, SystemFactory } from '../../core/types'; import { ChunkStreamer, type Chunk } from '../../core/streaming'; import { Batch } from './batch'; import { ALIAS, KINDS, KIND } from './kinds'; import { loadPool } from './models'; import { loadTextures } from './material'; import { lookOf } from './looks';
import { stripAt } from '../../core/mapdata'; import { Plan, type Put, type Sig } from './layout/plan'; import { streets } from './layout/street'; import { index, Local, steps, type Index } from './layout/area'; import { PropPhysics, quatOf, type Prop } from './physics'; import { wireMaterial, wireMesh } from './wires'; import { lampAt, Lights, type LampAt } from './lights';
/**
 * Street furniture, signs, fences, bikes and everything else that stands around. See docs/notes/props-visual.md.
 * layout/ decides what stands where (deterministic), batch.ts draws it, physics.ts lets it fly.
 */
const REACH = { low: 190, medium: 300, high: 430, ultra: 540 }, DETAIL = { low: .45, medium: .7, high: 1, ultra: 1.35 }, LIGHTS = { low: 0, medium: 2, high: 4, ultra: 6 }, _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
interface Loaded { props: Prop[]; ids: number[]; signals: { id: number; s: Sig }[]; lamps: LampAt[]; wires: THREE.Mesh | null; pools: THREE.Mesh | null; /** pools of lamps that burn by day */ always?: THREE.Mesh | null }
interface Job { L: Local; todo: (() => void)[]; done(v: Loaded): void; c: Chunk }

const factory: SystemFactory = (g: Game) => {
  const batch = new Batch(KINDS as any), plan = new Plan(g.map), browser = typeof document !== 'undefined', Q = g.settings.quality, placed: Prop[] = [], jobs: Job[] = []; let idx: Index | null = null, wire: THREE.Material | null = null, warm = 4, sigT = 0;
  /** Debug switches for tools/perf.mjs: proplights=0..8, propshadow=0. */
  const lights = new Lights(g, browser ? +(g.params.get('proplights') ?? LIGHTS[Q]) : 0), phys = new PropPhysics(g, batch, function* () { yield placed; for (const e of stream.loaded.values()) yield e.v.props; });

  /** Creates the instance; parents must come before their children. */
  function spawn(p: Put, made: Map<Put, Prop>, v: Loaded): Prop | null {
    const k = KIND.get(p.k); if (!k) { console.warn('[props] unknown kind', p.k); return null; } const id = batch.alloc(batch.ids.get(p.k)!); if (id < 0) return null; v.ids.push(id); batch.look(id, p.rect ? { ...lookOf(p.k, p.seed, p), rect: p.rect } : lookOf(p.k, p.seed, p)); if (p.sig) v.signals.push({ id, s: p.sig });
    if (p.on) { const o = made.get(p.on); if (!o || !p.at) { batch.hide(id, true); return null; } const m = new THREE.Matrix4().compose(new THREE.Vector3(p.at[0], p.at[1], p.at[2]), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -p.at[3]), new THREE.Vector3(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1)); batch.setMatrix(id, _m.multiplyMatrices(batch.getMatrix(o.id, new THREE.Matrix4()), m)); o.kids.push({ id, m }); return null; }
    const raw = p.y !== undefined || p.k === 'manhole', y = p.y ?? floor(p, g.map.top(p.x, p.z)) + (p.dy ?? 0), o: Prop = { id, k, x: p.x, y, z: p.z, h: p.h, roll: p.roll ?? 0, sx: p.sx ?? 1, sy: p.sy ?? 1, sz: p.sz ?? 1, kids: [], raw, settled: false, dy: p.dy ?? 0, cols: null, body: null, home: null, rest: 0, age: 0, gone: false, lamp: null, again: 0, dead: false, tint: lookOf(p.k, p.seed, p).tint };
    if (p.roll) batch.setMatrix(id, _m.compose(_p.set(p.x, y, p.z), quatOf(p.h, p.roll, _q), _s)); else batch.place(id, p.x, y, p.z, p.h, o.sx, o.sy, o.sz, p.rise ?? 0); o.lamp = lampAt(p.k, p.x, y, p.z, p.h, p.seed); if (o.lamp) v.lamps.push(o.lamp); made.set(p, o); v.props.push(o); return o;
  }
  /** Landmark sites bring their own lamps, tables and walls. Their colliders exist from the start, so anything of ours that would stand inside one is left out. */
  const atSite = (p: Put) => g.landmarks.places.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 170), BOX = new RAPIER.Cuboid(.4, .5, .4), PANELS = /^(wall|fence)_/, theirs = (c: RAPIER.Collider) => !(g.physics.tagOf(c)?.ref as Prop | undefined)?.kids;
  const blocked = (p: Put) => {
    if (p.y === undefined && g.map.cuts.some(c => stripAt(c, p.x, p.z, true, .45))) return true; // nothing stands in the open ramp of an underpass
    const r = KIND.get(p.k)!.r, panel = PANELS.test(p.k); if ((p.y !== undefined && !panel) || r > 6 || !atSite(p)) return false; const e = Math.max(.12, Math.min(1.1, r * .6)), b = BOX.halfExtents; if (panel) { b.x = .5; b.y = .3; b.z = .12; } else { b.x = b.z = e; b.y = .5; } // a wall panel gives way only where its middle stands in a balustrade or wall of the site
    const q = Math.sin(-p.h / 2), w = Math.cos(-p.h / 2); return !!g.physics.world.intersectionWithShape({ x: p.x, y: panel ? (p.y ?? g.map.top(p.x, p.z)) + .55 : g.map.top(p.x, p.z) + .95, z: p.z }, { x: 0, y: q, z: 0, w }, BOX, undefined, groups(0xffff, G.STATIC), undefined, undefined, theirs);
  };
  /** Sites lay their own paving on the terrain, so near one the floor counts and not the map. The player need not be close: this also holds for things seen from afar. */
  const floor = (p: Put, y: number) => { if (!atSite(p)) return y; const f = g.physics.groundY(p.x, p.z, y, .6); return f !== null && f > y + .005 && f < y + .6 ? f : y; };
  function finish(j: Job) {
    const v: Loaded = { props: [], ids: [], signals: [], lamps: [], wires: null, pools: null }, made = new Map<Put, Prop>(); for (const list of [plan.buckets[j.c.key], j.L.out]) for (const p of list) if (p.on || !blocked(p)) spawn(p, made, v);
    if (browser) { v.wires = wireMesh([...plan.spans[j.c.key], ...j.L.spans], (wire ??= wireMaterial(g))); if (v.wires) g.scene.add(v.wires); v.pools = lights.poolMesh(v.lamps, g.map); if (v.pools) g.scene.add(v.pools); v.always = lights.poolMesh(v.lamps, g.map, true); if (v.always) { v.always.visible = true; g.scene.add(v.always); } } phys.dirty(); j.done(v);
  }
  const stream = new ChunkStreamer<Loaded>({ radius: REACH[Q], margin: 60, concurrency: 3, load: c => new Promise<Loaded>(done => { const L = new Local(plan, c); jobs.push({ L, todo: steps(L, idx!), done, c }); }), unload: v => { for (const p of v.props) phys.forget(p); for (const i of v.ids) batch.remove(i); for (const m of [v.wires, v.pools, v.always]) if (m) { g.scene.remove(m); m.geometry.dispose(); } phys.dirty(); } });
  const work = (ms: number) => { const t = performance.now(); while (jobs.length && performance.now() - t < ms) { const j = jobs[0], f = j.todo.shift(); try { f?.(); } catch (e) { console.error('[props] layout', e); } if (!j.todo.length) { jobs.shift(); finish(j); } } };

  function place(kind: string, x: number, z: number, heading = 0) {
    const id = ALIAS[kind] ?? kind; if (!KIND.has(id)) { console.warn('[props] unknown kind', kind); return { remove() {} }; }
    const v: Loaded = { props: [], ids: [], signals: [], lamps: [], wires: null, pools: null }, o = spawn({ k: id, x, z, h: heading, seed: Math.abs(Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1 }, new Map(), v); if (!o) return { remove() {} }; placed.push(o); if (g.ground.ready(x, z, 2)) phys.settle(o); phys.dirty();
    return { remove() { const i = placed.indexOf(o); if (i < 0) return; placed.splice(i, 1); phys.forget(o); for (const q of v.ids) batch.remove(q); } };
  }
  const api = { place, kinds: [...KIND.keys()], stats: () => ({ ...batch.stats, count: batch.count, chunks: stream.loaded.size, jobs: jobs.length, lamps: plan.lamps.length, ...phys.stats() }), batch, plan, phys, stream }; g.props = api;
  g.events.on('gadgetHit', e => { if (e.pos) phys.blast(e.pos, /foam|water|paint|snow/i.test(e.id) ? 1.1 : 2.6, 6, e.by); });

  return {
    id: 'props',
    async init() {
      const plans = (async () => { let t = performance.now(); for (const _ of streets(plan)) if (browser && performance.now() - t > 10) { await new Promise(r => setTimeout(r, 0)); t = performance.now(); } idx = index(plan); })(); if (!browser) return plans;
      const [pool, tex] = await Promise.all([loadPool(g.assets.url('assets/props/props.bin')), loadTextures(g.renderer, p => g.assets.url(p), Q === 'low', Q === 'high' || Q === 'ultra', g.assets.maxAniso), plans]); batch.reach = DETAIL[Q]; batch.shadowReach = Math.min(1.2, DETAIL[Q]); batch.attach(g, pool, tex); if (g.params.get('propshadow') === '0') batch.meshes[0].castShadow = false; lights.setFar(plan.lamps, g.map, REACH[Q]);
    },
    fixed(dt) { phys.fixed(dt); }, postFixed(dt) { phys.postFixed(dt); },
    update(dt) {
      if (!idx) return; stream.update(g.focus.x, g.focus.z); warm -= dt; work(warm > 0 ? 14 : 2.5); phys.update(g.time.alpha); const night = g.env.night; if (browser) { lights.update(dt, function* () { for (const e of stream.loaded.values()) yield* e.v.lamps; }); for (const e of stream.loaded.values()) if (e.v.pools) e.v.pools.visible = night > .25; }
      if ((sigT -= dt) <= 0) { sigT = .2; for (const e of stream.loaded.values()) for (const q of e.v.signals) { const s = g.ai.signal(q.s.node, q.s.edge); batch.state(q.id, q.s.ped ? (s === 'red' ? 3 : 1) : s === 'red' ? 1 : s === 'yellow' ? 2 : 3); } }
    },
    late() { if (!browser) return; g.camera.updateMatrixWorld(); batch.update(g.camera); },
  };
};
export default factory;
