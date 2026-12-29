/** Which station is on, where it is coming from, and what each car was last tuned to. No sound here, so it runs anywhere. */
import { hash } from '../../core/rng';
import type { Vehicle } from '../../core/types';
import { isLight } from '../world/reactions';

/** car: in a vehicle. outside: left playing in a car nearby. phone: on foot or on a bicycle. menu: title music. */
export type Where = 'off' | 'car' | 'outside' | 'phone' | 'menu';
export const hasRadio = (v: Vehicle | null): v is Vehicle => !!v && !isLight(v) && !v.wrecked;

export class Tuner {
  where: Where = 'off'; car: Vehicle | null = null; private tuned: string | null = null; private memory = new Map<number, string | null>(); private silent = false; private vehicle: Vehicle | null = null;
  constructor(private ids: readonly string[], private changed: (station: string | null) => void) {}
  /** Station the player is listening to; null when off or only overheard. */
  get station() { return this.where === 'car' || this.where === 'phone' ? this.tuned : null; }
  /** Station that is making sound, for whatever reason. */
  get sounding() { return this.where === 'off' ? null : this.tuned; }
  /** Call when the player's vehicle may have changed. */
  follow(v: Vehicle | null) {
    if (v === this.vehicle) return; this.vehicle = v;
    if (hasRadio(v)) { const on = this.where === 'phone' ? this.tuned : null, was = this.memory.get(v.id), id = on ?? (was !== undefined ? was : this.silent ? null : this.ids[hash('car' + v.id) % this.ids.length]); this.where = 'car'; this.car = v; this.put(id); return; }
    if (this.where === 'car') { if (this.tuned && this.car && !this.car.wrecked) this.where = 'outside'; else this.stop(); this.changed(null); }
  }
  set(id: string | null) { if (id !== null && !this.ids.includes(id)) return; if (this.where === 'car') { this.silent = id === null; this.put(id); } else { this.car = null; this.where = id === null ? 'off' : 'phone'; this.tuned = id; this.changed(id); } }
  /** Through every station and then off. */
  next(d: 1 | -1 = 1) { const n = this.ids.length + 1, i = this.station === null ? n - 1 : this.ids.indexOf(this.station), k = (((i + (d < 0 ? -1 : 1)) % n) + n) % n; this.set(k === n - 1 ? null : this.ids[k]); }
  private put(id: string | null) { this.tuned = id; if (this.car) { this.memory.delete(this.car.id); this.memory.set(this.car.id, id); if (this.memory.size > 200) this.memory.delete(this.memory.keys().next().value!); } this.changed(id); }
  menu(on: boolean, id: string) { if (on && this.where === 'off') { this.where = 'menu'; this.tuned = id; } else if (!on && this.where === 'menu') this.stop(); }
  stop() { this.where = 'off'; this.car = null; this.tuned = null; }
}
