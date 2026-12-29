import type { Character, Vehicle } from '../../core/types';
import { MASK } from '../../core/mapdata';
import { POLICE } from '../config';
import type { Ctx } from '../context';
import { act } from '../contract';
import { clamp, footprintGap, wrap } from '../geom';
import { steer, FOOT_MASK, footCost, Walker } from '../peds/walker';
import { BIKE_MASK } from '../road/graph';
import { CALM, HURRIED, RoadDriver } from '../traffic/driver';
import { Wander } from '../traffic/wander';
import type { Wanted } from './wanted';

export type UnitKind = 'bike' | 'cart' | 'cruiser' | 'roadblock';
/** Where everybody is heading right now. */
export interface Quarry { x: number; y: number; z: number; vx: number; vz: number; speed: number; /** heading of their vehicle, or of travel */ h: number; vehicle: Vehicle | null; /** officers know exactly where */ live: boolean; /** on the way there in a hurry, not cruising around */ urgent?: boolean }

export class Officer {
  readonly walker: Walker;
  state: 'riding' | 'foot' | 'moving' = 'riding';
  nextLook = 0; nextRoute = 0; seesAt = -1e9; slowUntil = 0;
  /** Getting unstuck: where we were at the last check, and the way round being tried. */
  checkAt = 0; lastX = 0; lastZ = 0; detour = 0; way = 1; dirX = 0; dirZ = 0;
  /** Offset used when several officers surround someone. */
  readonly angle: number;
  /** Where they head to cut somebody off. */
  readonly goal: Quarry = { x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, h: 0, vehicle: null, live: false };
  constructor(readonly ctx: Ctx, readonly c: Character, public unit: Unit | null) { this.walker = new Walker(ctx, c); this.angle = ctx.rnd() * 6.28; this.nextLook = ctx.now + ctx.rnd() * 0.3; }
  get able() { return !this.c.down && !this.c.dead && this.ctx.g.characters.all.has(this.c); }
}

/** A police vehicle and its crew. Drives by the road network until it can see the player, then goes for them directly. */
export class Unit {
  readonly officers: Officer[] = [];
  readonly driver: RoadDriver;
  mode: 'route' | 'direct' | 'hold' | 'leave' = 'route';
  /** Position in the pack, used to choose who boxes which side. */
  slot = 0;
  think = 0;
  born: number;
  /** Personal beat while searching. */
  readonly sweep: Quarry = { x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, h: 0, vehicle: null, live: false };
  sweepUntil = 0;
  /** Bothered by a gadget until then. */
  slowUntil = 0;
  private nextRoute = 0; private goal = { x: 1e9, z: 1e9 }; private aim = { x: 0, z: 0, v: 0 }; private bend = 0; private wedge = 0; private still = 0; private nextForce = 0; private clearRun = false; private nextFeel = 0;

  constructor(readonly ctx: Ctx, readonly v: Vehicle, readonly kind: UnitKind, private wanted: Wanted) {
    this.driver = new RoadDriver(ctx, v, kind === 'bike' ? 'bike' : 'car', { ...HURRIED }, { next: () => -1 });
    this.born = ctx.now;
    v.data.ai = 'police';
    v.siren = kind !== 'bike';
    if (kind === 'roadblock') this.mode = 'hold';
  }
  get mask() { return this.kind === 'bike' ? BIKE_MASK : MASK.drive; }
  /** Someone of ours is in the driving seat. */
  get crewed() { const d = this.v.occupants[0]; return !!d && this.officers.some(o => o.c === d && o.state === 'riding'); }
  get usable() { return !this.v.wrecked && !this.v.remote && this.ctx.g.vehicles.all.has(this.v) && (!this.v.occupants[0] || this.officers.some(o => o.c === this.v.occupants[0])); }

  // ── 60 Hz ──
  control(dt: number) {
    if (!this.usable || this.v.wrecked) return;
    const d = this.driver, p = d.pilot, v = this.v;
    if (!this.crewed || this.mode === 'hold') { p.pedals(0, true, dt); if (Math.abs(v.speed) > 0.6) { v.controls.throttle = 0; v.controls.brake = v.speed > 0 ? 0.8 : 0; } return; }
    if (this.mode === 'direct') {
      p.aim(this.aim.x, this.aim.z, dt);
      const e = this.aim.v - v.speed;
      p.pedals(clamp(e * 1.8, -9, 6), this.aim.v < 0.4, dt);
      return;
    }
    d.control(dt);
  }

