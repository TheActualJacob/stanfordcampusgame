/**
 * Building generator: pure functions from map data to vertex arrays. Runs in the browser, in workers and in Node; same input, same output.
 *   near  full relief, one mesh per material slot
 *   mid   plain walls that carry the window grid as attributes, real roof shape, every projecting part in plain form; two slots
 *   far   simplified outline and roof, towers and penthouses, one slot, tint only
 *   solid triangles for physics
 * All four start from the same `design`, so doors, windows, lights and volumes agree.
 */
import { canopy, stand } from './special';
import { balcony, canopies, driveLength, driveway, entranceSteps, innerOpenings, loggia, plate, porch, shopfront, solidCanopy, stairs, trimMid, trimSide, yardSide } from './details';
import { LOGGIA_WALL, planFacade, roomOf, storeys, type Facade } from './facade';
import { massing } from './massing';
import { drawFixtures, fixtures, solidFixtures, type Fix } from './rooftop';
import { castWall, drawVol, FAR_TONE, midWall, nearWall, solidVol, topOf, type Vol } from './volume';
import { ALL, BACK, FRONT, LEFT, MeshBuilder, RIGHT, shade, SolidBuilder } from './mesh';
import { SHOP_DOOR, untangle } from './openings';
import { buildRoof, planRoof, wallOf, type RoofPlan } from './roof';
import { Context, outline, readSite, type Site } from './site';
import { isSimple, orientedBox, simplify } from './poly';
import { pickStyle, type Style } from './styles';
import { S, SLOTS, Win, type Bld, type ChunkJob, type ChunkMesh, type Door, type Lod } from './types';

export interface Design { site: Site; style: Style; roof: RoofPlan; facade: Facade; doors: Door[]; /** Roof machines, planned on demand. */ fix?: Fix[] }
const fixOf = (d: Design) => (d.fix ??= fixtures(d.site, d.style, d.roof, d.facade.mass));

/** All decisions about one building, no triangles yet. */
export function design(b: Bld, ctx: Context): Design {
  const site = readSite(b, ctx), style = pickStyle(site), roof = planRoof(site, style), facade = planFacade(site, style, roof, ctx), doors: Door[] = [];
  for (const row of facade.sides) for (const p of row) {
    p.openings = untangle(p.openings, p.side.len); if (p.loggia && !p.openings.some(o => o.type === 'arch')) p.loggia = null; const s = p.side, put = (o: { s0: number; s1: number; b: number; type: string }, d: number) => { const c = (o.s0 + o.s1) / 2; doors.push({ building: b.id, x: s.x + s.dx * c - s.dz * d, y: o.b, z: s.z + s.dz * c + s.dx * d, heading: Math.atan2(s.dx, -s.dz), width: o.s1 - o.s0, kind: o.type === 'garage' ? 'garage' : o.type === 'shopdoor' ? 'shop' : s === site.front ? 'main' : 'side', ...(o.type === 'garage' && s === site.front ? { drive: driveLength(site, s.street) } : {}) }); };
    for (const o of p.openings) if (o.type === 'door' || o.type === 'garage' || o.type === 'shopdoor') put(o, o.type === 'shopdoor' ? -SHOP_DOOR : 0); if (p.loggia) for (const o of innerOpenings(site, style, p)) if (o.type === 'door') put(o, -p.loggia.depth);
  }
  if (doors.length && !doors.some(d => d.kind === 'main')) (doors.find(d => d.kind === 'shop') ?? doors[0]).kind = 'main'; return { site, style, roof, facade, doors };
}

function paint(m: MeshBuilder, d: Pick<Design, 'style' | 'site' | 'roof'>) { const { style: st, site } = d; m.tint[st.wall] = st.wallTint; m.tint[S.trim] = st.trimTint; m.tint[S.door] = st.doorTint; m.tint[S.metal] = st.metalTint; m.tint[S.fabric] = st.fabricTint; m.tint[S.glass] = [255, 255, 255]; if (st.wall !== S.concrete) m.tint[S.concrete] = st.cut === S.concrete ? st.trimTint : [190, 185, 175]; if (st.wall !== S.stone) m.tint[S.stone] = [186, 170, 142]; if (st.wall !== S.brick) m.tint[S.brick] = [139, 101, 87]; m.setId(0, st.wall, site.hash & 255, 0); m.side = -1; m.room = roomOf(site.b, st); m.blank(d.roof.wallTop); }

