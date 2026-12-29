import { Vector3 } from 'three';
import { isQuiet } from '../../core/quiet';
import type { Character, CharacterAction, Vehicle } from '../../core/types';
import { SOCIAL } from '../config';
import type { Ctx } from '../context';
import { act } from '../contract';
import { clamp, wrap } from '../geom';
import { pathNear, type Ped, type Spot } from './ped';
import { FOOT_MASK, steer } from './walker';

/** Somebody's place: a seat or a spot to stand, what they do there, and until when. */
interface Place { x: number; z: number; h: number; do: CharacterAction | null; until: number; seat: string | null; /** moved out of the circle a little, for the dog */ roomy?: boolean }
interface Group { members: Ped[]; x: number; z: number; until: number; /** who talks, and until when */ talk: Ped | null; next: number }
type Fits = (x: number, z: number) => boolean;
/** What the wildlife system writes on people who have a dog: where it is, on which side (1 right), and what it is up to. */
interface Dog { x: number; z: number; side: 1 | -1; sniff: boolean; greet: boolean; lead: number }
const dogOf = (c: Character) => c.data.dog as Dog | undefined;
/** A seat the characters system holds somebody on: hips over (x, z), facing h. `to` 1 sits down, 0 gets up; `t` is how far that is. */
interface Sits { x: number; z: number; h: number; t: number; to: 0 | 1 }

/**
 * What people do with each other and with the player: sit on benches that really stand there, talk in circles, walk side by side,
 * look at whoever comes close, move over for a horn, and go back to what they were doing after a fright.
 */
export class Social {
  private places = new Map<Ped, Place>(); private seats = new Map<string, Ped>(); private groups: Group[] = []; private tick = 0; private looks = new Map<Ped, { at: Vector3; until: number }>();
  private honks: number[] = []; private horn = false; private stared = new Map<Ped, { since: number; home: number | null; done: boolean }>(); private greeted = new WeakMap<Ped, number>(); private stuck = new Map<Ped, number>();

  constructor(private ctx: Ctx, private peds: Map<Character, Ped>, private make: (x: number, z: number, heading: number) => Ped) {
    ctx.g.events.on('gadgetHit', e => { const c = (e.target?.kind === 'character' ? e.target.ref : e.target) as Character | undefined; if (c && 'stamina' in c) this.amused(c); });
    ctx.g.events.on('characterRemove', c => { const p = peds.get(c); if (p) this.forget(p); });
  }
  /** No longer one of the crowd. */
  forget(p: Ped) { this.leave(p); this.places.delete(p); this.looks.delete(p); this.stared.delete(p); this.stuck.delete(p); for (const g of this.groups) g.members = g.members.filter(m => m !== p); }

