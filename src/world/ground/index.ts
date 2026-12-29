/**
 * Ground system: terrain, roads, paths, kerbs, markings, areas, water and bridges. Installs g.ground.
 * Geometry comes from the pure generator in gen/ (workers in the browser, inline in Node); looks live in materials.ts.
 */
import * as THREE from 'three';
import { WORLD, CHUNKS } from '../../core/mapdata';
import { G } from '../../core/physics';
import { ChunkStreamer, type Chunk } from '../../core/streaming';
import type { Quality, SystemFactory } from '../../core/types';
import { makeSource, type ChunkGeometry, type GroundSource, type Lod } from './gen/chunk';
import { writeDecks } from './gen/decks';
import { farTerrain } from './gen/far';
import { Grass } from './grass';
import { createLooks, type GroundLooks } from './materials';
import { mergeDry } from './merge';
import { packMap, type SlimMap } from './gen/slim';
import { GroundPool } from './pool';
import { SurfaceIndex } from './query';
import { THRIFT } from '../../core/thrift';

/** Streaming radii in metres: full detail (with colliders) and coarse surfaces. While radius + margin stays below 256 the near set is never more than 3×3 chunks. */
export const NEAR: Record<Quality, number> = { low: THRIFT.low.ground, medium: THRIFT.medium.ground, high: THRIFT.high.ground, ultra: THRIFT.ultra.ground };
export const NEAR_MARGIN = 30;
const MID: Record<Quality, number> = { low: 500, medium: 750, high: 1000, ultra: 1400 };
/** Everything within this distance of the start point is loaded before the game begins. */
const START_RADIUS = 90;

/** Nothing reads a chunk's arrays once the GPU has them. */
function release(this: THREE.BufferAttribute) { (this as { array: unknown }).array = new (this.array.constructor as Uint8ArrayConstructor)(0); }

/** Seen by the shadow maps only. */
const SHADE = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, transparent: true });

interface Loaded { group: THREE.Group | null; colliders: import('@dimforge/rapier3d-compat').Collider[] }

