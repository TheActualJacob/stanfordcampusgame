/**
 * Not being noticed. One bar says how much somebody suspects; it rises while somebody can see you and falls when nobody does. Guards walk changing rounds, stop,
 * look about, meet to talk, and go and see what that noise was. Nothing here hurts or stops anybody: what happens at a hundred percent is up to the script.
 */
import * as THREE from 'three';
import { rng } from '../../core/rng';
import type { Character } from '../../core/types';
import { angDiff, dist, headingTo, type XZ } from '../places';
import type { Line, Person } from './scene';
import type { Mission } from './pursuit';

export const STEALTH = { /** metres, half angle */ sight: 17, cone: 0.95, /** noticed in any direction */ close: 2.6, crouch: 0.6, ride: 1.5, /** running is heard this far */ steps: 8, /** per second when nobody looks */ calm: 0.16, up: 0.7, /** seconds */ pause: [1.6, 3.6] as const, search: 4.5, talk: 13 };
export interface GuardDef { key: string; who: Person; /** several rounds; which one comes next changes */ rounds: XZ[][]; sight?: number; cop?: boolean }
type Mode = 'walk' | 'pause' | 'go' | 'search' | 'meet' | 'talk';
const HUH = ['Hm?', 'Was that you?', 'Did you hear something?', 'Hello?', 'What was that?', 'Who is there?', 'Excuse me?', 'That was not the wind.'], NOTHING = ['It is always the wind.', 'Nothing. A squirrel with ambitions.', 'I need a day off.', 'I could have sworn that was a person.', 'Nobody. As usual.', 'I am going to write that down as weather.', 'My knees make that noise too.', 'Must have been the fence. It settles.'], clamp01 = (v: number) => Math.max(0, Math.min(1, v));

class Guard {
  readonly c: Character; mode: Mode = 'pause'; t = 1; private i = 0; private round = 0; private walk: { stop(): void } | null = null; private face = 0; spoke = 0;
  constructor(private m: Mission, readonly d: GuardDef, private r: () => number) { this.c = m.person(d.key, d.who, d.rounds[0][0], { cop: d.cop ?? true }); this.face = this.c.heading; }
  private to(p: XZ, mode: Mode, run = false) { this.walk?.stop(); this.c.stopAction(); this.c.face(null); this.mode = mode; this.t = 14; this.walk = this.m.walk(this.c, p, { run, r: mode === 'meet' ? 0.9 : 1.8, straight: true, onArrive: () => { if (this.mode === mode) this.arrive(); } }); }
  private rest(mode: Mode, t: number) { this.walk?.stop(); this.walk = null; this.mode = mode; this.t = t; this.face = this.c.heading; }
  private arrive() { if (this.mode === 'go') this.rest('search', STEALTH.search); else if (this.mode === 'meet') this.rest('talk', STEALTH.talk); else this.rest('pause', STEALTH.pause[0] + this.r() * (STEALTH.pause[1] - STEALTH.pause[0])); }
  private next() { const l = this.d.rounds[this.round]; if (++this.i >= l.length) { this.i = 0; this.round = Math.floor(this.r() * this.d.rounds.length); } this.to(this.d.rounds[this.round][this.i % this.d.rounds[this.round].length], 'walk'); }
  /** Something made a noise there. */ hear(p: XZ) { if (this.mode === 'go' || this.mode === 'search') return; this.to(p, 'go', true); }
  meet(p: XZ) { if (this.mode === 'walk' || this.mode === 'pause') this.to(p, 'meet'); }
  /** Stand here and be busy with somebody for a while. */ stay(p: XZ, heading: number, seconds: number) { this.walk?.stop(); this.c.stopAction(); this.c.teleport(this.m.v3(p), heading); this.c.face(heading); this.rest('talk', seconds); this.guest = true; }
  private guest = false;
  /** Turn to where something moved, for a moment. */ glance(p: XZ) { if (this.mode === 'go' || this.mode === 'search') return; this.rest('pause', 2.2); this.face = headingTo(this.c.pos, p); this.c.face(this.face); }
  get busy() { return this.mode === 'talk' || this.mode === 'search' || this.mode === 'go'; }
  update(dt: number, other: Guard | null) {
    this.t -= dt; const { c } = this; if (this.mode === 'talk' && this.guest) c.face(this.face); if (this.mode === 'pause' || this.mode === 'search') c.face(this.face + Math.sin(this.t * (this.mode === 'search' ? 1.9 : 1.2)) * (this.mode === 'search' ? 1.5 : 0.8)); if (this.mode === 'talk' && other && !this.guest) c.face(headingTo(c.pos, other.c.pos));
    if (this.t > 0) return; this.guest = false; if (this.mode === 'search') this.m.kit.voice.tell(this.d.who.name, NOTHING, 2200, this.r); this.next();
  }
}

