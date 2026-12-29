import type { Mission } from './pursuit';
/** Passenger comfort: smooth driving keeps it up; hard braking, swerving and bumps wear it down. Fails at zero if a reason is given. */
export interface Comfort { value: number; hit(n: number): void; stop(): void }
const LIMIT = 6.5; // m/s², about what a standing passenger puts up with
export function comfort(m: Mission, reason: string | null, label = 'Comfort'): Comfort {
  const bar = m.meter('comfort', label), c = { value: 1 } as Comfort; let a = 0, vx = 0, vz = 0, t = 0, on = false; c.hit = n => { c.value = Math.max(0, c.value - n); };
  const tick = (dt: number) => {
    const v = m.ride; if (!v) { on = false; return false; } if (!on) { on = true; vx = v.vel.x; vz = v.vel.z; t = 0; }
    if ((t += dt) >= 0.2) { a = Math.hypot(v.vel.x - vx, v.vel.z - vz) / t; vx = v.vel.x; vz = v.vel.z; t = 0; if (a < 200) c.value = Math.max(0, Math.min(1, c.value + (a > LIMIT ? -(a - LIMIT) * 0.012 : 0.004))); }
    bar.set(a > LIMIT ? 'rough' : `${Math.round(c.value * 100)}%`, c.value, c.value < 0.35); return c.value <= 0;
  };
  const off = reason === null ? m.every(dt => void tick(dt)) : m.guard('cargo', reason, tick, c); c.stop = () => { off(); bar.done(); }; return c;
}
