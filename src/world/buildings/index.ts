/** Buildings: streams generated chunks round the focus. See docs/notes/buildings.md. */
import { sendAway } from '../../core/free';
import * as THREE from 'three';
import { CHUNKS } from '../../core/mapdata';
import { ChunkStreamer, chunkAt, type Chunk } from '../../core/streaming';
import type { SystemFactory } from '../../core/types';
import type RAPIER from '@dimforge/rapier3d-compat';
import './api';
import { Catalog, TILE, TILES } from './catalog';
import { WORLD } from '../../core/mapdata';
import { Pool } from './pool';
import { createMaterials, type BuildingMaterials } from './materials';
import { design } from './generate';
import { Context } from './site';
import { FarField } from './farfield';
import { outskirtsGroup, SEEN } from './outskirts';
import { porchDoors, porchGeometry, porchMaterial } from './porchlights';
import { S, type ChunkMesh, type Door, type Lod, type SlotMesh } from './types';

export const TUNING = { /** Full detail within this distance of a tile (128 m); shrinks when the budget is spent. */ nearRadius: 140, midRadius: 650, solidRadius: 330, /** Triangles of all levels together. */ budget: 900_000, margin: 32 };
/** Factors on the near radius, mid radius and budget per quality setting. */
const QUALITY = { low: [.45, .55, .45], medium: [.7, .75, .65], high: [1, 1, 1], ultra: [1.2, 1.25, 1.35] } as const;
interface Loaded { meshes: THREE.Mesh[]; tris: number; /** Mid: which quarters are hidden because near detail stands there (bits), triangles per quarter. */ mask?: number; quarter?: number[] }
interface Solid { collider: RAPIER.Collider | null; doors: Door[]; windows?: Float32Array; /** light of the lamps beside front doors */ porch?: THREE.Mesh | null }

export function toGeometry(s: SlotMesh): THREE.BufferGeometry {
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(s.position, 3)); q.setAttribute('normal', new THREE.BufferAttribute(s.normal, 4, true)); q.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2)); q.setAttribute('color', new THREE.BufferAttribute(s.color, 4, true)); q.setAttribute('aId', new THREE.BufferAttribute(s.aId, 4));
  if (s.aGrid) q.setAttribute('aGrid', new THREE.BufferAttribute(s.aGrid, 4)); if (s.aWin) q.setAttribute('aWin', new THREE.BufferAttribute(s.aWin, 4, true)); if (s.aOrg) q.setAttribute('aOrg', new THREE.BufferAttribute(s.aOrg, 3)); if (s.aTrim) q.setAttribute('aTrim', new THREE.BufferAttribute(s.aTrim, 4, true)); q.setIndex(new THREE.BufferAttribute(s.position.length / 3 < 65536 ? new Uint16Array(s.index) : s.index, 1)); return sendAway(q);
}
/** A mesh that only the shadow pass draws: the main pass finds an empty draw range. */
const caster = (position: Float32Array, index: Uint32Array): THREE.Mesh => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(position, 3)); q.setIndex(new THREE.BufferAttribute(position.length / 3 < 65536 ? new Uint16Array(index) : index, 1)); sendAway(q); q.setDrawRange(0, 0); const m = new THREE.Mesh(q, UNSEEN); m.castShadow = true; m.onBeforeShadow = () => q.setDrawRange(0, Infinity); m.onAfterShadow = () => q.setDrawRange(0, 0); return m; };
const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const distance = (c: Chunk, x: number, z: number) => Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1));

