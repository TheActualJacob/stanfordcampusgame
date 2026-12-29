/**
 * Building generator: pure functions from map data to vertex arrays. Runs in the browser, in workers and in Node; same input, same output.
 *   near  full relief, one mesh per material slot
 *   mid   plain walls that carry the window grid as attributes, real roof shape; two slots
 *   far   simplified outline and roof, one slot, tint only
 *   solid triangles for physics
 */
import { drawOpening, untangle, wallPanels } from './openings';
import { canopy, stand } from './special';
import { entrances, innerOpenings, loggia, porch, roofFixtures, trimSide } from './details';
import { planFacade, sideNo, type Facade, type SidePlan } from './facade';
import { MeshBuilder, SolidBuilder, Wall } from './mesh';
import { buildRoof, planRoof, wallOf, type RoofPlan } from './roof';
import { Context, outline, readSite, type Site } from './site';
import { isSimple, simplify } from './poly';
import { pickStyle, type Style } from './styles';
import { S, SLOTS, Win, type Bld, type ChunkJob, type ChunkMesh, type Door, type Lod } from './types';

export interface Design { site: Site; style: Style; roof: RoofPlan; facade: Facade; doors: Door[] }

/** All decisions about one building, no triangles yet. */
export function design(b: Bld, ctx: Context): Design {
  const site = readSite(b, ctx), style = pickStyle(site), roof = planRoof(site, style), facade = planFacade(site, style, roof, ctx), doors: Door[] = [];
  for (const row of facade.sides) for (const p of row) {
    p.openings = untangle(p.openings, p.side.len); if (p.loggia && !p.openings.some(o => o.type === 'arch')) p.loggia = null; const s = p.side, put = (o: { s0: number; s1: number; b: number; type: string }, d: number) => { const c = (o.s0 + o.s1) / 2; doors.push({ building: b.id, x: s.x + s.dx * c - s.dz * d, y: o.b, z: s.z + s.dz * c + s.dx * d, heading: Math.atan2(s.dx, -s.dz), width: o.s1 - o.s0, kind: o.type === 'garage' ? 'garage' : o.type === 'shopdoor' ? 'shop' : s === site.front ? 'main' : 'side' }); };
    for (const o of p.openings) if (o.type === 'door' || o.type === 'garage' || o.type === 'shopdoor') put(o, 0); if (p.loggia) for (const o of innerOpenings(site, style, p)) if (o.type === 'door') put(o, -p.loggia.depth);
  }
  if (doors.length && !doors.some(d => d.kind === 'main')) (doors.find(d => d.kind === 'shop') ?? doors[0]).kind = 'main'; return { site, style, roof, facade, doors };
}

function paint(m: MeshBuilder, d: Design) { const { style: st, site } = d; m.tint[st.wall] = st.wallTint; m.tint[S.trim] = st.trimTint; m.tint[S.door] = st.doorTint; m.tint[S.metal] = st.metalTint; m.tint[S.fabric] = st.fabricTint; m.tint[S.glass] = [255, 255, 255]; if (st.wall !== S.concrete) m.tint[S.concrete] = [190, 185, 175]; if (st.wall !== S.stone) m.tint[S.stone] = [186, 170, 142]; if (st.wall !== S.brick) m.tint[S.brick] = [150, 92, 72]; m.setId(0, 0, site.hash & 255, 0); }

function near(m: MeshBuilder, d: Design, ctx: Context, job: ChunkJob) {
  const { site, style: st, roof, facade } = d; paint(m, d); if (st.form === 'canopy') return canopy(m, null, site, st, ctx, job, true); if (st.form === 'stand') return stand(m, null, site, st, 40, standFocus(site, job)); let count = 0; for (const row of facade.sides) for (const p of row) count += p.openings.length; const light = count > 420;
  for (const row of facade.sides) for (const p of row) {
    const w = wallOf(m, p.side), L = p.side.len, through = p.loggia ? p.openings.filter(o => o.type === 'arch') : []; for (const o of through) o.b = site.floor; wallPanels(w, st.wall, 0, L, site.base, roof.wallTop, p.openings); for (const o of p.openings) if (o.type !== 'arch' || !p.loggia) drawOpening(m, w, st, o, light);
    if (p.loggia) loggia(m, null, w, site, st, p, light); trimSide(m, w, site, st, facade, p, roof, light); entrances(m, w, site, st, facade, p); if (p.side === site.front) porch(m, null, w, site, st, p, roof, ctx);
  }
  buildRoof(m, null, site, st, roof, true); paint(m, d); m.tint[st.roof.slot] = st.roof.tint; roofFixtures(m, site, st, roof);
}

