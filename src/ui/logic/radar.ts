/**
 * Radar geometry. The radar is an arch (a semicircle on two straight sides, after the arcades of the Main Quad).
 * Screen space: x right, y down, origin at the top-left of the radar box. No DOM.
 */
export interface Arch { /** box */ w: number; h: number; /** where the player sits */ cx: number; cy: number }
export const arch = (w: number, h: number): Arch => ({ w, h, cx: w / 2, cy: h * .6 });

/** Is a point at least `m` pixels inside the outline? */
export function insideArch(a: Arch, x: number, y: number, m = 0): boolean {
  const r = a.w / 2 - m, dx = x - a.w / 2;
  if (y > a.h - m || Math.abs(dx) > r) return false;
  return y >= a.w / 2 || dx * dx + (y - a.w / 2) ** 2 <= r * r;
}
/** Slides a point along the ray from the player until it sits on the outline inset by m. Points already inside are unchanged. */
export function clampArch(a: Arch, x: number, y: number, m: number, out: { x: number; y: number; clamped: boolean } = { x: 0, y: 0, clamped: false }) {
  out.x = x; out.y = y; out.clamped = false;
  if (insideArch(a, x, y, m)) return out;
  const R = a.w / 2, r = R - m, dx = x - a.cx, dy = y - a.cy; let t = 1;
  if (dy > 0) t = Math.min(t, (a.h - m - a.cy) / dy);
  if (dx) t = Math.min(t, r / Math.abs(dx));
  if (a.cy + dy * t < R) { // exits through the round top: |c + t d - o| = r, with o = (R, R) and c = (R, cy)
    const oy = a.cy - R, A = dx * dx + dy * dy, B = dy * oy, C = oy * oy - r * r, D = B * B - A * C;
    if (A > 0 && D >= 0) t = Math.min(t, (-B + Math.sqrt(D)) / A);
  }
  t = Math.max(0, t); out.x = a.cx + dx * t; out.y = a.cy + dy * t; out.clamped = true;
  return out;
}
/** World → radar as an affine matrix (a b c d e f for canvas setTransform), with heading `h` pointing up. */
export interface Mat { a: number; b: number; c: number; d: number; e: number; f: number }
export function radarMatrix(ar: Arch, px: number, pz: number, h: number, scale: number, m: Mat = { a: 0, b: 0, c: 0, d: 0, e: 0, f: 0 }): Mat {
  const s = Math.sin(h) * scale, c = Math.cos(h) * scale;
  m.a = -s; m.b = -c; m.c = c; m.d = -s; m.e = ar.cx - (m.a * px + m.c * pz); m.f = ar.cy - (m.b * px + m.d * pz);
  return m;
}
export const applyMat = (m: Mat, x: number, z: number, out = { x: 0, y: 0 }) => { out.x = m.a * x + m.c * z + m.e; out.y = m.b * x + m.d * z + m.f; return out; };
/** North is world -Z. Screen angle (radians, 0 = up, clockwise) of a world heading when `h` points up. */
export const screenAngle = (heading: number, h: number) => Math.atan2(Math.sin(heading - h), Math.cos(heading - h));
export const NORTH = -Math.PI / 2;
/** Pixels per metre: walking shows about 110 m ahead, fast driving about 330 m. `r` is the arch half-width in px. */
export function radarScale(r: number, vehicle: boolean, speed: number): number {
  const ahead = vehicle ? 150 + 180 * Math.min(1, Math.abs(speed) / 42) : 105;
  return (r * 1.15) / ahead;
}
/** Where a hit came from, as a screen angle: 0 = in front, π/2 = right. */
export const hitAngle = (px: number, pz: number, bx: number, bz: number, yaw: number) => screenAngle(Math.atan2(bz - pz, bx - px), yaw);