export class Watch {
  /** 0..1 */ value = 0; readonly guards: Guard[]; private bar; private stops: (() => void)[] = []; private r = rng('watch'); private chat = 0; private topic = 0; private huh = 0; private extra = 0; private over = false; /** how suspicious you look: 1, less in disguise */ scale = 1;
  constructor(private m: Mission, private o: { label?: string; guards?: GuardDef[]; /** where they meet, and what they say there */ talk?: { at: XZ; lines: Line[][]; every?: number }; onFull(): void; /** the reason, when the script fails for it */ reason?: string; /** who notices */ ref?: unknown }) {
    this.bar = m.meter('eyes', o.label ?? 'Noticed'); this.guards = (o.guards ?? []).map(d => new Guard(m, d, this.r)); for (const g of this.guards) this.stops.push(m.blip(g.c, { icon: 'guard', color: '#8fb8d4', edge: false })); this.chat = (o.talk?.every ?? 26) * 0.6; this.scale = m.calm ? 0.55 : 1;
    const tick = (dt: number) => this.update(dt); this.stops.push(o.reason ? m.guard('spotted', o.reason, dt => { tick(dt); return this.value >= 1; }, o.ref ?? this) : m.every(tick));
    this.stops.push(m.on('gadgetFired', e => { if (e.by === m.g.player.char) this.noise(e.from, /horn/.test(e.id) ? 45 : 9); }), m.on('gadgetHit', e => { if (e.pos) this.noise(e.pos, 20); }), m.on('propHit', e => { if (dist(e.pos, m.me) < 25) this.noise(e.pos, 14); }));
  }
  /** Can somebody at `from`, looking along `heading`, see the player? */
  sees(from: THREE.Vector3Like, heading: number, range: number = STEALTH.sight, cone: number = STEALTH.cone): boolean {
    const { g, kit } = this.m, p = g.player, d = dist(from, p.pos), r = range * (p.vehicle ? STEALTH.ride : p.crouched ? STEALTH.crouch : 1); if (d > r) return false; if (d > STEALTH.close && Math.abs(angDiff(heading, headingTo(from, p.pos))) > cone) return false;
    return kit.sight.hidden(new THREE.Vector3(from.x, from.y + 1.6, from.z), new THREE.Vector3(p.pos.x, p.pos.y + (p.crouched ? 0.8 : 1.25), p.pos.z), [p.vehicle]) < 0.7;
  }
  /** Suspicion from anything else, per second. */ add(rate: number) { this.extra = Math.max(this.extra, rate); }
  /** At once, for something silly. */ jolt(n: number) { this.value = clamp01(this.value + n * this.scale); }
  /** Everybody within r goes and looks. */
  noise(p: XZ, r: number) { let first = true; for (const g of [...this.guards].sort((a, b) => dist(a.c.pos, p) - dist(b.c.pos, p))) if (dist(g.c.pos, p) < r) { g.hear(p); if (first) this.m.kit.voice.tell(g.d.who.name, HUH, 1600, this.r); first = false; } }
  private update(dt: number) {
    if (this.over) return; const { m } = this, me = m.g.player, [a, b] = this.guards; for (const g of this.guards) g.update(dt, g === a ? b ?? null : a);
    const T = this.o.talk; if (T && a && b && (this.chat -= dt) <= 0) { this.chat = (T.every ?? 26) + STEALTH.talk; const lines = T.lines[this.topic++ % T.lines.length]; a.meet(T.at); b.meet({ x: T.at.x + 1.3, z: T.at.z + 0.4 }); m.own(m.every(() => { if (a.mode === 'talk' && b.mode === 'talk' && a.t > 3 && !this.said.has(lines)) { this.said.add(lines); if (dist(a.c.pos, m.me) < 34) m.banter(lines); } })); }
    let up = this.extra; this.extra = 0; const run = !me.vehicle && Math.hypot(me.char.vel.x, me.char.vel.z) > 5; for (const g of this.guards) { const r = g.d.sight ?? STEALTH.sight; if (g.mode === 'talk' && dist(g.c.pos, m.me) > 5) continue; if (this.sees(g.c.pos, g.c.heading, r)) up = Math.max(up, STEALTH.up * (1.6 - dist(g.c.pos, m.me) / r)); else if (run && dist(g.c.pos, m.me) < STEALTH.steps && !g.busy) g.glance(m.me); }
    const was = this.value; this.value = clamp01(this.value + (up ? up * this.scale : -STEALTH.calm) * dt); if (was < 0.35 && this.value >= 0.35 && this.guards.length && (this.huh -= dt) <= 0) { this.huh = 6; const g = [...this.guards].sort((p, q) => dist(p.c.pos, m.me) - dist(q.c.pos, m.me))[0]; g.glance(m.me); m.kit.voice.tell(g.d.who.name, HUH, 1500, this.r); } else this.huh -= dt;
    this.bar.set(this.value > 0.01 ? `${Math.round(this.value * 100)}%` : 'no', this.value, this.value > 0.6); if (this.value >= 1 && !this.o.reason) { this.stop(); this.o.onFull(); }
  }
  private said = new Set<Line[]>();
  stop() { if (this.over) return; this.over = true; for (const f of this.stops) f(); this.bar.done(); }
}