/** Walls as few large quads; the shader finds window cells from uv, aGrid and aWin. */
function mid(m: MeshBuilder, d: Design, ctx: Context, job: ChunkJob) {
  const { site, style: st, roof, facade } = d; paint(m, d); m.grid = [1, 1, 0, 0]; m.win = [0, 0, 0, 0]; m.id[3] = st.wall; const wall = (p: SidePlan) => {
    const w = wallOf(m, p.side), bands = [...p.bands].sort((a, b) => a.y0 - b.y0); m.id[1] = sideNo(p.side); let y = site.base; const strip = (y1: number) => { if (y1 - y > 1e-4) quadBand(m, w, st.wall, p.side.len, y, y1); y = y1; };
    bands.forEach((b, i) => { m.grid = [1, 1, 0, 0]; m.id[0] = 0; if (i === 0) strip(Math.min(b.y0, roof.wallTop)); m.grid = [b.bay, b.fh, b.n, b.floors]; m.win = [(b.w / b.bay) * 255, (b.sill / b.fh) * 255, Math.min(1, (b.sill + b.h) / b.fh) * 255, b.win.arch ? 255 : 0]; m.id[0] = b.win.kind | (b.index << 4); origin = [b.s0, b.y0]; const top = i < bands.length - 1 ? bands[i + 1].y0 : roof.wallTop; strip(Math.max(y, Math.min(top, roof.wallTop))); origin = [0, 0]; }); m.grid = [1, 1, 0, 0]; m.win = [0, 0, 0, 0]; m.id[0] = 0; strip(roof.wallTop); };
  if (st.form === 'canopy') canopy(m, null, site, st, ctx, job, site.area > 120); else if (st.form === 'stand') stand(m, null, site, st, 10, standFocus(site, job)); else { for (const row of facade.sides) for (const p of row) wall(p); m.id[0] = m.id[1] = 0; m.id[3] = st.roof.slot; buildRoof(m, null, site, st, roof, false); }
}
let origin: [number, number] = [0, 0];
function quadBand(m: MeshBuilder, w: Wall, slot: number, len: number, y0: number, y1: number) { const [s, y] = origin; m.quad(slot, w.wx(0, 0), y0, w.wz(0, 0), w.wx(len, 0), y0, w.wz(len, 0), w.wx(len, 0), y1, w.wz(len, 0), w.wx(0, 0), y1, w.wz(0, 0), w.nx, 0, w.nz, -s, y0 - y, len - s, y0 - y, len - s, y1 - y, -s, y1 - y); }

/** Coarse shape for the horizon. */
function far(m: MeshBuilder, b: Bld, ctx: Context) {
  if (b.area < 22 && b.h < 6) return; let tol = Math.min(1.6, .35 + Math.sqrt(b.area) * .03), rings = outline(b, .3, 1); const c = rings.slice(0, 1).concat(rings.slice(1).filter(() => b.area > 1500)).map(r => simplify(r, tol, tol * 2.2)); if (isSimple(c)) rings = c;
  const site = { ...readSite({ ...b, inset: 0 }, ctx) }, st = pickStyle(site), light = { ...st, roof: { ...st.roof, eave: 0, parapet: 0 } }; site.rings = rings; site.sides = rings.map((r, k) => { const n = r.length / 2; return Array.from({ length: n }, (_, i) => { const j = (i + 1) % n, x = r[i * 2], z = -r[i * 2 + 1], ex = r[j * 2] - x, ez = -r[j * 2 + 1] - z, len = Math.hypot(ex, ez) || 1e-6; return { ring: k, i, x, z, dx: ex / len, dz: ez / len, len, turn0: 0, turn1: 0, blocked: [], lo: 0, hi: 0, street: 0, path: 0, facing: 0 }; }); });
  for (const l of site.sides) l.forEach((s, i) => { const p = l[(i + l.length - 1) % l.length]; s.turn0 = p.turn1 = p.dz * s.dx - p.dx * s.dz; }); if (site.front.i >= site.sides[0].length) site.front = site.sides[0][0];
  const roof = planRoof(site, light); m.tint[st.wall] = st.wallTint; m.tint[S.trim] = st.trimTint; m.setId(0, 0, site.hash & 255, st.wall); const y0 = st.form === 'canopy' ? site.top - .5 : site.base; if (st.form === 'canopy') { m.tint[S.roofing] = st.roof.tint; roof.kind = 'flat'; }
  for (const l of site.sides) for (const s of l) wallOf(m, s).face(st.wall, 0, s.len, y0, roof.wallTop); buildRoof(m, null, site, light, roof, false);
}

