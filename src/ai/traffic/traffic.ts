import type { Character, Vehicle } from '../../core/types';
import { thrift } from '../../core/thrift';
import { Cls } from '../../core/mapdata';
import { CLASSES, HARMLESS, TRAFFIC } from '../config';
import type { Ctx } from '../context';
import { clamp, settled } from '../geom';
import { maskOf, type Mode } from '../road/graph';
import type { RouteSource } from '../road/path';
import { TrafficCar } from './car';
import { RoadDriver } from './driver';
import { Classes, groupSize } from './classes';
import { Stops } from './stops';

const PER_METRE: Record<number, number> = {
  [Cls.Motorway]: TRAFFIC.perMetre.motorway, [Cls.Trunk]: TRAFFIC.perMetre.primary, [Cls.Primary]: TRAFFIC.perMetre.primary, [Cls.Secondary]: TRAFFIC.perMetre.secondary, [Cls.Tertiary]: TRAFFIC.perMetre.tertiary,
  [Cls.Residential]: TRAFFIC.perMetre.residential, [Cls.Service]: TRAFFIC.perMetre.service, [Cls.ParkingAisle]: TRAFFIC.perMetre.aisle,
};
const BIKES = ['bicycle', 'bicycle', 'bicycle', 'ebike', 'scooter', 'scooter', 'skateboard'];
/** What people take to class. */
const TO_CLASS = ['bicycle', 'bicycle', 'bicycle', 'bicycle', 'bicycle', 'bicycle', 'bicycle', 'ebike', 'ebike', 'scooter', 'skateboard'];

/** Keeps the roads around the player alive: how many vehicles, where they appear, when they leave. */
export class Traffic {
  readonly cars = new Map<Vehicle, TrafficCar>();
  /** Vehicles this system created that nobody drives any more. */
  readonly strays = new Map<Vehicle, number>();
  private target = { car: 0, bike: 0 }; private weights: { i: number; w: number }[] = []; private bikeWeights: { i: number; w: number }[] = [];
  private nextCensus = 0; private nextSpawn = 0; private lastFocus = { x: 1e9, z: 1e9 }; private fill = 0;
  /** Vehicles that arrived over the network and may later be handed to us. */
  private foreign = new WeakSet<Vehicle>();

  private stops: Stops;
  /** The stream of bicycles between classes. */
  readonly classes: Classes;

  constructor(readonly ctx: Ctx) {
    this.stops = new Stops(ctx);
    this.classes = new Classes(ctx);
    const ev = ctx.g.events;
    ev.on('vehicleEnter', e => { const c = this.cars.get(e.vehicle); if (c && e.seat === 0 && e.char !== c.person) this.forget(e.vehicle, true); });
    ev.on('vehicleRemove', v => { this.strays.delete(v); const c = this.cars.get(v); if (c) { c.dispose(); this.cars.delete(v); if (c.person && !c.person.vehicle) this.release(c.person); } });
    ev.on('vehicleSpawn', v => { if (v.remote) this.foreign.add(v); });
    ev.on('vehicleDamage', e => this.onDamage(e.vehicle, e.amount, e.by));
    ev.on('vehicleWrecked', e => { for (const c of this.cars.values()) if (c.v !== e.vehicle && Math.hypot(c.v.pos.x - e.vehicle.pos.x, c.v.pos.z - e.vehicle.pos.z) < 25) c.panic(9); });
    ev.on('gadgetFired', e => { if (!HARMLESS.test(e.id)) for (const c of this.cars.values()) if (Math.hypot(c.v.pos.x - e.from.x, c.v.pos.z - e.from.z) < 14 && ctx.rnd() < 0.35) c.panic(7); });
    ev.on('gadgetHit', e => { const v = e.target?.kind === 'vehicle' ? e.target.ref : e.target; const c = v && this.cars.get(v); if (c) c.panic(10); });
  }
  /** Called with characters that no longer belong to a car, so they become ordinary pedestrians. */
  onPerson: ((c: Character, scared: boolean) => void) | null = null;
  private release(c: Character, scared = false) { if (this.ctx.g.characters.all.has(c) && !c.remote) this.onPerson?.(c, scared); }

  private onDamage(v: Vehicle, amount: number, by: unknown) {
    const c = this.cars.get(v);
    if (!c || amount < 0.004) return;
    if (c.mode === 'bike' && amount < 0.05 && this.cars.get(by as Vehicle)?.mode === 'bike') return; // two cyclists brushed against each other
    const p = this.ctx.g.player, src = by as { pos?: { x: number; z: number } } | undefined, mine = by && (by === p.vehicle || by === p.char);
    c.bumped(amount * 60, src?.pos ? { x: src.pos.x, z: src.pos.z } : null, !!mine && this.ctx.g.wanted.stars >= 2);
  }

