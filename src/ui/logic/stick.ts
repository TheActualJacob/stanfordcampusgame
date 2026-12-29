/** On-screen stick maths. Screen y is down; forward is positive. No DOM. */
export interface StickOut { x: number; y: number; knobX: number; knobY: number; sprint: boolean }
export function stick(dx: number, dy: number, radius: number, dead = .14): StickOut {
  const d = Math.hypot(dx, dy) / radius, n = Math.min(1, d), k = d > 0 ? n / d : 0, m = n < dead ? 0 : (n - dead) / (1 - dead), a = Math.atan2(dy, dx);
  return { x: m ? Math.cos(a) * m : 0, y: m ? -Math.sin(a) * m || 0 : 0, knobX: dx * k, knobY: dy * k, sprint: d > 1.35 && dy < 0 && Math.abs(dy) > Math.abs(dx) };
}
/** Steering is eased near the centre so thumbs can hold a straight line. */
export const steer = (x: number) => Math.sign(x) * Math.abs(x) ** 1.5;