function near(m: MeshBuilder, d: Design, ctx: Context, job: ChunkJob) {
  const { site, style: st, roof, facade } = d, M = facade.mass; paint(m, d); if (st.form === 'canopy') return canopy(m, null, site, st, ctx, job, true); if (st.form === 'stand') return stand(m, null, site, st, 40, standFocus(site, job)); let count = 0; for (const row of facade.sides) for (const p of row) count += p.openings.length; const light = count > 420;
  for (const row of facade.sides) for (const p of row) {
    const w = wallOf(m, p.side); nearWall(m, w, st, p, site.base, roof.wallTop, light); if (p.loggia) loggia(m, null, w, site, st, p, light); m.side = -1; m.blank(roof.wallTop);
    trimSide(m, w, site, st, facade, p, roof, light); if (st.ground?.win.kind === Win.Shop && p.street) shopfront(m, w, site, st, facade, p, true); yardSide(m, w, site, st, facade, p, roof, true); canopies(m, w, site, st, facade, p, true); if (p.side === site.front) { porch(m, null, w, site, st, p, roof, ctx); driveway(m, w, site, p, ctx, true); }
  }
  for (const v of M.vols) { drawVol(m, v, 2, light); entranceSteps(m, null, v, site, ctx, true); } for (const q of M.plates) plate(m, q, st, 2); for (const q of M.stairs) stairs(m, null, q, st, true);
  m.side = 250; buildRoof(m, null, site, st, roof, true); paint(m, d); drawFixtures(m, st, fixOf(d), 2);
}

/** Shadow caster of the near level, position only: a small share of its triangles with the same shadow. */
function hull(m: MeshBuilder, d: Design, ctx: Context, job: ChunkJob) {
  const { site, style: st, roof, facade } = d, M = facade.mass; paint(m, d); if (st.form === 'canopy') return canopy(m, null, site, st, ctx, job, true); if (st.form === 'stand') return stand(m, null, site, st, 12, standFocus(site, job));
  for (const row of facade.sides) for (const p of row) {
    const w = wallOf(m, p.side), L = p.loggia; castWall(m, w, st, p, site.base, roof.wallTop, L && { s0: L.s0, s1: L.s1, y0: site.floor, y1: L.y1, t: LOGGIA_WALL }); if (L) { w.flat(st.wall, L.s0, L.s1, L.y1, -L.depth, 0, -1); w.face(st.wall, L.s0, L.s1, site.floor, L.y1, -L.depth); }
    trimMid(m, w, site, st, facade, p, roof); if (st.ground?.win.kind === Win.Shop && p.street) shopfront(m, w, site, st, facade, p, false); yardSide(m, w, site, st, facade, p, roof, false); canopies(m, w, site, st, facade, p, false); if (p.side === site.front) porch(m, null, w, site, st, p, roof, ctx, false);
  }
  for (const v of M.vols) drawVol(m, v, 1, true); for (const q of M.plates) plate(m, q, st, 1); for (const q of M.stairs) stairs(m, null, q, st, false); buildRoof(m, null, site, st, roof, false); drawFixtures(m, st, fixOf(d), 1);
}

