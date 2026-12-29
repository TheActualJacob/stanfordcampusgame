/**
 * Getting in and out of vehicles. Pick the best way in (door, side, path round the bodywork), walk it, open the door, climb in; the same backwards to get out.
 * A trip never moves anybody by a jump: climbing starts from the very spot and heading the person arrived with, and ends where they will stand. The pose comes from anim/seat.ts.
 */
import * as THREE from 'three';
import { G, groups } from '../core/physics';
import type { Game, Vehicle } from '../core/types';
import './contract';
import { SEAT_DROP } from './anim/seat';
import { threat } from './body/evade';
import type { Person } from './person';

/** A spot on the ground in vehicle space: ahead, to the right. */ type Spot = [number, number];
/** One way in or out. */
export interface Way { /** -1 left, 1 right, 0 from behind */ side: number; /** seat whose door it is */ door: number; at: Spot; path: Spot[]; /** seconds it will take */ cost: number; /** across another seat */ slide: boolean; /** 0..1, how far the door can swing */ wide: number }
export interface Trip { v: Vehicle; seat: number; phase: 'walk' | 'lift' | 'in' | 'brake' | 'out'; t: number; force: boolean; done(ok: boolean): void; stuck: number; way: Way; /** let the door swing first */ hold: number; secs: number; tries: number; /** changed their mind half way in */ back: boolean; shut: boolean }

const p = new THREE.Vector3(), q = new THREE.Vector3(), l = new THREE.Vector3(), o3 = new THREE.Vector3(), iq = new THREE.Quaternion(), NONE = { x: 0, y: 0, z: 0, w: 1 }, LOCK = 'boarding', BODY = G.STATIC | G.VEHICLE | G.PROP;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** World point → vehicle space, and a level spot beside the vehicle → world. */
const local = (v: Vehicle, w: THREE.Vector3, o: THREE.Vector3) => o.copy(w).sub(v.pos).applyQuaternion(iq.copy(v.quat).invert());
/** The same seen from above: heading only, so it also holds for a bike that lies on its side. */ const flat = (v: Vehicle, w: THREE.Vector3, o: THREE.Vector3) => { const c = Math.cos(v.heading), s = Math.sin(v.heading), dx = w.x - v.pos.x, dz = w.z - v.pos.z; return o.set(dx * c + dz * s, 0, -dx * s + dz * c); };
const world = (v: Vehicle, x: number, z: number, o: THREE.Vector3) => { const c = Math.cos(v.heading), s = Math.sin(v.heading); return o.set(v.pos.x + c * x - s * z, v.pos.y, v.pos.z + s * x + c * z); };
const two = (v: Vehicle, seat: number) => /bike|moto|stand/.test(v.spec.seats[seat].pose), bus = (v: Vehicle) => v.spec.cls === 'bus';
type Hinge = { at: number[]; open: number } | null; const hinge = (v: Vehicle, i: number): Hinge | undefined => (v as unknown as { model?: { asset?: { doors?: Hinge[] } } }).model?.asset?.doors?.[i];

/** Some models have no separate doors: people fade out in front of them instead of walking through the metal. */
const shut = (v: Vehicle, i: number) => { const m = (v as unknown as { model?: { asset?: object } }).model; return v.spec.seats[i].pose === 'car' && !!m?.asset && !hinge(v, i); };
const ghost = (e: number) => clamp(e < .6 ? (.5 - e) / .22 : (e - .82) / .16, 0, 1);
/** Door leaf, metres; how far back somebody stands to let it swing past. */ const LEAF = 1.24, CLEAR = 1.36;
const outside = (v: Vehicle, [x, z]: Spot) => { const a = Math.abs(x) - v.spec.size[0] / 2, b = Math.abs(z) - v.spec.size[2] / 2; return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b); };
/** Does a straight walk from a to b cut through the bodywork grown by m? */
function cuts(v: Vehicle, a: Spot, b: Spot, m: number) { let t0 = 0, t1 = 1; for (const k of [0, 1]) { const h = v.spec.size[k * 2] / 2 + m, d = b[k] - a[k]; if (h <= 0) return false; if (Math.abs(d) < 1e-6) { if (Math.abs(a[k]) >= h) return false; continue; } let u = (-h - a[k]) / d, w = (h - a[k]) / d; if (u > w) [u, w] = [w, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, w); if (t0 >= t1) return false; } return true; }

