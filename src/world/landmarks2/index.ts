/**
 * Hand-modelled landmarks outside the Main Quad: White Plaza, stadium, museum, engineering quad, halls, the Dish, the station.
 * Every site is one builder function (sites/*.ts) run three times: colliders, near model, far model (one draw call). See docs/notes/landmarks2-visual.md.
 */
import * as THREE from 'three';
import type { Game, System, SystemFactory } from '../../core/types';
import { Builder } from './kit/builder';
import { reseed } from './kit/arch';
import { farMaterial, folding, folds, look } from './materials';
import { setLamps, type Lamp } from './lights';
import { SITES } from './sites/index';
import { sendAway } from '../../core/free';

export interface Live { update(dt: number, distance: number): void; dispose?(): void }
export interface Site {
  id: string; /** Origin and direction of the local x axis (heading, radians). */ x: number; z: number; yaw: number;
  /** Middle of the site in local x, z, and its radius: distances are measured from its edge. */ cx?: number; cz?: number; r: number;
  /** Detail distance beyond the edge. */ near?: number; /** Far model hidden beyond this (default: always drawn). */ hide?: number;
  /** Building ids this site draws instead of the generic buildings. */ replaces?: string[]; places?: { id: string; name: string; x: number; z: number; heading?: number }[];
  /** Draws everything into `b`. A generator is spread over several frames. */ build(b: Builder, g: Game): void | Iterable<void>;
  /** Moving parts, near only: water, flags, screens. */ live?(g: Game, group: THREE.Group): Live;
}
interface State { site: Site; near: THREE.Group | null; far: THREE.Mesh | null; live: Live | null; job: Iterator<void> | null; x: number; z: number; wanted: boolean; ready: boolean }

/** Detail distance by quality setting, and how far past it a near model is thrown away again. */
export const REACH: Record<string, number> = { low: .35, medium: .65, high: 1, ultra: 1.08 }; const KEEP = 900;

/** Parts that only near models have (tests/landmarks2.test.ts keeps this list honest). */
export const NEAR_ONLY = ['paintflat', 'sign', 'paint', 'standfloor', 'stepedge', 'leaf', 'dishmesh', 'bulbs'];