/** Walls as few large quads; the shader finds window cells from uv, aGrid and aWin. */
function mid(m: MeshBuilder, d: Design, ctx: Context, job: ChunkJob) {
  const { site, style: st, roof, facade } = d, M = facade.mass; paint(m, d); m.id[1] = 250; m.tint[S.glass] = [44, 50, 54];
  if (st.form === 'canopy') return canopy(m, null, site, st, ctx, job, site.area > 120); if (st.form === 'stand') return stand(m, null, site, st, 10, standFocus(site, job));
  for (const row of facade.sides) for (const p of row) { const w = wallOf(m, p.side); midWall(m, w, st, p, site.base, roof.wallTop); m.blank(roof.wallTop); trimMid(m, w, site, st, facade, p, roof); if (st.ground?.win.kind === Win.Shop && p.street) shopfront(m, w, site, st, facade, p, false); yardSide(m, w, site, st, facade, p, roof, false); canopies(m, w, site, st, facade, p, false); if (p.side === site.front) { porch(m, null, w, site, st, p, roof, ctx, false); driveway(m, w, site, p, ctx, false); } }
  for (const v of M.vols) if (v.lod) { drawVol(m, v, 1, true); entranceSteps(m, null, v, site, ctx, false); } for (const q of M.plates) plate(m, q, st, 1); for (const q of M.stairs) stairs(m, null, q, st, false);
  m.id[0] = 0; m.id[1] = 250; buildRoof(m, null, site, st, roof, false); paint(m, d); m.id[1] = 250; drawFixtures(m, st, fixOf(d), 1);
}
/** Coarse shape for the horizon: small buildings become a box with their roof form, large ones keep their outline, towers and plant rooms. */
function far(m: MeshBuilder, b: Bld, ctx: Context) {
  if (b.area < 48 && b.h < 6) return; const site = readSite(b, ctx), st = pickStyle(site), glass = Math.round(255 * glassShare(st)), y0 = st.form === 'canopy' ? site.top - .5 : site.base; m.setId(0, 0, site.hash & 255, st.wall); m.tint[S.trim] = st.trimTint; m.tint[st.wall] = shade(st.wallTint, FAR_TONE[st.wall] ?? 1); m.room = glass; const box = orientedBox(site.rings[0]), fill = site.area / (box.w * box.d);
  if (b.area < 480 && site.rings.length === 1 && fill > .55 && b.h < 16) {
    const k = Math.sqrt(Math.max(.72, Math.min(1, fill * 1.06))), u = (box.w * k) / 2, v = (box.d * k) / 2, R = st.roof, pitched = (R.kind === 'hip' || R.kind === 'gable') && st.form !== 'canopy', e = pitched ? Math.min(.45, R.eave) : 0, rise = pitched ? Math.min((v + e) * R.slope, b.h * .45) : 0, q: Vol = { what: 'far', lod: 2, x: box.cx, z: -box.cy, dx: box.ux, dz: -box.uy, s0: -u, s1: u, d0: -v, d1: v, y0, y1: site.top - rise - (pitched ? .16 : 0), faces: FRONT | BACK | LEFT | RIGHT, st, roof: { kind: !pitched ? 'none' : R.kind === 'hip' ? 'hip' : 'side', slope: rise / (v + e || 1), eave: e, slot: R.slot, tint: R.tint }, sides: [], solid: false };
    const w = wallOf(m, q), H = q.y1; m.shell = false; w.face(st.wall, -u, u, y0, H, v, 1); w.face(st.wall, -u, u, y0, H, -v, -1); w.side(st.wall, -u, y0, H, -v, v, -1); w.side(st.wall, u, y0, H, -v, v, 1); drawVol(m, q, 0, true); return;
  }
  const tol = Math.min(2, .5 + Math.sqrt(b.area) * .035), rings0 = outline(b, .3, 1), c = rings0.slice(0, 1).concat(rings0.slice(1).filter(() => b.area > 1500)).map(r => simplify(r, tol, tol * 2.4)), rings = isSimple(c) ? c : rings0, big = b.area > 420 && st.form === 'block';
  if (big) { const rp = planRoof(site, st), M = massing(site, st, rp, storeys(site, st, rp), ctx); for (const v of M.vols) if (v.lod === 2) drawVol(m, v, 0, true); for (const q of M.plates) plate(m, q, st, 0); m.room = 0; drawFixtures(m, st, fixtures(site, st, rp, M, true), 0); m.room = glass; m.tint[st.wall] = shade(st.wallTint, FAR_TONE[st.wall] ?? 1); m.tint[S.trim] = st.trimTint; }
  const low = { ...site, rings, sides: outlineSides(rings) } as Site, light: Style = { ...st, roof: { ...st.roof, eave: 0, parapet: 0 } }; low.front = low.sides[0][site.front.i] ?? low.sides[0][0]; const roof = planRoof(low, light); if (st.form === 'canopy') { m.tint[S.roofing] = st.roof.tint; roof.kind = 'flat'; }
  for (const l of low.sides) for (const s of l) wallOf(m, s).face(st.wall, 0, s.len, y0, roof.kind === 'pitched' ? roof.y0 : roof.wallTop); m.room = 0; buildRoof(m, null, low, light, roof, false, true);
}
function outlineSides(rings: number[][]): Site['sides'] {
  const out = rings.map((r, k) => { const n = r.length / 2; return Array.from({ length: n }, (_, i) => { const j = (i + 1) % n, x = r[i * 2], z = -r[i * 2 + 1], ex = r[j * 2] - x, ez = -r[j * 2 + 1] - z, len = Math.hypot(ex, ez) || 1e-6; return { ring: k, i, x, z, dx: ex / len, dz: ez / len, len, turn0: 0, turn1: 0, blocked: [] as number[], lo: 0, hi: 0, street: 0, path: 0, facing: 0 }; }); });
  for (const l of out) l.forEach((s, i) => { const p = l[(i + l.length - 1) % l.length]; s.turn0 = p.turn1 = p.dz * s.dx - p.dx * s.dz; }); return out;
}
/** Part of a wall that is window, for the horizon. */
const glassShare = (st: Style) => { const w = st.rhythm.upper ?? st.win; return st.form === 'canopy' || st.form === 'stand' ? 0 : Math.min(.8, (w.w * (w.pair ? 2 : w.split ?? 1) * w.h) / (st.bay * st.fh)) * .66; };

