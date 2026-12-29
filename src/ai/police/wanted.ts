import type * as THREE from 'three';
import { Vector3 } from 'three';
import type { Crime, Vehicle, WantedApi } from '../../core/types';
import { CRIME_HEAT, GOODWILL, HIDING, TIPS, WANTED } from '../config';
import { MASK } from '../../core/mapdata';
import type { Ctx } from '../context';
import { clamp } from '../geom';
import type { Ped } from '../peds/ped';
import type { People } from '../peds/people';
import { Hiding } from './hiding';
import type { Traffic } from '../traffic/traffic';

/** The same offence reported by two systems within this many seconds counts once. */
const REPEAT: Partial<Record<Crime, number>> = { stealCar: 4, hitPed: 0.3, hitCop: 0.5, assault: 0.4, gadgetPed: 0.4, propDamage: 0.5, wreckVehicle: 1, redLight: 6, trespass: 8 };
/** Offences where the officer is the victim: no witness needed. */
const DIRECT = new Set<Crime>(['hitCop', 'ramCop', 'evade']);

/** What the pursuit layer tells the wanted system about the officers on scene. */
export interface Force { /** any officer near this point with a view of it */ witness(p: THREE.Vector3, range: number): boolean; standDown(): void }

/** Heat, stars and the pursuit → search → cleared cycle. Officers feed it sightings; it never looks at them directly. */
export class Wanted implements WantedApi {
  stars = 0; heat = 0; state: 'none' | 'pursuit' | 'search' = 'none'; evade = 0; bust = 0;
  /** Where the player was last seen, and how they were moving. */
  readonly known = new Vector3(); readonly knownVel = new Vector3();
  /** When that was, and how many tips from the public there were. */
  private knownAt = -1e9; tips = 0; private nextTip = 0;
  /** Age of what is known, in seconds. */
  get knownFor() { return this.ctx.now - this.knownAt; }
  /** The officers' description of the suspect no longer fits. */
  disguised = false;
  force: Force | null = null;
  /** How fast the search runs cold; below 1 while units are still on their way. */
  pace = 1;
  readonly hiding: Hiding;
  private seenVehicle: Vehicle | null = null; private seenColor = 0; private seenLook = ''; private lastSeen = -1e9; private lastReport = -1e9; private safe = 0; private recent = new Map<Crime, number>(); private calls = new Map<Ped, { heat: number }>(); private delayed: { at: number; heat: number; pos: THREE.Vector3 }[] = [];

  constructor(private ctx: Ctx, private people: People, private traffic: Traffic) {
    this.hiding = new Hiding(ctx, people);
    const ev = ctx.g.events;
    ev.on('respawn', () => this.clear());
    ev.on('wasted', () => this.clear());
  }

  report(crime: Crime, pos: THREE.Vector3, scale = 1) {
    const { ctx } = this, now = ctx.now, last = this.recent.get(crime) ?? -1e9;
    if (this.safe > 0 || !ctx.g.player.char || !(scale > 0) || now - last < (REPEAT[crime] ?? 1)) return;
    this.recent.set(crime, now);
    const heat = CRIME_HEAT[crime] * scale, spot = pos.clone();
    let counted = heat;
    if (DIRECT.has(crime) || this.force?.witness(spot, WANTED.officerRange)) this.apply(heat * (DIRECT.has(crime) ? 1 : 1.15), spot);
    else if (crime === 'redLight' || !this.callIn(heat, spot)) counted = 0;
    ctx.g.events.emit('crime', { crime, pos: spot, heat: counted });
  }

