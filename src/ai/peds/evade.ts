import { Vector3 } from 'three';
import { G } from '../../core/physics';
import type { Character, Vehicle } from '../../core/types';
import { EVADE } from '../config';
import type { Ctx } from '../context';
import type { Body2 } from '../obstacles';
import { clamp, wrap } from '../geom';
import { RoadDriver } from '../traffic/driver';

const DT = 0.1, N = 19;
/** Where one vehicle will be over the next 1.8 seconds if it carries on turning and rolling as it does now. */
interface Track { v: Vehicle; hl: number; hw: number; x: Float32Array; z: Float32Array; c: Float32Array; s: Float32Array; /** seconds before contact at which people react */ lead: number; /** extra room per second ahead: drivers change their mind */ doubt: number }
interface Motion { heading: number; speed: number; turn: number; accel: number }
/** Somebody getting out of the way. */
interface Move { c: Character; dx: number; dz: number; speed: number; /** on the move until, then waiting for it to pass until */ go: number; until: number; v: Vehicle; how: 'step' | 'dive'; gap: number; /** the characters system does the moving */ own: boolean; far: number; /** where and when it began */ x: number; z: number; since: number }
interface Escape { dx: number; dz: number; far: number; speed: number; how: 'step' | 'dive'; own: boolean; score: number }
/** Metres covered after t seconds of a movement of `far` metres. */
const travel = (t: number, far: number, speed: number, own: boolean) => (own ? (far < 2 ? Math.min(far, Math.max(0, t - 0.03) * 4.2) : t < 0.5 ? Math.max(0, t - 0.03) * 4.75 : Math.min(far, 2.23 + (t - 0.5) * 2.3)) : Math.min(far, Math.max(0, t - 0.06) * speed));
const HOPS = [0.95, 1.5, 2.2, 3.2], JUMPS = [1, 1.7, 2.6, 3.5];
export interface Listener {
  /** They started to jump out of the way. */ startled(c: Character, v: Vehicle, how: 'step' | 'dive', seconds: number): void;
  /** It is over. */ clear(c: Character, v: Vehicle, how: 'step' | 'dive', gap: number): void;
  /** Touched after all: they have been pushed aside. */ touched(c: Character, v: Vehicle, speed: number): void;
  /** A cyclist in the way of something. True if they deal with it. */ rider(v: Vehicle, by: Vehicle, eta: number, to: { x: number; z: number } | null, /** they would land clear of everything if they hopped off now */ hop: boolean): void;
}

/**
 * Nobody gets run over (docs/PLAY.md, rule 1). Twenty times a second the paths of all moving vehicles are predicted, and
 * everybody on foot who would be touched picks the spot that is clear of every one of them, not behind a wall, and close by:
 * a step aside when there is time, a dive when there is not. If a vehicle reaches somebody anyway, they are pushed to the side
 * before the vehicles system counts it as a hit, and the vehicle loses speed.
 */
export class Evade {
  private moves = new Map<Character, Move>(); private motion = new WeakMap<Vehicle, Motion>(); private tracks: Track[] = []; private pool: Track[] = [];
  private next = 0; private touchedAt = new WeakMap<Character, number>(); private dir = new Vector3(); private clock = 0;
  constructor(readonly ctx: Ctx, private on: Listener) {
    ctx.g.events.on('characterRemove', c => this.moves.delete(c));
    // vehicles hurt nobody but players, on foot, in the seat or falling off, whatever the vehicles system makes of it
    ctx.g.events.on('hurt', e => { const c = e.char, by = e.by as { stamina?: number } | null | undefined; if (c.kind !== 'player' && c.kind !== 'remote' && !c.remote && !c.dead && by?.stamina === undefined) c.health = Math.min(100, c.health + e.amount); });
  }

  /** True while somebody is jumping aside: whoever directs them has to wait. */
  busy(c: Character) { return this.moves.has(c); }

