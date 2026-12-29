import type { Character, CharacterAction, Vehicle } from '../../core/types';
import { PEDS } from '../config';
import type { Ctx } from '../context';
import { act } from '../contract';
import { wrap } from '../geom';
import type { Social } from './social';
import { FOOT_MASK, steer, Walker } from './walker';

export type PedState = 'walk' | 'idle' | 'dive' | 'flee' | 'watch' | 'call' | 'complain';
export interface Spot { x: number; z: number; kind: 'bench' | 'cafe' | 'plaza'; heading?: number }

/** One pedestrian: a route to wander plus a temper that decides how they take surprises. */
export class Ped {
  readonly walker: Walker;
  state: PedState = 'walk';
  readonly pace: number;
  /** 0 timid … 1 fearless. */
  readonly nerve: number;
  think = 0;
  /** Set while this person is talking to someone; both share the fate of the chat. */
  partner: Ped | null = null;
  /** Set for members of a group: decides where to walk instead of us. */
  lead: ((dt: number) => void) | null = null;
  /** Benches, friends, and the way back to them. */
  social: Social | null = null;
  /** To do once they are on their feet. */
  after: (() => void) | null = null;
  private until = 0; private from = { x: 0, z: 0 }; private dir = { x: 1, z: 0 }; private action: CharacterAction | null = null; private onCall: (() => void) | null = null; private nextIdle: number; private wasDown = false; private nextWhim = 0;

  constructor(readonly ctx: Ctx, readonly c: Character) {
    this.walker = new Walker(ctx, c);
    const r = ctx.rnd;
    this.pace = r() < 0.07 ? PEDS.jog : ctx.jitter(PEDS.walk[0], PEDS.walk[1]);
    this.nerve = r();
    this.think = r() * PEDS.thinkFar;
    this.nextIdle = ctx.now + ctx.jitter(15, 90);
  }
  /** Not already busy saving their skin. */
  get calm() { return this.state === 'walk' || this.state === 'idle'; }
  get free() { return !this.c.down && !this.c.dead && !this.c.vehicle; }

  /** Walk where `lead` says from now on. */
  led(lead: (dt: number) => void) { this.lead = lead; this.set('walk', 1e9); }
  /** Join the path network where we stand. */
  rejoin(): boolean {
    const { c } = this, hit = pathNear(this.ctx, c.pos.x, c.pos.y, c.pos.z);
    if (!hit) return false;
    const fwd = Math.cos(hit.heading - c.heading) >= 0;
    this.walker.wander(hit.edge.i * 2 + (fwd ? 0 : 1), fwd ? hit.s : hit.edge.len - hit.s);
    this.set('walk', 1e9);
    return true;
  }
  private set(s: PedState, seconds: number, a: CharacterAction | null = null) {
    this.state = s;
    this.until = this.ctx.now + seconds;
    if (this.action && this.action !== a) this.c.stopAction();
    this.action = a;
    if (a) this.c.play(a, { hold: true });
    if (s !== 'walk') { this.walker.stop(); if (s !== 'flee' && s !== 'dive') this.c.move(0, 0); }
    if (s !== 'idle') { if (this.partner) { const p = this.partner; this.partner = null; p.partner = null; if (p.state === 'idle') p.until = Math.min(p.until, this.ctx.now + 1.5); } }
    if (s !== 'call') this.onCall = null;
  }