const factory: SystemFactory = g => {
  // Without a DOM (tests, servers) only colliders and doors are needed; ?buildings=full forces everything.
  const visuals = typeof document !== 'undefined' || g.params.get('buildings') === 'full', root = new THREE.Group(); root.name = 'buildings';
  let catalog: Catalog, pool: Pool, mats: BuildingMaterials, far: FarField | null = null, skipped = -1, epoch = 0; let porchMat: THREE.Material | null = null, edge: THREE.Group | null = null; const doorCache = new Map<string, Door[]>(), cost = new Map<number, number>();
  const all = Array.from({ length: CHUNKS * CHUNKS }, (_, k) => chunkAt(k % CHUNKS, (k / CHUNKS) | 0));

  /** One level per tile. Checked every frame: async loads land in any order. */
  const pickLevels = () => {
    for (const [k, m] of mid.loaded) { let mask = 0; for (let q = 0; q < 4; q++) { const n = near.get(Catalog.tile(k, q)); if (n) mask |= 1 << q; } if (mask === m.v.mask) continue; m.v.mask = mask; for (const o of m.v.meshes) cut(o, mask); }
    for (const [k, v] of near) { const on = mid.loaded.has(Catalog.chunkOf(k)); for (const o of v.meshes) o.visible = on; } if (far) for (const c of all) far.show(c.key, !mid.loaded.has(c.key));
  };
  /** Leaves out the quarters in the mask. A whole mesh is one draw call, a partial one is one per run of quarters. */
  const cut = (o: THREE.Mesh, mask: number) => { const g = o.geometry, ends = o.userData.ends as number[], mat = o.userData.mat as THREE.Material; o.visible = mask !== 15; g.clearGroups(); if (!mask || mask === 15) { o.material = mat; return; } let from = 0, open = -1; for (let q = 0; q < 4; q++) { if (mask & (1 << q)) { if (open >= 0 && from > open) g.addGroup(open, from - open, 0); open = -1; } else if (open < 0) open = from; from = ends[q]; } if (open >= 0 && from > open) g.addGroup(open, from - open, 0); o.material = [mat]; if (!g.groups.length) o.visible = false; };
  const build = (lod: Lod, prio: number, c: Chunk) => pool.run(lod, prio, () => catalog.job(c.key));
  const place = (r: ChunkMesh, c: { x0: number; z0: number }, name: string, pick: (slot: number) => THREE.Material): Loaded => ({ tris: r.tris, quarter: [0, 1, 2, 3].map(q => r.slots.reduce((a, s) => a + (s.ends ? (s.ends[q] - (q ? s.ends[q - 1] : 0)) / 3 : 0), 0)), meshes: r.slots.map(s => { const mat = pick(s.slot), m = new THREE.Mesh(toGeometry(s), mat); m.userData.ends = s.ends; m.userData.mat = mat; m.position.set(c.x0, 0, c.z0); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.name = `buildings-${name}-${s.slot}`; root.add(m); return m; }) });
  const drop = (v: Loaded) => { for (const m of v.meshes) { root.remove(m); m.geometry.dispose(); } };
  const mid = new ChunkStreamer<Loaded>({ radius: TUNING.midRadius, margin: TUNING.margin, concurrency: 3, unload: drop, load(c) { if (!catalog.chunks[c.key].length) return { meshes: [], tris: 0 }; const e = epoch, end = (r: ChunkMesh) => (e !== epoch ? { meshes: [], tris: 0 } : place(r, c, `mid-${c.key}`, s => (s === S.roofing ? mats.roof : mats.facade))), r = build('mid', distance(c, g.focus.x, g.focus.z) < 200 ? 1 : 2, c); return r instanceof Promise ? r.then(end) : end(r); } });
  // near detail: like ChunkStreamer, but for quarters of a chunk, so far fewer triangles lie outside the radius
  const near = new Map<number, Loaded>(), wait = new Set<number>(), tiles = Array.from({ length: TILES * TILES }, (_, k) => { const x0 = WORLD.x0 + (k % TILES) * TILE, z0 = WORLD.z0 + ((k / TILES) | 0) * TILE; return { key: k, cx: 0, cz: 0, x0, z0, x1: x0 + TILE, z1: z0 + TILE } as Chunk; }); let nearRadius = TUNING.nearRadius; const scale = () => QUALITY[g.settings?.quality as keyof typeof QUALITY] ?? QUALITY.high;
  const streamNear = (x: number, z: number) => {
    for (const [k, v] of near) if (distance(tiles[k], x, z) > nearRadius + TUNING.margin) { near.delete(k); drop(v); } if (wait.size >= 2) return; let best: Chunk | null = null, bd = nearRadius; for (const t of tiles) { const d = distance(t, x, z); if (d < bd && !near.has(t.key) && !wait.has(t.key)) { bd = d; best = t; } } if (!best) return;
    const k = best.key, chunk = chunkAt((k % TILES) >> 1, ((k / TILES) | 0) >> 1), e = epoch; if (!catalog.tiles[k].length) { near.set(k, { meshes: [], tris: 0 }); return; } wait.add(k); const end = (r: ChunkMesh) => { if (e !== epoch) return; wait.delete(k); cost.set(k, r.tris); const v = place(r, chunk, `near-${k}`, s => mats.near[s]); if (v.meshes[0]) (g as any).shaders?.warmLike('buildings', v.meshes[0], mats.near); for (const m of v.meshes) m.castShadow = false; if (r.cast) { const m = caster(r.cast.position, r.cast.index); m.position.set(chunk.x0, 0, chunk.z0); m.matrixAutoUpdate = false; m.updateMatrix(); m.name = `buildings-cast-${k}`; root.add(m); v.meshes.push(m); } near.set(k, v); }, r = pool.run('near', 1, () => catalog.job(chunk.key, catalog.tiles[k])); r instanceof Promise ? r.then(end, err => { console.error('[buildings] near', k, err); if (e === epoch) wait.delete(k); }) : end(r);
  };
  const lampLight = (doors: Door[], c: Chunk): THREE.Mesh | null => {
    if (!visuals || !porchMat) return null; const q = porchGeometry(porchDoors(doors, id => g.map.buildingById.get(id)), (x, z) => g.map.top(x, z), c.x0, c.z0); if (!q) return null; const m = new THREE.Mesh(q, porchMat); m.position.set(c.x0, 0, c.z0); m.matrixAutoUpdate = false; m.updateMatrix(); m.renderOrder = -1; m.visible = false; m.raycast = () => {}; m.name = `buildings-porch-${c.key}`; root.add(m); return m; };
  const solid = new ChunkStreamer<Solid>({ radius: TUNING.solidRadius, margin: 64, concurrency: 3, unload(v) { if (v.collider) g.physics.removeCollider(v.collider); if (v.porch) { root.remove(v.porch); v.porch.geometry.dispose(); } },
    load(c) { if (!catalog.chunks[c.key].length) return { collider: null, doors: [] }; const e = epoch, end = (r: ChunkMesh): Solid => ({ collider: r.solid && e === epoch ? g.physics.addTrimesh(r.solid.verts, r.solid.indices, { kind: 'static', name: 'building' }) : null, doors: r.doors, windows: r.windows, porch: e === epoch ? lampLight(r.doors, c) : null }), r = build('solid', 0, c); return r instanceof Promise ? r.then(end) : end(r); } });

  const guess = (k: number) => catalog.tiles[k].reduce((a, b) => a + Math.min(30000, 900 + b.area * 4), 0);
  /** Largest near radius whose tiles fit the budget next to everything else; tiles never built are estimated from their buildings. */
  const fitRadius = (x: number, z: number) => { const [kn, , kb] = scale(), most = TUNING.nearRadius * kn; let left = TUNING.budget * kb - (far?.tris ?? 0); for (const m of mid.loaded.values()) left -= m.v.tris; const c = tiles.map(q => ({ q, d: distance(q, x, z) })).filter(q => q.d < most + TUNING.margin).sort((a, b) => a.d - b.d); for (const { q, d } of c) { const m = mid.loaded.get(Catalog.chunkOf(q.key)); left -= (cost.get(q.key) ?? guess(q.key)) - (m?.v.quarter?.[((q.key / TILES) & 1) * 2 + (q.key & 1)] ?? 0); if (left < 0 && d > 0) return Math.min(most, Math.max(1, d - TUNING.margin - 1)); } return most; };
  /** Triangles and draw calls of one mid chunk as shown. */
  const shown = (v: Loaded) => { let t = v.tris, dc = 0; if (v.mask) for (let q = 0; q < 4; q++) if (v.mask & (1 << q)) t -= v.quarter?.[q] ?? 0; for (const m of v.meshes) if (m.visible) dc += m.geometry.groups.length || 1; return [t, dc]; };

  /** (Re)starts everything when the landmark skip list is first known or changes. */
  const reset = () => {
    skipped = g.landmarks.replaces.size; epoch++; catalog = new Catalog(g.map, g.landmarks.replaces); doorCache.clear(); cost.clear(); for (const [k, e] of mid.loaded) { drop(e.v); mid.loaded.delete(k); } for (const v of near.values()) drop(v); near.clear(); wait.clear(); for (const [k, e] of solid.loaded) { if (e.v.collider) g.physics.removeCollider(e.v.collider); if (e.v.porch) { root.remove(e.v.porch); e.v.porch.geometry.dispose(); } solid.loaded.delete(k); }
    if (!visuals) return; far?.dispose(); const f = (far = new FarField(root, mats.far)), e = epoch, keys = all.filter(c => catalog.chunks[c.key].length); let next = 0; const parts: ChunkMesh[] = []; // the horizon goes last and never blocks nearer work
    const pull = (): void => { const c = keys[next++]; if (!c) return; const r = build('far', 10, c), end = (q: ChunkMesh) => { if (e !== epoch) return; parts.push(q); if (parts.length === keys.length) f.build(parts); else pull(); }; r instanceof Promise ? r.then(end, err => { console.error('[buildings] far', c.key, err); end({ key: c.key, lod: 'far', slots: [], doors: [], tris: 0, ms: 0 }); }) : farSync.push(() => end(r)); }; for (let i = 0; i < 4; i++) pull();
  };
  const farSync: (() => void)[] = [];

  g.buildings = {
    doors(id) { let d = doorCache.get(id); if (d) return d; const b = catalog?.byId.get(id); if (!b) return []; const job = catalog.job(Math.max(0, catalog.chunks.findIndex(c => c.includes(b))), [b]); d = design(b, new Context(job)).doors.sort((p, q) => +(q.kind === 'main') - +(p.kind === 'main')); doorCache.set(id, d); return d; },
    doorsNear(x, z, r) { const o: { d: Door; q: number }[] = []; for (const { c, v } of solid.loaded.values()) if (distance(c, x, z) < r + 130) for (const d of v.doors) { const q = Math.hypot(d.x - x, d.z - z); if (q <= r) o.push({ d, q }); } return o.sort((a, b) => a.q - b.q).map(e => e.d); },
    windowsNear(x, z, r) { const o: number[][] = []; for (const { c, v } of solid.loaded.values()) if (v.windows && distance(c, x, z) < r + 130) for (let i = 0; i < v.windows.length; i += 7) if (Math.hypot(v.windows[i] - x, v.windows[i + 2] - z) <= r) o.push([...v.windows.subarray(i, i + 7)]); return o; },
    ready: (x, z, r = 0) => skipped >= 0 && solid.ready(x, z, r),
    roofTop(id) { const b = catalog?.byId.get(id); return b ? Math.max((b.lo + b.hi) / 2, b.hi - b.h * .4) + b.h : null; },
    stats() { let nt = 0, mt = 0, ct = 0, dc = far?.ready ? 1 : 0; for (const v of near.values()) { nt += v.tris; dc += v.meshes.length; for (const m of v.meshes) if (m.castShadow) ct += m.geometry.index!.count / 3; } for (const e of mid.loaded.values()) { const [t, n] = shown(e.v); mt += t; dc += n; } return { near: near.size, mid: mid.loaded.size, far: far?.chunks ?? 0, solid: solid.loaded.size, nearTris: nt, castTris: ct, midTris: mt, farTris: far?.tris ?? 0, drawCalls: dc, nearRadius, pending: pool?.pending ?? 0 }; },
  };

  let tick = 0;
  return {
    id: 'buildings',
    init() { pool = new Pool(visuals ? Math.max(1, Math.min(3, (globalThis.navigator?.hardwareConcurrency ?? 4) - 2)) : 0); if (visuals) { mats = createMaterials(g); porchMat = porchMaterial(g); g.scene.add(root); root.add((edge = outskirtsGroup(g.map, mats.far))); } },
    start() { reset(); },
    update() {
      const { x, z } = g.focus; if (g.landmarks.replaces.size !== skipped) reset(); solid.update(x, z); if (!visuals) return; if (edge) { const p = g.camera.position; for (const m of edge.children) m.visible = Math.hypot(m.position.x - p.x, m.position.z - p.z) < SEEN; } for (const { c, v } of solid.loaded.values()) if (v.porch) v.porch.visible = g.env.night > .2 && distance(c, x, z) < 230;
      if (tick++ % 15 === 0) { mid.radius = TUNING.midRadius * scale()[1]; nearRadius = fitRadius(x, z); } streamNear(x, z); mid.update(x, z); farSync.splice(0, 2).forEach(f => f()); pickLevels();
    },
    dispose() { epoch++; pool.dispose(); for (const e of mid.loaded.values()) drop(e.v); for (const v of near.values()) drop(v); for (const e of solid.loaded.values()) if (e.v.collider) g.physics.removeCollider(e.v.collider); far?.dispose(); mats?.dispose(); porchMat?.dispose(); edge?.children.forEach(m => (m as THREE.Mesh).geometry.dispose()); g.scene.remove(root); delete g.buildings; },
  };
};
export default factory;
