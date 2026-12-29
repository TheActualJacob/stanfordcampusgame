/** Who lives where. The map is cut into 64 m cells; what each holds follows from its ground, trees and roofs and never changes, so every player finds the same residents. */
import { WORLD } from '../core/mapdata'; import { hash, rng, type Rng } from '../core/rng';
import { Bird, type Nest } from './birds'; import type { Critter, Ctx, Group } from './critter'; import type { Perch } from './land'; import { SPECIES, type Species } from './species'; import { Squirrel } from './squirrels';
const CELL = 64, N = WORLD.size / CELL, T = { x: 0, y: 0, z: 0, r: 0, top: 0 };
export interface Resident { sp: Species; x: number; z: number; r: number; n: number; seed: number; nest: Nest; group: Group | null; /** not before this time: its animals were just taken away */ after: number; /** finds the exact place when its animals are about to appear */ site?: () => void; make?: (c: Ctx, sp: Species, g: Group, seed: number) => Critter & { begin(): void } }
interface Cell { x: number; z: number; list: Resident[] }
/** What a cell is made of, in shares of its ground. */
export interface Habitat { grass: number; paved: number; wet: number; wild: boolean; trees: number[]; climb: number[]; lawn: [number, number][]; hard: [number, number][]; houses: number; tall: string[]; flowers: [number, number][] }
export class Population {
  private cells = new Map<number, Cell>(); readonly groups: Group[] = []; readonly all: Critter[] = []; /** animals at most */ limit = 96; /** residents of the whole map: herds, soaring birds, whoever roams */ readonly far: Resident[] = []; density = 1; private scan = 0; enabled = true; reach = 1;
  constructor(private c: Ctx) {}
  habitat(cx: number, cz: number): Habitat {
    const { land, g } = this.c, m = g.map, x0 = WORLD.x0 + cx * CELL, z0 = WORLD.z0 + cz * CELL, h: Habitat = { grass: 0, paved: 0, wet: 0, wild: false, trees: [], climb: [], lawn: [], hard: [], houses: 0, tall: [], flowers: land.flowersNear(x0 + 32, z0 + 32, 40) }; const Q = 7;
    for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const x = x0 + (i + .5 + .3 * Math.sin(i * 9 + j * 5)) * CELL / Q, z = z0 + (j + .5 + .3 * Math.cos(i * 7 + j * 3)) * CELL / Q, s = land.surface(x, z); if (s === 'water') { h.wet++; continue; } if (m.buildingAt(x, z)) continue; const road = m.onEdge(x, z, 0b1_0111_1111, 1.2); if (s === 'grass' || s === 'turf' || s === 'dirt') { if (!road) { h.grass++; h.lawn.push([x, z]); } } else if (!road && (s === 'concrete' || s === 'brick')) { h.paved++; h.hard.push([x, z]); } }
    h.grass /= Q * Q; h.paved /= Q * Q; h.wet /= Q * Q; for (const a of m.areasAt(x0 + 32, z0 + 32)) if (a.kind === 'meadow' && /Foothills|Coyote/.test(a.name ?? '') || a.kind === 'farm') h.wild = true;
    land.treesNear(x0 + 32, z0 + 32, 34, i => { h.trees.push(i); if (land.trunk(i, 1, T) && T.r > .12 && T.top > 2.6) h.climb.push(i); }); for (const b of m.buildingGrid.query(x0, z0, x0 + CELL, z0 + CELL)) { if (b.part || b.cx < x0 || b.cx > x0 + CELL || b.cz < z0 || b.cz > z0 + CELL) continue; if (b.use === 'house') h.houses++; else if (b.h > 4.5 && b.area > 150) h.tall.push(b.id); } return h;
  }
  /** Residents of a cell. Pure: only the map and the cell's number decide. */
  private settle(cx: number, cz: number): Cell {
    const { land } = this.c, x = WORLD.x0 + (cx + .5) * CELL, z = WORLD.z0 + (cz + .5) * CELL, r = rng(hash(`wl${cx},${cz}`)), H = this.habitat(cx, cz), list: Resident[] = []; const nests = new Map<string, Nest>();
    const some = (lam: number) => { let n = 0, p = Math.exp(-lam), s = p; const u = r(); while (u > s && n < 9) { n++; p *= lam / n; s += p; } return n; }, add = (id: string, x: number, z: number, rad: number, n: number, nest: Nest = { perches: [], spots: [] }) => { if (n > 0) list.push({ sp: SPECIES[id], x, z, r: rad, n, seed: r.int(1 << 30), nest, group: null, after: 0 }); };
    const green: Nest = { perches: [], spots: H.lawn }, town: Nest = { perches: [], spots: H.hard.length > 3 ? H.hard : [...H.hard, ...H.lawn] }; void nests;
    const trees = [...H.trees].sort((a, b) => a - b); for (let k = 0; k < 14 && trees.length; k++) { const i = trees[Math.floor(r() * trees.length)], n = land.branches(i), top = land.branch(i, 0), b = n > 1 ? land.branch(i, 1 + Math.floor(r() * (n - 1))) : null; if (top && r() < .5) green.perches.push(top); if (b) green.perches.push(b); }
    (green as any).lazy = (town as any).lazy = { x, z, tall: H.tall, seed: r() * 7 };
    const nc = H.climb.length, lam = Math.min(3.4, nc * .3) * Math.min(1, H.grass * 2.6) * (H.wild ? .12 : 1); if (nc) { const n = some(lam), t = [...H.climb].sort((a, b) => land.s[b] - land.s[a])[Math.floor(r() ** 1.7 * nc)]; add('squirrel', land.x[t], land.z[t], 9, Math.min(4, n)); }
    if (H.lawn.length > 3) { const p = r.pick(H.lawn); if (!H.wild) add('robin', p[0], p[1], 16, some(1.5 * H.grass), green); add('jay', p[0], p[1], 20, Math.min(2, some(Math.min(.7, H.trees.length * .08))), green); const q = r.pick(H.lawn); if (r() < .34 * Math.min(1, H.grass * 2)) add('crow', q[0], q[1], 7, 2 + r.int(6), green); }
    if (H.hard.length > 2 && (H.tall.length || H.paved > .3)) { const p = r.pick(H.hard); if (r() < .3 + H.paved) add('pigeon', p[0], p[1], 3.2, 4 + r.int(9), town); if (r() < .12 + .2 * H.paved) { const q = r.pick(H.hard); add('gull', q[0], q[1], 7, 2 + r.int(4), town); } }
    this.extra?.(H, cx, cz, x, z, r, list, add, green, town); return { x, z, list };
  }
  /** Further kinds, added by index.ts. */
  extra: ((H: Habitat, cx: number, cz: number, x: number, z: number, r: Rng, list: Resident[], add: (id: string, x: number, z: number, rad: number, n: number, nest?: Nest) => void, green: Nest, town: Nest) => void) | null = null;
  /** Perches that need rays are found when the first bird moves in. */
  private furnish(n: Nest) { const l = (n as any).lazy as { x: number; z: number; tall: string[]; seed: number } | undefined; if (!l || (n as any).done) return; (n as any).done = true; const { land } = this.c, p: Perch[] = []; land.wires(l.x, l.z, 45, p); while (p.length > 14) p.splice(Math.floor(l.seed * 3) % p.length, 1); land.tops(l.x, l.z, 34, 26, l.seed, p); for (const id of l.tall.slice(0, 3)) land.roofs(id, p, 5); n.perches.push(...p); }
  update(dt: number) {
    void dt; const { c } = this, f = c.g.focus, R = 170 * this.reach, cx = Math.floor((f.x - WORLD.x0) / CELL), cz = Math.floor((f.z - WORLD.z0) / CELL), k = Math.ceil(R / CELL); let best = -1, bd = R; for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { const a = cx + i, b = cz + j; if (a < 0 || b < 0 || a >= N || b >= N) continue; const key = b * N + a; if (this.cells.has(key)) continue; const d = Math.hypot(WORLD.x0 + (a + .5) * CELL - f.x, WORLD.z0 + (b + .5) * CELL - f.z); if (d < bd) { bd = d; best = key; } } if (best >= 0) this.cells.set(best, this.settle(best % N, Math.floor(best / N)));
    if (this.cells.size > 60) for (const [key, e] of this.cells) if (Math.hypot(e.x - f.x, e.z - f.z) > R + 130 && e.list.every(q => !q.group)) this.cells.delete(key);
    if ((this.scan -= dt) > 0) return; this.scan = .12; let born = 0; const tod = c.g.env.tod, wet = c.g.env.wet;
    for (const q of this.known()) {
      const d = Math.hypot(q.x - f.x, q.z - f.z), range = q.sp.range * this.reach; if (q.group) { if (!q.group.members.length) { this.drop(q); q.after = c.now + 90; } else if (d > range * 1.35 + 12 && q.group.members.every(m => !m.seen || m.dist > range)) this.drop(q); else if (d > 40 && q.sp.hours(tod) < .02 && q.group.members.every(m => !m.seen)) this.drop(q); continue; }
      if (!this.enabled || d > range || c.now < q.after || born > 1 || this.all.length >= this.limit) continue; const share = q.sp.hours(tod) * (1 + (q.sp.wet - 1) * wet) * this.density, n = Math.min(q.n + 2, Math.floor(q.n * share + (q.seed % 97) / 97)); if (n < 1) { q.after = c.now + 25; continue; } if (!c.g.ground.ready(q.x, q.z, 6)) continue; born++; q.site?.(); this.birth(q, n);
    }
  }
  birth(q: Resident, n: number) { const c = this.c; if (q.sp.perch) this.furnish(q.nest); if (q.group) return q.group; const g: Group = { id: `${q.sp.id}${q.seed}`, sp: q.sp, x: q.x, z: q.z, r: q.r, members: [], seed: q.seed, next: c.now + 15 + (q.seed % 40), mode: 0, data: q.nest }; q.group = g; this.groups.push(g); for (let i = 0; i < n && this.all.length < this.limit; i++) { const seed = (q.seed + i * 7919) >>> 0, a = q.make ? q.make(c, q.sp, g, seed) : q.sp.id === 'squirrel' ? new Squirrel(c, q.sp, g, seed) : new Bird(c, q.sp, g, seed); a.begin(); if (a.gone) continue; g.members.push(a); this.all.push(a); } return g; }
  private drop(q: Resident) { const g = q.group!; for (const m of g.members) this.remove(m, false); g.members.length = 0; this.groups.splice(this.groups.indexOf(g), 1); q.group = null; }
  onRemove: (m: Critter) => void = () => {};
  remove(m: Critter, fromGroup = true) { m.gone = true; m.leave(); this.onRemove(m); const i = this.all.indexOf(m); if (i >= 0) this.all.splice(i, 1); if (fromGroup) { const k = m.group.members.indexOf(m); if (k >= 0) m.group.members.splice(k, 1); } }
  /** Residents known so far, for where(). */
  *residents() { yield* this.known(); }
  private *known() { yield* this.far; for (const e of this.cells.values()) yield* e.list; }
  clear() { for (const q of this.known()) if (q.group) this.drop(q); this.cells.clear(); }
}