function solids(q: SolidBuilder, d: Design, ctx: Context, job: ChunkJob) {
  const { site, style: st, roof, facade } = d; if (st.form === 'canopy') return canopy(null, q, site, st, ctx, job, true); if (st.form === 'stand') return stand(null, q, site, st, 24, standFocus(site, job));
  for (const row of facade.sides) for (const p of row) { const w = wallOf(null!, p.side), L = p.side.len; if (p.loggia) { for (const o of p.openings) if (o.type === 'arch') o.b = site.floor; loggia(null, q, w, site, st, p, false); q.quad(w, [0, p.loggia.y1, 0], [L, p.loggia.y1, 0], [L, roof.wallTop, 0], [0, roof.wallTop, 0]); } else q.quad(w, [0, site.base, 0], [L, site.base, 0], [L, roof.wallTop, 0], [0, roof.wallTop, 0]); if (p.side === site.front) porch(null, q, w, site, st, p, roof, ctx); }
  buildRoof(null, q, site, st, roof.inner ? { ...roof, inner: null } : roof, false);
}
/** Middle of the pitch a stand belongs to: the centroid of the stands around it. */
function standFocus(site: Site, job: ChunkJob) { const o = job.around.filter(q => q.id !== site.b.id && q.bbox[2] - q.bbox[0] > 150 && q.bbox[0] <= site.b.cx && q.bbox[2] >= site.b.cx && q.bbox[1] <= site.b.cz && q.bbox[3] >= site.b.cz)[0] ?? job.fields?.find(f => Math.hypot(f.x - site.b.cx, f.z - site.b.cz) < f.r); return o ? 'bbox' in o ? { x: (o.bbox[0] + o.bbox[2]) / 2, z: (o.bbox[1] + o.bbox[3]) / 2 } : o : null; }

const builders: Partial<Record<Lod, MeshBuilder>> = {};
const MID = SLOTS.map((_, i) => (i === S.tile || i === S.shingle || i === S.roofing || i === S.metal ? S.roofing : S.stucco)), ONE = SLOTS.map(() => S.stucco), slotMap = (lod: Lod) => (lod === 'mid' ? MID : lod === 'far' ? ONE : null);
/** Builds one building into an existing builder. Used by tests and exporters. */
export function generateBuilding(b: Bld, job: ChunkJob, lod: Exclude<Lod, 'solid'>, m = new MeshBuilder(0, 0, lod === 'mid')): MeshBuilder { const ctx = new Context(job); m.map = slotMap(lod); if (lod === 'far') far(m, b, ctx); else (lod === 'near' ? near : mid)(m, design(b, ctx), ctx, job); return m; }

const clock = () => (typeof performance === 'undefined' ? 0 : performance.now());
/** Builds every building of a chunk. A building that throws is skipped and logged, never the whole chunk. */
export function generateChunk(job: ChunkJob, lod: Lod): ChunkMesh {
  const t = clock(), ctx = new Context(job), doors: Door[] = [], win: number[] = []; let slots: ChunkMesh['slots'] = [], solid: ChunkMesh['solid'], tris = 0;
  if (lod === 'solid') { const q = new SolidBuilder(); for (const b of job.buildings) try { const d = design(b, ctx); solids(q, d, ctx, job); doors.push(...d.doors); collectWindows(d, win); } catch (e) { console.error('building', b.id, e); } if (!q.empty) solid = q.finish(); tris = q.tris; }
  else {
    const m = (builders[lod] ??= new MeshBuilder(0, 0, lod === 'mid')); m.map = slotMap(lod); m.reset(job.ox, job.oz);
    for (const b of job.buildings) try { if (lod === 'far') far(m, b, ctx); else (lod === 'near' ? near : mid)(m, design(b, ctx), ctx, job); } catch (e) { console.error('building', b.id, e); }
    slots = m.finish(); tris = m.tris;
  }
  return { key: job.key, lod, slots, solid, doors, windows: win.length ? new Float32Array(win) : undefined, tris, ms: clock() - t };
}
function collectWindows(d: Design, out: number[]) { for (const row of d.facade.sides) for (const p of row) { const s = p.side, h = Math.atan2(s.dx, -s.dz); for (const o of p.openings) if (o.type === 'window' && o.win.kind !== Win.Deck) { const c = (o.s0 + o.s1) / 2; out.push(s.x + s.dx * c, (o.b + o.t) / 2, s.z + s.dz * c, h, o.s1 - o.s0, o.t - o.b, o.win.kind); } } }