  // ── every physics step ──
  fixed(dt: number) {
    this.clock += dt;
    for (const m of this.moves.values()) {
      const { c } = m, now = this.ctx.now;
      if (c.down || c.dead || c.vehicle || c.remote) { this.moves.delete(c); continue; }
      m.gap = Math.min(m.gap, this.distance(m.v, c.pos.x, c.pos.z));
      if (now > m.until) { this.moves.delete(c); this.finish(m); continue; }
      if (!m.own) { if (now < m.go) c.move(m.dx * m.speed, m.dz * m.speed); else c.move(0, 0); }
    }
    this.contacts(dt);
  }
  private finish(m: Move) {
    m.c.move(0, 0);
    this.on.clear(m.c, m.v, m.how, m.gap);
    this.ctx.g.events.emit('dodged', { char: m.c, vehicle: m.v, gap: m.gap });
  }
  private distance(v: Vehicle, x: number, z: number) {
    const dx = x - v.pos.x, dz = z - v.pos.z, c = Math.cos(v.heading), s = Math.sin(v.heading);
    return Math.hypot(Math.max(0, Math.abs(dx * c + dz * s) - v.spec.size[0] / 2), Math.max(0, Math.abs(dz * c - dx * s) - v.spec.size[2] / 2));
  }

  /** The safety net. A little larger than the vehicles system's own box, so that this comes first. */
  private contacts(dt: number) {
    const { ctx } = this;
    for (const v of ctx.g.vehicles.all) {
      const sp = Math.hypot(v.vel.x, v.vel.z);
      if (sp < 0.4) continue;
      const hl = v.spec.size[0] / 2 + 0.34 + sp / 110 + sp * dt, hw = v.spec.size[2] / 2 + 0.28, c = Math.cos(v.heading), s = Math.sin(v.heading);
      for (const o of ctx.obstacles.near(v.pos.x, v.pos.z, hl + hw + 0.5, v.pos)) {
        const p = o.char;
        if (!p || p.kind === 'player' || p.kind === 'remote' || p.remote || p.down || p.dead || p.vehicle || Math.abs(p.pos.y - v.pos.y) > 2) continue;
        const rx = p.pos.x - v.pos.x, rz = p.pos.z - v.pos.z, f = rx * c + rz * s, r = rz * c - rx * s;
        // how fast the gap to the side opens (or closes) in this very step
        const away = ((p.vel.z - v.vel.z) * c - (p.vel.x - v.vel.x) * s) * Math.sign(r), own = Math.hypot(p.vel.x, p.vel.z) * dt;
        if (Math.abs(f) > hl + own || Math.abs(r) + away * dt * 1.5 > hw - (away > 0 ? 0.02 : 0) || rx * (v.vel.x - p.vel.x) + rz * (v.vel.z - p.vel.z) < 0) continue;
        if (sp < 1.3 && Math.hypot(v.vel.x - p.vel.x, v.vel.z - p.vel.z) < 3.3) continue; // brushing past something that barely moves
        this.push(p, v, sp, Math.abs(r) < 0.05 ? (p.id & 1 ? 1 : -1) : Math.sign(r));
      }
    }
  }
  /** Tumble to the side, never under the wheels: no damage, on their feet again within two seconds. */
  private push(p: Character, v: Vehicle, sp: number, side: number) {
    const now = this.clock;
    if (now - (this.touchedAt.get(p) ?? -9) < 1.5) return;
    this.touchedAt.set(p, now);
    const c = Math.cos(v.heading), s = Math.sin(v.heading), out = this.wall(p.pos.x, p.pos.y, p.pos.z, -s * side, c * side, 2) ? -side : side, k = clamp(2.6 + sp * 0.16, 2.8, 5), along = Math.min(1.5, sp * 0.12);
    this.moves.delete(p);
    p.knock(new Vector3(-s * out * k + (v.vel.x / sp) * along, 1.6, c * out * k + (v.vel.z / sp) * along), 1.4);
    if (!v.remote) slow(v, 0.7);
    this.on.touched(p, v, sp);
  }

