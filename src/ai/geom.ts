export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
/** Wrap an angle to (-pi, pi]. */
export const wrap = (a: number) => { a %= TAU; return a > Math.PI ? a - TAU : a <= -Math.PI ? a + TAU : a; };
export interface P2 { x: number; z: number }
export const dist2 = (a: P2, b: P2) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
export const dist = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.z - b.z);

/** Smallest distance between two polylines given as x,z pairs (vertex to segment, both ways). */
export function polylineGap(a: ArrayLike<number>, b: ArrayLike<number>): number {
  return Math.min(oneWayGap(a, b), oneWayGap(b, a));
}
function oneWayGap(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let best = 1e9;
  for (let i = 0; i < a.length; i += 2) {
    const x = a[i], z = a[i + 1];
    for (let j = 2; j < b.length; j += 2) {
      const ax = b[j - 2], az = b[j - 1], dx = b[j] - ax, dz = b[j + 1] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1);
      const d = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2;
      if (d < best) best = d;
    }
  }
  return Math.sqrt(best);
}

/** Run `then` whatever happens to the promise, so nobody stays stuck halfway into a car. */
export function settled(p: Promise<boolean>, then: (ok: boolean) => void) { p.then(then, () => then(false)); }
/** Distance from a point to a vehicle's footprint; 0 inside. */
export function footprintGap(v: { pos: P2; heading: number; spec: { size: [number, number, number] } }, x: number, z: number): number {
  const dx = x - v.pos.x, dz = z - v.pos.z, c = Math.cos(v.heading), s = Math.sin(v.heading);
  return Math.hypot(Math.max(0, Math.abs(dx * c + dz * s) - v.spec.size[0] / 2), Math.max(0, Math.abs(-dx * s + dz * c) - v.spec.size[2] / 2));
}
