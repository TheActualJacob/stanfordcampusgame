/** Getting into and out of vehicles: which one, which seat, what the prompt says, when a door becomes a bad idea, and how to change your mind. The walking and climbing is done by src/characters/boarding.ts. */
import * as THREE from 'three';
import type { Character, Game, Vehicle } from '../core/types';
import { Hire, type Stand } from './hire';
import { BOARD } from './tune';
import { wrap } from './math';

const q = new THREE.Vector3(), GENERIC = /^(van|icecream|cruiser|golfcart|utility|bicycle|ebike|scooter|skateboard)$/, SMALL = /^(bicycle|ebike|scooter|skateboard|motorcycle)$/;
/** A vehicle the enter button would take right now, and the seat. */
interface Offer { v: Vehicle; /** a prop that turns into the vehicle when it is taken */ stand?: Stand; seat: number; /** seconds to the door */ far: number; label: string }
export const nameOf = (v: Vehicle) => (GENERIC.test(v.spec.id) ? v.spec.name.toLowerCase() : v.spec.name);

export class Board {
  busy = false; /** "Get in the Arbor": what the enter button would do, or null when it would do nothing. */ label: string | null = null;
  private since = 0; private held = -1; private pick: Offer | null = null; private leave = false; private token = 0; private look = 0; private going: 'in' | 'out' = 'in'; /** movement keys were released since the button was pressed */ private free = false;
  private hire: Hire; constructor(private g: Game) { this.hire = new Hire(g); }
  /** Distance from a point to the side of the vehicle's box. */
  static gap(v: Vehicle, p: THREE.Vector3) { const dx = p.x - v.pos.x, dz = p.z - v.pos.z, c = Math.cos(v.heading), s = Math.sin(v.heading), f = dx * c + dz * s, r = -dx * s + dz * c; return Math.hypot(Math.max(0, Math.abs(f) - v.spec.size[0] / 2), Math.max(0, Math.abs(r) - v.spec.size[2] / 2)); }
  /** The vehicle the player means: near, in front of him, in the middle of the picture, and one he can really get into. */
  best(c: Character, yaw: number): Offer | null {
    const list: { v: Vehicle; k: number }[] = []; for (const v of this.g.vehicles.all) { if (v.wrecked || v.removed || Math.abs(v.speed) > BOARD.catch) continue; const dx = v.pos.x - c.pos.x, dz = v.pos.z - c.pos.z; if (dx * dx + dz * dz > 100 || Math.abs(v.pos.y - c.pos.y) > 2.2) continue; const d = Board.gap(v, c.pos); if (d > BOARD.reach) continue; const a = Math.atan2(dz, dx); list.push({ v, k: d + Math.abs(wrap(a - c.heading)) * .32 + Math.abs(wrap(a - yaw)) * .28 + Math.abs(v.speed) * .3 + (v.remote && v.driver ? .6 : 0) }); }
    const prop = this.hire.best(c, yaw), loose: Offer | null = prop && { v: null as unknown as Vehicle, stand: prop, seat: 0, far: 0, label: prop.spec === 'scooter' ? 'Ride the e-scooter' : 'Ride the bike' };
    list.sort((a, b) => a.k - b.k); for (const { v, k } of list.slice(0, 3)) { if (prop && prop.k < k) return loose; const o = this.seatFor(c, v, false); if (o) return o; } return loose;
  }
  /** Behind the wheel if that seat is free or somebody passing by has it, else next to whoever drives. */
  private seatFor(c: Character, v: Vehicle, ride: boolean): Offer | null {
    const d = v.occupants[0], foreign = !!d && (d.remote || d.kind === 'remote' || v.role === 'mission'); let seat = 0; if (ride || foreign) { seat = this.spare(v, c.pos); if (seat < 0) { if (foreign) return null; seat = 0; } }
    const r = this.g.characters.reach ? this.g.characters.reach(c, v, seat) : { side: 0, seconds: .5 }; if (!r) return null; const n = nameOf(v); return { v, seat, far: r.seconds, label: seat ? `Ride along in the ${n}` : d && d !== c ? `Borrow the ${n}` : SMALL.test(v.spec.id) ? `Ride the ${n}` : `Get in the ${n}` };
  }
  /** Free passenger seat with the closest door. */
  private spare(v: Vehicle, p: THREE.Vector3): number { let b = -1, d = 1e9; for (let i = 1; i < v.spec.seats.length; i++) if (!v.occupants[i]) { const e = v.doorPoint(i, q).distanceToSquared(p); if (e < d) { d = e; b = i; } } return b; }
  private async go(c: Character, o: Offer) {
    if (o.stand) { o.v = this.hire.take(o.stand); o.stand = undefined; } const g = this.g, { v, seat } = o, mine = ++this.token; this.busy = true; this.since = 0; this.going = 'in'; this.free = false; c.stopAction(); let ok = false; try { ok = await g.characters.board(c, v, seat, { force: seat === 0 }); } catch (e) { console.error('[player] board', e); } if (mine !== this.token) return; this.busy = false; if (!ok) return; g.input.rumble(.2, .3, 90);
    if (seat !== 0) return; if (v.role === 'traffic' || (v.role === 'parked' && v.locked)) g.wanted.report('stealCar', c.pos); else if (v.role === 'police') g.wanted.report('stealCar', c.pos, 2); if (v.role !== 'mission') v.role = 'player';
  }
  /** `reach` is false while the player may not touch anything. */
  update(c: Character, yaw: number, on: boolean, dt: number) {
    const g = this.g, i = g.input, v = c.vehicle; this.hire.update(); if (this.busy) { this.label = null; this.during(c, yaw, dt); return; }
    if (v) { this.held = -1; this.label = null; const s = Math.abs(v.speed); if (on && i.pressed('enter')) { if (s > BOARD.bail) this.out(c, v, true); else this.leave = !this.leave || s < BOARD.step; } if (this.leave && (s < BOARD.step || c.seat !== 0)) this.out(c, v, false); else if (this.leave && on && i.throttle > .2) this.leave = false; return; }
    this.leave = false; if (!on || c.down || c.swimming) { this.held = -1; this.label = null; this.look = 0; return; } const tap = i.pressed('enter');
    if ((this.look -= dt) <= 0 || tap) { this.look = .14; this.pick = this.held < 0 ? this.best(c, yaw) : this.pick; this.label = this.pick?.label ?? null; }
    if (tap) { const o = this.pick; if (!o) { if (g.vehicles.nearest(c.pos, 1.6, k => !k.wrecked && Math.abs(k.speed) < BOARD.catch)) g.ui.notify('No room to get in'); return; } this.held = 0; const one = !!o.stand || o.v.spec.seats.length < 2 || !!o.seat; if (one || o.far > BOARD.hold || !i.down('enter')) { if (one) this.held = -1; void this.go(c, o); } return; }
    if (this.held >= 0 && this.pick) { this.held += dt; const o = this.pick; if (!g.vehicles.all.has(o.v)) this.held = -1; else if (this.held > BOARD.hold) { this.held = -1; void this.go(c, this.seatFor(c, o.v, true) ?? o); } else if (!i.down('enter')) { this.held = -1; void this.go(c, o); } }
  }
  /** On the way in or out. The button again, or walking off, stops it; W does not, because that is what people press to drive away. */
  private during(c: Character, yaw: number, dt: number) {
    const i = this.g.input; this.since += dt; if (this.since > BOARD.timeout || c.down) { this.token++; this.busy = false; this.held = -1; return; }
    if (this.held >= 0) { this.held = i.down('enter') ? this.held + dt : -1; if (this.held > BOARD.hold && !c.vehicle && this.pick) { this.held = -1; const o = this.seatFor(c, this.pick.v, true); if (o?.seat) void this.go(c, o); return; } }
    const m = Math.hypot(i.moveX, i.moveY); if (m < .3) this.free = true; let stop = this.since > .15 && i.pressed('enter'); if (this.free && m > .5) { if (this.going === 'out') stop ||= i.throttle > .2; else if (c.vehicle) stop ||= i.moveY < -.5; else { const v = this.pick?.v, d = yaw + Math.atan2(i.moveX, i.moveY); stop ||= !v || Math.abs(wrap(Math.atan2(v.pos.z - c.pos.z, v.pos.x - c.pos.x) - d)) > 1.2; } }
    if (stop) this.g.characters.quit?.(c);
  }
  /** Slowing down to get out. */ get stopping() { return this.leave || (this.busy && this.going === 'out'); }
  private out(c: Character, v: Vehicle, bail: boolean) {
    this.leave = false; const mine = ++this.token; this.busy = true; this.since = 0; this.going = 'out'; this.free = false; if (c.seat === 0) Object.assign(v.controls, { throttle: 0, brake: 0, steer: bail ? v.controls.steer * .4 : 0, handbrake: !bail, horn: false, boost: false }); if (bail) { this.g.fx.shake(.45); this.g.input.rumble(.8, .8, 260); }
    void this.g.characters.alight(c, bail ? { bail: true } : {}).catch(e => console.error('[player] alight', e)).then(() => { if (mine === this.token) this.busy = false; });
  }
}