const factory: SystemFactory = g => {
  const headless = typeof document === 'undefined', q = g.settings.quality ?? 'high';
  let source: GroundSource | null = null, slim: SlimMap | null = null;
  // decks go back to the map so that traffic following edge.y stays on them
  const local = () => { if (!source) { if (!headless) slim = packMap(g.map); source = makeSource(g.map); writeDecks(g.map, source.net); } return source; };
  let surfaces: SurfaceIndex | null = null; const index = () => (surfaces ??= new SurfaceIndex(g.map, local().net));
  let looks: GroundLooks | null = null, grass: Grass | null = null, pool: GroundPool | null = null, far: { mesh: THREE.Mesh; full: Uint32Array; per: number } | null = null;
  const root = new THREE.Group(); root.name = 'ground';

  function build(c: ChunkGeometry): THREE.Group | null {
    if (headless || !looks) return null; const group = new THREE.Group(); group.position.set(c.x0, 0, c.z0); group.userData.curbs = c.curbs;
    const coarse = c.lod === 1; for (const m of coarse ? mergeDry(c.meshes) : c.meshes) {
      const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(m.position, 3)); b.setAttribute('normal', new THREE.BufferAttribute(m.normal, 4, true)); if (m.uv.length) b.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2)); b.setAttribute('color', new THREE.BufferAttribute(m.color, 4, true)); b.setIndex(new THREE.BufferAttribute(m.index, 1)); b.computeBoundingSphere(); for (const a of [...Object.values(b.attributes), b.index!] as THREE.BufferAttribute[]) a.onUpload(release);
      const mesh = new THREE.Mesh(b, coarse && m.layer !== 'water' ? looks.distant : looks.materials[m.layer]); mesh.renderOrder = coarse ? 2 : 1; /* after the opaque world, so that ground behind trees and walls is not shaded */ mesh.receiveShadow = true; mesh.castShadow = false; mesh.matrixAutoUpdate = false; mesh.name = m.layer; if (!coarse && m.uv.length) (g as any).shaders?.warmLike('ground', mesh, Object.values(looks.materials));
      // under the grass; the flag keeps N8AO from drawing it a second time
      if (m.layer === 'paint' || m.layer === 'water') { mesh.renderOrder = -2; mesh.userData.treatAsOpaque = true; }
      group.add(mesh);
    }
    if (c.shade) { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(c.shade, 3)); b.computeBoundingSphere(); const mesh = new THREE.Mesh(b, SHADE); mesh.castShadow = true; mesh.name = 'shade'; mesh.matrixAutoUpdate = false; mesh.userData.treatAsOpaque = true; group.add(mesh); } // the lid and walls of an underpass keep the sun out
    group.updateMatrixWorld(true); group.matrixAutoUpdate = false; root.add(group); if (c.lod === 0) looks.fields.add(group); return group;
  }
  const loader = (lod: Lod) => async (c: Chunk): Promise<Loaded> => finish(await pool!.generate(c, lod), c);
  function finish(geo: ChunkGeometry, c: Chunk): Loaded {
    const colliders: Loaded['colliders'] = []; if (geo.collider) colliders.push(g.physics.addTrimesh(geo.collider.verts, geo.collider.indices, { kind: 'ground', surface: 'concrete', name: 'kerb' }, G.GROUND)); if (geo.walls) colliders.push(g.physics.addTrimesh(geo.walls.verts, geo.walls.indices, { kind: 'static', surface: 'concrete', name: 'wall' }));
    if (geo.lod === 0) index().warm(c.x0, c.z0, c.x1, c.z1);
    const group = build(geo); dirty = true; return { group, colliders };
  }
  function unload(v: Loaded) { for (const c of v.colliders) g.physics.removeCollider(c); if (v.group) { looks?.fields.remove(v.group); root.remove(v.group); for (const m of v.group.children) (m as THREE.Mesh).geometry.dispose(); } dirty = true; }

  let dirty = false, near!: ChunkStreamer<Loaded>, mid: ChunkStreamer<Loaded> | null = null;
  /** Shows one level per chunk: near over mid over the far sheet. */
  function arrange() {
    dirty = false; const cover = new Uint8Array(CHUNKS * CHUNKS); for (const k of near.loaded.keys()) cover[k] = 1;
    if (mid) for (const [k, e] of mid.loaded) { if (e.v.group) e.v.group.visible = !near.loaded.has(k); cover[k] = 1; }
    if (far) { const ix = far.mesh.geometry.index!, a = ix.array as Uint32Array; for (let k = 0; k < cover.length; k++) { const o = k * far.per, hide = cover[k] === 1, hidden = a[o] === 0 && a[o + 1] === 0 && a[o + 2] === 0; if (hide === hidden) continue; if (hide) a.fill(0, o, o + far.per); else a.set(far.full.subarray(o, o + far.per), o); ix.addUpdateRange(o, far.per); ix.needsUpdate = true; } }
  }

  g.ground = {
    height: (x, z) => g.map.height(x, z),
    normal(x, z, out = new THREE.Vector3()) { const e = 0.5; return out.set(g.map.height(x - e, z) - g.map.height(x + e, z), 2 * e, g.map.height(x, z - e) - g.map.height(x, z + e)).normalize(); },
    surfaceAt: (x, z, y) => index().surfaceAt(x, z, y),
    waterAt: (x, z) => index().waterAt(x, z),
    ready: (x, z, r = 0) => !!near && near.ready(x, z, r),
  };

  return {
    id: 'ground',
    async init() {
      local();
      pool = new GroundPool(() => slim!, local); slim = null; near = new ChunkStreamer<Loaded>({ radius: NEAR[q], margin: NEAR_MARGIN, concurrency: pool.width, load: headless ? c => finish(pool!.generate(c, 0) as ChunkGeometry, c) : loader(0), unload });
      if (!headless) {
        looks = await createLooks(g, local().net); grass = new Grass(g, looks); g.scene.add(root, grass.group); const f = farTerrain(g.map), b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(f.position, 3)); b.setAttribute('normal', new THREE.BufferAttribute(f.normal, 3)); b.setAttribute('uv', new THREE.BufferAttribute(f.uv, 2)); b.setIndex(new THREE.BufferAttribute(f.index.slice(), 1));
        const mesh = new THREE.Mesh(b, looks.distant); mesh.name = 'far'; mesh.renderOrder = 3; mesh.frustumCulled = false; mesh.receiveShadow = false; root.add(mesh); far = { mesh, full: f.index, per: f.perChunk }; mid = new ChunkStreamer<Loaded>({ radius: MID[q], margin: 96, concurrency: pool.width, load: loader(1), unload });
      }
      // wait for the ground under the start point so nobody spawns over a hole
      const t0 = performance.now(), { x, z } = g.focus; while (!near.ready(x, z, START_RADIUS) && performance.now() - t0 < 30000) { near.update(x, z); g.loading.report('ground', 0.2 + 0.7 * Math.min(1, near.loaded.size / 4), 'Laying roads'); if (!headless) await new Promise(r => setTimeout(r, 8)); }
      arrange(); if (looks) { const f = looks.fields, first = () => f.redraw(x, z), gate = (g as { shaders?: { prepare(f: () => void): Promise<void> } }).shaders; if (gate) await gate.prepare(first); else first(); } // nine programs, built together
    },
    update() {
      const { x, z } = g.focus; near.update(x, z); if (mid && near.ready(x, z, 120)) mid.update(x, z); if (dirty) arrange(); else surfaces?.work(); if (looks) { looks.update(); grass!.update(); }
    },
    dispose() { pool?.dispose(); if (near) for (const e of near.loaded.values()) unload(e.v); if (mid) for (const e of mid.loaded.values()) unload(e.v); g.scene.remove(root); if (grass) { g.scene.remove(grass.group); grass.dispose(); } looks?.dispose(); },
  };
};
export default factory;