  /** Find a bystander who saw it. They need a few seconds on the phone, which the player can interrupt. */
  private callIn(heat: number, pos: THREE.Vector3): boolean {
    const { ctx } = this, eye = pos.y + 1.2;
    let looked = 0;
    // people who like the player think twice, the others reach for the phone
    if (ctx.rnd() < clamp((ctx.liked - GOODWILL.liked) / (100 - GOODWILL.liked), 0, 1) * GOODWILL.forgiving) return false;
    const haste = 0.7 + ctx.liked * 0.006;
    for (const p of this.people.around(pos, WANTED.witnessRange)) {
      const busy = this.calls.get(p);
      if (busy && p.state === 'call') { busy.heat += heat; return true; }
      if (looked++ > 7) break;
      const c = p.c.pos;
      if (p.state === 'dive' || Math.hypot(c.x - pos.x, c.z - pos.z) < 1.5 || !ctx.clearSight(c.x, c.y + 1.6, c.z, pos.x, eye, pos.z)) continue;
      const call = { heat };
      if (!p.call(pos.x, pos.z, ctx.jitter(WANTED.callSeconds[0], WANTED.callSeconds[1]) * haste, () => { this.calls.delete(p); this.apply(call.heat, pos); })) continue;
      this.calls.set(p, call);
      return true;
    }
    // drivers call hands-free
    for (const c of this.traffic.cars.values()) {
      const v = c.v.pos;
      if (c.mood === 'gone' || !c.drivable || Math.hypot(v.x - pos.x, v.z - pos.z) > WANTED.witnessRange || !ctx.clearSight(v.x, v.y + 1.3, v.z, pos.x, eye, pos.z)) continue;
      this.delayed.push({ at: ctx.now + ctx.jitter(3, 5), heat: heat * 0.8, pos });
      return true;
    }
    return false;
  }

  private apply(heat: number, pos: THREE.Vector3) {
    if (this.safe > 0) return;
    const { ctx } = this;
    this.heat = Math.min(WANTED.maxHeat, this.heat + heat);
    this.lastReport = ctx.now;
    let n = 0;
    while (n < 5 && this.heat >= WANTED.stars[n]) n++;
    if (!n) return;
    if (this.state !== 'pursuit') this.knownAt = ctx.now;
    if (this.state === 'none') { this.known.copy(pos); this.knownVel.set(0, 0, 0); this.lastSeen = ctx.now; this.remember(); this.state = 'pursuit'; }
    else if (this.state === 'search') { this.known.copy(pos); this.evade = Math.max(0, this.evade - 0.4); }
    this.setStars(Math.max(n, this.stars));
  }
  private setStars(n: number) { const prev = this.stars; if (n === prev) return; this.stars = n; this.ctx.g.events.emit('wanted', { stars: n, prev }); }
  private remember() { const v = this.ctx.g.player.vehicle; this.seenVehicle = v; this.seenColor = v?.color ?? 0; this.seenLook = this.ctx.g.player.char?.look ?? ''; this.disguised = false; }

  set(stars: number) {
    const n = clamp(Math.round(stars), 0, 5);
    if (!n) { this.clear(); return; }
    this.heat = WANTED.stars[n - 1] + 1;
    this.known.copy(this.ctx.focus);
    this.knownAt = this.lastSeen = this.lastReport = this.ctx.now;
    this.remember();
    this.state = 'pursuit'; this.evade = 0;
    this.setStars(n);
  }
  clear() {
    this.heat = 0; this.state = 'none'; this.evade = 0; this.bust = 0; this.disguised = false; this.calls.clear(); this.delayed.length = 0;
    if (this.stars) { this.setStars(0); this.force?.standDown(); }
  }
  immune(seconds: number) { this.safe = Math.max(this.safe, seconds); }

  /** An officer has the player in view. */
  sighted() {
    const { g, now } = this.ctx, p = g.player;
    this.lastSeen = this.knownAt = now;
    this.hiding.spotted();
    this.known.copy(p.pos);
    this.knownVel.copy(p.vehicle ? p.vehicle.vel : p.char.vel);
    this.remember();
    if (this.state === 'search') { this.state = 'pursuit'; this.evade = 0; }
  }
  /** Multiplier on officers' sight, given what they are looking for. */
  get visibility() { return Math.min(this.disguised ? WANTED.disguised : 1, this.hiding.factor) * (1 - 0.25 * this.ctx.g.env.night); }
  get unseenFor() { return this.ctx.now - this.lastSeen; }