  // ── twenty times a second ──
  update(dt: number) {
    if ((this.next -= dt) > 0) return;
    const step = Math.max(dt, 0.05), { ctx } = this, list = ctx.obstacles;
    this.next = 0.05;
    this.tracks.length = 0;
    for (const v of ctx.g.vehicles.all) this.follow(v, step);
    for (const t of this.tracks) {
      const mid = N >> 1, reach = Math.hypot(t.x[N - 1] - t.x[0], t.z[N - 1] - t.z[0]) / 2 + t.hl + 2.5;
      for (const o of [...list.near(t.x[mid], t.z[mid], reach, t.v.pos)]) this.consider(o, t);
    }
  }
  /** Measure how a vehicle moves and predict its path. */
  private follow(v: Vehicle, dt: number) {
    const sp = Math.hypot(v.vel.x, v.vel.z), m = this.motion.get(v);
    if (!m) { this.motion.set(v, { heading: v.heading, speed: sp, turn: 0, accel: 0 }); return; }
    m.turn += (clamp(wrap(v.heading - m.heading) / dt, -1.6, 1.6) - m.turn) * 0.5; m.accel += (clamp((sp - m.speed) / dt, -12, 8) - m.accel) * 0.4;
    m.heading = v.heading; m.speed = sp;
    if (sp < 1 || this.ctx.playerDistance(v.pos.x, v.pos.z) > 130) return;
    const lawful = !!RoadDriver.of.get(v)?.style.lawful, turn = sp > 2.5 ? m.turn : 0, a = lawful ? Math.min(0, m.accel) : clamp(m.accel, -2, 4);
    this.lay(v, sp, turn, a, lawful, lawful ? EVADE.leadLawful : v === this.ctx.g.player.vehicle && this.ctx.trespassing ? EVADE.leadMall : EVADE.lead);
    // a reckless driver in a bend may just as well straighten up: be safe either way
    if (!lawful && Math.abs(turn) > 0.12) this.lay(v, sp, 0, a, false, EVADE.leadAlt);
  }
  private lay(v: Vehicle, sp: number, turn: number, a: number, lawful: boolean, lead: number) {
    const t = (this.pool[this.tracks.length] ??= { v, hl: 0, hw: 0, x: new Float32Array(N), z: new Float32Array(N), c: new Float32Array(N), s: new Float32Array(N), lead: 0, doubt: 0 });
    t.v = v; t.hl = v.spec.size[0] / 2; t.hw = v.spec.size[2] / 2;
    // careful drivers stop for people, so nobody needs to jump until it gets really close
    t.lead = lead; t.doubt = lawful ? 0.05 : EVADE.doubt;
    let x = v.pos.x, z = v.pos.z, h = v.heading, w = sp;
    const course = Math.atan2(v.vel.z, v.vel.x) - v.heading;
    for (let i = 0; i < N; i++) {
      t.x[i] = x; t.z[i] = z; t.c[i] = Math.cos(h); t.s[i] = Math.sin(h);
      x += Math.cos(h + course) * w * DT; z += Math.sin(h + course) * w * DT; h += turn * DT;
      w = Math.max(0, w + (i < 8 ? a * DT : 0));
    }
    this.tracks.push(t);
  }
  /** Gap between a point and the vehicle at step i. */
  private gap(t: Track, i: number, x: number, z: number) {
    const dx = x - t.x[i], dz = z - t.z[i];
    return Math.hypot(Math.max(0, Math.abs(dx * t.c[i] + dz * t.s[i]) - t.hl), Math.max(0, Math.abs(dz * t.c[i] - dx * t.s[i]) - t.hw));
  }
  /** Distance from the vehicle's centre line at step i. */
  private side(t: Track, i: number, x: number, z: number) { return Math.abs((z - t.z[i]) * t.c[i] - (x - t.x[i]) * t.s[i]); }
  /** Seconds until t touches somebody moving at (vx, vz), or Infinity. */
  private eta(t: Track, x: number, z: number, vx: number, vz: number) {
    for (let i = 0; i < N; i++) if (this.gap(t, i, x + vx * i * DT, z + vz * i * DT) < EVADE.body + t.doubt * i * DT) return i * DT;
    return Infinity;
  }

