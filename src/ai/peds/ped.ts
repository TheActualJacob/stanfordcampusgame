import type { Character, CharacterAction } from '../../core/types';
import { PEDS } from '../config';
import type { Ctx } from '../context';
import { wrap } from '../geom';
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

  /** Join the path network where we stand. */
  rejoin(): boolean {
    const { ctx, c } = this, hit = ctx.g.map.nearestEdge(c.pos.x, c.pos.z, FOOT_MASK, 45, e => !ctx.graph.blocked(e.i));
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
  settle(a: CharacterAction, seconds: number, heading?: number) { this.set('idle', seconds, a); if (heading !== undefined) this.c.face(heading); }
  chat(other: Ped, seconds: number) {
    this.settle(this.ctx.rnd() < 0.7 ? 'talk' : 'laugh', seconds, Math.atan2(other.c.pos.z - this.c.pos.z, other.c.pos.x - this.c.pos.x));
    other.settle('talk', seconds, Math.atan2(this.c.pos.z - other.c.pos.z, this.c.pos.x - other.c.pos.x));
    this.partner = other; other.partner = this;
  }
  /** Leap out of the way of something moving along (vx, vz). `side` is the way to jump: +1 to the right of the motion. */
  dive(vx: number, vz: number, side: number) {
    if (this.state === 'dive' || !this.free) return;
    const l = Math.hypot(vx, vz) || 1;
    this.dir = { x: (-vz / l) * side + (vx / l) * 0.15, z: (vx / l) * side + (vz / l) * 0.15 };
    this.from = { x: this.c.pos.x - vx, z: this.c.pos.z - vz };
    this.set('dive', PEDS.diveTime * this.ctx.jitter(0.75, 1.1), 'scared');
    this.c.face(null);
    this.c.move(this.dir.x * 6, this.dir.z * 6);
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
  complain(x: number, z: number, seconds = 3) {
    if (!this.free) return;
    this.set('complain', seconds, this.ctx.rnd() < 0.6 ? 'yell' : 'point');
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
    if (c.down) { this.wasDown = true; if (this.state === 'call') this.set('watch', 1); return; }
    if (this.wasDown) { // picking themselves up
      this.wasDown = false;
      const f = ctx.focus, near = Math.hypot(f.x - c.pos.x, f.z - c.pos.z) < 12;
      if (near && this.nerve > 0.55) this.complain(f.x, f.z, 3.5); else this.flee(f.x, f.z, ctx.jitter(4, 8));
      return;
    }
    switch (this.state) {
      case 'walk': this.walk(dt); return;
      case 'dive':
        if (now > this.until) { if (this.nerve > 0.45) this.complain(this.from.x, this.from.z, 2.5); else this.flee(this.from.x, this.from.z, 3.5); }
        else this.c.move(this.dir.x * 5.5, this.dir.z * 5.5);
        return;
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
  private resume() { this.c.stopAction(); this.action = null; this.c.face(null); this.nextIdle = this.ctx.now + this.ctx.jitter(25, 90); if (!this.rejoin()) this.set('idle', 20); }

  private walk(dt: number) {
    const { ctx, walker: w } = this;
    w.update(dt, this.pace);
    if (w.arrived) { this.rejoin(); return; }
    if (ctx.now > this.nextIdle && !w.waiting && this.pace < 2) {
      this.nextIdle = ctx.now + ctx.jitter(35, 120);
      const n = ctx.g.map.onEdge(this.c.pos.x, this.c.pos.z); // never dawdle in the road
      if (!n) this.settle('phone', ctx.jitter(4, 14));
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