function solids(q: SolidBuilder, d: Design, ctx: Context, job: ChunkJob) {
  const { site, style: st, roof, facade } = d; if (st.form === 'canopy') return canopy(null, q, site, st, ctx, job, true); if (st.form === 'stand') return stand(null, q, site, st, 24, standFocus(site, job));
  for (const row of facade.sides) for (const p of row) { const w = wallOf(null!, p.side), L = p.side.len; if (p.loggia) { for (const o of p.openings) if (o.type === 'arch') o.b = site.floor; loggia(null, q, w, site, st, p, false); q.quad(w, [0, p.loggia.y1, 0], [L, p.loggia.y1, 0], [L, roof.wallTop, 0], [0, roof.wallTop, 0]); } else { let a = 0; const T = roof.wallTop, B = site.base, piece = (b: number) => { if (b - a > .01) q.quad(w, [a, B, 0], [b, B, 0], [b, T, 0], [a, T, 0]); }; for (const o of p.openings.filter(o => o.type === 'shopdoor').sort((x, y) => x.s0 - y.s0)) { const d = -SHOP_DOOR; piece(o.s0); a = o.s1; q.quad(w, [o.s0, o.t, 0], [o.s1, o.t, 0], [o.s1, T, 0], [o.s0, T, 0]); q.quad(w, [o.s0, B, d], [o.s1, B, d], [o.s1, o.t, d], [o.s0, o.t, d]); for (const e of [o.s0, o.s1]) q.quad(w, [e, B, 0], [e, B, d], [e, o.t, d], [e, o.t, 0]); q.quad(w, [o.s0, o.b, d], [o.s1, o.b, d], [o.s1, o.b, 0], [o.s0, o.b, 0]); } piece(L); } if (p.side === site.front) porch(null, q, w, site, st, p, roof, ctx); solidCanopy(q, w, site, st, facade, p); for (const o of p.openings) if (o.type === 'balcony') { const y = o.b - .06, d = o.arch ? .8 : 1.35, a = o.s0 - .35, b = o.s1 + .35; q.quad(w, [a, y, 0], [b, y, 0], [b, y, d], [a, y, d]); q.quad(w, [a, y - .18, d], [b, y - .18, d], [b, y + 1.05, d], [a, y + 1.05, d]); } }
  buildRoof(null, q, site, st, roof.inner ? { ...roof, inner: null } : roof, false); const M = facade.mass; for (const v of M.vols) { solidVol(q, v); entranceSteps(null, q, v, site, ctx, true); } for (const x of M.stairs) stairs(null, q, x, st, false); solidFixtures(q, fixOf(d));
}
/** Middle of the pitch a stand belongs to: the centroid of the stands around it. */
function standFocus(site: Site, job: ChunkJob) { const o = job.around.filter(q => q.id !== site.b.id && q.bbox[2] - q.bbox[0] > 150 && q.bbox[0] <= site.b.cx && q.bbox[2] >= site.b.cx && q.bbox[1] <= site.b.cz && q.bbox[3] >= site.b.cz)[0] ?? job.fields?.find(f => Math.hypot(f.x - site.b.cx, f.z - site.b.cz) < f.r); return o ? 'bbox' in o ? { x: (o.bbox[0] + o.bbox[2]) / 2, z: (o.bbox[1] + o.bbox[3]) / 2 } : o : null; }