  private consider(o: Body2, t: Track) {
    const { ctx } = this, c = o.char, now = ctx.now;
    if (!c) { // people on two wheels look out for motorists, not for each other
      const b = o.vehicle!;
      if (t.v.spec.size[2] < 1) return; // nor for the player on a bicycle: they make room for each other (driver.ts, elbows), and a bicycle without its rider would only roll into the way
      if (o.hw > 0.5 || b === t.v || t.lead === EVADE.leadLawful || b.remote || !b.occupants[0] || b.occupants[0].kind === 'player') return;
      const eta = this.eta(t, o.x, o.z, o.vx, o.vz);
      if (eta > EVADE.lead) return;
      const to = this.choose(o.x, b.pos.y, o.z, eta, null);
      this.on.rider(b, t.v, eta, to ? { x: o.x + to.dx * to.far * 1.5, z: o.z + to.dz * to.far * 1.5 } : null, this.lands(b, eta));
      return;
    }
    if (c.kind === 'player' || c.kind === 'remote' || c.remote || c.vehicle || c.down || c.dead || c.swimming) return;
    const m = this.moves.get(c);
    // while moving, count on it; once waiting, judge the spot we are standing on
    const left = m ? Math.max(0, m.go - now) : 0;
    let eta: number, blocked: Move | null = null;
    if (m) { // the spot they are heading for is no good any more
      if (left > (m.own ? 0.02 : m.how === 'dive' ? 0.12 : 9)) return; // in mid-air
      const gone = now - m.since, stuck = !m.own && gone > 0.16 && left > 0.05 && (c.pos.x - m.x) * m.dx + (c.pos.z - m.z) * m.dz < gone * m.speed * 0.35;
      if (stuck) blocked = m; // up against something: any other way
      else { const rest = m.own ? m.far - travel(now - m.since, m.far, m.speed, true) : m.speed * left; if (this.eta(t, c.pos.x + m.dx * rest, c.pos.z + m.dz * rest, 0, 0) === Infinity) return; }
      eta = this.eta(t, c.pos.x, c.pos.z, 0, 0);
      if (eta > t.lead) { if (left > 0) return; eta = t.lead; }
    } else { eta = Math.min(this.eta(t, c.pos.x, c.pos.z, c.vel.x, c.vel.z), this.eta(t, c.pos.x, c.pos.z, 0, 0) + 0.25); if (eta > t.lead) return; }
    let to = this.choose(c.pos.x, c.pos.y, c.pos.z, eta, c, blocked, blocked ? null : m);
    if (!to) return;
    let own = to.own && c.dodge?.(this.dir.set(to.dx, 0, to.dz), to.how) === true;
    if (to.own && !own) { // still getting up from the last one, say: on foot, then
      to = this.choose(c.pos.x, c.pos.y, c.pos.z, eta, null, blocked, blocked ? null : m, c);
      if (!to) return;
      own = false;
    }
    const { how, speed } = to, go = now + to.far / speed;
    this.moves.set(c, { c, dx: to.dx, dz: to.dz, speed, go, until: Math.max(go, now + Math.min(eta, 1.6)) + 0.35, v: t.v, how, gap: m ? m.gap : 9, own, far: to.far, x: c.pos.x, z: c.pos.z, since: now });
    if (!m) this.on.startled(c, t.v, how, Math.max(go - now, eta) + 0.35);
    if (!own) { c.face(null); c.move(to.dx * speed, to.dz * speed); }
  }