  /** The polite way to get a car: its driver pulls up, gets out, waves and walks off. */
  askOut(v: Vehicle): Promise<boolean> {
    const c = this.cars.get(v);
    if (!c || c.mode !== 'car') return Promise.resolve(false);
    return new Promise(res => c.askOut(ok => { if (ok && this.cars.has(v)) { const p = c.person; this.forget(v); if (p) this.onWave?.(p); } res(ok); }));
  }
  /** Somebody handed over their car. */
  onWave: ((c: Character) => void) | null = null;
  /** Stop driving a vehicle without removing it. */
  forget(v: Vehicle, stolen = false) {
    const c = this.cars.get(v);
    if (!c) return;
    c.dispose();
    this.cars.delete(v);
    if (!v.remote) this.strays.set(v, this.ctx.now);
    if (c.person) { const p = c.person; c.person = null; if (stolen) queueMicrotask(() => this.release(p, true)); else if (!p.vehicle) this.release(p); }
  }

  // ── budgets ──
  private census() {
    const { ctx } = this, { graph } = ctx, f = ctx.focus, R = TRAFFIC.spawnMax, tod = ctx.zones.traffic(), good = graph.good('car'), goodB = graph.good('bike');
    let cars = 0, bikes = 0;
    this.weights.length = this.bikeWeights.length = 0;
    for (const i of graph.malls) { // the busiest bike roads of all
      const e = ctx.g.map.edges[i], k = e.pts.length >> 2, b = e.len / 80;
      if (Math.hypot(e.pts[k * 2] - f.x, e.pts[k * 2 + 1] - f.z) < TRAFFIC.bikeSpawnMax + e.len / 2 && (goodB[i * 2] || goodB[i * 2 + 1])) { bikes += b; this.bikeWeights.push({ i, w: b * 2 }); }
    }
    const people = ctx.zones.people(ctx.zones.at(f.x, f.z));
    for (const e of ctx.g.map.edgeGrid.query(f.x - R, f.z - R, f.x + R, f.z + R)) {
      const k = e.pts.length >> 2, d = Math.hypot(e.pts[k * 2] - f.x, e.pts[k * 2 + 1] - f.z);
      if (d > R + e.len / 2) continue;
      const w = (PER_METRE[e.cls] ?? 0) * e.len * (e.oneway ? Math.max(1, e.lanes) * 0.6 : 1) * (good[e.i * 2] || good[e.i * 2 + 1] ? 1 : 0);
      if (w > 0) { cars += w; this.weights.push({ i: e.i, w }); }
      if (d < TRAFFIC.bikeSpawnMax + e.len / 2 && (goodB[e.i * 2] || goodB[e.i * 2 + 1])) {
        const b = (e.cls === Cls.Cycleway ? 1 / 90 : e.cls === Cls.Pedestrian ? 1 / 150 : e.cls === Cls.Residential || e.cls === Cls.Service || e.cls === Cls.Tertiary ? 1 / 500 : 0) * e.len;
        if (b > 0) { bikes += b; this.bikeWeights.push({ i: e.i, w: b * (d < 60 ? 2 : 1) }); }
      }
    }
    const busy = 1 - 0.09 * ctx.g.wanted.stars, q = ctx.budget * ctx.g.ai.density.traffic * busy;
    this.target.car = Math.round(Math.min(TRAFFIC.maxCars, cars * tod) * q);
    this.target.bike = Math.round(Math.min(TRAFFIC.maxBikes, bikes * people * 1.3) * q);
    this.classes.update();
    const rush = this.classes.rush;
    ctx.riding = 0;
    if (rush > 0) { // the riders take the place of others, so the totals stay as they are
      const all = this.target.car + this.target.bike, most = (TRAFFIC.maxCars + TRAFFIC.maxBikes) * q;
      this.target.bike = Math.max(this.target.bike, Math.round(CLASSES.riders * rush * q));
      this.target.car = Math.max(Math.min(this.target.car, CLASSES.cars), Math.min(this.target.car, Math.round(Math.max(all, most) - this.target.bike)));
      ctx.riding = Math.round(CLASSES.walkers * rush * q);
    }
  }
  /** Vehicles of a kind near the player, whoever owns them. */
  private population(mode: Mode): number {
    const f = this.ctx.focus, r = mode === 'car' ? TRAFFIC.keep : TRAFFIC.keepBike;
    let n = 0;
    for (const v of this.ctx.g.vehicles.all) if (v.role === 'traffic' && isBike(v) === (mode === 'bike') && Math.hypot(v.pos.x - f.x, v.pos.z - f.z) < r) n++;
    return n;
  }

