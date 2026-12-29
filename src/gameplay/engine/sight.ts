/**
 * What a camera can see, and where to put it. Solid things (walls, props, parked cars, trunks) are found by rays through the physics world;
 * leaves, hedges and shrubs have no colliders, so they come from the planting data. Shots of two people are picked from about 150 positions
 * by how well both are seen, how the sun falls on their faces, what stands behind them and how much clutter hangs into the picture.
 */
import * as THREE from 'three';
import { G as GROUP } from '../../core/physics';
import type { Game, Vehicle } from '../../core/types';
import { loadPlacement, MODELS, type Stand } from '../../world/vegetation/data';
import type { XZ } from '../places';

/** A plant as the camera meets it: a crown between two heights, how fast it hides things per metre, and its trunk. */
interface Plant { x: number; z: number; y0: number; y1: number; r: number; dense: number; trunk: number; ground: number }
export interface Take { pos: THREE.Vector3; look: THREE.Vector3; fov: number; score: number; /** 0..1, the worse seen of the two */ seen: number; /** 1 sun on the faces .. -1 sun behind them, 0 shade */ light: number; /** metres to the first solid thing behind them */ depth: number; /** share of the picture covered in front of them */ clutter: number }
export interface Pair { /** feet */ a: THREE.Vector3; b: THREE.Vector3; /** vehicles they sit in, which do not count as obstacles */ in?: (Vehicle | null)[] }

const CELL = 16, SOLID = GROUP.STATIC | GROUP.PROP | GROUP.VEHICLE | GROUP.GROUND, V = new THREE.Vector3(), D = new THREE.Vector3(), clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Below this a shot is not good enough, and `stage` looks for a better place to stand. */ export const GOOD = 1.6;