const builders: Partial<Record<Lod | 'cast', MeshBuilder>> = {};
const MID = SLOTS.map((_, i) => (i === S.tile || i === S.shingle || i === S.roofing || i === S.metal ? S.roofing : S.stucco)), ONE = SLOTS.map(() => S.stucco), /** The near level needs one mesh per material, not per slot; the slot travels in aId. */ NEAR = SLOTS.map((_, i) => (i <= S.panel ? S.stucco : i === S.door ? S.metal : i === S.shingle || i === S.roofing ? S.tile : i)), slotMap = (lod: Lod) => (lod === 'mid' ? MID : lod === 'far' ? ONE : null);
/** Builds one building into an existing builder. Used by tests and exporters. */
export function generateBuilding(b: Bld, job: ChunkJob, lod: Exclude<Lod, 'solid'> | 'cast', m = new MeshBuilder(0, 0, lod === 'mid')): MeshBuilder { const ctx = new Context(job); m.cast = lod === 'cast'; if (lod === 'cast') { m.map = ONE; hull(m, design(b, ctx), ctx, job); return m; } m.map = slotMap(lod); if (lod === 'far') far(m, b, ctx); else (lod === 'near' ? near : mid)(m, design(b, ctx), ctx, job); return m; }

const clock = () => (typeof performance === 'undefined' ? 0 : performance.now());
/** Builds every building of a chunk. A building that throws is skipped and logged, never the whole chunk. */
export function generateChunk(job: ChunkJob, lod: Lod): ChunkMesh {
  const t = clock(), ctx = new Context(job), doors: Door[] = [], win: number[] = []; let slots: ChunkMesh['slots'] = [], cast: ChunkMesh['cast'], solid: ChunkMesh['solid'], tris = 0;
  if (lod === 'solid') { const q = new SolidBuilder(); for (const b of job.buildings) try { const d = design(b, ctx); solids(q, d, ctx, job); doors.push(...d.doors); collectWindows(d, win); } catch (e) { console.error('building', b.id, e); } if (!q.empty) solid = q.finish(); tris = q.tris; }
  else {
    const m = (builders[lod] ??= new MeshBuilder(0, 0, lod === 'mid' || lod === 'near' ? lod : false)); m.map = lod === 'near' ? NEAR : slotMap(lod); m.reset(job.ox, job.oz);
    const shade = lod === 'near' ? (builders.cast ??= new MeshBuilder()) : null; if (shade) { shade.map = ONE; shade.cast = true; shade.reset(job.ox, job.oz); }
    const marks: number[][] = []; let next = job.parts?.[0] ?? 0; job.buildings.forEach((b, i) => { if (job.parts && lod === 'mid') while (i === next && marks.length < 3) { marks.push(m.marks()); next += job.parts[marks.length]; } try { if (lod === 'far') far(m, b, ctx); else { const d = design(b, ctx); (lod === 'near' ? near : mid)(m, d, ctx, job); if (shade) hull(shade, d, ctx, job); } } catch (e) { console.error('building', b.id, e); } });
    if (job.parts && lod === 'mid') while (marks.length < 4) marks.push(m.marks()); slots = m.finish(marks); tris = m.tris; if (shade?.tris) { const q = shade.finish()[0]; cast = { position: q.position, index: q.index }; }
  }
  return { key: job.key, lod, slots, cast, solid, doors, windows: win.length ? new Float32Array(win) : undefined, tris, ms: clock() - t };
}
function collectWindows(d: Design, out: number[]) { for (const row of [...d.facade.sides, ...d.facade.mass.vols.map(v => v.sides)]) for (const p of row) { const s = p.side, h = Math.atan2(s.dx, -s.dz); for (const o of p.openings) if ((o.type === 'window' || o.type === 'balcony') && o.win.kind !== Win.Deck) { const c = (o.s0 + o.s1) / 2; out.push(s.x + s.dx * c, (o.b + o.t) / 2, s.z + s.dz * c, h, o.s1 - o.s0, o.t - o.b, o.win.kind); } } }