  // ── benches ──
  /** A free seat on a bench near a point. Benches are where the props system has put them, not where the map says. */
  private seat(x: number, z: number, r: number, dog?: Dog): { id: string; x: number; z: number; h: number } | null {
    let best = null, near = r * r;
    for (const b of this.ctx.g.props.phys?.around?.(x, z, r, id => /^bench/.test(id)) ?? []) {
      const { p } = b as { p: { id: number; h: number; body: unknown } }, d = (b.x - x) ** 2 + (b.z - z) ** 2;
      if (p.body || d > near) continue; // knocked over
      for (const s of dog ? [0.44 * dog.side] : p.id & 1 ? [0.44, -0.44] : [-0.44, 0.44]) { // the dog lies at the open end
        const id = `${p.id}:${s}`;
        if (this.seats.has(id)) continue;
        best = { id, x: b.x - Math.sin(p.h) * s - Math.cos(p.h) * 0.03, z: b.z + Math.cos(p.h) * s - Math.sin(p.h) * 0.03, h: p.h }; near = d;
        break;
      }
    }
    return best;
  }
  private sitDown(p: Ped, s: { id: string; x: number; z: number; h: number }, seconds: number, at: 0 | 1) {
    this.seats.set(s.id, p);
    this.places.set(p, { x: s.x, z: s.z, h: s.h, do: 'sit', until: this.ctx.now + seconds, seat: s.id });
    p.c.data.sits = { x: s.x, z: s.z, h: s.h, t: at, to: 1 } satisfies Sits;
    p.settle('sit', seconds, s.h);
  }
  /** Off the seat again, whatever the reason. */
  private leave(p: Ped) { const s = p.c.data.sits as Sits | undefined, q = this.places.get(p); if (s) s.to = 0; if (q?.seat && this.seats.get(q.seat) === p) this.seats.delete(q.seat); }
  /** Somebody already sitting there when the player arrives. */
  spawnSitting(s: Spot, fits: Fits): boolean {
    const q = this.seat(s.x, s.z, 4);
    if (!q || !fits(q.x, q.z)) return false;
    this.sitDown(this.make(q.x, q.z, q.h), q, this.ctx.jitter(40, 150), 1);
    return true;
  }
  /** Fill the benches around the player, out of his sight. */
  bench(fits: Fits): boolean {
    const f = this.ctx.focus, all = this.ctx.g.props.phys?.around?.(f.x, f.z, 60, id => /^bench/.test(id)) ?? [];
    for (let i = 0; i < 4 && all.length; i++) { const b = all[this.ctx.rnd.int(all.length)]; if (this.spawnSitting({ x: b.x, z: b.z, kind: 'bench' }, fits)) return true; }
    return false;
  }
  /** Time for a break: walk over to a bench if there is one. */
  rest(p: Ped): boolean {
    if (p.lead || this.ctx.rnd() > 0.7) return false;
    const { x, z } = p.c.pos, q = this.seat(x, z, SOCIAL.bench, dogOf(p.c));
    if (!q) return false;
    this.seats.set(q.id, p);
    this.go(p, q.x + Math.cos(q.h) * 0.5, q.z + Math.sin(q.h) * 0.5, ok => { if (ok) this.sitDown(p, q, this.ctx.jitter(30, 120), 0); else if (this.seats.get(q.id) === p) this.seats.delete(q.id); });
    return true;
  }