export class Sight {
  private cells = new Map<number, Plant[]>(); ready = false;
  constructor(private g: Game) {}
  private key(x: number, z: number) { return (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096; }
  /** Reads the plants near the given places; the rest is thrown away again. */
  async load(near: readonly XZ[], r = 75): Promise<void> {
    const v = await loadPlacement(this.g.assets.url('world/veg.bin'), this.g.map), seen = new Set<number>();
    const take = (s: Stand, under: boolean) => { for (const p of near) s.near(p.x, p.z, r, i => { const id = under ? i + 1e7 : i; if (seen.has(id)) return; seen.add(id); const sp = MODELS[s.model[i]].sp, y = s.y[i], h = sp.h * s.sy[i], R = sp.r * s.s[i]; this.add({ x: s.x[i], z: s.z[i], y0: under ? y : y + sp.clear * s.sy[i] * 0.8, y1: y + h, r: R, dense: under ? 3.5 : 0.75, trunk: sp.trunk * s.s[i], ground: y }); }); };
    take(v.trees, false); take(v.under, true); this.ready = true;
  }
  add(p: Plant) { const R = Math.max(p.r, p.trunk); for (let i = Math.floor((p.x - R) / CELL); i <= Math.floor((p.x + R) / CELL); i++) for (let j = Math.floor((p.z - R) / CELL); j <= Math.floor((p.z + R) / CELL); j++) { const k = this.key(i * CELL + 1, j * CELL + 1), l = this.cells.get(k); if (l) l.push(p); else this.cells.set(k, [p]); } }
  /** Plants whose crown or trunk could touch the line. */
  private along(a: THREE.Vector3, b: THREE.Vector3): Set<Plant> { const out = new Set<Plant>(), n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL * 0.45))); for (let i = 0; i <= n; i++) for (const p of this.cells.get(this.key(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) ?? []) out.add(p); return out; }
  /** How much leaves hide between two points, 0..1. */
  leaves(a: THREE.Vector3, b: THREE.Vector3): number {
    let through = 0; const L = a.distanceTo(b), n = Math.max(2, Math.ceil(L / 0.35)), dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1e-6;
    for (const p of this.along(a, b)) {
      const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (len * len), 0, 1), off = Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z), y = a.y + dy * t; if (p.trunk && off < p.trunk + 0.05 && y > p.ground && y < p.y1 && t > 0 && t < 1) return 1; if (off > p.r) continue;
      const half = Math.sqrt(p.r * p.r - off * off) / len, i0 = Math.max(0, Math.floor((t - half) * n)), i1 = Math.min(n, Math.ceil((t + half) * n)), mid = (p.y0 + p.y1) / 2, hh = (p.y1 - p.y0) / 2;
      for (let i = i0; i < i1; i++) { const u = (i + 0.5) / n, q = Math.hypot(a.x + dx * u - p.x, a.z + dz * u - p.z) / p.r, w = (a.y + dy * u - mid) / hh; if (q * q + (p.dense > 1 ? 0 : w * w) < 1 && Math.abs(w) < 1) through += (L / n) * p.dense; } if (through > 4) return 1;
    } return 1 - Math.exp(-through);
  }
  /** No trunk, hedge or shrub within r of a point on the ground. Says yes as long as the plants are not loaded. */
  free(p: XZ, r: number): boolean { for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) for (const q of this.cells.get(this.key(p.x + i * r, p.z + j * r)) ?? []) if (Math.hypot(q.x - p.x, q.z - p.z) < r + (q.trunk || q.r * 0.8)) return false; return true; }
  /** Does a trunk or a post stand right behind this head, as if it grew out of it? */
  private grows(q: THREE.Vector3, head: THREE.Vector3): boolean {
    const f = new THREE.Vector3().subVectors(head, q).setY(0), d = f.length(); f.divideScalar(d); const end = V.copy(head).addScaledVector(f, 32).clone(); for (const p of this.along(head, end)) if (p.trunk) { const t = (p.x - head.x) * f.x + (p.z - head.z) * f.z; if (t > 0.5 && t < 32 && Math.abs((p.x - head.x) * f.z - (p.z - head.z) * f.x) < p.trunk + 0.2 * (1 + t / d)) return true; }
    const a = this.solid(head.clone().addScaledVector(f, 0.4), f, 30); if (a >= 30) return false; const r = new THREE.Vector3(-f.z, 0, f.x), s = (k: number) => this.solid(head.clone().addScaledVector(f, 0.4), D.copy(f).addScaledVector(r, k * 0.16).normalize().clone(), 30); return s(1) > a + 2.5 && s(-1) > a + 2.5;
  }
  /** Metres to the first solid thing in this direction, or `max`. */
  solid(from: THREE.Vector3, dir: THREE.Vector3, max: number, skip: (Vehicle | null)[] = []): number { const h = this.g.physics.raycast(from, dir, max, SOLID); if (!h) return max; const v = h.tag?.kind === 'vehicle' ? (h.tag.ref as Vehicle) : null; if (v && skip.includes(v)) { const on = h.dist + v.spec.size[0]; if (on >= max) return max; const h2 = this.g.physics.raycast(V.copy(from).addScaledVector(dir, on), dir, max - on, SOLID); return h2 ? on + h2.dist : max; } return h.dist; }
  /** 0 clear .. 1 hidden. */
  hidden(a: THREE.Vector3, b: THREE.Vector3, skip?: (Vehicle | null)[]): number { const d = a.distanceTo(b), dir = new THREE.Vector3().subVectors(b, a).divideScalar(d || 1); if (this.solid(a, dir, d - 0.32, skip) < d - 0.33) return 1; return this.leaves(a, b); }

  /** Is a point of a person in the sun? 1 yes, 0 shade or night. */
  sunny(p: THREE.Vector3): number { const s = this.g.env.sunDir; if (s.y < 0.03) return 0; const w = this.g.env.weather; if (w === 'fog' || w === 'rain') return 0; if (this.solid(p, D.copy(s), 60) < 60) return 0; return 1 - this.leaves(p, V.copy(p).addScaledVector(s, Math.min(40, 14 / s.y)).clone()); }

  /** The best view of two people from one side (`side` 1 or -1 of the line a to b). `lean` 1 stands behind a and sees more of b, -1 the other way round. */
  take(p: Pair, side: 1 | -1, lean: 1 | -1, sun: number): Take {
    const { a, b } = p, up = (v: THREE.Vector3, y: number) => new THREE.Vector3(v.x, v.y + y, v.z), mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), gap = Math.max(1.2, Math.hypot(b.x - a.x, b.z - a.z)), h = Math.atan2(b.z - a.z, b.x - a.x), s = this.g.env.sunDir, flat = Math.hypot(s.x, s.z) || 1;
    const marks = [up(a, 1.62), up(b, 1.62), up(a, 1.25), up(b, 1.25), up(a, 0.95), up(b, 0.95)], worth = [0.5, 0.5, 0.3, 0.3, 0.2, 0.2]; let best: Take | null = null; const first: { q: THREE.Vector3; seen: number; turn: number; dist: number }[] = [];
    for (const turn of [0.15, 0.35, 0.55, 0.75, 0.95]) for (const k of [1, 1.35, 1.75, 0.8]) for (const y of [1.55, 1.95]) {
      const ang = h + side * (Math.PI / 2) + side * lean * turn, d = (1.75 + gap * 0.75) * k, q = new THREE.Vector3(mid.x + Math.cos(ang) * d, 0, mid.z + Math.sin(ang) * d); q.y = this.floor(q.x, q.z, mid.y) + y; if (Math.abs(q.y - y - mid.y) > 1.6 || this.g.map.buildingAt(q.x, q.z)) continue;
      const see = [0, 0]; marks.forEach((m, i) => { if (see[i % 2] >= 0) see[i % 2] += worth[i] * (1 - this.hidden(q, m, p.in)); }); first.push({ q, seen: Math.min(see[0], see[1]), turn, dist: d }); }
    first.sort((x, y) => y.seen - x.seen); const top = first[0]?.seen ?? 0;
    // What costs no rays comes first, and with it the best each position could still reach. The most promising ones go first, so most others cannot win any more and are left out.
    const hopes = first.filter(c => c.seen >= top - 0.12).map(c => { const { q } = c, out = new THREE.Vector3(q.x - mid.x, 0, q.z - mid.z).normalize(), dot = (out.x * s.x + out.z * s.z) / flat, light = sun ? dot * sun : 0, lit = sun ? sun * (dot > 0 ? 0.7 - Math.abs(dot - 0.6) * 0.5 : dot * 0.7) : 0; return { ...c, light, lit, most: c.seen * 2 + lit - Math.abs(c.turn - 0.5) * 0.35 - Math.max(0, c.dist - 4) * 0.08 + 0.6 * 0.7 + 1e-9 }; }).sort((x, y) => y.most - x.most);
    for (const c of hopes) {
      const { q, light, lit, most } = c; if (best && most <= best.score) break;
      const look = mid.clone(); look.y += 1.38; look.x += Math.cos(h) * 0.15 * lean; look.z += Math.sin(h) * 0.15 * lean; const fov = clamp(2 * THREE.MathUtils.radToDeg(Math.atan((gap * 0.5 + 0.72) / c.dist / 1.35)), 28, 54);
      // the picture in front of them: a grid of rays that should reach their distance
      const f = new THREE.Vector3().subVectors(look, q), far = f.length(); f.normalize(); const right = new THREE.Vector3(-f.z, 0, f.x).normalize(), tan = Math.tan(THREE.MathUtils.degToRad(fov / 2)); let clutter = 0, n = 0; for (const x of [-1.5, -0.85, 0, 0.85, 1.5]) for (const y of [-0.88, -0.45, 0.1, 0.75]) { if (best && most - clutter / 20 * 1.5 <= best.score) break; const to = q.clone().addScaledVector(f, far * 0.85).addScaledVector(right, x * tan * far * 0.85); to.y = Math.max(mid.y + 0.25, to.y + y * tan * far * 0.85); clutter += this.hidden(q, to, p.in); n++; } if (n < 20) continue; clutter /= n; if (this.leaves(q, q.clone().addScaledVector(f, 0.9)) > 0.05 || this.solid(q, right, 0.35) < 0.35 || this.solid(q, right.clone().negate(), 0.35) < 0.35) clutter += 0.3;
      let depth = 0; const w = [-0.5, 0, 0.5]; for (const x of w) { D.copy(f).addScaledVector(right, x * tan).setY(0.02).normalize(); depth += this.solid(V.copy(q).setY(mid.y + 2.1), D.clone(), 60, p.in) - far; } depth = Math.max(0, depth / w.length); const behind = depth < 5 ? -0.9 + depth * 0.1 : depth < 12 ? -0.4 + (depth - 5) * 0.12 : depth < 45 ? 0.6 : 0.4;
      const score = c.seen * 2 - clutter * 1.5 + behind * 0.7 + lit - ((this.grows(q, marks[0]) ? 1 : 0) + (this.grows(q, marks[1]) ? 1 : 0)) * 0.3 - Math.abs(c.turn - 0.5) * 0.35 - Math.max(0, c.dist - 4) * 0.08; if (!best || score > best.score) best = { pos: q, look, fov, score, seen: c.seen, light, depth, clutter };
    }
    if (best) return best; const q = new THREE.Vector3(mid.x + Math.cos(h + side * 1.57) * 3, mid.y + 1.6, mid.z + Math.sin(h + side * 1.57) * 3); return { pos: q, look: up(mid, 1.34), fov: 42, score: -9, seen: 0, light: 0, depth: 0, clutter: 1 };
  }
  /** A wide view of the place with the two people small in the lower part, to open a scene. Two camera positions, for a slow push in. */
  wide(p: Pair, side: 1 | -1): { from: Take; to: Take } | null {
    const { a, b } = p, mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), h = Math.atan2(b.z - a.z, b.x - a.x), s = this.g.env.sunDir, flat = Math.hypot(s.x, s.z) || 1, heads = [a, b].map(v => new THREE.Vector3(v.x, v.y + 1.5, v.z)); let best: { from: Take; to: Take } | null = null;
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.7, -1.7, 2.4, -2.4, Math.PI]) for (const d of [10.5, 8, 14]) for (const y of [2.3, 3.6]) {
      const ang = h + side * (Math.PI / 2) + turn, at = (k: number) => { const q = new THREE.Vector3(mid.x + Math.cos(ang) * k, 0, mid.z + Math.sin(ang) * k); q.y = this.floor(q.x, q.z, mid.y) + y; return q; }, q = at(d), r = at(d * 0.86); if (Math.abs(q.y - y - mid.y) > 2 || this.g.map.buildingAt(q.x, q.z) || this.hidden(q, r, p.in) > 0.05) continue; const seen = 1 - Math.max(...heads.map(m => this.hidden(q, m, p.in))); if (seen < 0.6) continue;
      const out = new THREE.Vector3(q.x - mid.x, 0, q.z - mid.z).normalize(), look = mid.clone(); look.y += 2.5; const f = new THREE.Vector3().subVectors(look, q).normalize(), right = new THREE.Vector3(-f.z, 0, f.x).normalize(); let clutter = 0, n = 0, depth = 0; for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) { for (const v of [-0.22, 0.05, 0.3]) { const to = q.clone().addScaledVector(f, d * 0.8).addScaledVector(right, x * d * 0.8); to.y = Math.max(mid.y + 0.3, to.y + v * d * 0.8); clutter += this.hidden(q, to, p.in); n++; } depth += Math.min(60, this.solid(q.clone(), D.copy(f).addScaledVector(right, x).setY(0.02).normalize().clone(), 70, p.in)) / 5; }
      clutter /= n; const lit = ((out.x * s.x + out.z * s.z) / flat) * 0.4, score = seen * 1.5 - clutter * 3 + Math.min(1, (depth - d) / 25) + lit - Math.abs(turn) * 0.06; if (!best || score > best.from.score) { const base = { look, fov: 44, score, seen, light: lit, depth: depth - d, clutter }; best = { from: { pos: q, ...base }, to: { pos: r, ...base } }; }
    } return best;
  }
  private floor(x: number, z: number, near: number) { return this.g.physics.groundY(x, z, near + 0.8, 1) ?? this.g.map.height(x, z); }
  /** Both takes for a conversation, from the same side so nobody swaps places on screen. */
  pair(p: Pair): { side: 1 | -1; to: Take; from: Take; score: number } {
    const face = (v: THREE.Vector3) => this.sunny(new THREE.Vector3(v.x, v.y + 1.6, v.z)), sun = (face(p.a) + face(p.b)) / 2; let best: { side: 1 | -1; to: Take; from: Take; score: number } | null = null;
    for (const side of [1, -1] as const) { const to = this.take(p, side, 1, sun), from = this.take(p, side, -1, sun), score = Math.min(to.score, from.score) + (to.score + from.score) * 0.1; if (!best || score > best.score) best = { side, to, from, score }; } return best!;
  }
}