  // ── things that happen to them ──
  /** Stand somewhere doing something. */
  settle(a: CharacterAction | null, seconds: number, heading?: number) { this.set('idle', seconds, a); if (heading !== undefined) this.c.face(heading); }
  chat(other: Ped, seconds: number) {
    this.settle(this.ctx.rnd() < 0.7 ? 'talk' : 'laugh', seconds, Math.atan2(other.c.pos.z - this.c.pos.z, other.c.pos.x - this.c.pos.x));
    other.settle('talk', seconds, Math.atan2(this.c.pos.z - other.c.pos.z, this.c.pos.x - other.c.pos.x));
    this.partner = other; other.partner = this;
  }
  /** Jumping out of the way of a vehicle: Evade does the moving, we only look the part. */
  startled(v: Vehicle, how: 'step' | 'dive', seconds: number) {
    this.from = { x: v.pos.x, z: v.pos.z };
    this.set('dive', seconds + 0.3, this.c.dodge ? null : how === 'dive' ? act('dive') : 'scared');
  }
  /** It has passed. A step aside is soon forgotten; people who had to dive have something to say. */
  shaken(v: Vehicle, how: 'step' | 'dive') {
    if (this.state !== 'dive' || !this.free || this.finish()) return;
    const { x, z } = v.pos;
    if (how === 'dive' ? this.nerve > 0.35 : this.ctx.rnd() < 0.35) this.complain(x, z, how === 'dive' ? 2.6 : 1.5);
    else if (how === 'dive') this.watch2(); else this.resume();
  }
  flee(x: number, z: number, seconds: number) {
    if (!this.free) return;
    this.from = { x, z };
    this.dir = { x: 0, z: 0 };
    this.set('flee', seconds, null);
    this.c.face(null);
  }
  /** Stop and stare, or film it. */
  watch(x: number, z: number, seconds: number) {
    if (!this.calm || !this.free) return;
    this.set('watch', seconds, this.ctx.rnd() < 0.45 ? 'phone' : 'idleLook');
    this.from = { x, z };
    this.c.face(Math.atan2(z - this.c.pos.z, x - this.c.pos.x));
  }
  /** Go on complaining where they were interrupted. */
  private finish(): boolean {
    const w = this.grudge;
    this.grudge = null;
    if (!w || this.ctx.now > w.until) return false;
    this.complain(w.x, w.z, 2.6); this.grudge = null;
    return true;
  }
  /** Something they still want to say, if they have to step aside first. */
  private grudge: { x: number; z: number; until: number } | null = null;
  complain(x: number, z: number, seconds = 3) {
    if (!this.free) return;
    this.grudge = { x, z, until: this.ctx.now + seconds + 1.5 };
    this.set('complain', seconds, this.ctx.rnd() < 0.6 ? act('annoyed') : this.ctx.rnd() < 0.5 ? 'point' : act('shrug'));
    this.c.face(Math.atan2(z - this.c.pos.z, x - this.c.pos.x));
  }
  /** Phone campus safety; `done` runs only if nobody interrupts. */
  call(x: number, z: number, seconds: number, done: () => void): boolean {
    if (!this.free || this.state === 'dive' || this.state === 'call') return false;
    this.set('call', seconds, 'phone');
    this.onCall = done;
    this.from = { x, z };
    this.c.face(Math.atan2(this.c.pos.z - z, this.c.pos.x - x)); // turned away, shielding the phone
    return true;
  }

  /** Scared or annoyed reaction to something loud, by temper and distance. */
  alarm(x: number, z: number, scare: number) {
    if (!this.free || this.state === 'dive' || this.state === 'flee') return;
    const d = Math.hypot(this.c.pos.x - x, this.c.pos.z - z), fear = scare * (1.25 - this.nerve) - d / 45;
    if (this.state === 'call' && fear < 0.9) return;
    if (fear > 0.35) this.flee(x, z, this.ctx.jitter(4, 9)); else if (this.calm) this.watch(x, z, this.ctx.jitter(4, 9));
  }

