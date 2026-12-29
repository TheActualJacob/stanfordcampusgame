import type { EdgeHit, RoadEdge } from '../../core/mapdata';
import { G } from '../../core/physics';
import type { Ctx } from '../context';
import { isDrive, reverse } from './graph';
import { crosses, type Route, type RouteOptions, type Wall } from './router';

/** What was found along one path. */
interface Look { /** null: people can get through */ walls: Wall[] | null; /** ways round pillars and corners that stand in the path */ round: Round[]; /** which of the three lines (left, middle, right, seen from a to b) are free all along */ free: number; /** look again after this time */ until: number }
/** The finished buildings system says whether its colliders are loaded; the baseline does not. */
interface Streamed { ready?(x: number, z: number, r?: number): boolean }
/** Leave the path at `lo`, walk these points and be back on it at `hi`. Metres from node a. */
export interface Round { lo: number; hi: number; pts: { x: number; z: number }[] }
interface Stop { s: number; off: number; x: number; y: number; z: number }
interface Point { x: number; y?: number; z: number }

/** Radius of the ball that is swept along a path, its height above the floor (what is lower is stepped over), distance between stops, and how far off the middle the two outer lines are. */
const BALL = 0.27, HEIGHT = 0.76, STEP = 2.5, ASIDE = 0.75;
/** Distance between stops on stairs, and what is too high to step up. */
const FINE = 0.17, LEDGE = 0.44;
const NONE: readonly Round[] = [], NEXT = [[1, 0], [0, 1], [0, -1], [-1, 0]];
const LEFT = 1, MIDDLE = 2, RIGHT = 4, ALL = 7;
/** A way round something: how long it may be along the path, how far to the side, and the grid it is searched on. */
const LONG = 9, WIDE = 3, GRID = 0.6;
/** Room to leave beside it, if there is that much. */
const ROOM = 0.5;
/** Rounds of finding a way and checking it, and how many paths are looked at for that at once. The rest follows while walking. */
const ROUNDS = 10, AT_ONCE = 6;
/** Paths this close to the player are looked at in advance, one per frame, and again when the player has moved on. */
const AHEAD = 170, MOVED = 40;

/**
 * Mapped footpaths sometimes run through real walls: footprints are simplified, and arcades and doors are drawn as plain lines. This
 * looks along a path with the physics engine the first time somebody wants to use it, and remembers where the walls are.
 */
export class Passages {
  private looks = new Map<number, Look>();
  /** For measurements: paths looked at, and milliseconds spent. */
  readonly stats = { looks: 0, ms: 0 };
  constructor(private ctx: Ctx) {}

  /** The walls across a path, null if there are none, undefined while the buildings around it are not loaded. */
  walls(i: number): Wall[] | null | undefined { return this.look(i)?.walls; }
  /** Only what is known already. Costs nothing. */
  known = (i: number): Wall[] | null => this.looks.get(i)?.walls ?? null;
  /** Is there a wall ahead of somebody who is `s` metres along directed edge `d`, before `end`? */
  ahead(d: number, s = 0, end = Infinity): boolean { return hits(this.look(d >> 1)?.walls, d, s, end, this.ctx.g.map.edges[d >> 1].len); }
  /** Where to leave a path for a moment, in the order they come. */
  rounds(i: number): readonly Round[] { return this.looks.get(i)?.round ?? NONE; }
  /** Bring a sideways offset (to the right of directed edge `d`) to a line that is free of walls and pillars. */
  offset(d: number, off: number): number {
    const free = this.looks.get(d >> 1)?.free ?? ALL;
    if (free === ALL || !free) return off;
    const right = d & 1 ? LEFT : RIGHT, left = d & 1 ? RIGHT : LEFT, want = off > 0.35 ? right : off < -0.35 ? left : MIDDLE;
    if (free & want) return off;
    return free & MIDDLE ? 0 : free & right ? ASIDE : -ASIDE;
  }

