import type * as THREE from 'three';
import type { Character, Vehicle } from '../../core/types';
import { DISPATCH, DISPATCH_CAR, POLICE, WANTED } from '../config';
import type { Ctx } from '../context';
import { clamp, settled, wrap } from '../geom';
import { FOOT_MASK, steer } from '../peds/walker';
import { MASK } from '../../core/mapdata';
import { BIKE_MASK, directed, type Mode } from '../road/graph';
import { roadY } from '../traffic/traffic';
import { Officer, pursueOnFoot, Unit, type Quarry, type UnitKind } from './unit';
import type { Force, Wanted } from './wanted';

const VEHICLE: Record<UnitKind, string> = { bike: 'ebike', cart: 'golfcart', cruiser: 'cruiser', roadblock: 'cruiser' };
const THINK = 0.12;

const LINES = ['Hold on a moment, please.', 'Could you stop there, please?', 'A quick word, if you have a minute.', 'That is far enough. Let us talk.', 'Please stay where you are.', 'Nobody is in a hurry here but you.'];
const CALLS = ['You there in front, please pull over.', 'Please pull over at the next free spot.', 'This is campus safety. Slow down, please.', 'Pull over, please. We only want to talk.', 'The speed limit is there for the squirrels, too.'];
const LOST = ['Where did they go?', 'I had them a second ago.', 'Lost them. Everybody keep looking.'];
/** Which way somebody saw them go. */
const SEEN = (h: number) => `Somebody saw them heading ${['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][((Math.round(h / (Math.PI / 4)) % 8) + 8) % 8]}.`;
const OVER = ['Never mind. Back to the parking tickets.', 'All right, everybody, that was it.', 'Call it off. My coffee is getting cold.'];

/** Campus safety: sends units, keeps eyes on the player, and stands everybody down afterwards. */
export class Dispatch implements Force {
  readonly units = new Set<Unit>();
  /** Every officer on duty, in a vehicle or not. */
  readonly officers = new Map<Character, Officer>();
  private q: Quarry = { x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, h: 0, vehicle: null, live: false };
  /** Tips from the public that were acted on. */
  private tips = 0;
  /** Last seen driving something fast. */
  private motor = false;
  private nextSend = 0; private nextBlock = 0; private nextSlots = 0; private responding = true; private nextWord = 0; private said: Wanted['state'] = 'none';

  constructor(readonly ctx: Ctx, readonly wanted: Wanted) {
    wanted.force = this;
    const ev = ctx.g.events;
    ev.on('vehicleRemove', v => { for (const u of this.units) if (u.v === v) this.drop(u, false); });
    ev.on('characterRemove', c => this.officers.delete(c));
    ev.on('gadgetHit', e => { if (e.by === ctx.g.player.char) this.bothered(e.target); });
    ev.on('vehicleEnter', e => { if (e.char.kind !== 'cop') for (const u of this.units) if (u.v === e.vehicle && e.seat === 0) { u.v.siren = false; this.drop(u, false); } });
  }
  isOfficer = (c: Character) => c.kind === 'cop' || this.officers.has(c);
  isUnit = (v: Vehicle) => v.role === 'police';