  update(dt: number) {
    const { ctx, c } = this, now = ctx.now;
    if (c.dead || c.vehicle) return;
    if (this.after) { const f = this.after; this.after = null; f(); }
    if (c.down) { this.wasDown = true; if (this.state === 'call' || this.state === 'dive') this.set('watch', 1); return; }
    if (this.wasDown) { // picking themselves up
      this.wasDown = false;
      const f = ctx.focus;
      this.complain(f.x, f.z, 3.2); // dusted off, unharmed and annoyed
      return;
    }
    switch (this.state) {
      case 'walk': this.walk(dt); return;
      case 'dive': if (now > this.until && !this.finish()) this.resume(); return; // normally ended by `shaken`
      case 'flee': this.run(dt); return;
      case 'call':
        if (now > this.until) { const f = this.onCall; this.onCall = null; f?.(); this.watch2(); }
        return;
      default:
        if (this.action && !c.action) c.play(this.action, { hold: true });
        if (now > this.until) this.resume();
    }
  }
  private watch2() { this.state = 'idle'; this.watch(this.from.x, this.from.z, this.ctx.jitter(2, 5)); }
  private resume() { this.c.stopAction(); this.action = null; this.c.face(null); this.nextIdle = this.ctx.now + this.ctx.jitter(25, 90); if (!this.lead) this.social?.again(this); if (this.lead) this.set('walk', 1e9); else if (!this.rejoin()) this.set('idle', 20); }

  private walk(dt: number) {
    const { ctx, walker: w } = this;
    if (this.social?.dog(this)) return;
    if (this.lead) { this.lead(dt); return; }
    w.update(dt, this.c.data.dog ? Math.min(this.pace, 1.5) : this.pace); // no running with a dog on the lead
    if (w.arrived) { this.rejoin(); return; }
    if (ctx.now > this.nextIdle && !w.waiting && this.pace < 2) {
      this.nextIdle = ctx.now + ctx.jitter(35, 120);
      const n = ctx.g.map.onEdge(this.c.pos.x, this.c.pos.z); // never dawdle in the road
      if (!n && !this.social?.rest(this)) this.settle('phone', ctx.jitter(4, 14));
    }
  }
  private run(dt: number) {
    const { ctx, c } = this;
    if (ctx.now > this.until) { if (!this.rejoin()) this.set('idle', 5); return; }
    this.nextWhim -= dt;
    if (this.nextWhim <= 0 || (!this.dir.x && !this.dir.z)) {
      this.nextWhim = 0.45;
      const away = Math.atan2(c.pos.z - this.from.z, c.pos.x - this.from.x);
      let best = away, score = -1e9;
      for (const da of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
        const h = away + da, dx = Math.cos(h), dz = Math.sin(h), hit = ctx.g.physics.raycast({ x: c.pos.x, y: c.pos.y + 0.9, z: c.pos.z }, { x: dx, y: 0, z: dz }, 7, 2 /* static */);
        const v = (hit ? hit.dist - 7 : 0) - Math.abs(da) * 2 - Math.abs(wrap(h - c.heading)) * 0.5;
        if (v > score) { score = v; best = h; }
        if (!hit && da === 0) break;
      }
      this.dir = { x: Math.cos(best), z: Math.sin(best) };
    }
    const v = steer(ctx, c, this.dir.x, this.dir.z, PEDS.run);
    c.move(v.x, v.z);
  }
  dispose() { this.walker.stop(); }
}

/** The nearest path somebody can walk to in a straight line. The nearest one of all may well be on the other side of a wall. */
export function pathNear(ctx: Ctx, x: number, y: number, z: number, r = 45) {
  const { map, physics } = ctx.g, ok = (e: { i: number }) => !ctx.graph.blocked(e.i), sees = (h: { x: number; z: number }) => { const dx = h.x - x, dz = h.z - z, d = Math.hypot(dx, dz); return d < 0.6 || !physics.raycast({ x, y: y + 0.9, z }, { x: dx / d, y: 0, z: dz / d }, d, 2 /* static */); };
  const near = map.nearestEdge(x, z, FOOT_MASK, r, ok);
  if (!near || sees(near)) return near;
  const list = [...map.edgeGrid.query(x - r, z - r, x + r, z + r)].filter(e => FOOT_MASK & (1 << e.cls) && ok(e)).map(e => map.project(e, x, z)).filter(h => h.dist < r).sort((a, b) => a.dist - b.dist).slice(0, 10);
  return list.find(sees) ?? null;
}
