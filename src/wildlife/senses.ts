/** What frightens animals: moving vehicles, running people, bangs. Everybody else is part of the furniture. */
import type { Character, Game, Vehicle } from '../core/types';
export interface Threat { kind: 'car' | 'foot' | 'noise'; x: number; y: number; z: number; vx: number; vz: number; speed: number; /** half length and width, height */ half: number; wide: number; tall: number; /** unit heading */ cx: number; cz: number; /** multiplies the distance at which an animal leaves */ scare: number; until: number; v: Vehicle | null; c: Character | null; mine: boolean }
const make = (): Threat => ({ kind: 'foot', x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, half: .3, wide: .3, tall: 1.8, cx: 1, cz: 0, scare: 1, until: 0, v: null, c: null, mine: false });
export interface Alarm { t: Threat; /** 0..1 and up: 1 = leave now */ level: number; dist: number }
export class Senses {
  readonly list: Threat[] = []; private pool: Threat[] = []; private noises: Threat[] = []; /** seconds the player has been quiet */ calm = 0; private out: Alarm = { t: make(), level: 0, dist: 0 }; /** every vehicle near, parked ones too */ cars: Threat[] = [];
  constructor(private g: Game) {
    g.events.on('gadgetFired', e => this.noise(e.from.x, e.from.y, e.from.z, /horn|whistle/.test(e.id) ? 45 : /camera|photo|disc|frisbee|kite/.test(e.id) ? 0 : 14)); g.events.on('gadgetHit', e => { if (!/camera|photo/.test(e.id)) this.noise(e.pos.x, e.pos.y, e.pos.z, 16); }); g.events.on('impact', e => { if (e.strength > 3) this.noise(e.pos.x, e.pos.y, e.pos.z, Math.min(60, 12 + e.strength * 3)); });
    g.events.on('vehicleWrecked', e => this.noise(e.vehicle.pos.x, e.vehicle.pos.y, e.vehicle.pos.z, 60)); g.events.on('propHit', e => this.noise(e.pos.x, e.pos.y, e.pos.z, 18)); g.events.on('land', e => { if (e.speed > 5) this.noise(e.char.pos.x, e.char.pos.y, e.char.pos.z, 9); });
  }
  /** Something loud; animals within r metres leave. */
  noise(x: number, y: number, z: number, r: number) { if (r <= 0) return; const t = make(); t.kind = 'noise'; t.x = x; t.y = y; t.z = z; t.scare = r; t.until = this.g.time.now + .7; this.noises.push(t); if (this.noises.length > 12) this.noises.shift(); }
  private next(i: number) { return (this.pool[i] ??= make()); }
  update(dt: number, x: number, z: number, r: number) {
    const { g, list } = this; let n = 0; list.length = 0; this.cars.length = 0; const me = g.player.char, now = g.time.now;
    for (const v of g.vehicles.all) { const p = v.pos, dx = p.x - x, dz = p.z - z; if (dx * dx + dz * dz > 700 * 700) continue; // as far as any animal is alive, herds in the hills included
      const s = Math.hypot(v.vel.x, v.vel.z); const t = this.next(n++); t.kind = 'car'; t.x = p.x; t.y = p.y; t.z = p.z; t.vx = v.vel.x; t.vz = v.vel.z; t.speed = s; t.half = v.spec.size[0] / 2; t.wide = v.spec.size[2] / 2; t.tall = v.spec.size[1]; const h = s > 1 ? Math.atan2(v.vel.z, v.vel.x) : v.heading; t.cx = Math.cos(h); t.cz = Math.sin(h); t.scare = (v.spec.cls === 'bicycle' || v.spec.cls === 'scooter' || v.spec.cls === 'skateboard' || v.spec.cls === 'cart' ? .7 : 1) * (v.siren || v.controls.horn ? 1.8 : 1); t.v = v; t.c = null; t.mine = v === g.player.vehicle; this.cars.push(t); /* a car that stands is only an obstacle */ if (s >= .35 || v.controls.horn) list.push(t); }
    for (const c of g.characters.all) { if (c.vehicle) continue; const p = c.pos, dx = p.x - x, dz = p.z - z; if (dx * dx + dz * dz > r * r) continue; const s = Math.hypot(c.vel.x, c.vel.z), mine = c === me || c.kind === 'remote'; const t = this.next(n++); t.kind = 'foot'; t.x = p.x; t.y = p.y; t.z = p.z; t.vx = c.vel.x; t.vz = c.vel.z; t.speed = s; t.half = t.wide = .35; t.tall = 1.8; const l = s || 1; t.cx = c.vel.x / l; t.cz = c.vel.z / l; const low = mine && (g.player.crouched || c.data.crouched); t.scare = (s > 5 ? 2.7 : s > 2.6 ? 1.6 : s > .3 ? 1 : .55) * (mine ? (low ? .55 : 1) * (1 - .35 * Math.min(1, this.calm / 6)) : .5) * (c.action === 'dance' || c.action === 'yell' ? 1.6 : 1); t.v = null; t.c = c; t.mine = c === me; list.push(t); }
    if (me && !me.vehicle) { const s = Math.hypot(me.vel.x, me.vel.z); this.calm = s > 2.6 ? 0 : this.calm + dt * (s > 1.9 ? .3 : 1); } else this.calm = 0;
    for (let i = this.noises.length - 1; i >= 0; i--) if (this.noises[i].until < now) this.noises.splice(i, 1); else list.push(this.noises[i]);
  }
  /** The most pressing thing for an animal here. `near` = how close a walker may come, `room` = how far it keeps from a passing car. */
  worst(x: number, y: number, z: number, near: number, room: number): Alarm {
    const o = this.out; o.level = 0; o.dist = 1e9; for (const t of this.list) {
      const dx = x - t.x, dz = z - t.z, d2 = dx * dx + dz * dz; if (d2 > 90 * 90 || Math.abs(y - t.y) > 26) continue; let lv = 0; const d = Math.sqrt(d2), up = Math.max(0, y - t.y - t.tall); if (t.kind === 'noise') lv = d + up < t.scare ? 1.5 - d / t.scare * .5 : 0;
      else if (t.kind === 'foot') { const R = near * t.scare, e = Math.hypot(d, up * 1.3); const closing = t.speed > .3 ? -(dx * t.vx + dz * t.vz) / (d * t.speed || 1) : 0; lv = R / Math.max(.05, e) * (closing < -.5 ? 1.12 : closing > .3 ? .72 : 1); }
      else { const a = dx * t.cx + dz * t.cz - t.half, b = Math.abs(dx * -t.cz + dz * t.cx) - t.wide, look = Math.max(5, t.speed * 1.9) * t.scare, side = room * t.scare * (.6 + Math.min(1, t.speed / 9)); if (a > -t.half * 2 - 1 && up < 4) { const u = Math.max(0, a) / look, w = Math.max(0, b) / (side + Math.max(0, a) * .13); const m = Math.hypot(u, w); lv = m < 1 ? 2 - m : 1 / (m * m * 1.6); } }
      if (lv > o.level) { o.level = lv; o.t = t; o.dist = d; }
    } return o;
  }
}