  // ── eyes ──
  witness(p: THREE.Vector3, range: number): boolean {
    for (const o of this.officers.values()) {
      if (!o.able) continue;
      const c = o.c.pos, d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < 8 || (d < range && this.ctx.clearSight(c.x, c.y + 1.6, c.z, p.x, p.y + 1.2, p.z))) return true;
    }
    return false;
  }
  private look() {
    const { ctx, wanted } = this, p = ctx.g.player, t = p.pos, car = p.vehicle, reach = (car ? WANTED.seeVehicle : WANTED.seeFoot) * wanted.visibility;
    for (const o of this.officers.values()) {
      if (ctx.now < o.nextLook || !o.able) continue;
      o.nextLook = ctx.now + 0.22;
      const c = o.c.pos, dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz);
      if (d > reach || Math.abs(t.y - c.y) > 30) continue;
      // while searching they only notice what is roughly in front of them
      if (wanted.state === 'search' && d > 9 && Math.abs(wrap(Math.atan2(dz, dx) - o.c.heading)) > 1.35) continue;
      if (ctx.clearSight(c.x, c.y + 1.6, c.z, t.x, t.y + (car ? 1.1 : 1.3), t.z)) { o.seesAt = ctx.now; wanted.sighted(); }
    }
  }

  update(dt: number) {
    const { ctx, wanted } = this, { g } = ctx;
    if (!g.player.char) return;
    ctx.sirens.length = 0;
    for (const v of g.vehicles.all) if (v.siren && !v.wrecked) ctx.sirens.push(v);
    if (wanted.state !== 'none') { this.look(); this.track(); this.arrive(); this.reinforce(); } else this.responding = true;
    if (ctx.now > this.nextSlots) { this.nextSlots = ctx.now + 0.6; this.assign(); this.retire(); }
    for (const u of this.units) if ((u.think -= dt) <= 0) { u.think = Math.max(0, u.think + THINK); u.update(THINK, this.q.live ? this.headOff(u) : this.beat(u), Math.max(1, wanted.stars)); }
    this.radio();
    let holding = 0;
    for (const o of this.officers.values()) if (this.officer(o, dt)) holding++;
    const p = g.player, sp = p.vehicle ? Math.abs(p.vehicle.speed) : Math.hypot(p.char.vel.x, p.char.vel.z);
    if (wanted.state !== 'none' || wanted.bust > 0) wanted.hold(p.vehicle ? (sp < WANTED.bustVehicleSpeed ? holding : 0) : sp < 3 || p.char.down ? holding : 0, dt, sp > 3.2);
  }
  fixed(dt: number) { for (const u of this.units) u.control(dt); }

  /** What the force believes about the player: the truth while anyone can see them, a guess from their last course just after, the last sighting otherwise. */
  private track() {
    const { ctx, wanted, q } = this, p = ctx.g.player;
    q.live = wanted.state === 'pursuit';
    if (q.live && wanted.unseenFor > 1) {
      const lead = Math.min(wanted.unseenFor, 3), { known: k, knownVel: w } = wanted;
      q.vehicle = null; q.vx = w.x; q.vz = w.z; q.speed = Math.hypot(w.x, w.z); q.x = k.x + w.x * lead; q.z = k.z + w.z * lead; q.y = q.speed > 1 ? ctx.g.map.height(q.x, q.z) : k.y;
      return;
    }
    if (q.live) {
      const v = p.vehicle, vel = v ? v.vel : p.char.vel;
      q.x = p.pos.x; q.y = p.pos.y; q.z = p.pos.z; q.vx = vel.x; q.vz = vel.z; q.speed = Math.hypot(vel.x, vel.z); q.vehicle = v; q.h = v ? v.heading : q.speed > 0.5 ? Math.atan2(vel.z, vel.x) : p.char.heading;
      return;
    }
    q.vehicle = null; q.vx = q.vz = q.speed = 0;
    q.x = wanted.known.x; q.y = wanted.known.y; q.z = wanted.known.z;
  }
  /**
   * Not everybody runs after the player: every other unit makes for a point ahead of them and waits there, across the path or the
   * lane. `d` is how far away they still are.
   */
  private ahead(d: number, out: Quarry): Quarry | null {
    const { q, ctx } = this, { map } = ctx.g;
    if (q.speed < 2.2 || d < (q.vehicle ? 40 : 8)) return null;
    const lead = q.vehicle ? clamp(q.speed * (1.5 + d / 40), 30, 110) : clamp(d * 0.8, 10, 28), ux = q.vx / q.speed, uz = q.vz / q.speed;
    let x = q.x + ux * lead, z = q.z + uz * lead;
    // follow the bend of the way they are on
    const e = map.nearestEdge(q.x, q.z, q.vehicle ? MASK.drive : FOOT_MASK, 7);
    if (e) { const fwd = Math.cos(e.heading) * ux + Math.sin(e.heading) * uz, s = e.s + Math.sign(fwd) * lead; if (Math.abs(fwd) > 0.7 && s > 0 && s < e.edge.len) { const p = ctx.graph.point(e.edge.i * 2, s, 0, { x: 0, z: 0 }); x = p.x; z = p.z; } }
    out.x = x; out.z = z; out.y = map.height(x, z); out.vx = out.vz = out.speed = 0; out.h = q.h; out.vehicle = null; out.live = true;
    return out;
  }
  private headOff(u: Unit): Quarry { return (u.slot % 2 === 1 && this.ahead(Math.hypot(this.q.x - u.v.pos.x, this.q.z - u.v.pos.z), u.sweep)) || this.q; }
  /** What the player hears of it: a megaphone from the car, and a word when they lose them or give up. */
  private radio() {
    const { ctx, wanted, q } = this, was = this.said;
    this.said = wanted.state;
    if (wanted.tips !== this.tips) { // everybody hurries there, and the player hears why
      this.tips = wanted.tips; this.responding = true;
      if (ctx.now > this.nextWord) this.speak([SEEN(Math.atan2(wanted.knownVel.z, wanted.knownVel.x))]);
    }
    let near = 1e9;
    for (const u of this.units) if (u.crewed && u.mode !== 'leave') near = Math.min(near, Math.hypot(u.v.pos.x - ctx.focus.x, u.v.pos.z - ctx.focus.z));
    if (was === 'pursuit' && this.said === 'search' && near < 70) this.speak(LOST);
    else if (was === 'search' && this.said === 'none' && near < 120) this.speak(OVER);
    else if (q.live && this.said === 'pursuit' && near < 38 && q.speed > 3) this.ask(q.vehicle ? CALLS : LINES);
  }
  private speak(lines: string[]) { this.nextWord = this.ctx.now + 6; void this.ctx.g.ui.subtitle('Campus safety', this.ctx.rnd.pick(lines), 2600); }
  /** Where they expect the player by now: a car last seen speeding south is further south. */
  private guess() {
    const { wanted } = this, { known: k, knownVel: w } = wanted, t = Math.hypot(w.x, w.z) > 5 ? Math.min(wanted.knownFor, 14) * 0.85 : 0;
    return { x: k.x + w.x * t, z: k.z + w.z * t };
  }
  /** Where one unit goes while the player is out of sight: straight to where they should be by now, then fanning out from there. */
  private beat(u: Unit): Quarry {
    const { ctx, wanted } = this, s = u.sweep;
    s.urgent = this.responding; s.live = false; s.vehicle = null;
    if (this.responding) { const p = this.guess(); s.x = p.x; s.z = p.z; s.y = ctx.g.map.height(s.x, s.z); u.sweepUntil = 0; return s; }
    if (ctx.now > u.sweepUntil) {
      const r = 14 + wanted.evade * 90, a = u.slot * 2.4 + ctx.rnd() * 1.6, p = this.guess();
      s.x = p.x + Math.cos(a) * r; s.z = p.z + Math.sin(a) * r; s.y = ctx.g.map.height(s.x, s.z);
      u.sweepUntil = ctx.now + ctx.jitter(8, 12);
    }
    return s;
  }

  /** Until somebody has looked at the last known position the search has not really begun, so the player gains little by standing still. */
  private arrive() {
    const { wanted } = this, p = this.guess(), k = { x: p.x, y: this.ctx.g.map.height(p.x, p.z), z: p.z };
    if (wanted.state === 'pursuit') this.responding = true; // seen again: that spot comes first once they lose sight
    else if (this.responding) for (const o of this.officers.values()) {
      const c = o.c.pos, d = Math.hypot(c.x - k.x, c.z - k.z);
      // passing by on the far side of a building, or looking the other way, does not count
      if (d < 8 || (d < 40 && Math.abs(wrap(Math.atan2(k.z - c.z, k.x - c.x) - o.c.heading)) < 1.2 && this.ctx.clearSight(c.x, c.y + 1.6, c.z, k.x, k.y + 1.2, k.z))) { this.responding = false; break; }
    }
    wanted.pace = this.responding ? 0.4 : 1;
  }

  // ── officers on foot ──
  /** Returns true while this officer has hold of the player. */
  private officer(o: Officer, dt: number): boolean {
    const { ctx, wanted, q } = this, { g } = ctx, c = o.c, u = o.unit;
    if (o.state === 'moving' || !o.able || ctx.evading(o.c)) return false;
    if (o.state === 'riding') {
      if (!c.vehicle) { o.state = 'foot'; return false; }
      if (wanted.state !== 'pursuit' || !u) return false;
      const d = Math.hypot(q.x - c.pos.x, q.z - c.pos.z), slow = Math.abs(c.vehicle.speed) < 2.5;
      const near = d < POLICE.dismount + (q.vehicle ? 1 : 3) && q.speed < (q.vehicle ? 1.6 : 7);
      if (slow && ((q.live && near) || (u.wedged && q.live && d < 100) || c.vehicle.wrecked)) { o.state = 'moving'; settled(g.characters.alight(c), () => { o.state = c.vehicle ? 'riding' : 'foot'; o.nextRoute = 0; }); }
      return false;
    }
    if (wanted.state === 'none') { this.goHome(o, dt); return false; }
    const d = Math.hypot(q.x - c.pos.x, q.z - c.pos.z), stars = Math.max(1, wanted.stars);
    // they are driving off: back to the vehicle
    if (u && u.usable && u.kind !== 'roadblock' && ((q.vehicle && q.speed > 5 && d > 9) || d > POLICE.remount + 18)) { if (this.board(o, u, dt, POLICE.runSpeed[stars])) return false; }
    const other = o.c.id % 2 && !q.vehicle && q.live ? this.ahead(d, o.goal) : null;
    const held = pursueOnFoot(o, other ?? q, POLICE.runSpeed[stars] * (ctx.now < o.slowUntil ? POLICE.gadgetPace : 1), other ? 0 : WANTED.bustReach, dt);
    if (!held) { if (q.live && d < 7) this.ask(); return false; }
    this.ask();
    return q.live && ctx.now - o.seesAt < 1;
  }
  /** Whatever a gadget does to them, it wears off in seconds and does not make them any friendlier. */
  private bothered(target: unknown) {
    const { ctx } = this, ref = ((target as { ref?: unknown } | undefined)?.ref ?? target) as Character & Vehicle, until = ctx.now + POLICE.gadgetSeconds, o = this.officers.get(ref as Character);
    if (o) { o.slowUntil = until; return; }
    for (const u of this.units) if (u.v === ref) { u.slowUntil = until; this.wanted.report('hitCop', u.v.pos, 0.4); }
  }
  /** They ask. Whoever stands still long enough is written up. */
  private ask(lines = LINES) {
    const { ctx } = this;
    if (ctx.now < this.nextWord) return;
    this.speak(lines);
    this.nextWord = ctx.now + ctx.jitter(9, 13);
  }
  private board(o: Officer, u: Unit, dt: number, speed: number): boolean {
    const { ctx } = this, c = o.c, seat = u.v.occupants[0] ? u.v.occupants.findIndex(x => !x) : 0;
    if (seat < 0) return false;
    const p = u.v.doorPoint(seat), d = Math.hypot(p.x - c.pos.x, p.z - c.pos.z);
    if (d > 55) return false;
    if (d < 2.4) { o.state = 'moving'; c.move(0, 0); settled(ctx.g.characters.board(c, u.v, seat), ok => { o.state = ok ? 'riding' : 'foot'; }); return true; }
    const v = steer(ctx, c, (p.x - c.pos.x) / d, (p.z - c.pos.z) / d, speed);
    c.face(null); c.move(v.x, v.z);
    return true;
  }
  private goHome(o: Officer, dt: number) {
    if (o.c.action) o.c.stopAction();
    if (o.unit && o.unit.usable && this.board(o, o.unit, dt, 2.4)) return;
    if (this.ctx.now > o.nextRoute) {
      o.nextRoute = this.ctx.now + 30;
      const hit = this.ctx.g.map.nearestEdge(o.c.pos.x, o.c.pos.z, 0b1_1111_1100_0000_0000, 60);
      if (hit) o.walker.wander(hit.edge.i * 2, hit.s);
    }
    o.walker.update(dt, 1.4);
  }

  // ── numbers ──
  private count(k: UnitKind) { let n = 0; for (const u of this.units) if (u.kind === k && u.mode !== 'leave' && u.usable) n++; return n; }
  private reinforce() {
    const { ctx, wanted, q } = this;
    if (wanted.state === 'pursuit' && wanted.unseenFor < 1) this.motor = !!q.vehicle && q.vehicle.spec.topSpeed > 14 && !/cart/.test(q.vehicle.spec.cls);
    const plan = (this.motor && (wanted.stars === 1 || wanted.stars === 2) && DISPATCH_CAR[wanted.stars]) || DISPATCH[wanted.stars];
    if (!ctx.g.ai.enabled && !wanted.stars) return;
    if (ctx.now > this.nextSend && this.officers.size < 16) {
      const want: UnitKind | null = this.count('bike') < plan.bikes ? 'bike' : this.count('cruiser') < plan.cruisers ? 'cruiser' : this.count('cart') < plan.carts ? 'cart' : null;
      if (want) this.nextSend = ctx.now + (this.send(want) ? plan.every * (this.units.size < 2 ? 0.35 : 1) : 0.25);
    }
    if (plan.road && ctx.now > this.nextBlock && wanted.state === 'pursuit' && this.count('roadblock') < plan.road * 2) this.nextBlock = ctx.now + (this.roadblock() ? 16 : 1.5);
  }
  /** Bring a unit in by road, out of sight, preferably from ahead. */
  private send(kind: UnitKind): boolean {
    const { ctx, wanted } = this, { g, graph } = ctx, t = this.guess(), mode: Mode = kind === 'bike' ? 'bike' : 'car', good = graph.good(mode), vel = wanted.knownVel, sp = Math.hypot(vel.x, vel.z);
    for (let i = 0; i < 7; i++) {
      const lead = sp > 6 && ctx.rnd() < 0.65 ? Math.atan2(vel.z, vel.x) + ctx.jitter(-0.9, 0.9) : ctx.rnd() * 6.28, r = ctx.jitter(POLICE.spawnMin, kind === 'bike' ? 110 : POLICE.spawnMax), x = t.x + Math.cos(lead) * r, z = t.z + Math.sin(lead) * r;
      const hit = g.map.nearestEdge(x, z, mode === 'bike' ? 0b1_0010_0111_0000 : 0b0_0011_1111 | 0b100_0000, 45, e => !!(good[e.i * 2] || good[e.i * 2 + 1]));
      if (!hit) continue;
      const d0 = Math.hypot(hit.x - ctx.focus.x, hit.z - ctx.focus.z);
      if (d0 < POLICE.spawnMin * 0.8 || d0 > (wanted.state === 'pursuit' ? POLICE.spawnMax + 50 : 290)) continue;
      const way = ctx.router.route(hit, t, { mask: mode === 'bike' ? BIKE_MASK : MASK.drive, oneway: true, maxNodes: 4000 });
      if (!way || way.len > r * (i < 3 ? 1.7 : 2.6) + 80) continue; // divided roads can make a nearby spot a long drive
      // face the way the route starts, so nobody has to turn round in the road
      const d = way.d[0], s = way.s0, p = graph.point(d, s, graph.offset(d, 0, mode), { x: 0, z: 0 }), y = roadY(ctx, d, s, p.x, p.z);
      if (ctx.visible(p.x, y, p.z, 200) || !ctx.obstacles.clear(p.x, p.z, 6)) continue;
      const u = this.make(kind, p.x, y, p.z, graph.heading(d, s), kind === 'bike' ? 1 : 2);
      if (!u) return false;
      const v0 = kind === 'cruiser' ? 12 : 5, h = u.v.heading;
      u.v.vel.set(Math.cos(h) * v0, 0, Math.sin(h) * v0); u.v.speed = v0; u.v.body.setLinvel({ x: u.v.vel.x, y: 0, z: u.v.vel.z }, true);
      return true;
    }
    return false;
  }
  private make(kind: UnitKind, x: number, y: number, z: number, h: number, crew: number): Unit | null {
    const { g } = this.ctx;
    if (!g.vehicles.specs[VEHICLE[kind]]) return null;
    const v = g.vehicles.spawn(VEHICLE[kind], { x, y, z }, h, { role: 'police' }), u = new Unit(this.ctx, v, kind, this.wanted);
    this.units.add(u);
    for (let i = 0; i < Math.min(crew, v.occupants.length); i++) {
      const o = this.recruit(x, y, z, h, u);
      o.state = 'moving';
      settled(g.characters.board(o.c, v, i, { instant: true }), ok => { o.state = ok ? 'riding' : 'foot'; });
    }
    return u;
  }
  private recruit(x: number, y: number, z: number, h: number, u: Unit | null): Officer {
    const looks = this.ctx.g.characters.looks.filter(l => l.tags.includes('cop')), c = this.ctx.g.characters.spawn({ kind: 'cop', pos: { x, y, z }, heading: h, look: looks.length ? this.ctx.rnd.pick(looks).id : undefined }), o = new Officer(this.ctx, c, u);
    c.data.ai = 'cop';
    this.officers.set(c, o);
    if (u) u.officers.push(o);
    return o;
  }

  /** Two cruisers across the road the player is about to take, with room to squeeze past on the verge. */
  private roadblock(): boolean {
    const { ctx } = this, { g, graph } = ctx, pv = g.player.vehicle;
    if (!pv || Math.abs(pv.speed) < 8) return false;
    const hit = g.map.nearestEdge(pv.pos.x, pv.pos.z, 0b11_1111, 14);
    if (!hit) return false;
    let d = directed(hit.edge.i, Math.cos(hit.heading - pv.heading) >= 0), left = (d & 1 ? hit.s : hit.edge.len - hit.s), far = ctx.jitter(105, 150);
    const seen = new Set<number>();
    while (left < far) {
      const next = ctx.pick(graph.successors(d, 0b11_1111), n => Math.max(0, Math.cos(graph.headStart[n] - graph.headEnd[d])) ** 3 / (1 + graph.edge(n).cls));
      if (next === null || seen.has(next)) return false;
      seen.add(next); d = next; left += graph.edge(d).len;
    }
    const e = graph.edge(d), s = e.len - (left - far);
    if (e.len < 14 || s < 5 || s > e.len - 5 || e.w > 17 || e.bridge) return false;
    const h = graph.heading(d, s), p = { x: 0, z: 0 };
    graph.point(d, s, 0, p);
    if (Math.hypot(p.x - pv.pos.x, p.z - pv.pos.z) < 75 || !ctx.obstacles.clear(p.x, p.z, 7)) return false;
    const cars = e.w > 8 ? 2 : 1;
    for (let i = 0; i < cars; i++) {
      graph.point(d, s + i * 1.2, cars === 1 ? 0 : (i ? 1 : -1) * Math.min(e.w / 4, 2.9), p);
      const u = this.make('roadblock', p.x, g.map.height(p.x, p.z) + 0.05, p.z, h + Math.PI / 2 + (i ? 0.25 : -0.25), 0);
      if (!u) return i > 0;
      const o = this.recruit(p.x + Math.cos(h) * 3, g.map.height(p.x + Math.cos(h) * 3, p.z + Math.sin(h) * 3) + 0.05, p.z + Math.sin(h) * 3, h + Math.PI, u);
      o.state = 'foot';
    }
    return true;
  }

  private assign() {
    const list = [...this.units].filter(u => u.crewed && u.kind !== 'roadblock').sort((a, b) => Math.hypot(a.v.pos.x - this.q.x, a.v.pos.z - this.q.z) - Math.hypot(b.v.pos.x - this.q.x, b.v.pos.z - this.q.z));
    list.forEach((u, i) => { u.slot = this.wanted.stars >= 3 ? i : i === 0 ? 0 : 4; });
  }
  /** Send home what is no use: too far, wrecked, abandoned or behind the action. */
  private retire() {
    const { ctx, wanted } = this, off = wanted.state === 'none';
    for (const u of this.units) {
      const p = u.v.pos, d = ctx.playerDistance(p.x, p.z), seen = d < 200 && ctx.visible(p.x, p.y, p.z, 200), empty = !u.officers.some(o => o.able && (o.c.vehicle === u.v || Math.hypot(o.c.pos.x - p.x, o.c.pos.z - p.z) < 60));
      const limit = off ? 70 : u.kind === 'roadblock' ? 170 : POLICE.keep;
      if (d > limit && (!seen || d > 300)) this.drop(u, true);
      // left behind for good: the next ones come from ahead
      else if (!off && !seen && (u.useless || (this.q.vehicle && this.q.speed > 8 && d > 140 && (p.x - this.q.x) * this.q.vx + (p.z - this.q.z) * this.q.vz < 0))) this.drop(u, true);
      else if (d > 40 && !seen && (u.v.wrecked || empty || (u.kind === 'roadblock' && ctx.now - u.born > 40))) this.drop(u, true);
    }
    for (const o of this.officers.values()) {
      if (o.c.vehicle) continue;
      const p = o.c.pos, d = ctx.playerDistance(p.x, p.z);
      if (d > (off ? 60 : 130) && !ctx.visible(p.x, p.y, p.z, 170)) { this.officers.delete(o.c); ctx.g.characters.remove(o.c); }
      else if (o.unit && !this.units.has(o.unit)) o.unit = null;
    }
  }
  /** Forget a unit, optionally removing the vehicle and whoever is inside. */
  private drop(u: Unit, remove: boolean) {
    this.units.delete(u);
    u.dispose();
    for (const o of u.officers) { o.unit = null; if (remove && (o.c.vehicle === u.v || !o.c.vehicle)) { this.officers.delete(o.c); this.ctx.g.characters.remove(o.c); } }
    if (remove) this.ctx.g.vehicles.remove(u.v);
  }
  standDown() {
    for (const u of this.units) u.leave();
    for (const o of this.officers.values()) { o.nextRoute = 0; o.c.stopAction(); o.c.face(null); }
  }
  clear(x: number, z: number, r: number) { for (const u of [...this.units]) if (Math.hypot(u.v.pos.x - x, u.v.pos.z - z) < r) this.drop(u, true); for (const o of [...this.officers.values()]) if (Math.hypot(o.c.pos.x - x, o.c.pos.z - z) < r) { this.officers.delete(o.c); this.ctx.g.characters.remove(o.c); } }
}