  /** The best way out: clear of every vehicle on its way here, no wall, no lane with traffic, no crowd, and not far. */
  private choose(x: number, y: number, z: number, eta: number, self: Character | null, not: Move | null = null, now: Move | undefined | null = null, walker: Character | null = null): Escape | null {
    const { ctx } = this, { own, step, dive } = EVADE, able = !!self?.dodge, me = self ?? walker, last = walker ? 4 : eta < EVADE.diveWithin ? 8 : 4;
    let best: Escape | null = null;
    // staying put is an option as well: better than crossing in front of it
    let top = Math.min(this.room(x, z, 0, 0, 0, step), 0.8) * 10 + 0.5;
    const others = ctx.obstacles.near(x, z, 6), onRoad = !!ctx.g.map.onEdge(x, z, 0b11_1111, -0.3);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
      if (not && dx * not.dx + dz * not.dz > 0.5) continue;
      const free = this.free(x, y, z, dx, dz);
      for (let n = 0; n < last; n++) {
        // hop aside by one of four distances, or throw yourself
        const jump = n > 3, self1 = able && (jump || n === 1), speed = jump ? (able ? own.dive[0] / own.dive[1] : dive) : self1 ? own.step[0] / own.step[1] : step;
        if (jump && able && n > 4) break;
        // a wall ends the roll, but there has to be room for the jump itself
        const far = self1 ? Math.min(jump ? own.dive[0] : own.step[0], free - 0.35) : jump ? JUMPS[n - 4] : HOPS[n];
        if (free < far + 0.34 || (self1 && far < (jump ? 2.2 : 1.1))) { if (jump) break; continue; }
        const ex = x + dx * far, ez = z + dz * far;
        let score = Math.min(this.room(x, z, dx, dz, far, speed, self1), 0.8) * 10 - far * 0.5 - (jump ? 0.5 : 0);
        for (const o of others) if (o.char && o.char !== me) {
          // bodies are solid: somebody standing in the way stops a dive
          const ox = o.x + o.vx * 0.2 - x, oz = o.z + o.vz * 0.2 - z, along = clamp(ox * dx + oz * dz, 0, far), d = Math.hypot(ox - dx * along, oz - dz * along);
          if (d < 0.75 && ox * dx + oz * dz > 0) score -= (0.75 - d) * 14;
        } else if (o.vehicle && o.speed < 1 && inside(o, ex, ez)) score -= 30;
        if (now && dx * now.dx + dz * now.dz > 0.7) score += 3; // no dithering
        if (!onRoad && ctx.g.map.onEdge(ex, ez, 0b11_1111, -0.3)) score -= 4;
        if (score > top) { top = score; best = { dx, dz, far, speed, how: jump ? 'dive' : 'step', own: self1, score }; }
      }
    }
    return best;
  }
  /** Could the rider get off here without ending up under somebody else? */
  private lands(b: Vehicle, eta: number) { const p = b.doorPoint(0, this.dir), { x, z } = p; return this.room(x, z, 0, 0, 0, EVADE.step) > -0.9 || (this.choose(x, b.pos.y, z, eta, b.occupants[0])?.score ?? -9) > -2; }
  /** Smallest gap to any vehicle over the next 1.8 s while moving `far` metres and then standing; far below zero if one of them gets there. */
  private room(x: number, z: number, dx: number, dz: number, far: number, speed: number, own = false): number {
    let clear = 1.2;
    for (const t of this.tracks) {
      if (Math.hypot(t.x[0] - x, t.z[0] - z) > 42) continue;
      for (let i = 0; i < N; i++) {
        const q = travel(i * DT, far, speed, own), raw = this.gap(t, i, x + dx * q, z + dz * q);
        if (raw <= 0.05) { if (i < 3 && far > 0) continue; /* already touching: get away from it */ return -2 + Math.min(1, this.side(t, i, x + dx * q, z + dz * q) / t.hw) * 0.8 + i * DT * 0.1; /* the nearer the edge the better */ }
        clear = Math.min(clear, raw - EVADE.body - t.doubt * i * DT * 0.7);
      }
    }
    return clear;
  }
  /** Room to move in a direction, up to 4 m. */
  private free(x: number, y: number, z: number, dx: number, dz: number) {
    from.x = x; from.z = z; way.x = dx; way.z = dz;
    let far = 9;
    for (const h of [1, 0.5]) { from.y = y + h; far = Math.min(far, this.ctx.g.physics.raycast(from, way, 4, G.STATIC | G.PROP)?.dist ?? 9); } // walls, and benches
    return far;
  }
  private wall(x: number, y: number, z: number, dx: number, dz: number, far: number) { return this.free(x, y, z, dx, dz) < far; }
}
const from = { x: 0, y: 0, z: 0 }, way = { x: 1, y: 0, z: 0 };
const inside = (o: Body2, x: number, z: number) => { const dx = x - o.x, dz = z - o.z; return Math.abs(dx * o.cos + dz * o.sin) < o.hl + 0.35 && Math.abs(dz * o.cos - dx * o.sin) < o.hw + 0.35; };

/** Take speed off a vehicle without it counting as a crash, where the vehicles system offers a way. */
function slow(v: Vehicle, k: number) {
  const own = (v as { slowBy?: (k: number) => void }).slowBy;
  if (own) { own.call(v, k); return; }
  const l = v.body.linvel();
  v.body.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true);
}
