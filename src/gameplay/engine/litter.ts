/** Things a finished script leaves behind (the car you are still driving, a friend who waved you off). Removed once out of sight or too old. */
import type { Character, Game, Vehicle } from '../../core/types';
import { dist } from '../places';
export class Litter {
  private v = new Map<Vehicle, number>(); private c = new Map<Character, number>(); private x = new Map<{ x: number; z: number }, { age: number; remove(): void }>(); private t = 0;
  constructor(private g: Game) {}
  get size() { return this.v.size + this.c.size; }
  /** Anything else that should stay until nobody is looking. */ thing(pos: { x: number; z: number }, remove: () => void) { this.x.set(pos, { age: 0, remove }); }
  vehicle(v: Vehicle) { if (this.g.vehicles.all.has(v)) this.v.set(v, 0); } character(c: Character) { if (this.g.characters.all.has(c)) this.c.set(c, 0); }
  has(e: Vehicle | Character) { return this.v.has(e as Vehicle) || this.c.has(e as Character); }
  /** Stop tracking (someone else owns it now). */ take(e: Vehicle | Character) { this.v.delete(e as Vehicle); this.c.delete(e as Character); }
  /** The player is in it, or it is their stored vehicle parked nearby. */
  private wanted(v: Vehicle) { return v === this.g.player.vehicle; }
  private drop(v: Vehicle) { for (const c of [...v.occupants]) if (c && c !== this.g.player.char && this.c.has(c)) { this.c.delete(c); this.g.characters.remove(c); } this.v.delete(v); this.g.vehicles.remove(v); }
  /** Clear leftover people, and on request the vehicles nobody is in. */
  purge(vehicles = true) { for (const o of this.x.values()) o.remove(); this.x.clear(); for (const c of [...this.c.keys()]) { this.c.delete(c); this.g.characters.remove(c); } if (vehicles) for (const v of [...this.v.keys()]) if (!this.wanted(v) && !v.data.owned) this.drop(v); }
  update(dt: number) {
    if ((this.t += dt) < 0.5) return; const step = this.t, p = this.g.player.pos; this.t = 0; for (const [q, o] of this.x) if (dist(q, p) > 60 || (o.age += step) > 90) { this.x.delete(q); o.remove(); }
    for (const [c, age] of this.c) { if (!this.g.characters.all.has(c)) { this.c.delete(c); continue; } if (dist(c.pos, p) > 60 || age > 60) { this.c.delete(c); this.g.characters.remove(c); } else this.c.set(c, age + step); }
    for (const [v, age] of this.v) { if (!this.g.vehicles.all.has(v)) { this.v.delete(v); continue; } if (this.wanted(v)) { this.v.set(v, 0); continue; } const d = dist(v.pos, p); if (d > (v.data.owned ? 260 : 130) || (age > 240 && d > 30 && !v.data.owned)) this.drop(v); else this.v.set(v, age + step); }
  }
}