  /** Get to know the surroundings of the player before anybody asks. Once per frame. */
  tick(mask: number) {
    const { ctx } = this, { map } = ctx.g, f = ctx.focus;
    if (Math.hypot(f.x - this.last.x, f.z - this.last.z) > MOVED || (!this.queue.length && ctx.now > this.again)) {
      this.last = { x: f.x, z: f.z }; this.again = ctx.now + 5;
      this.queue = [...map.edgeGrid.query(f.x - AHEAD, f.z - AHEAD, f.x + AHEAD, f.z + AHEAD)].filter(e => mask & (1 << e.cls) && !this.looks.has(e.i)).map(e => ({ i: e.i, d: map.project(e, f.x, f.z).dist })).filter(q => q.d < AHEAD).sort((a, b) => b.d - a.d).map(q => q.i);
    }
    const i = this.queue.pop();
    if (i !== undefined) this.look(i);
  }
  private queue: number[] = []; private last = { x: 1e9, z: 1e9 }; private again = 0; private most = 0;

  private look(i: number): Look | undefined {
    const old = this.looks.get(i), { ctx } = this;
    if (old && ctx.now < old.until) return old;
    const e = ctx.g.map.edges[i], loaded = this.loaded(e), t0 = performance.now();
    if (!loaded) return old;
    const l = this.sweep(e);
    // a wall is a wall; that there is none only counts if everything was there to be hit
    if (loaded === 'perhaps' && !l.walls) l.until = ctx.now + 8;
    this.looks.set(i, l);
    if (l.walls) ctx.graph.walls.add(i); else ctx.graph.walls.delete(i);
    this.stats.looks++; this.stats.ms += performance.now() - t0;
    return l;
  }
  /** Are the solid parts of the buildings around a path there? Some versions of the buildings cannot tell. */
  private loaded(e: RoadEdge): boolean | 'perhaps' {
    const { g } = this.ctx, ready = (g as { buildings?: Streamed }).buildings?.ready, p = e.pts, k = p.length;
    if (!ready) { const m = (k >> 2) * 2; return Math.hypot(p[m] - g.focus.x, p[m + 1] - g.focus.z) + e.len / 2 < 300 ? 'perhaps' : false; }
    for (let i = 0; i < k; i += 2) if (!ready(p[i], p[i + 1], 4)) return false;
    return true;
  }

