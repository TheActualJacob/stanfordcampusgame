/** The scooters and bikes that stand around campus are props. The moment somebody wants one, it becomes a real vehicle in the same place; left alone far away, it goes again and the prop comes back. */
import * as THREE from 'three';
import type { Character, Game, Vehicle } from '../core/types';
import { BOARD } from './tune';
import { wrap } from './math';

interface Prop { k: { id: string }; x: number; z: number; h: number; roll: number; tint?: number }
export interface Stand { p: Prop; x: number; y: number; z: number; spec: string; /** as in Board.best: smaller is more meant */ k: number }
declare module '../core/types' { interface PropsApi { phys?: { release(p: any, vel: THREE.Vector3, spin: THREE.Vector3, by?: unknown): void; around?(x: number, z: number, r: number, ok: (id: string) => boolean): { p: any; x: number; y: number; z: number }[]; take?(p: any): { pos: THREE.Vector3; quat: THREE.Quaternion }; give?(p: any): void } } }
const RIDE: Record<string, string> = { scooter: 'scooter', bike_road: 'bicycle', bike_city: 'bicycle', bike_mtb: 'bicycle', bike_hybrid: 'bicycle' }, ok = (id: string) => id in RIDE, F = new THREE.Vector3(), d = new THREE.Vector3();

export class Hire {
  private out = new Map<Vehicle, { t: number; p: Prop }>(); private next = 0; private wired = false;
  constructor(private g: Game) {}
  /** The one the player means, if any stands in reach. */
  best(c: Character, yaw: number): Stand | null {
    const near = this.g.props.phys?.around?.(c.pos.x, c.pos.z, BOARD.reach + .4, ok); if (!near?.length) return null; let b: Stand | null = null;
    for (const n of near) { if (Math.abs(n.y - c.pos.y) > 1.2) continue; const dx = n.x - c.pos.x, dz = n.z - c.pos.z, a = Math.atan2(dz, dx), k = Math.max(0, Math.hypot(dx, dz) - .4) + Math.abs(wrap(a - c.heading)) * .32 + Math.abs(wrap(a - yaw)) * .28; if (b && k >= b.k) continue; b = { p: n.p, x: n.x, y: n.y, z: n.z, spec: RIDE[n.p.k.id], k }; }
    if (!b) return null; d.set(b.x - c.pos.x, 0, b.z - c.pos.z); const l = d.length(); return l > .3 && this.g.physics.raycast({ x: c.pos.x, y: c.pos.y + .9, z: c.pos.z }, d.divideScalar(l), l, 2 /* walls */) ? null : b;
  }
  take({ p, spec }: Stand): Vehicle {
    const g = this.g, at = g.props.phys!.take!(p), f = F.set(1, 0, 0).applyQuaternion(at.quat), v = g.vehicles.spawn(spec, { x: at.pos.x, z: at.pos.z, y: at.pos.y }, Math.hypot(f.x, f.z) > .2 ? Math.atan2(f.z, f.x) : p.h, { role: 'parked', color: p.tint }); v.data.hired = true; v.riseFrom?.(at.pos, at.quat); this.out.set(v, { t: g.time.now, p }); g.net.send('hire', [Math.round(p.x * 100), Math.round(p.z * 100)]); return v;
  }
  /** Bring back what nobody uses any more, out of sight. */
  update() {
    const g = this.g, now = g.time.now; if (now < this.next) return; this.next = now + 3; if (!this.wired) { this.wired = true; /* a friend took one near us: they ride the real thing now, so the prop goes here as well */ g.net.on('hire', (d: unknown) => { const [x, z] = Array.isArray(d) ? d.map(q => +q / 100) : [NaN, NaN]; if (!Number.isFinite(x + z)) return; for (const n of g.props.phys?.around?.(x, z, 3, ok) ?? []) if (Math.abs(n.p.x - x) + Math.abs(n.p.z - z) < .1) { g.props.phys!.take!(n.p); g.props.phys!.give!(n.p); } }); }
    for (const [v, o] of this.out) { if (v.removed || !g.vehicles.all.has(v) || v.role === 'mission') { this.out.delete(v); g.props.phys?.give?.(o.p); continue; } if (v.occupants.some(Boolean) || v.remote) { o.t = now; continue; } const far = Math.hypot(v.pos.x - g.focus.x, v.pos.z - g.focus.z); if (far > 260 || (far > 120 && now - o.t > 90)) { this.out.delete(v); g.vehicles.remove(v); g.props.phys?.give?.(o.p); } }
  }
}