  update(dt: number) {
    const { ctx } = this, { g } = ctx, f = ctx.focus;
    this.classes.tick();
    const think = 1 / TRAFFIC.thinkHz, { calm, slower } = thrift(g);
    for (const c of this.cars.values()) {
      if (c.v.remote) { c.dispose(); this.cars.delete(c.v); this.foreign.add(c.v); continue; }
      if ((c.think -= dt) <= 0) { const far = ctx.playerDistance(c.v.pos.x, c.v.pos.z) > calm; if (c.v.spec.cls === 'bus') this.stops.update(c); c.update(far ? think * slower : think); c.think += far ? think * slower : think; if (c.think < 0) c.think = 0; }
    }
    if (ctx.now >= this.nextCensus) {
      this.nextCensus = ctx.now + 1.5;
      const jump = Math.hypot(f.x - this.lastFocus.x, f.z - this.lastFocus.z) > 120;
      this.lastFocus = { x: f.x, z: f.z };
      if (jump) this.fill = 60; // new place: populate it at once instead of trickling in
      this.census();
      this.retire();
      this.adopt();
      this.crew();
    }
    if (!g.ai.enabled || g.interiors.current) return;
    if (this.fill > 0 || ctx.now >= this.nextSpawn) {
      this.nextSpawn = ctx.now + 0.22;
      const tries = this.fill > 0 ? 6 : 2;
      for (let i = 0; i < tries; i++) {
        this.fill = Math.max(0, this.fill - 1);
        const mode: Mode = this.population('car') < this.target.car ? 'car' : this.population('bike') < this.target.bike ? 'bike' : 'car';
        if (this.population(mode) >= this.target[mode]) { this.fill = 0; break; }
        if (mode === 'bike' && this.classes.rush > 0 && ctx.rnd() < 0.85) this.group(this.fill > 0); else this.spawn(mode, this.fill > 0);
      }
    }
  }
  /** 60 Hz steering and pedals. */
  fixed(dt: number) { for (const c of this.cars.values()) if (!c.v.remote) c.control(dt); }