const factory: SystemFactory = (g: Game): System => {
  for (const s of SITES) { for (const id of s.replaces ?? []) g.landmarks.replaces.add(id); for (const p of s.places ?? []) if (!g.landmarks.places.some(q => q.id === p.id)) g.landmarks.places.push(p); }
  const root = new THREE.Group(); root.name = 'landmarks2'; const page = typeof document !== 'undefined', states: State[] = SITES.map(site => { const c = Math.cos(site.yaw), s = Math.sin(site.yaw), cx = site.cx ?? 0, cz = site.cz ?? 0; return { site, near: null, far: null, live: null, job: null, x: site.x + cx * c - cz * s, z: site.z + cx * s + cz * c, wanted: false, ready: false }; });
  const run = (site: Site, visual: boolean, lod: 0 | 1, spread = false) => { const b = new Builder(visual, lod, [site.x, 0, site.z], site.yaw); b.spread = spread; reseed(7919 + site.id.length * 131); return { b, it: site.build(b, g) }; };
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, st: State) => { const m = new THREE.Mesh(sendAway(geo), mat); m.position.set(st.x, 0, st.z); m.matrixAutoUpdate = false; m.updateMatrix(); return m; };

  const warmed = new Set<string>(), shape = new Map<string | null, THREE.BufferGeometry>();
  /** Hands the materials of the near models to the shader gate. The far model has the same parts, except for the paints that near models fold into one. */
  const hand = (st: State, b: Builder) => {
    const give = (k: string, geo: THREE.BufferGeometry) => { warmed.add(k); const l = look(g, k), m = mesh(geo, l.mat, st); m.receiveShadow = l.receive; m.castShadow = l.cast; (g as any).shaders?.warm(m, undefined, true); };
    for (const k of b.bufs.keys()) { const l = look(g, k); if (!shape.has(l.data)) shape.set(l.data, b.geometry(k, [st.x, 0, st.z], l.data)); if (!warmed.has(k) && !folds(k)) give(k, shape.get(l.data)!); }
    for (const k of NEAR_ONLY) { const t = shape.get(look(g, k).data); if (t && !warmed.has(k)) give(k, t); }
  };
  function buildFar(st: State) {
    const { b, it } = run(st.site, true, 1); if (it) for (const _ of it); if (page) hand(st, b); // programs built behind the loading screen, core/shaders.ts
    for (const k of [...b.bufs.keys()]) if (!look(g, k).far) b.bufs.delete(k);
    for (const [k, q] of b.bufs) if (look(g, k).data === 'aData') q.col.fill(1); // special data is not a colour
    const m = mesh(Builder.geometry(b.merged(k => look(g, k).far!), [st.x, 0, st.z], 'color'), farMaterial(g), st); m.castShadow = m.receiveShadow = true; m.name = `${st.site.id}:far`; st.far = m; root.add(m);
  }
  function* buildNear(st: State): Generator<void> {
    const { b, it } = run(st.site, true, 0, true); if (it) for (const _ of it) yield; yield* b.rest(); yield* folding(b); const group = new THREE.Group(); group.name = st.site.id; group.visible = false;
    for (const k of b.bufs.keys()) { const l = look(g, k), m = mesh(b.geometry(k, [st.x, 0, st.z], l.data), l.mat, st); m.castShadow = l.cast; m.receiveShadow = l.receive; m.renderOrder = l.order ?? 0; m.name = `${st.site.id}:${k}`; group.add(m); yield; }
    st.live = st.site.live?.(g, group) ?? null; root.add(group); st.near = group; st.ready = true; // core/shaders.ts shows each part once its program is built
  }
  const reach = (st: State) => Math.max(40, (st.site.near ?? 200) * (REACH[g.settings.quality] ?? 1));
  function drop(st: State) { st.live?.dispose?.(); st.near!.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); st.near!.removeFromParent(); st.near = st.live = null; st.ready = false; }
  let far: State[] = [];
  return {
    id: 'landmarks2',
    init() {
      const lamps: Lamp[] = []; for (const st of states) { const { b, it } = run(st.site, false, 0); if (it) for (const _ of it); lamps.push(...b.lamps); if (b.solidIdx.length) g.physics.addTrimesh(new Float32Array(b.solidPos), new Uint32Array(b.solidIdx), { kind: 'static' }); }
      if (!page) return; setLamps(lamps); g.scene.add(root); far = [...states];
    },
    start() { if (page) { const p = g.camera.position; for (const st of states) { const d = Math.hypot(p.x - st.x, p.z - st.z) - st.site.r; if (!st.near && d < reach(st)) for (const _ of buildNear(st)); } } },
    update(dt) {
      if (!page) return; const cam = g.camera.position, t0 = performance.now();
      while (far.length && performance.now() - t0 < 5) buildFar(far.shift()!);
      for (const st of states) {
        const d = Math.hypot(cam.x - st.x, cam.z - st.z) - st.site.r, near = reach(st); if (!st.near && !st.job && d < near + 160) st.job = buildNear(st); else if (st.near && st.ready && d > near + KEEP) drop(st);
        if (st.job && performance.now() - t0 < 6) { while (performance.now() - t0 < 6) if (st.job.next().done) { st.job = null; break; } }
        st.wanted = d < near + (st.wanted ? 12 : 0); const show = st.wanted && st.ready; if (st.near) st.near.visible = show; if (st.far) st.far.visible = !show && d < (st.site.hide ?? 1e9); if (show) st.live?.update(dt, Math.max(0, d));
      }
    },
    dispose() { for (const st of states) st.live?.dispose?.(); root.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); root.removeFromParent(); },
  };
};
export default factory;
