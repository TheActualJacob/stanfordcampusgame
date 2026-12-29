/** Campus core landmarks: Main Quad, Memorial Church, Hoover Tower, Green Library, Art Gallery, Oval. Replaces the generic versions of these buildings. */
import { breathe } from '../../core/turn';
import * as THREE from 'three';
import type { Game, System, SystemFactory } from '../../core/types';
import { OX, OZ, TURN, groundOf, loc, wor } from './frame';
import { Builder, Solid } from './mesh';
import { Kit, type Column } from './kit';
import type { EavePiece } from './roof';
import { floorOf, quad } from './quad';
import { church } from './church';
import { hoover } from './hoover';
import { gallery, library, libraryCourt } from './library';
import { court } from './court';
import { decodeFigures, type Sculpt } from './figures';
import { art, mosaicSize } from './materials';
import { Cells } from './batch';
import { Field, balusterLevels, bloomLevels, columnItems, columnLevels, eaveItems, eaveLevels, type Item } from './instances';

/** Building ids drawn here. */
export const REPLACED = ['r35820', 'w836474099', 'w836474100', 'w836474101', 'w836474102', 'w836474103', 'w836474104', 'w836474105', 'w836474106', 'w836474107', 'w232805688', 'w232805680', 'w232805660', 'w1172347006', 'w232805678'];

/** Cell size in metres: small enough that only what is close gets full detail. */
const CELL = 44;
const factory: SystemFactory = (g: Game) => {
  for (const id of REPLACED) g.landmarks.replaces.add(id);
  const place = (id: string, name: string, u: number, v: number, heading?: number) => { const [x, z] = wor(u, v); g.landmarks.places.push({ id, name, x, z, heading }); };
  place('quad', 'Main Quad', 0, 0); place('memchu', 'Memorial Church', 0, 30, TURN + Math.PI / 2); place('memcourt', 'Memorial Court', 0, -82); place('hoover', 'Hoover Tower', 276, -116); place('green', 'Green Library', 196, 0); place('gallery', 'Art Gallery', 188, -130); place('oval', 'The Oval', 0, -271);
  const visuals = typeof document !== 'undefined' || g.params.get('landmarks') === 'full', root = new THREE.Group(), fields: Field[] = []; let cells: Cells | null = null; root.name = 'landmarks';
  return {
    id: 'landmarks',
    async init() {
      const gr = groundOf(g.map), F = floorOf(gr); root.position.set(OX, 0, OZ); root.rotation.y = -TURN; root.updateMatrixWorld(true); const solid = new Solid(), cols: Column[] = [], eaves: EavePiece[] = [], bal: Item[] = [], plants: Item[] = []; let figures: Record<string, Sculpt> = {};
      if (typeof document !== 'undefined') { const raw = g.settings.quality === 'high' || g.settings.quality === 'ultra', T = (n: string) => g.assets.tex(`assets/landmarks/${n}.webp`, { raw }); art.carve.value = T('carve'); art.mosaic.value = T('mosaic'); art.stained.value = T('stained'); mosaicSize.value.set(25.2, 21); try { figures = decodeFigures(await load(g.assets.url('assets/landmarks/figures.bin'))); } catch (e) { console.error('[landmarks] figures', e); } }
      const t0 = performance.now(), kits = new Map<string, Kit[]>(), scratch = new Solid();
      for (const level of visuals ? [0, 1, 2] : [1]) { const hi = level === 0;
        const kit = (name: string) => { let k = kits.get(name); if (!k) kits.set(name, (k = [new Kit(new Builder(true, scratch), name), new Kit(new Builder(false, solid), name), new Kit(new Builder(false, scratch, true), name)])); return k[level]; }, cell = (tag: string) => (u: number, v: number) => kit(`${tag}${Math.floor((u + 440) / CELL)},${Math.floor((v + 528) / CELL)}`), ev = hi ? eaves : [];
        const steps = [() => quad(cell('q'), () => ev, gr, F), () => church(kit('church'), ev, gr, F), () => hoover(kit('hoover'), gr), () => library(kit('library-old'), kit('library-new'), ev, gr), () => libraryCourt(kit('library-court'), gr), () => gallery(kit('gallery'), ev, gr), () => court(cell('c'), hi ? bal : [], hi ? plants : [], gr, g.map, figures)]; for (const f of steps) { f(); if (typeof document !== 'undefined') await breathe(); }
      }
      const v = new Float32Array(solid.v.length); for (let i = 0; i < v.length; i += 3) { const [x, z] = wor(solid.v[i], solid.v[i + 2]); v[i] = x; v[i + 1] = solid.v[i + 1]; v[i + 2] = z; } g.physics.addTrimesh(v, new Uint32Array(solid.i), { kind: 'static', surface: 'concrete', name: 'landmark' });
      if (!visuals) return; for (const k of kits.values()) cols.push(...k[0].cols); cells = new Cells(g, root, new Map([...kits].map(([n, k]) => [n, k.map(q => q.b)])));
      fields.push(new Field(g, root, columnItems(cols), columnLevels(), 'columns'), new Field(g, root, eaveItems(eaves), eaveLevels(), 'eaves'), new Field(g, root, bal, balusterLevels(), 'balusters'), new Field(g, root, plants, bloomLevels(), 'plants')); root.updateMatrixWorld(true); g.scene.add(root);
      if (g.params.has('lmlog')) console.log(`[landmarks] built in ${(performance.now() - t0).toFixed(0)} ms, collider ${solid.i.length / 3} tris, ${cells.cells.length} cells in ${cells.meshes.length} meshes, ${cols.length} columns, ${eaves.length} eave pieces, ${bal.length} balusters, ${plants.length} plants`);
    },
    update() { if (!cells) return; const c = g.camera.getWorldPosition(P), [u, v] = loc(c.x, c.z); for (const f of fields) f.update(c); cells.update(P.set(u, c.y, v)); },
    dispose() { root.removeFromParent(); for (const f of fields) f.dispose(); cells?.dispose(); },
    /** For tests: triangles switched on. */
    triangles: () => (cells?.triangles() ?? 0) + fields.reduce((a, f) => a + f.triangles(), 0),
  } as System & { triangles(): number };
};
const P = new THREE.Vector3(), load = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); };
export default factory;