  /** Try one spot. `arriving` allows closer spots because the area is only just being shown. */
  private spawn(mode: Mode, arriving: boolean): boolean {
    const { ctx } = this, { g, graph } = ctx, f = ctx.focus, bike = mode === 'bike', pool = bike ? this.bikeWeights : this.weights;
    const hit = ctx.pick(pool, p => p.w);
    if (!hit) return false;
    const e = g.map.edges[hit.i], good = graph.good(mode), a = e.i * 2, d = good[a] && good[a + 1] ? a + (ctx.rnd() < 0.5 ? 1 : 0) : good[a] ? a : a + 1;
    const lane = bike ? 0 : ctx.rnd.int(graph.lanes(d)), s = ctx.jitter(0.1, 0.9) * e.len, p = graph.point(d, s, graph.offset(d, lane, mode), { x: 0, z: 0 }), r = Math.hypot(p.x - f.x, p.z - f.z);
    const near = arriving ? 38 : bike ? TRAFFIC.bikeSpawnMin : TRAFFIC.spawnMin;
    if (r < near || r > (bike ? TRAFFIC.bikeSpawnMax : TRAFFIC.spawnMax) || !g.map.inWorld(p.x, p.z, 40)) return false;
    if (ctx.junctions.of(graph.to(d)) && e.len - s < 12) return false;
    // moving away from us and behind: it would only be thrown out again
    const pv = g.player.vehicle;
    if (!arriving && pv && pv.vel.length() > 8 && (p.x - f.x) * pv.vel.x + (p.z - f.z) * pv.vel.z < 0 && ctx.rnd() < 0.8) return false;
    const y = roadY(ctx, d, s, p.x, p.z);
    if (!arriving && ctx.visible(p.x, y, p.z, TRAFFIC.visibleRange)) return false;
    if (g.net.active) for (const q of g.net.players.values()) if (q.char && Math.hypot(q.char.pos.x - p.x, q.char.pos.z - p.z) < near * 0.8) return false;
    if (!ctx.obstacles.clear(p.x, p.z, bike ? 4 : 11)) return false;
    const spec = bike ? (graph.mall[e.i] && ctx.rnd() < 0.05 ? 'golfcart' : ctx.rnd.pick(BIKES)) : g.vehicles.pick('traffic', ctx.rnd), sp = g.vehicles.specs[spec];
    if (!sp || (!bike && sp.size[0] > 8 && (e.cls >= Cls.Service || e.cls === Cls.Residential)) || (sp.cls === 'cart' && e.cls < Cls.Tertiary)) return false;
    const h = graph.heading(d, s), v = g.vehicles.spawn(spec, { x: p.x, y, z: p.z }, h, { role: 'traffic' });
    const c = this.attach(v, mode, d, s, lane), v0 = Math.min(c.driver.path.v[0] || 6, bike ? 4 : 11) * 0.75;
    v.vel.set(Math.cos(h) * v0, 0, Math.sin(h) * v0);
    v.speed = v0;
    v.body.setLinvel({ x: v.vel.x, y: 0, z: v.vel.z }, true);
    if (bike || r < TRAFFIC.driverIn) this.seat(c);
    return true;
  }
  /** A few riders on their way to class, or home, together. */
  private group(arriving: boolean): boolean {
    const { ctx } = this, { g, graph } = ctx, f = ctx.focus;
    let close = 0;
    for (const c of this.cars.values()) if (c.mode === 'bike' && Math.hypot(c.v.pos.x - f.x, c.v.pos.z - f.z) < 60) close += c.driver.idle > 1.5 ? 2.5 : 1; // nobody joins a queue
    const at = close < CLASSES.close ? this.classes.start(arriving) : null;
    if (!at || at.r < (arriving ? 25 : TRAFFIC.bikeSpawnMin) || at.r > TRAFFIC.keepBike - 12) return false;
    const n = groupSize(ctx), pace = ctx.jitter(CLASSES.pace[0], CLASSES.pace[1]), right = ctx.jitter(CLASSES.spread[0], CLASSES.spread[1]);
    let s = at.s, came = 0;
    for (let i = 0; i < n && s > 0.5; i++, s -= ctx.jitter(1.6, 4.2)) {
      const p = graph.point(at.d, s, graph.offset(at.d, 0, 'bike'), { x: 0, z: 0 }), y = roadY(ctx, at.d, s, p.x, p.z), spec = ctx.rnd.pick(TO_CLASS);
      if (!g.vehicles.specs[spec] || !ctx.obstacles.clear(p.x, p.z, 2.2) || (!arriving && ctx.visible(p.x, y, p.z, TRAFFIC.visibleRange))) break;
      if (g.net.active && [...g.net.players.values()].some(q => q.char && Math.hypot(q.char.pos.x - p.x, q.char.pos.z - p.z) < 40)) break;
      const h = graph.heading(at.d, s), v = g.vehicles.spawn(spec, { x: p.x, y, z: p.z }, h, { role: 'traffic' }), c = this.attach(v, 'bike', at.d, s, 0, this.classes.route(at.way), clamp(right + ctx.jitter(-0.55, 0.55), CLASSES.spread[0], CLASSES.spread[1]));
      c.calm.pace = pace * (1 + ctx.jitter(-CLASSES.differ, CLASSES.differ)); c.calm.cap = Math.min(8, 5.6 * c.calm.pace);
      const v0 = Math.min(c.driver.path.v[0] || 4, 4) * 0.8 * Math.min(1, pace);
      v.vel.set(Math.cos(h) * v0, 0, Math.sin(h) * v0); v.speed = v0;
      v.body.setLinvel({ x: v.vel.x, y: 0, z: v.vel.z }, true);
      this.seat(c);
      came++;
    }
    return came > 0;
  }
  private attach(v: Vehicle, mode: Mode, d: number, s: number, lane: number, route?: RouteSource, aside = 0): TrafficCar {
    const c = new TrafficCar(this.ctx, v, mode, route);
    c.driver.path.aside = aside;
    v.data.ai = 'traffic';
    c.driver.start(d, s, lane);
    this.cars.set(v, c);
    this.strays.delete(v);
    return c;
  }
  private seat(c: TrafficCar) {
    if (c.person || c.v.occupants[0]) return;
    const { g } = this.ctx, v = c.v, young = v.spec.cls === 'skateboard' ? g.characters.looks.filter(l => l.tags.includes('student') && !l.tags.includes('locked')) : [], p = g.characters.spawn({ kind: 'ped', pos: { x: v.pos.x, y: v.pos.y, z: v.pos.z }, heading: v.heading, look: young.length ? this.ctx.rnd.pick(young).id : undefined }); // nobody boards in a suit
    p.data.ai = 'driver';
    c.person = p;
    settled(g.characters.board(p, v, 0, { instant: true }), ok => { if (!ok && c.person === p) { c.person = null; g.characters.remove(p); } });
  }

