import { Cls, MASK, type MapData } from '../../core/mapdata';
/** Keeps a route from a moving start to a target: re-plans when you leave it, reports what is left. No DOM. */
export type TravelMode = 'foot' | 'bike' | 'drive';
const bit = (...c: number[]) => c.reduce((m, k) => m | (1 << k), 0);
export const MODE_MASK: Record<TravelMode, number> = {
  drive: MASK.drive,
  bike: MASK.bike,
  foot: MASK.foot | bit(Cls.Primary, Cls.Secondary, Cls.Tertiary, Cls.Residential, Cls.Service, Cls.Driveway, Cls.ParkingAisle, Cls.Track),
};
type P2 = { x: number; z: number };

export class RouteTracker {
  target: P2 | null = null; mode: TravelMode = 'drive';
  /** x,z pairs, or null when there is nothing to draw. */ pts: Float32Array | null = null;
  /** Current position projected on the line: segment index and point. */ seg = 0; at: P2 = { x: 0, z: 0 };
  /** Metres left along the route, plus the walk from the road to the target. */ remaining = 0;
  /** Increases whenever pts changes. */ version = 0; plans = 0;
  private left: Float64Array = new Float64Array(0); private planned: P2 | null = null; private nextPlan = 0; private asked = 0;
  /** Plans somewhere else (the map worker). Undefined as an answer means: do it here. */ planner: ((from: P2, to: P2, mask: number, oneway: boolean) => Promise<Float32Array | null | undefined>) | null = null;
  constructor(private map: MapData, private o: { offRoute?: number; minInterval?: number } = {}) {}

  set(target: P2 | null) {
    if (!target) { this.target = this.planned = null; this.asked++; this.drop(); return; }
    const fresh = !this.target; this.target = { x: target.x, z: target.z };
    if (fresh) this.nextPlan = 0;
  }
  private drop() { if (this.pts) this.version++; this.pts = null; this.remaining = 0; this.seg = 0; }

  /** Call a few times per second. `now` in seconds. Returns true if the line changed. */
  update(pos: P2, mode: TravelMode, now: number): boolean {
    const t = this.target; if (!t) return false;
    const v = this.version, moved = !this.planned || Math.hypot(t.x - this.planned.x, t.z - this.planned.z) > 15;
    const off = this.pts ? this.project(pos) : Infinity;
    const limit = this.o.offRoute ?? (mode === 'drive' ? 32 : 22);
    if ((moved || mode !== this.mode || !this.pts || off > limit) && now >= this.nextPlan) this.plan(pos, mode, now);
    if (!this.pts) this.remaining = Math.hypot(t.x - pos.x, t.z - pos.z);
    return v !== this.version;
  }
  private plan(pos: P2, mode: TravelMode, now: number) {
    const t = this.target!; this.plans++; this.mode = mode; this.planned = { x: t.x, z: t.z };
    const mask = MODE_MASK[mode], here = () => this.map.findPath(pos, t, mask, { oneway: mode === 'drive' })?.pts ?? null;
    if (!this.planner) { this.take(here(), pos, now); return; }
    // The old line stays up until the answer arrives. An answer to an older question is dropped.
    const id = ++this.asked, from = { x: pos.x, z: pos.z }; this.nextPlan = now + 6;
    void this.planner(from, t, mask, mode === 'drive').then(p => { if (id === this.asked && this.target) this.take(p === undefined ? here() : p, from, now); });
  }
  private take(pts: Float32Array | null, pos: P2, now: number) {
    this.nextPlan = now + (pts ? this.o.minInterval ?? 1.2 : 4);
    if (!pts || pts.length < 4) { this.drop(); return; }
    this.pts = pts; this.version++; this.seg = 0;
    const n = pts.length / 2, left = (this.left = new Float64Array(n));
    for (let i = n - 2; i >= 0; i--) left[i] = left[i + 1] + Math.hypot(pts[i * 2 + 2] - pts[i * 2], pts[i * 2 + 3] - pts[i * 2 + 1]);
    this.project(pos);
  }
  /** Finds the nearest point on the line (looking just ahead first) and updates progress. Returns the distance to it. */
  private project(pos: P2): number {
    const p = this.pts!, n = p.length / 2; let best = Infinity, bi = this.seg, bx = 0, bz = 0;
    const scan = (from: number, to: number) => { for (let i = from; i < to; i++) {
      const ax = p[i * 2], az = p[i * 2 + 1], dx = p[i * 2 + 2] - ax, dz = p[i * 2 + 3] - az, L = dx * dx + dz * dz || 1e-9;
      const k = Math.max(0, Math.min(1, ((pos.x - ax) * dx + (pos.z - az) * dz) / L)), qx = ax + dx * k, qz = az + dz * k, d = Math.hypot(pos.x - qx, pos.z - qz);
      if (d < best) { best = d; bi = i; bx = qx; bz = qz; }
    } };
    scan(Math.max(0, this.seg - 3), Math.min(n - 1, this.seg + 30));
    if (best > 18) scan(0, n - 1);
    this.seg = bi; this.at.x = bx; this.at.z = bz;
    const t = this.target!, e = n - 1;
    this.remaining = Math.hypot(p[bi * 2 + 2] - bx, p[bi * 2 + 3] - bz) + this.left[bi + 1] + Math.hypot(t.x - p[e * 2], t.z - p[e * 2 + 1]);
    return best;
  }
}