  // ── decisions, about 8 Hz ──
  update(dt: number, q: Quarry, stars: number) {
    if (!this.usable || !this.crewed || this.mode === 'hold') return;
    const { v, ctx } = this, d = Math.hypot(q.x - v.pos.x, q.z - v.pos.z);
    if (this.mode === 'leave') { this.driver.think(dt); if (this.driver.lost || this.driver.path.ended) this.wander(); return; }
    const top = Math.min(POLICE.maxPursuitSpeed[stars], v.spec.topSpeed * POLICE.pace[stars]) * (ctx.now < this.slowUntil ? POLICE.gadgetPace : 1);
    if (ctx.now > this.nextFeel) { this.nextFeel = ctx.now + 0.3; this.clearRun = q.live && d < 95 && ctx.clearSight(v.pos.x, v.pos.y + 0.7, v.pos.z, q.x, q.y + 0.7, q.z); }
    const direct = this.clearRun && (d < 26 || (q.vehicle && d < 60) || (this.driver.arrived && d < 95));
    if (direct) this.chase(q, d, top, dt);
    else {
      if (this.mode === 'direct') { this.mode = 'route'; this.nextRoute = 0; }
      this.driver.style.cap = q.live || q.urgent ? top : Math.min(top, 15);
      const moved = Math.hypot(this.goal.x - q.x, this.goal.z - q.z);
      if (ctx.now > this.nextRoute && (moved > Math.max(18, d * 0.18) || this.driver.lost || this.driver.arrived || this.driver.path.n < 2)) this.reroute(q);
      if (this.driver.path.n > 1) this.driver.think(dt);
    }
    // wedged against something: remember it so the crew can carry on on foot
    this.wedge = Math.abs(v.speed) < 0.8 && this.mode === 'route' && !this.driver.arrived ? this.wedge + dt : Math.max(0, this.wedge - dt * 2);
    this.still = Math.abs(v.speed) < 1.2 && !direct ? this.still + dt : Math.max(0, this.still - dt * 1.5);
    if (this.still > 5 && ctx.now > this.nextForce) { this.nextForce = ctx.now + 6; this.driver.force(); }
    if (this.mode === 'direct' && this.driver.pilot.stuck > 1.6) this.driver.pilot.back(1.2, wrap(Math.atan2(q.z - v.pos.z, q.x - v.pos.x) - v.heading) > 0 ? -1 : 1);
  }
  /** Cannot get closer by road: blocked, or the road ends here. */
  /** Getting nowhere for so long that somebody else had better come. */
  get useless() { return this.still > 11; }
  get wedged() { return this.wedge > 4.5 || (this.mode === 'route' && this.driver.arrived && Math.abs(this.v.speed) < 1.5); }

  private reroute(q: Quarry) {
    const { ctx, v } = this, r = ctx.router.route(v.pos, q, { mask: this.mask, oneway: false, wrongWay: 1.3, mall: 1.5, heading: v.heading, maxNodes: 5000 });
    this.nextRoute = ctx.now + ctx.jitter(1.2, 2);
    this.goal = { x: q.x, z: q.z };
    if (r) { this.driver.follow(r); this.mode = 'route'; }
  }
  /** Straight at them, or to a place around their vehicle when boxing in. */
  private chase(q: Quarry, d: number, top: number, dt: number) {
    const { v, ctx } = this;
    this.mode = 'direct';
    let tx = q.x, tz = q.z, want: number;
    if (q.vehicle && q.speed > 2) {
      const lead = clamp(d / Math.max(8, Math.abs(v.speed)), 0, 1.4), f = { x: Math.cos(q.h), z: Math.sin(q.h) }, half = q.vehicle.spec.size[0] / 2 + v.spec.size[0] / 2, wide = q.vehicle.spec.size[2] / 2 + v.spec.size[2] / 2;
      // slot 0 follows; 1 and 2 draw level; 3 gets in front and slows. They box in, they never push
      const [fx, rx] = ([[-half - 3, 0], [half * 0.6, -wide - POLICE.berth], [half * 0.6, wide + POLICE.berth], [half + 6, 0], [-half - 8, 1.5]] as const)[this.slot % 5];
      tx = q.x + q.vx * lead + f.x * fx - f.z * rx; tz = q.z + q.vz * lead + f.z * fx + f.x * rx;
      const ahead = (tx - v.pos.x) * f.x + (tz - v.pos.z) * f.z;
      want = clamp(q.speed + ahead * 0.55, 0, top);
      // coming from behind on their line: never faster than what can still be braked away in the room that is left
      const back = (q.x - v.pos.x) * f.x + (q.z - v.pos.z) * f.z - half, beside = Math.abs((q.z - v.pos.z) * f.x - (q.x - v.pos.x) * f.z);
      if (back > -half && beside < wide + 0.5) want = Math.min(want, q.speed + Math.sqrt(2 * POLICE.brake * Math.max(0, back - 3)) - (back < 1.5 ? 2 : 0));
    } else want = clamp((d - (q.vehicle ? v.spec.size[0] / 2 + q.vehicle.spec.size[0] / 2 + 1.4 : 6.5)) * 0.7, 0, Math.min(top, 18));
    // feel for walls
    const h = Math.atan2(tz - v.pos.z, tx - v.pos.x), reach = 5 + Math.abs(v.speed) * 0.8, y = v.pos.y + 0.6;
    let best = 0, score = -1e9;
    for (const a of [0, 0.4, -0.4, 0.85, -0.85]) {
      const hit = ctx.g.physics.raycast({ x: v.pos.x, y, z: v.pos.z }, { x: Math.cos(h + a), y: 0.03, z: Math.sin(h + a) }, reach, 2 /* static */), k = (hit ? hit.dist / reach - 1 : 0) * 3 - Math.abs(a) * 0.5 - Math.abs(a - this.bend) * 0.2;
      if (k > score) { score = k; best = a; }
      if (!hit && a === 0) break;
    }
    this.bend = best;
    if (best) { const l = Math.min(d, 9); tx = v.pos.x + Math.cos(h + best) * l; tz = v.pos.z + Math.sin(h + best) * l; want = Math.min(want, 9); }
    const off = Math.abs(wrap(Math.atan2(tz - v.pos.z, tx - v.pos.x) - v.heading));
    if (off > 0.6) want = Math.min(want, clamp(13 - off * 5, 4, 13));
    // do not run over bystanders or fellow officers
    const cs = Math.cos(v.heading), sn = Math.sin(v.heading);
    for (const o of ctx.obstacles.near(v.pos.x + cs * 7, v.pos.z + sn * 7, 8, v.pos)) {
      if (o.vehicle === v) continue;
      const rx = o.x - v.pos.x, rz = o.z - v.pos.z, along = rx * cs + rz * sn - v.spec.size[0] / 2 - o.hl, side = Math.abs(-rx * sn + rz * cs);
      if (along > -0.5 && side < v.spec.size[2] / 2 + o.hw + 0.3) want = Math.min(want, Math.max(0, along - 0.8) * 1.3 + (o.vehicle ? Math.max(0, o.vx * cs + o.vz * sn) : 0));
    }
    this.aim.x = tx; this.aim.z = tz; this.aim.v = want;
    void dt;
  }
  /** Back to being an ordinary car. */
  leave() {
    this.v.siren = false;
    if (this.mode === 'leave') return;
    this.mode = 'leave';
    this.driver.style = { ...CALM, cap: this.kind === 'bike' ? 5 : 40 };
    this.wander();
  }
  private wander() {
    const { ctx, v } = this, mode = this.kind === 'bike' ? 'bike' as const : 'car' as const, to = ctx.join(v, mode, this.mask, 120);
    if (!to) return;
    this.driver.path.endAt = null;
    this.driver.path.reset(to.d, 0, 0, new Wander(ctx, mode));
    this.driver.start(to.d, to.s, 0);
  }
  dispose() { this.driver.dispose(); }
}