  /** Give near cars a visible driver and take it away again from far ones. */
  private crew() {
    for (const c of this.cars.values()) {
      const d = this.ctx.playerDistance(c.v.pos.x, c.v.pos.z);
      if (!c.person && d < TRAFFIC.driverIn && c.mood === 'drive' && !c.v.wrecked) this.seat(c);
      else if (c.person && c.mode === 'car' && d > TRAFFIC.driverOut && c.person.vehicle === c.v) { const p = c.person; c.person = null; this.ctx.g.characters.remove(p); }
    }
  }
  /** Remove what is far away, broken or hopelessly stuck, but never while someone could be watching. */
  private retire() {
    const { ctx } = this, { g } = ctx, over = this.population('car') - this.target.car - 4;
    let extra = over, bikes = this.population('bike') - this.target.bike - 2;
    for (const c of this.cars.values()) {
      const v = c.v, d = ctx.playerDistance(v.pos.x, v.pos.z), keep = c.mode === 'car' ? TRAFFIC.keep : TRAFFIC.keepBike;
      let drop = d > keep || !g.map.inWorld(v.pos.x, v.pos.z, 30);
      if (!drop && d > 45) {
        const bad = c.mood === 'gone' || v.wrecked || (c.driver.idle > TRAFFIC.blockedRetire && c.driver.holdup !== 'light') || c.driver.idle > 75 || (c.mode === 'car' ? d > 150 && extra > 0 : d > 60 && bikes > 0);
        if (bad && !ctx.visible(v.pos.x, v.pos.y, v.pos.z, 260)) { drop = true; if (c.mode === 'car') extra--; else bikes--; }
      }
      if (drop) this.remove(v);
      else if (c.mood === 'gone' && !v.wrecked) this.forget(v);
    }
    const pv = g.player.vehicle;
    for (const [v, t] of this.strays) {
      if (v === pv || v.role === 'mission' || v.remote || !g.vehicles.all.has(v)) { if (!g.vehicles.all.has(v) || v.role === 'mission') this.strays.delete(v); continue; }
      const d = ctx.playerDistance(v.pos.x, v.pos.z);
      if ((d > 320 || (d > 90 && ctx.now - t > 60 && !v.occupants.some(Boolean))) && !ctx.visible(v.pos.x, v.pos.y, v.pos.z, 280)) this.remove(v);
    }
  }
  remove(v: Vehicle) {
    const c = this.cars.get(v), p = c?.person, { g } = this.ctx;
    if (c) { c.dispose(); this.cars.delete(v); }
    this.strays.delete(v);
    if (p) { c!.person = null; g.characters.remove(p); }
    g.vehicles.remove(v);
  }
  /** Take over vehicles another player's client left to us. */
  private adopt() {
    const { ctx } = this;
    for (const v of ctx.g.vehicles.all) {
      if (v.remote || v.role !== 'traffic' || this.cars.has(v) || !this.foreign.has(v)) continue;
      this.foreign.delete(v);
      const mode: Mode = isBike(v) ? 'bike' : 'car', to = ctx.join(v, mode, maskOf(mode), 60);
      if (!to) { ctx.g.vehicles.remove(v); continue; }
      const c = this.attach(v, mode, to.d, to.s, 0), p = v.occupants[0];
      if (p && !p.remote && p.kind === 'ped') c.person = p;
    }
  }
  clear(x: number, z: number, r: number) {
    for (const v of [...this.cars.keys(), ...this.strays.keys()]) if (!v.remote && v !== this.ctx.g.player.vehicle && Math.hypot(v.pos.x - x, v.pos.z - z) < r) this.remove(v);
  }
}

export const isBike = (v: Vehicle) => /^(bicycle|ebike|scooter|skateboard)$/.test(v.spec.cls);

/** Height of the carriageway, using the bridge deck where there is one. */
export function roadY(ctx: Ctx, d: number, s: number, x: number, z: number): number {
  const e = ctx.graph.edge(d), ground = ctx.g.map.height(x, z);
  if (!e.y || !e.y.length) return ground + 0.05;
  const q = d & 1 ? e.len - s : s, c = e.cum;
  let i = 1;
  while (i < c.length - 1 && c[i] < q) i++;
  const t = clamp((q - c[i - 1]) / (c[i] - c[i - 1] || 1), 0, 1), deck = e.y[i - 1] + (e.y[i] - e.y[i - 1]) * t;
  return (ctx.g.physics.groundY(x, z, deck + 1.5) ?? Math.max(deck, ground)) + 0.05;
}
export { RoadDriver };