  update(dt: number) {
    const { ctx } = this;
    if (this.safe > 0) this.safe -= dt;
    this.hiding.update(dt, this.state === 'none' ? 99 : this.unseenFor, this.state === 'search' && ctx.g.player.char?.look !== this.seenLook);
    for (let i = this.delayed.length - 1; i >= 0; i--) if (ctx.now >= this.delayed[i].at) { const d = this.delayed.splice(i, 1)[0]; this.apply(d.heat, d.pos); }
    for (const [p] of this.calls) if (p.state !== 'call') this.calls.delete(p); // interrupted
    if (this.state === 'none') { this.heat = Math.max(0, this.heat - WANTED.heatDecay * dt); return; }
    const p = ctx.g.player;
    if (this.state === 'pursuit') { if (this.unseenFor > WANTED.loseSight[this.stars] && ctx.now - this.lastReport > 1.5) this.state = 'search'; return; }
    // searching: a different vehicle, a new coat of paint, other clothes or slipping off on foot throws them off
    if (p.char.look !== this.seenLook || p.vehicle !== this.seenVehicle || (p.vehicle && p.vehicle.color !== this.seenColor)) this.disguised = true;
    this.tip();
    if (ctx.now - this.lastReport > 6) this.evade += dt / WANTED.evadeSeconds[this.stars] * (this.disguised ? 1.35 : 1) * (this.hiding.cover ? HIDING.calm : 1) * this.pace;
    if (this.evade >= 1) { this.clear(); this.immune(1.5); }
  }
  /** Somebody noticed the car they are looking for. */
  private tip() {
    const { ctx } = this, p = ctx.g.player, v = p.vehicle;
    if (ctx.now < this.nextTip) return;
    this.nextTip = ctx.now + ctx.jitter(TIPS.every[0], TIPS.every[1]);
    if (!v || this.disguised || this.hiding.cover || Math.hypot(v.vel.x, v.vel.z) < TIPS.speed) return;
    const road = ctx.g.map.onEdge(p.pos.x, p.pos.z, MASK.drive, 3);
    if (!road || road.edge.cls > TIPS.busiest || !this.onlooker(p.pos)) return; // a quiet street keeps its mouth shut
    this.known.copy(p.pos); this.knownVel.copy(v.vel); this.knownAt = ctx.now;
    this.evade = Math.max(0, this.evade - TIPS.back);
    this.tips++;
  }
  /** Is there somebody with a view of this spot who would pick up the phone? */
  private onlooker(pos: THREE.Vector3): boolean {
    const { ctx } = this;
    if (ctx.rnd() < clamp((ctx.liked - GOODWILL.liked) / (100 - GOODWILL.liked), 0, 1) * GOODWILL.forgiving) return false;
    let looked = 0;
    const sees = (x: number, y: number, z: number) => looked++ < 6 && ctx.clearSight(x, y, z, pos.x, pos.y + 1.2, pos.z);
    for (const c of this.traffic.cars.values()) { const q = c.v.pos; if (c.person && c.drivable && Math.hypot(q.x - pos.x, q.z - pos.z) < TIPS.range && sees(q.x, q.y + 1.3, q.z)) return true; }
    for (const q of this.people.around(pos, TIPS.range)) if (q.state !== 'dive' && sees(q.c.pos.x, q.c.pos.y + 1.6, q.c.pos.z)) return true;
    return false;
  }
  /** Officers have hold of the player (count), or nobody does. */
  hold(officers: number, dt: number, slipping: boolean) {
    if (officers > 0 && this.state !== 'none') this.bust += (dt / WANTED.bustSeconds[this.stars]) * (1 + 0.3 * (officers - 1));
    else this.bust = Math.max(0, this.bust - dt * (slipping ? 1.2 : 0.45));
    if (this.bust < 1) return;
    this.clear();
    this.immune(8);
    this.ctx.g.events.emit('busted', {});
  }
}