  private sweep(e: RoadEdge): Look {
    const d = e.i * 2, aside = isDrive(e.cls) ? e.w / 2 + 0.8 : ASIDE, stops = Math.max(1, Math.ceil(e.len / STEP)), walls: Wall[] = [];
    // corners are stops too, or the line between two stops cuts them
    const at: number[] = [];
    for (let i = 1; i <= stops; i++) at.push((e.len * i) / stops);
    for (let i = 1; i < e.cum.length - 1; i++) at.push(e.cum[i]);
    at.sort((a, b) => a - b);
    const L = [-aside, 0, aside];
    const round: Round[] = [], found: Wall[] = [];
    let free = ALL, s0 = 0, last = L.map(o => this.stop(e, d, 0, o));
    for (const s of at) {
      if (s - s0 < 0.05) continue;
      const next = L.map(o => this.stop(e, d, s, o));
      let open = 0;
      for (let k = 0; k < 3; k++) if (this.clear(e, d, last[k], next[k])) open |= 1 << k;
      // from one line to another between two stops: enough to get round a pillar
      if (!open && (this.clear(e, d, last[1], next[0]) || this.clear(e, d, last[1], next[2]) || this.clear(e, d, last[0], next[1]) || this.clear(e, d, last[2], next[1]))) open = MIDDLE;
      free &= open;
      if (!open) { const w = found[found.length - 1]; if (w && w.hi === s0) w.hi = s; else found.push({ lo: s0, hi: s }); }
      last = next; s0 = s;
    }
    for (const w of found) {
      const r = w.hi - w.lo < LONG ? this.around(e, d, w, ROOM) ?? this.around(e, d, w, BALL) : null;
      if (r) round.push(r); else walls.push(this.exact(e, d, w));
    }
    if (round.length && !free) free = MIDDLE;
    return { walls: walls.length ? walls : null, round, free, until: Infinity };
  }
  /** Where exactly the wall is: a destination just in front of it can be reached. */
  private exact(e: RoadEdge, d: number, w: Wall): Wall {
    const edge = (from: number, to: number) => { // walk towards the wall in small steps
      const n = Math.max(1, Math.ceil(Math.abs(to - from) / 0.4));
      let a = this.stop(e, d, from, 0);
      for (let i = 1; i <= n; i++) { const b = this.stop(e, d, from + ((to - from) * i) / n, 0); if (!(b.s > a.s ? this.clear(e, d, a, b) : this.clear(e, d, b, a))) return a.s; a = b; }
      return to;
    };
    const lo = edge(w.lo, w.hi), hi = edge(w.hi, w.lo);
    return hi > lo ? { lo, hi } : w;
  }
  /** Look for a way round something short, a pier in the corner of an arcade for example, on a small grid along the path. */
  private around(e: RoadEdge, d: number, w: Wall, room: number): Round | null {
    const lo = Math.max(0, w.lo - 0.8), hi = Math.min(e.len, w.hi + 0.8), nu = Math.max(1, Math.round((hi - lo) / GRID)), nv = Math.round(WIDE / GRID), W = nv * 2 + 1;
    const stops: (Stop | undefined)[] = [], from: number[] = [], at = (k: number) => (stops[k] ??= this.stop(e, d, lo + ((hi - lo) * Math.floor(k / W)) / nu, ((k % W) - nv) * GRID));
    const start = nv, goal = nu * W + nv, work = [start];
    from[start] = -1;
    // nearest first is good enough: the grid is small and the way is made shorter below
    for (let q = 0; q < work.length && from[goal] === undefined; q++) {
      const k = work[q], u = Math.floor(k / W), v = k % W;
      for (const [du, dv] of NEXT) {
        const u1 = u + du, v1 = v + dv, k1 = u1 * W + v1;
        if (u1 < 0 || u1 > nu || v1 < 0 || v1 >= W || from[k1] !== undefined) continue;
        if (!this.step(at(k), at(k1), room)) continue;
        from[k1] = k; work.push(k1);
      }
    }
    if (from[goal] === undefined) return null;
    const line: Stop[] = [];
    for (let k = goal; k >= 0; k = from[k]) line.push(at(k));
    line.reverse();
    // straight on wherever nothing is in the way
    const pts = [line[0]];
    for (let i = 0; i < line.length - 1; ) { let j = line.length - 1; while (j > i + 1 && !this.step(line[i], line[j], room)) j--; pts.push(line[j]); i = j; }
    return { lo, hi, pts: pts.map(p => ({ x: p.x, z: p.z })) };
  }
  /** From one point of the grid to another in a straight line, on one level. */
  private step(a: Stop, b: Stop, room: number): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz);
    return l < 0.01 || (Math.abs(dy) < LEDGE && this.free(a, dx / l, dy / l, dz / l, l, room));
  }
  /** Where the middle of a body is, `off` beside the path. */
  private stop(e: RoadEdge, d: number, s: number, off: number): Stop {
    const p = this.ctx.graph.point(d, s, off, { x: 0, z: 0 });
    return { s, off, x: p.x, y: this.floor(p.x, p.z, e.y ? levelAt(e, s) : this.ctx.g.map.height(p.x, p.z)) + HEIGHT, z: p.z };
  }
  /** Can somebody walk from one stop to the next? Where the floor rises or falls, it is followed in small steps: stairs are fine, a ledge is not. */
  private clear(e: RoadEdge, d: number, a: Stop, b: Stop): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz);
    if (l < 0.01) return true;
    if (Math.abs(dy) > 0.35) {
      if (b.s - a.s <= FINE) return Math.abs(dy) < LEDGE && this.free(a, dx / l, dy / l, dz / l, l);
      const m = this.stop(e, d, (a.s + b.s) / 2, (a.off + b.off) / 2);
      return this.clear(e, d, a, m) && this.clear(e, d, m, b);
    }
    return this.free(a, dx / l, dy / l, dz / l, l);
  }
  private free(a: Stop, x: number, y: number, z: number, l: number, room = BALL) { return this.ctx.g.physics.spherecast(room > BALL ? { x: a.x, y: a.y + room - BALL, z: a.z } : a, { x, y, z }, room, l, G.STATIC | G.GROUND /* kerbs and low walls */) === null; }
  /** The floor may be higher than the terrain, as in the arcades of the Quad. A bridge that is not loaded yet leaves a hole. */
  private floor(x: number, z: number, y: number) { const f = this.ctx.g.physics.groundY(x, z, y, 1.3); return f === null || f < y - 1 ? y : f; }

  // ── ways ──
  /** A way on foot that does not lead through walls, as far as they are known or can be looked at. Null if there is none. */
  route(from: Point, to: Point, o: RouteOptions): Route | null {
    const { ctx } = this, A = this.join(from, o), B = this.join(to, o), comp = ctx.g.map.components(o.mask), opt: RouteOptions = { ...o, walls: this.known };
    const same = A && B && comp.of[A.edge.a] === comp.of[B.edge.a];
    this.most = this.stats.looks + AT_ONCE;
    for (let n = 0; n < ROUNDS; n++) {
      const r = same ? ctx.router.between(A, B, opt) : ctx.router.route(from, to, opt);
      if (!r || !this.found(r)) return r;
    }
    return null;
  }
  /** Look along the first part of a way. True if a wall turned up. */
  private found(r: Route): boolean {
    let wall = false;
    for (let i = 0; i < r.d.length && this.stats.looks < this.most; i++) {
      const d = r.d[i], last = i === r.d.length - 1;
      if (this.ahead(d, i ? 0 : r.s0, last ? r.s1 : Infinity)) wall = true;
    }
    return wall;
  }
  /** The nearest path that can be reached in a straight line: the nearest of all may be on the other side of a wall. */
  private join(p: Point, o: RouteOptions): EdgeHit | null {
    const { map, physics } = this.ctx.g, near = map.nearestEdge(p.x, p.z, o.mask, o.radius ?? 160);
    if (!near || near.dist > 45) return near;
    const y = this.floor(p.x, p.z, p.y ?? map.height(p.x, p.z)) + HEIGHT;
    const sees = (h: EdgeHit) => { const dx = h.x - p.x, dz = h.z - p.z, l = Math.hypot(dx, dz); return l < 0.6 || !physics.raycast({ x: p.x, y, z: p.z }, { x: dx / l, y: 0, z: dz / l }, l - 0.2, G.STATIC); };
    if (sees(near)) return near;
    const r = Math.min(45, near.dist + 25), list = map.edgeGrid.query(p.x - r, p.z - r, p.x + r, p.z + r);
    return [...list].filter(e => o.mask & (1 << e.cls)).map(e => map.project(e, p.x, p.z)).filter(h => h.dist < r).sort((a, b) => a.dist - b.dist).slice(0, 12).find(sees) ?? near;
  }
  /** The direction to take from here: turned round if there is a wall one way and none the other. */
  turn(d: number, s: number): { d: number; s: number } {
    const len = this.ctx.graph.edge(d).len, back = reverse(d);
    return this.ahead(d, s) && !this.ahead(back, len - s) ? { d: back, s: len - s } : { d, s };
  }
}

/** Does walking along `d` from s to end meet the wall? Distances along `d`, the wall is measured from a to b. */
function hits(w: Wall[] | null | undefined, d: number, s: number, end: number, len: number): boolean {
  return d & 1 ? crosses(w, Math.max(0, len - end), len - s) : crosses(w, s, end);
}
/** Height of a path that has a level of its own. */
function levelAt(e: RoadEdge, s: number): number { const y = e.y!, c = e.cum; let i = 1; while (i < c.length - 1 && c[i] < s) i++; return y[i - 1] + (y[i] - y[i - 1]) * Math.max(0, Math.min(1, (s - c[i - 1]) / (c[i] - c[i - 1] || 1))); }