  // ── groups ──
  /** Two to four people in a circle, all facing the middle. */
  gather(x: number, z: number, fits: Fits, most = 4): boolean {
    const { ctx } = this, n = Math.min(most, [2, 2, 3, 3, 4][ctx.rnd.int(5)]), r = n === 2 ? 0.52 : n === 3 ? 0.66 : 0.8, a0 = ctx.rnd() * 6.28, spots: { x: number; z: number; h: number }[] = [];
    for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.283 + ctx.jitter(-0.16, 0.16), q = r * ctx.jitter(0.94, 1.12), sx = x + Math.cos(a) * q, sz = z + Math.sin(a) * q; if (fits(sx, sz)) spots.push({ x: sx, z: sz, h: Math.atan2(z - sz, x - sx) }); }
    if (spots.length < 2 || !this.roomy(x, z) || this.groups.some(q => q.members.length > 1 && Math.hypot(q.x - x, q.z - z) < 3)) return false;
    const g: Group = { members: [], x, z, until: ctx.now + ctx.jitter(30, 100), talk: null, next: 0 };
    for (const s of spots) { const p = this.make(s.x, s.z, s.h); this.places.set(p, { ...s, do: null, until: g.until, seat: null }); p.settle(null, g.until - ctx.now, s.h); g.members.push(p); }
    this.groups.push(g);
    return true;
  }
  /** Life on the grass around the player: a circle of friends, somebody on the phone, somebody taking the short way across. */
  lawn(fits: Fits, most = 4): boolean {
    const { ctx } = this, f = ctx.focus;
    for (let i = 0; i < 6; i++) {
      const a = ctx.rnd() * 6.283, r = ctx.jitter(14, 58), x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r;
      if (!this.grass(x, z) || !fits(x, z) || !pathNear(ctx, x, ctx.g.map.top(x, z), z, 32)) continue; // a way off the grass, or it is a closed courtyard
      const kind = ctx.rnd();
      if (kind < 0.5) { if (this.gather(x, z, (u, v) => fits(u, v) && this.grass(u, v), most)) return true; continue; }
      const p = this.make(x, z, a + Math.PI);
      if (kind < 0.66) { p.settle(ctx.rnd() < 0.6 ? 'phone' : 'idleLook', ctx.jitter(15, 60), ctx.rnd() * 6.283); return true; }
      // across the lawn, past the player rather than away from him
      for (let k = 0; k < 5; k++) {
        const h = Math.atan2(f.z - z, f.x - x) + ctx.jitter(-0.8, 0.8), far = ctx.jitter(25, 60), e = ctx.g.map.nearestEdge(x + Math.cos(h) * far, z + Math.sin(h) * far, FOOT_MASK, 20, q => !ctx.graph.blocked(q.i));
        if (!e) continue;
        const tx = e.x, tz = e.z; // to a path on the other side
        if (Math.hypot(tx - x, tz - z) < 12 || ![0.15, 0.3, 0.45, 0.6, 0.75, 0.9].every(t => this.grass(x + (tx - x) * t, z + (tz - z) * t))) continue;
        p.c.face(null); this.go(p, tx, tz, ok => { if (ok) p.rejoin(); });
        return true;
      }
      p.settle('idleLook', ctx.jitter(8, 25), a);
      return true;
    }
    return false;
  }
  /** Open grass or paving with room to stand: no road, building or trunk. */
  private grass(x: number, z: number): boolean {
    const { g } = this.ctx, y = g.map.top(x, z) + 1;
    if (!/grass|turf|dirt|brick|concrete/.test(g.ground.surfaceAt(x, z)) || g.map.buildingAt(x, z) || g.map.onEdge(x, z, 0b11_1111, 0.5) || g.map.areasAt(x, z).some(a => /flower|water|pool|fountain|cemetery|pitch|golf|playground|stadium/.test(a.kind)) || isQuiet(x, z, 10)) return false;
    return !g.physics.raycast({ x: x - 0.6, y, z }, { x: 1, y: 0, z: 0 }, 1.2, 2 | 16) && !g.physics.raycast({ x, y, z: z - 0.6 }, { x: 0, y: 0, z: 1 }, 1.2, 2 | 16);
  }
  /** A group needs a way out on nearly every side, or it is trapped when a car comes. */
  private roomy(x: number, z: number) { const { g } = this.ctx, y = g.map.top(x, z) + 0.9; let shut = 0; for (let i = 0; i < 8; i++) { const a = i * 0.785; if (g.physics.raycast({ x, y, z }, { x: Math.cos(a), y: 0, z: Math.sin(a) }, 3.2, 2 | 16)) shut++; } return shut < 3; }
  private converse(g: Group) {
    const { ctx } = this, now = ctx.now, here = g.members.filter(p => p.state === 'idle' && p.free && !p.lead);
    if (here.length < 2) { g.talk = null; return; }
    for (const p of here) { // whoever has a dog steps back to give it a place
      const q = this.places.get(p);
      if (!q || q.roomy || !dogOf(p.c)) continue;
      q.roomy = true; q.x -= Math.cos(q.h) * 0.45; q.z -= Math.sin(q.h) * 0.45;
      this.go(p, q.x, q.z, () => p.settle(q.do, Math.max(1, q.until - this.ctx.now), q.h)); p.led(p.lead!);
      return;
    }
    if (now >= g.next || !g.talk || !here.includes(g.talk)) {
      const last = g.talk, others = here.filter(p => p !== last), who = others[ctx.rnd.int(others.length)], left = g.until - now;
      g.talk = who; g.next = now + ctx.jitter(2.5, 6.5);
      const joke = ctx.rnd() < 0.22;
      for (const p of here) { const q = this.places.get(p); if (q) p.settle(p === who ? 'talk' : joke && ctx.rnd() < 0.7 ? 'laugh' : null, left, q.h); }
    }
    for (const p of here) { const to = p === g.talk ? here[(here.indexOf(p) + 1 + (Math.floor(now / 2.1) % (here.length - 1))) % here.length] : g.talk; this.look(p, to.c, 0.5); }
  }

  // ── side by side ──
  /** A friend who keeps next to somebody, waits when they wait and talks on the way. */
  together(p: Ped, fits: Fits = () => true) {
    const { ctx } = this, h = p.c.heading, beside = (k: number) => [p.c.pos.x - Math.sin(h) * k * 0.8, p.c.pos.z + Math.cos(h) * k * 0.8] as const, side = [-1, 1].find(k => fits(...beside(k)));
    if (!side) return;
    const [x, z] = beside(side), m = this.make(x, z, h);
    let chat = ctx.now + ctx.jitter(1, 6), until = 0;
    m.lead = () => {
      const a = p.c, c = m.c, dx0 = a.pos.x - c.pos.x, dz0 = a.pos.z - c.pos.z, apart = Math.hypot(dx0, dz0);
      if (!this.peds.has(a) || a.down || a.vehicle || apart > 12 || p.state === 'flee' || p.lead) { m.lead = null; m.rejoin(); return; }
      const sp = Math.hypot(a.vel.x, a.vel.z), dir = sp > 0.3 ? Math.atan2(a.vel.z, a.vel.x) : a.heading;
      const gap = 0.8 + (dogOf(a)?.side === side ? 0.6 : 0) + (dogOf(c)?.side === -side ? 0.6 : 0); // a dog between them needs room
      let tx = a.pos.x - Math.sin(dir) * side * gap + a.vel.x * 0.3, tz = a.pos.z + Math.cos(dir) * side * gap + a.vel.z * 0.3;
      if (ctx.g.map.buildingAt(tx, tz)) { tx = a.pos.x - Math.cos(dir) * 0.9; tz = a.pos.z - Math.sin(dir) * 0.9; } // no room beside: behind
      const dx = tx - c.pos.x, dz = tz - c.pos.z, d = Math.hypot(dx, dz);
      if (sp < 0.3 && d < 0.4) { c.move(0, 0); c.face(p.state === 'idle' ? Math.atan2(dz0, dx0) : a.heading); }
      else { c.face(null); const vx = a.vel.x + dx * 1.7, vz = a.vel.z + dz * 1.7, w = Math.hypot(vx, vz) || 1, v = steer(ctx, c, vx / w, vz / w, clamp(w, 0, Math.max(2.3, sp * 1.3))); c.move(v.x, v.z); }
      if (ctx.now > chat) { chat = ctx.now + ctx.jitter(4, 11); until = ctx.now + ctx.jitter(1.6, 3.2); const talks = ctx.rnd() < 0.5 ? m : p; if (!talks.c.action && ctx.playerDistance(c.pos.x, c.pos.z) < 40) talks.c.play('talk'); }
      if (ctx.now < until) { this.look(m, a, 0.4); if (p.state === 'walk') this.look(p, c, 0.4); }
    };
  }

  // ── back to what they did ──
  /** Called when somebody has got over something. True if they are on their way back to their bench or their friends. */
  again(p: Ped): boolean {
    const q = this.places.get(p);
    if (!q) return false;
    this.leave(p);
    const left = q.until - this.ctx.now, d = Math.hypot(q.x - p.c.pos.x, q.z - p.c.pos.z);
    if (left < 4 || d > 25) { this.places.delete(p); return false; }
    if (q.seat) { if (this.seats.has(q.seat)) { this.places.delete(p); return false; } this.seats.set(q.seat, p); }
    const f = q.seat ? 0.5 : 0;
    this.go(p, q.x + Math.cos(q.h) * f, q.z + Math.sin(q.h) * f, ok => {
      if (!ok) { this.leave(p); this.places.delete(p); return; }
      const rest = q.until - this.ctx.now;
      if (q.seat) this.sitDown(p, { id: q.seat, x: q.x, z: q.z, h: q.h }, rest, 0); else p.settle(q.do, rest, q.h);
    });
    return true;
  }
  /** Walk straight to a spot close by, then `then`. */
  private go(p: Ped, x: number, z: number, then: (ok: boolean) => void) {
    const { ctx } = this, end = ctx.now + 3 + Math.hypot(x - p.c.pos.x, z - p.c.pos.z) * 1.3;
    p.lead = () => {
      const { c } = p, dx = x - c.pos.x, dz = z - c.pos.z, d = Math.hypot(dx, dz), late = ctx.now > end;
      if (d < 0.22 || late) { p.lead = null; c.move(0, 0); const ok = d < 0.9; then(ok); if (!ok) p.rejoin(); return; }
      c.face(null);
      const v = d > 1.2 ? steer(ctx, c, dx / d, dz / d, 1.35) : { x: dx / d * clamp(d * 2, 0.5, 1.2), z: dz / d * clamp(d * 2, 0.5, 1.2) };
      c.move(v.x, v.z);
    };
  }

  // ── heads and manners ──
  /** The dog has stopped, to sniff or because the player says hello: so do they. True while they stand. */
  dog(p: Ped): boolean {
    const d = dogOf(p.c);
    if (!d || !(d.sniff || d.greet)) return false;
    p.c.move(0, 0);
    if (d.greet) this.look(p, this.ctx.g.player.char, 0.5);
    else { this.look(p, p.c, 0.5); this.looks.get(p)!.at.set(d.x, p.c.pos.y + 0.2, d.z); }
    return true;
  }
  private look(p: Ped, at: Character | Vehicle, seconds: number) {
    let q = this.looks.get(p);
    if (!q) this.looks.set(p, (q = { at: new Vector3(), until: 0 }));
    q.at.set(at.pos.x, at.pos.y + ('stamina' in at ? 1.55 : 1), at.pos.z); q.until = this.ctx.now + seconds;
    p.c.lookAt(q.at);
  }
  /** Somebody got splashed: funny, unless it was you. */
  private amused(who: Character) {
    const { ctx } = this; let n = 0;
    for (const p of this.peds.values()) if (p.c !== who && n < 4 && p.state === 'idle' && !p.c.data.sits && !this.places.get(p)?.seat && Math.hypot(p.c.pos.x - who.pos.x, p.c.pos.z - who.pos.z) < 8 && ctx.rnd() < 0.6) { n++; this.look(p, who, 3); p.c.play('laugh', { hold: false }); }
  }
  /** Anybody in front of a honking car moves over; the others turn their heads. Keep it up and they tell you what they think. */
  private honked(v: Vehicle) {
    const { ctx } = this, now = ctx.now, c = Math.cos(v.heading), s = Math.sin(v.heading), hw = v.spec.size[2] / 2;
    this.honks = this.honks.filter(t => now - t < 8); this.honks.push(now);
    for (const p of this.peds.values()) {
      if (!p.free || !p.calm) continue;
      const dx = p.c.pos.x - v.pos.x, dz = p.c.pos.z - v.pos.z, f = dx * c + dz * s - v.spec.size[0] / 2, r = dz * c - dx * s;
      if (Math.hypot(dx, dz) > SOCIAL.horn || Math.abs(p.c.pos.y - v.pos.y) > 3) continue;
      this.look(p, v, ctx.jitter(1.2, 2.6));
      const inWay = f > -1 && f < 12 && Math.abs(r) < hw + 0.7;
      if (inWay && !p.c.data.sits) { const k = r >= 0 ? 1 : -1; dir.set(-s * k, 0, c * k); if (p.c.dodge?.(dir, 'step')) continue; }
      if (this.honks.length > 2 && p.nerve > 0.45 && !p.c.data.sits && !p.lead && ctx.rnd() < 0.4) p.complain(v.pos.x, v.pos.z, 2.2);
    }
  }
  /** The player stands in front of somebody, or in their way. */
  private meet(p: Ped, dt: number) {
    const { ctx } = this, me = ctx.g.player.char, { c } = p, dx = me.pos.x - c.pos.x, dz = me.pos.z - c.pos.z, d = Math.hypot(dx, dz), at = Math.atan2(dz, dx), speed = Math.hypot(me.vel.x, me.vel.z);
    if (p.state === 'walk') {
      if (d < 3.2 && Math.abs(wrap(at - c.heading)) < 1.2) this.look(p, me, 0.4);
      // somebody who will not let them pass
      const held = d < 1.15 && speed < 0.5 && Math.abs(wrap(at - c.heading)) < 0.9 && Math.hypot(c.vel.x, c.vel.z) < 0.6, t = held ? (this.stuck.get(p) ?? 0) + dt : 0;
      if (t > 1.4 && !p.lead) { this.stuck.delete(p); if (!p.c.action) c.play(act(ctx.rnd() < 0.5 ? 'shrug' : 'annoyed'), { hold: false }); } else if (t) this.stuck.set(p, t); else this.stuck.delete(p);
      return;
    }
    if (p.state !== 'idle' || p.lead) return;
    if (dogOf(c)?.greet) { this.look(p, me, 0.5); return; }
    const facing = Math.abs(wrap(at + Math.PI - me.heading)) < 0.7, q = this.stared.get(p);
    if (d < 2.6 && speed < 1.5 && facing) {
      if (!q) { this.stared.set(p, { since: ctx.now, home: null, done: false }); return; }
      if (ctx.now - q.since < 0.45) return;
      this.look(p, me, 0.5);
      if (c.data.sits) return;
      const off = wrap(at - c.heading);
      if (q.home === null && Math.abs(off) > 0.7) q.home = c.heading;
      if (q.home !== null) c.face(at);
      if (!q.done && ctx.now - q.since > 1.1 && !c.action && ctx.now - (this.greeted.get(p) ?? -99) > 25) { q.done = true; this.greeted.set(p, ctx.now); c.play(ctx.rnd() < 0.6 ? 'wave' : act('shrug'), { hold: false }); }
    }
  }

  update(dt: number) {
    const { ctx } = this, { g } = ctx, v = g.player.vehicle, horn = !!v && v.controls.horn;
    if (horn && !this.horn) this.honked(v!);
    this.horn = horn;
    if ((this.tick -= dt) > 0) return;
    const step = (this.tick = 0.15), now = ctx.now, me = g.player.char;
    for (let i = this.groups.length - 1; i >= 0; i--) { const q = this.groups[i]; if (now > q.until || q.members.length < 2) this.groups.splice(i, 1); else if (ctx.playerDistance(q.x, q.z) < 60) this.converse(q); }
    if (me && !me.vehicle && !me.down) for (const p of this.peds.values()) if (p.free && Math.abs(p.c.pos.x - me.pos.x) < 4 && Math.abs(p.c.pos.z - me.pos.z) < 4) this.meet(p, step);
    // the player has gone or turned away: back to how they stood
    for (const [p, q] of this.stared) { const a = p.c.pos, b = me.pos, d = Math.hypot(b.x - a.x, b.z - a.z); if (d < 3.4 && !me.vehicle && Math.hypot(me.vel.x, me.vel.z) < 2 && Math.abs(wrap(Math.atan2(a.z - b.z, a.x - b.x) - me.heading)) < 1) continue; if (q.home !== null && p.state === 'idle' && !p.lead) p.c.face(q.home); this.stared.delete(p); }
    for (const [p, q] of this.looks) if (now > q.until) { p.c.lookAt(null); this.looks.delete(p); }
    for (const [p, q] of this.places) if (p.state !== 'idle' && p.c.data.sits && (p.c.data.sits as Sits).to) (p.c.data.sits as Sits).to = 0; else if (now > q.until + 1) { this.leave(p); this.places.delete(p); }
  }
}
const dir = new Vector3();
