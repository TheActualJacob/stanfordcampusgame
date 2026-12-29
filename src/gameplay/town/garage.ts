/** The player's own vehicles: stored as data, spawned on request, saved back when they are put away, left behind or wrecked. */
import type { Game, Vehicle } from '../../core/types';
import { money, repairCost } from '../economy/model';
import { PROPERTIES } from '../economy/property';
import type { Litter } from '../engine/litter';
import { dist, type Places, type Spot } from '../places';
import type { State, StoredVehicle } from '../state';

export const VALET_FEE = 25;
export class Garage {
  private out = new Map<string, Vehicle>(); private n = 0;
  constructor(private g: Game, private state: State, private places: Places, private litter: Litter) { g.events.on('vehicleWrecked', e => { const q = this.record(e.vehicle); if (q) { q.health = 0; state.touch(); } }); g.events.on('vehicleRemove', v => { const q = this.record(v); if (q) { this.sync(v, q); this.out.delete(q.uid); } }); }
  get list(): readonly StoredVehicle[] { return this.state.d.garage; }
  get slots() { return PROPERTIES.filter(p => this.state.d.owned.includes('home:' + p.id)).reduce((s, p) => s + p.slots, 0); }
  get full() { return this.list.length >= this.slots; }
  record(v: Vehicle | null): StoredVehicle | undefined { const id = v?.data.owned; return id ? this.state.d.garage.find(q => q.uid === id) : undefined; }
  isOut(uid: string) { const v = this.out.get(uid); return !!v && this.g.vehicles.all.has(v); }
  private sync(v: Vehicle, q: StoredVehicle) { q.color = v.color; q.health = v.wrecked ? 0 : Math.round(v.health * 100) / 100; q.upgrades = { ...v.upgraded }; this.state.touch(); }
  private uid() { let id: string; do id = 'v' + Date.now().toString(36) + (this.n++).toString(36); while (this.state.d.garage.some(q => q.uid === id)); return id; }
  /** Record a bought or registered vehicle. */
  add(spec: string, o: { color?: number; health?: number; upgrades?: Record<string, number>; from?: Vehicle; paid?: boolean } = {}): StoredVehicle | null {
    if (this.full) return null; const s = this.g.vehicles.specs[spec], q: StoredVehicle = { uid: this.uid(), spec, color: o.from?.color ?? o.color ?? s?.colors[0] ?? 0xffffff, health: o.from?.health ?? o.health ?? 1, upgrades: { ...(o.from?.upgraded ?? o.upgrades) }, home: this.state.d.home, paid: !!o.paid };
    this.state.d.garage.push(q); if (o.from) { o.from.data.owned = q.uid; o.from.role = 'player'; this.out.set(q.uid, o.from); this.litter.vehicle(o.from); } this.state.touch(); return q;
  }
  /** Bring a stored vehicle to a kerb. */
  fetch(uid: string, spot?: Spot): Vehicle | null {
    const q = this.state.d.garage.find(e => e.uid === uid); if (!q || !this.g.vehicles.specs[q.spec]) return null; if (!this.recall(q)) return this.out.get(uid)!;
    const s = spot ?? this.places.nearRoad(this.g.player.pos.x, this.g.player.pos.z), v = this.g.vehicles.spawn(q.spec, { x: s.x, y: this.g.map.height(s.x, s.z), z: s.z }, s.heading, { role: 'player', color: q.color });
    v.data.owned = q.uid; Object.assign(v.upgraded, q.upgrades); v.setColor(q.color); if (q.health < 0.98) v.damage(1 - Math.max(0.15, q.health)); this.out.set(uid, v); this.litter.vehicle(v); return v;
  }
  /** Take the vehicle off the street, noting its state. False if the player is sitting in it. */
  private recall(q: StoredVehicle): boolean { const old = this.out.get(q.uid); if (!old || !this.g.vehicles.all.has(old)) return true; if (old === this.g.player.vehicle) return false; this.sync(old, q); this.out.delete(q.uid); this.litter.take(old); this.g.vehicles.remove(old); return true; }
  /** Put the vehicle away. Registers it first if it was not the player's. Returns a message. */
  store(v: Vehicle): string { let q = this.record(v); if (!q) { if (this.full) return 'No space left'; q = this.add(v.spec.id, { from: v })!; } this.sync(v, q); this.out.delete(q.uid); this.litter.take(v); this.g.vehicles.remove(v); return `${v.spec.name} stored`; }
  drop(uid: string) { const v = this.out.get(uid); if (v) { delete v.data.owned; this.out.delete(uid); } this.state.d.garage = this.state.d.garage.filter(q => q.uid !== uid); this.state.touch(); }
  /** Cost of getting it on the road again: free unless it was wrecked. */
  recovery(q: StoredVehicle) { return q.health <= 0.1 ? repairCost(this.g.vehicles.specs[q.spec]?.price ?? 1000, 0) : 0; }
  /** Fetch for a price, with the vehicle repaired if it was a wreck. */
  order(uid: string, fee: number, spot?: Spot): string {
    const q = this.state.d.garage.find(e => e.uid === uid); if (!q) return 'Not found'; const cost = fee + this.recovery(q); if (!this.g.economy.spend(cost, 'Vehicle recovery')) return `You need ${money(cost)}`; if (q.health <= 0.1) { if (!this.recall(q)) this.out.get(uid)!.repair(); q.health = 1; } const v = this.fetch(uid, spot); return v ? `${v.spec.name} is at the kerb, ${Math.round(dist(v.pos, this.g.player.pos))} m away` : 'Could not bring it';
  }
}