/** On foot: run at them when visible, otherwise use the paths. Returns true while within arm's reach. */
export function pursueOnFoot(o: Officer, q: Quarry, speed: number, reach: number, dt: number): boolean {
  const { ctx, c } = o, dx = q.x - c.pos.x, dz = q.z - c.pos.z, d = Math.hypot(dx, dz) || 1;
  const near = q.vehicle ? footprintGap(q.vehicle, c.pos.x, c.pos.z) < 1.15 : d < reach;
  if (near && Math.abs(q.y - c.pos.y) < 2.5) {
    c.move(0, 0); c.face(Math.atan2(dz, dx));
    if (!c.action) c.play(ctx.rnd() < 0.3 ? 'point' : ctx.rnd() < 0.4 ? act('annoyed') : 'talk');
    return true;
  }
  c.face(null);
  if (q.live && d < 32 && ctx.clearSight(c.pos.x, c.pos.y + 1, c.pos.z, q.x, q.y + 1, q.z)) {
    const lead = Math.min(0.7, d / 12), s = d > 5 ? 1.3 : 0, ax = dx + q.vx * lead + Math.cos(o.angle) * s, az = dz + q.vz * lead + Math.sin(o.angle) * s, l = Math.hypot(ax, az) || 1;
    // wedged behind a car: go round it one way, then the other
    if (ctx.now > o.checkAt) {
      if (ctx.now - o.checkAt < 0.4 && Math.hypot(c.pos.x - o.lastX, c.pos.z - o.lastZ) < speed * 0.15 && !c.down) { o.way = -o.way; o.detour = 0.6 + ctx.rnd() * 0.9; o.dirX = (-az * o.way * 0.95 - ax * 0.35) / l; o.dirZ = (ax * o.way * 0.95 - az * 0.35) / l; }
      o.checkAt = ctx.now + 0.6; o.lastX = c.pos.x; o.lastZ = c.pos.z;
    }
    o.detour -= dt;
    const v = o.detour > 0 ? steer(ctx, c, o.dirX, o.dirZ, speed) : steer(ctx, c, ax / l, az / l, speed);
    c.move(v.x, v.z);
    o.nextRoute = 0;
    return false;
  }
  if (ctx.now > o.nextRoute) {
    o.nextRoute = ctx.now + ctx.jitter(1.6, 2.6);
    const r = d > 14 ? ctx.passages.route(c.pos, q, { mask: FOOT_MASK, oneway: false, cost: footCost, maxNodes: 2500, radius: 60 }) : null;
    if (r) o.walker.follow(r, { x: q.x, z: q.z }); else o.walker.direct({ x: q.x, z: q.z });
  }
  o.walker.update(dt, speed);
  return false;
}