export class Boarding {
  private man: InstanceType<Game['physics']['R']['Capsule']> | null = null;
  constructor(private g: Game, /** play animations; off in tests and on servers */ readonly live: boolean) {}
  private lock(c: Person, on: boolean) { if (c.kind === 'player') this.g.player?.[on ? 'lock' : 'unlock']?.(LOCK); }

  // ── which way
  /** Can somebody stand here? Fills `o` with the spot in the world. */
  private stand(v: Vehicle, x: number, z: number, o: THREE.Vector3): boolean {
    const { physics } = this.g; world(v, x, z, o); const y = physics.groundY(o.x, o.z, v.pos.y + .4, .7); if (y === null || Math.abs(y - v.pos.y) > 1.1) return false; o.y = y + .03; this.man ??= new physics.R.Capsule(.46, .24);
    if (physics.world.intersectionWithShape({ x: o.x, y: o.y + .98, z: o.z }, NONE, this.man, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, BODY), undefined, v.body)) return false;
    world(v, clamp(x, -v.spec.size[0] / 2, v.spec.size[0] / 2), 0, q).y += Math.min(1, v.spec.size[1] * .7); p.set(o.x - q.x, o.y + .9 - q.y, o.z - q.z); const d = p.length(); return d < .05 || !physics.raycast(q, p.divideScalar(d), d, G.STATIC, v.body);
  }
  /** Where to stand for a door: behind its edge, closer in where space is tight. */
  private spots(v: Vehicle, seat: number, side: number, door: number): Spot[] {
    const s = v.spec.seats[seat], w = v.spec.size[2] / 2; if (bus(v)) { flat(v, v.doorPoint(seat, p), l); return [[l.x, l.z]]; } if (side === 0) return [[-v.spec.size[0] / 2 - .34, 0]];
    if (two(v, seat)) { const x = s.pos[0] + (s.pose === 'stand' ? -.06 : .06); return [[x, side * (w + .4)], [x, side * (w + .26)]]; } if (s.pose === 'cart') return [[s.pos[0] + .02, side * (w + .38)], [s.pos[0] + .02, side * (w + .27)]];
    const h = hinge(v, door), x = h ? h.at[0] - Math.sqrt(CLEAR * CLEAR - .36) : s.pos[0] - .2; return [[x, side * (w + .5)], [x, side * (w + .33)], [s.pos[0], side * (w + .33)]];
  }
  /** Shortest walk round the bodywork, clear of walls and other vehicles; null if there is none. */
  private route(v: Vehicle, a: Spot, b: Spot): { path: Spot[]; len: number } | null {
    const hl = v.spec.size[0] / 2 + .4, hw = v.spec.size[2] / 2 + .4, m = clamp(Math.min(outside(v, a), outside(v, b)) - .05, -.3, .24), za = a[1] < 0 ? -hw : hw, zb = Math.abs(b[1]) < .1 ? za : b[1] < 0 ? -hw : hw, all: Spot[][] = [[b]]; for (const x of [hl, -hl]) all.push([[x, zb], b], [[x, za], b], [[x, za], [x, zb], b]);
    const list = all.map(path => { let len = 0, at = a, ok = true; for (const n of path) { if (cuts(v, at, n, m)) { ok = false; break; } len += Math.hypot(n[0] - at[0], n[1] - at[1]); at = n; } return { path, len, ok }; }).filter(r => r.ok).sort((x, y) => x.len - y.len);
    return list.find(r => { let at = a; return r.path.every(n => { const ok = this.open(v, at, n); at = n; return ok; }); }) ?? null;
  }
  private open(v: Vehicle, a: Spot, b: Spot) { const Q = v.quat, up = v.fallen ? 0 : 2 * (Q.x * Q.y + Q.w * Q.z), side = v.fallen ? 0 : 2 * (Q.y * Q.z - Q.w * Q.x), s = world(v, a[0], a[1], q), d = world(v, b[0], b[1], o3); s.y += .75 + a[0] * up + a[1] * side; d.y += .75 + b[0] * up + b[1] * side; d.sub(s); const n = d.length(); return n < .05 || this.g.physics.spherecast(s, d.divideScalar(n), .2, n, BODY, v.body) === null; }
  /** Doors and sides that lead to a seat, the usual one first. */
  private doors(c: Person | null, v: Vehicle, seat: number): { side: number; door: number; slide: boolean }[] {
    const s = v.spec.seats[seat], own = { side: s.side as number, door: seat, slide: false }; if (bus(v)) return [own]; if (two(v, seat)) { const near = c && !c.vehicle ? (flat(v, c.pos, l).z < 0 ? -1 : 1) : s.side; return [{ ...own, side: near }, { ...own, side: -near }, { ...own, side: 0 }]; }
    const over = v.spec.seats.findIndex((k, i) => i !== seat && k.side !== s.side && Math.abs(k.pos[0] - s.pos[0]) < .1); return over >= 0 && !v.occupants[over] ? [own, { side: -s.side, door: over, slide: true }] : [own];
  }
  /** The quickest way into a seat from where they stand, or null when no door can be reached. */
  plan(c: Person, v: Vehicle, seat: number): Way | null {
    flat(v, c.pos, l); const a: Spot = [l.x, l.z]; let best: Way | null = null;
    for (const d of this.doors(c, v, seat)) for (const at of this.spots(v, seat, d.side, d.door)) {
      const near = Math.abs(a[0] - at[0]) < .7 && Math.sign(a[1]) === Math.sign(at[1]) && outside(v, a) < .95 && outside(v, a) > .05; if (!near && !this.stand(v, at[0], at[1], o3)) continue; const r = near ? { path: [Math.hypot(a[0] - at[0], a[1] - at[1]) < .5 || !this.stand(v, at[0], at[1], o3) ? a : at], len: 0 } : this.route(v, a, at); if (!r) continue;
      const cost = r.len / 4.4 + (d.slide ? .75 : 0) + (d.side ? 0 : .8); if (!best || cost < best.cost - .05) best = { side: d.side, door: d.door, at: r.path[r.path.length - 1], path: r.path, cost, slide: d.slide, wide: 1 }; break;
    }
    if (best && !two(v, seat)) best.wide = this.wide(v, best); return best;
  }
  /** Doors stop short of whatever stands next to the vehicle. */
  private wide(v: Vehicle, w: Way): number { if (!w.side) return 1; world(v, w.at[0], w.side * v.spec.size[2] / 2, q).y += .75; const s = Math.sin(v.heading), c = Math.cos(v.heading), h = this.g.physics.raycast(q, o3.set(-s * w.side, 0, c * w.side), LEAF, G.STATIC | G.VEHICLE, v.body); if (!h) return 1; const k = Math.asin(clamp((h.dist - .06) / LEAF, .3, .9)) / 1.12, e = .5 - Math.sin(Math.asin(1 - 2 * k) / 3); return clamp(e, .3, 1); }
  /** Where to get out: own door, across the other seat, else squeezed in behind, in front or on top. Not into the path of something coming. */
  private way(c: Person | null, v: Vehicle, seat: number, careful: boolean): (Way & { risky: boolean }) | null {
    let late: (Way & { risky: boolean }) | null = null; for (const d of this.doors(null, v, seat)) for (const at of this.spots(v, seat, d.side, d.door)) { if (!this.stand(v, at[0], at[1], o3)) continue; const t = careful ? threat(this.g, o3.x, o3.y, o3.z, null, 1.1) : null, w = { side: d.side, door: d.door, at, path: [], cost: 0, slide: d.slide, wide: 1, risky: !!t && t.v !== v }; if (!two(v, seat)) w.wide = this.wide(v, w); if (!w.risky) return w; late ??= w; break; } void c; return late;
  }
  /** Free ground for somebody who has to be out this instant. */
  private exit(v: Vehicle, seat: number, o: THREE.Vector3): THREE.Vector3 { const [len, h, w] = v.spec.size, x = v.spec.seats[seat].pos[0]; for (const d of this.doors(null, v, seat)) for (const [a, b] of this.spots(v, seat, d.side, d.door)) if (this.stand(v, a, b, o)) return o; for (const [a, b] of [[x - .7, w / 2 + .5], [x - .7, -w / 2 - .5], [-len / 2 - .6, 0], [len / 2 + .6, 0]]) if (this.stand(v, a, b, o)) return o; return o.set(v.pos.x, v.pos.y + h + .1, v.pos.z); }

  // ── contract
  async board(c: Person, v: Vehicle, seat: number, o: { instant?: boolean; force?: boolean } = {}): Promise<boolean> {
    if (v.occupants[seat] === c && !c.trip) return true; if (c.trip) this.cancel(c); const sitting = v.occupants[seat] as Person | null; if (sitting && !o.force) return false; if (c.dead || !v.spec.seats[seat] || (v as { removed?: boolean }).removed) return false;
    if (o.instant || !this.live || c.remote || c.down) { if (sitting) await this.alight(sitting, { instant: true, bail: true }); if (c.vehicle) await this.alight(c, { instant: true }); const near = this.live && c.remote && c.tier < 2 && c.pos.distanceTo(v.doorPoint(seat, p)) < 3; if (near) this.climb(c, v, seat); else this.sit(c, v, seat); this.seated(c); return true; }
    if (c.vehicle) await this.alight(c, { instant: true }); const way = this.plan(c, v, seat) ?? this.anyway(c, v, seat); return new Promise(done => { c.trip = { v, seat, phase: 'walk', t: 0, force: !!o.force, done, stuck: 0, way, hold: 0, secs: this.secs(v, seat, way), tries: 0, back: false, shut: false }; });
  }
  /** No clear way: walk up to the door as well as possible. Missions and drivers must not hang on a badly placed bin. */
  private anyway(c: Person, v: Vehicle, seat: number): Way { flat(v, v.doorPoint(seat, p), l); const at: Spot = [l.x, l.z], side = two(v, seat) || Math.abs(l.z) < .2 ? Math.sign(l.z) || v.spec.seats[seat].side : v.spec.seats[seat].side; flat(v, c.pos, l); return { side, door: seat, at, path: [at], cost: 9, slide: false, wide: 1 }; }
  /** Seconds for the climb itself. */
  private secs(v: Vehicle, seat: number, w: Way) { const s = v.spec.seats[seat]; return s.pose === 'stand' ? .46 : s.pose === 'bike' || s.pose === 'moto' ? .6 : s.pose === 'cart' ? (w.slide ? .85 : .68) : bus(v) ? 1.25 : (s.pos[1] > .95 ? 1.08 : .98) + (w.slide ? .3 : 0); }
  async alight(c: Person, o: { instant?: boolean; bail?: boolean } = {}): Promise<boolean> {
    const v = c.vehicle; if (!v) return false; if (c.trip) this.cancel(c); if (!c.vehicle) return true; if (o.instant || o.bail || !this.live || c.remote || !v.object.parent) { this.leave(c, !!o.bail, false); return true; }
    return new Promise(done => { c.trip = { v, seat: c.seat, phase: 'brake', t: 0, force: false, done, stuck: 0, way: null as unknown as Way, hold: 0, secs: 1, tries: 0, back: false, shut: false }; this.lock(c, true); });
  }
  /** Changed their mind: turn round if there is still time. Returns false once they are as good as in. */
  quit(c: Person): boolean { const t = c.trip; if (!t) return false; if (t.phase === 'walk' || t.phase === 'lift' || t.phase === 'brake') { this.cancel(c); return true; } if (t.phase !== 'in' || c.enter > .5) return false; t.phase = 'out'; t.back = true; t.hold = 0; return true; }
  /** Stop whatever is going on; someone half way in or out ends up outside. */
  cancel(c: Person) { const t = c.trip; if (!t) return; c.trip = null; c.fade = 1; c.m.wx = c.m.wz = 0; c.m.face = null; this.lock(c, false); if (t.phase === 'in' || t.phase === 'out') { if (!t.shut) t.v.setDoor?.(t.way.door, 0); if (c.vehicle) this.leave(c, false, t.phase === 'in' || t.back); } t.done(false); }

  // ── attach and detach
  private sit(c: Person, v: Vehicle, seat: number) { v.occupants[seat] = c; c.vehicle = v; c.seat = seat; c.enter = 1; c.crouching = false; const s = v.spec.seats[seat]; v.object.add(c.object); c.object.position.set(s.pos[0], s.pos[1] - SEAT_DROP, s.pos[2]); c.object.rotation.set(0, 0, 0); c.col.setEnabled(false); c.m.ride = null; c.m.face = null; c.stopAction(); }
  /** Start climbing in from exactly where and how they stand. */
  private climb(c: Person, v: Vehicle, seat: number) { local(v, c.pos, c.door); c.turn = wrap(c.heading - v.heading); this.sit(c, v, seat); c.enter = 0; const s = v.spec.seats[seat].pos; c.anim?.enterFrom(c.turn, c.door.x - s[0], c.door.y - s[1] + SEAT_DROP, c.door.z - s[2]); }
  private seated(c: Person) { this.g.events.emit('vehicleEnter', { vehicle: c.vehicle!, char: c, seat: c.seat }); }
  /** `stepped`: they have just climbed out to `c.door`; otherwise find a place. */
  private leave(c: Person, bail: boolean, silent: boolean, stepped = false) {
    const v = c.vehicle!, seat = c.seat, at = new THREE.Vector3(); let h = v.heading; if (stepped) { at.copy(c.door).applyQuaternion(v.quat).add(v.pos); h = wrap(v.heading + c.turn); const y = this.g.physics.groundY(at.x, at.z, at.y + .3, .5); if (y !== null && Math.abs(y - at.y) < .6) at.y = y + .01; } else { this.exit(v, seat, at); if (!bail && !two(v, seat)) { const r = flat(v, at, l).z; h = wrap(h + Math.sign(r) * 1.2); } }
    if (v.occupants[seat] === c) v.occupants[seat] = null; c.vehicle = null; c.enter = 1; this.g.scene.add(c.object); c.object.quaternion.identity(); c.object.scale.setScalar(1); c.col.setEnabled(true); c.teleport(at, h); if (stepped) c.anim?.stepOut(); if (bail) { c.vel.set(0, 0, 0); c.knock(v.vel.clone(), 2); } if (!silent) this.g.events.emit('vehicleExit', { vehicle: v, char: c, seat });
  }

  // ── the trip, 60 times a second
  step(c: Person, dt: number) {
    const t = c.trip; if (!t) { if (c.vehicle && c.enter < 1) c.enter = Math.min(1, c.enter + dt / 1); return; } const { v } = t; t.t += dt; if ((v as { removed?: boolean }).removed || c.dead || c.down || (v.wrecked && t.phase === 'walk')) { this.cancel(c); return; }
    if (t.phase === 'walk') { this.walk(c, t, dt); return; }
    if (t.phase === 'lift') { if (t.t > .4) this.arrive(c, t); return; }
    if (t.phase === 'brake') { this.brake(c, t); return; }
    if (shut(v, t.way.door)) c.fade = ghost(c.enter); if (t.hold > 0) { t.hold -= dt; return; }
    if (t.phase === 'in') { c.enter = Math.min(1, c.enter + dt / t.secs); if (c.enter > .84 && !t.shut) { t.shut = true; v.setDoor?.(t.way.door, 0); } if (c.enter >= 1) { this.finish(c, t); this.seated(c); t.done(true); } return; }
    c.enter = Math.max(0, c.enter - dt / (t.secs * .9)); if (c.enter > .04) return; this.finish(c, t); v.setDoor?.(t.way.door, 0); this.leave(c, false, t.back, true); t.done(!t.back);
  }
  private finish(c: Person, t: Trip) { c.fade = 1; if (c.trip === t) c.trip = null; this.lock(c, false); }
  /** Coming to a stop, then a look over the shoulder. */
  private brake(c: Person, t: Trip) {
    const { v } = t, sp = Math.hypot(v.vel.x, v.vel.z); if (sp > (two(v, t.seat) ? 2.4 : 1.1) && t.t < 3.5) return; const w = this.way(c, v, t.seat, true); if (w?.risky && t.t < (c.isPlayer ? .7 : 5)) return;
    if (!w) { this.finish(c, t); this.leave(c, false, false); t.done(true); return; } t.way = w; t.secs = this.secs(v, t.seat, w); this.stand(v, w.at[0], w.at[1], o3); local(v, o3, c.door); c.turn = w.side ? w.side * (two(v, t.seat) ? .45 : 1.2) : 0; t.phase = 'out'; t.t = 0; t.hold = two(v, t.seat) ? 0 : .08; v.setDoor?.(w.door, w.wide); c.enter = 1;
  }
  private walk(c: Person, t: Trip, dt: number) {
    const { v, way } = t, m = c.m, sp = Math.hypot(v.vel.x, v.vel.z), path = way.path; if (c.kind === 'player') v.data.hail = this.g.time.now + .6; /* its driver waits */ flat(v, c.pos, l); let g = path[0]; while (path.length > 1 && Math.hypot(g[0] - l.x, g[1] - l.z) < .4) { path.shift(); g = path[0]; }
    const dx = g[0] - l.x, dz = g[1] - l.z, e = Math.hypot(dx, dz), last = path.length === 1; let left = e; for (let i = 1; i < path.length; i++) left += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    if (left > 18 || t.t > 7 || (sp > 5 && t.t > 1)) { if (left < 1.8 && sp < 5) this.arrive(c, t); else this.cancel(c); return; } if (last && (e < .2 || (e < .5 && t.stuck > .15))) { this.arrive(c, t); return; }
    const speed = Math.min(c.kind === 'player' ? 5 : c.kind === 'cop' ? 3.8 : 2.2, 1.2 + left * 2.8), w = world(v, dx, dz, q).sub(v.pos), n = Math.hypot(w.x, w.z) || 1; m.wx = w.x / n * speed + v.vel.x; m.wz = w.z / n * speed + v.vel.z;
    // the last steps: turn to the door, hand out, and it is on its way before they stop
    if (last && e < .8) { m.face = wrap(v.heading + (way.side ? -way.side * (two(v, t.seat) ? .7 : 1.25) : 0)); if (!two(v, t.seat) && !t.hold && l.x < way.at[0] + .2) { t.hold = 1; v.setDoor?.(way.door, way.wide); } } else m.face = null;
    t.stuck = Math.hypot(m.rx - v.vel.x, m.rz - v.vel.z) < .4 ? t.stuck + dt : 0; if (t.stuck < .35) return; t.stuck = 0; if (++t.tries > 3) { if (left < 1.8) this.arrive(c, t); else this.cancel(c); return; } const again = this.plan(c, v, t.seat); if (again) { if (t.hold) { v.setDoor?.(way.door, 0); t.hold = 0; } t.way = again; t.secs = this.secs(v, t.seat, again); } else if (left < 1.8) this.arrive(c, t);
  }
  private arrive(c: Person, t: Trip) {
    const { v, seat, way } = t, old = v.occupants[seat] as Person | null; c.m.wx = c.m.wz = 0;
    if (v.fallen && v.standUp && !v.remote && t.phase === 'walk') { t.phase = 'lift'; t.t = 0; c.play('pickup', { speed: 1.5 }); v.standUp(); return; } // lying on the ground: pick it up first
    if (old && old !== c) { if (!t.force) { this.cancel(c); return; } this.makeRoom(old, v, seat, way.side); }
    this.climb(c, v, seat); this.lock(c, true); if (!two(v, seat)) v.setDoor?.(way.door, way.wide); t.hold = two(v, seat) ? 0 : t.hold ? .06 : .16; t.phase = 'in'; t.t = 0;
  }
  /** Whoever sits there gets out on the other side at the same moment, or is simply put down beside the car if that side is blocked. Nobody is dragged or thrown. */
  private makeRoom(old: Person, v: Vehicle, seat: number, from: number) {
    if (old.trip) this.cancel(old); if (old.vehicle !== v) { v.occupants[seat] = null; return; } v.occupants[seat] = null; const s = v.spec.seats[seat], over = v.spec.seats.findIndex((k, i) => i !== seat && k.side !== s.side && Math.abs(k.pos[0] - s.pos[0]) < .1), side = two(v, seat) ? -from || 1 : from === s.side ? -s.side : s.side, door = two(v, seat) || side === s.side ? seat : over >= 0 && !v.occupants[over] ? over : -1;
    if (!old.remote && !bus(v) && door >= 0) for (const at of this.spots(v, seat, side, door)) { if (!this.stand(v, at[0], at[1], o3)) continue; const way: Way = { side, door, at, path: [], cost: 0, slide: door !== seat, wide: 1 }; way.wide = two(v, seat) ? 1 : this.wide(v, way); local(v, o3, old.door); old.turn = side * 1.2; old.enter = 1; old.trip = { v, seat, phase: 'out', t: 0, force: false, done() {}, stuck: 0, way, hold: 0, secs: this.secs(v, seat, way) * .85, tries: 0, back: false, shut: false }; if (!two(v, seat)) v.setDoor?.(door, way.wide); return; }
    this.leave(old, false, false); old.play('annoyed');
  }
}
