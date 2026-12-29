/** Steps with somebody else in them: chase, tail, follow, protect, sneak, shake off, race. */
import * as THREE from 'three';
import { G } from '../../core/physics';
import type { Character, Vehicle } from '../../core/types';
import { angDiff, dist, headingTo, type XZ } from '../places';
import { buildCourse, Polyline, type Course } from '../routes';
import { posOf, type Line, type Person, type Target } from './scene';
import type { Driver } from './driver';
import { clockText, Steps } from './steps';

export interface Rival { name: string; spec: string; /** 0.8 gentle .. 1.1 unfair */ skill: number; person?: Person }
export interface RaceResult { place: number; time: number; field: number }
export interface Sentry { key: string; who: Person; beat: XZ[]; range?: number }
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export class Mission extends Steps {
  private opponents: Set<unknown> | null = null;
  /** Bumping these is part of the job: campus safety looks away for a moment when the player touches one. */
  private spar(...who: (Vehicle | Character | null)[]) {
    if (!this.opponents) { const set = (this.opponents = new Set()); this.on('impact', e => { const a = e.a?.ref, b = e.b?.ref, me = (q: unknown) => !!q && (q === this.ride || q === this.g.player.char); if ((me(a) && set.has(b)) || (me(b) && set.has(a))) this.g.wanted.immune(1.5); }); }
    for (const w of who) if (w) this.opponents.add(w);
  }
  /** Closely spaced points along the roads through these stops, without dead-end detours, so whoever follows can read the route. */
  private trace(v: Vehicle, stops: XZ[]): XZ[] { return buildCourse(this.places.map, [{ x: v.pos.x, z: v.pos.z }, ...stops], { gap: 75 })?.gates ?? stops; }
  /** Put a driver in a vehicle and send it through these stops. With `loop` it goes round and round and picks its own short cuts. */
  private circuit(v: Vehicle, stops: XZ[], speed: number, o: { loop?: boolean; aggressive?: boolean; r?: number; onEnd?(): void } = {}): { d: Driver; pace(s: number): void; leg(): number } {
    const route = o.loop ? stops : this.trace(v, stops); let i = 0, sp = speed; const d: Driver = this.drive(v, route[0], { speed, aggressive: o.aggressive, r: o.r ?? 22, roll: true });
    const off = this.every(() => { if (dist(v.pos, route[i % route.length]) < (o.r ?? 22)) { i++; if (!o.loop && i >= route.length) { d.stop(); off(); o.onEnd?.(); return; } const last = !o.loop && i === route.length - 1; d.go(route[i % route.length], { speed: sp, roll: !last, r: last ? 10 : o.r ?? 22 }); } });
    return { d, leg: () => i, pace: s => { if (Math.abs(s - sp) > 1.2) { sp = s; if (i < route.length || o.loop) d.go(route[i % route.length], { speed: s }); } } };
  }

  /** Run a vehicle down: stay close, bump it or hit it with a gadget until the bar fills. It tires, so a steady driver always gets there. */
  async chase(v: Vehicle, o: { route: XZ[]; speed: number; text: string; lose?: number; reason?: string; hold?: number; near?: number }): Promise<void> {
    this.objective(o.text); this.spar(v, v.driver); const bar = this.meter('catch', 'Catch'), off = this.blip(v, { icon: 'target', color: '#b83a4b', route: true }), lose = o.lose ?? 260, near = o.near ?? 11; let got = 0, away = 0, age = 0, bump = 0;
    const run = this.circuit(v, o.route, o.speed, { loop: true, aggressive: true }), bumped = (n: number) => { if (bump <= 0) { got += n; bump = 0.8; } };
    const evs = [this.on('impact', e => { const r = [e.a?.ref, e.b?.ref]; if (r.includes(v) && (r.includes(this.ride) || r.includes(this.g.player.char))) bumped(0.3); }), this.on('gadgetHit', e => { if ((e.target === v || e.target === v.driver || e.target?.ref === v) && e.by === this.g.player.char) bumped(0.35); }), this.on('knocked', e => { if (e.char === v.driver) got = 1; })];
    const lost = this.guard('lost', o.reason ?? 'They got away', dt => { away = dist(this.me, v.pos) > lose ? away + dt : 0; return away > 7; }, v); this.hint = { kind: 'chase', target: v, near };
    await this.until(dt => { age += dt; bump -= dt; const d = dist(this.me, v.pos) - v.spec.size[0] / 2; got = clamp01(got + (d < near ? dt / (o.hold ?? 5) : -dt * 0.04)); bar.set(`${Math.round(got * 100)}%`, got, d > lose * 0.6); const tired = Math.max(0.24, 1 - Math.max(0, age - 45) * 0.0062); run.pace(o.speed * tired * (d > 110 ? 0.68 : d < 22 ? 1.08 : 1)); return got >= 1 || v.wrecked; });
    lost(); off(); bar.done(); for (const f of evs) f(); run.d.stop();
  }

  /** A spot `d` metres down the road from the player towards `to`, facing that way: where something about to be followed should wait. */
  ahead(to: XZ, d: number) { const p = this.places.map.findPath(this.me, to, undefined, { oneway: false }); if (!p || p.len < d * 1.5) return this.places.nearRoad(to.x, to.z); const line = new Polyline(p.pts), q = line.at(d), s = this.places.nearRoad(q.x, q.z); return dist(s, q) < 12 ? { ...s, heading: q.heading } : { ...q, name: '' }; }

  /** Follow at a distance without being noticed, until the target finishes its route. */
  async tail(v: Vehicle, o: { route: XZ[]; speed: number; text: string; near?: number; far?: number; lines?: readonly Line[]; spotted?: string; lost?: string }): Promise<void> {
    this.objective(o.text); const near = o.near ?? 16, far = o.far ?? 130, bar = this.meter('tail', 'Suspicion'), off = this.blip(v, { icon: 'target', color: '#b83a4b' }); let sus = 0, away = 0, end = false, off0 = false, hooked = false, age = 0; const from = { x: v.pos.x, z: v.pos.z }, run = this.circuit(v, o.route, o.speed, { onEnd: () => { end = true; } });
    const g1 = this.guard('spotted', o.spotted ?? 'They noticed you', dt => { const d = dist(this.me, v.pos), horn = this.ride?.controls.horn && d < 60; off0 ||= dist(v.pos, from) > 25 || d > near * 2; sus = clamp01(sus + (d < near && off0 ? dt * 0.3 : -dt * 0.09) + (horn ? dt * 0.5 : 0)); bar.set(`${Math.round(sus * 100)}%`, sus, sus > 0.6); return sus >= 1; }, v);
    const g2 = this.guard('lost', o.lost ?? 'You lost them', dt => { const d = dist(this.me, v.pos); age += dt; hooked ||= d < 65 || age > 30; if (!hooked) return void run.pace(4), false; away = d > far ? away + dt : 0; if (away > 1) this.nudge('Too far back. Close the gap'); else this.nudge(null); run.pace(d > far * 0.85 ? o.speed * 0.3 : d > far * 0.6 ? o.speed * 0.6 : o.speed); return away > 14; }, v);
    if (o.lines) this.banter(o.lines); this.hint = { kind: 'tail', target: v, near, far }; await this.until(() => end); g1(); g2(); off(); bar.done(); this.nudge(null);
  }

  /** Keep up with a friendly guide who waits for you. */
  async follow(v: Vehicle, o: { route: XZ[]; speed: number; text: string; lines?: readonly Line[]; lose?: number; reason?: string }): Promise<void> {
    this.objective(o.text); const off = this.blip(v, { icon: 'friend', color: '#8fb8d4', route: true }); let end = false; const run = this.circuit(v, o.route, o.speed, { onEnd: () => { end = true; } }), left = this.stayNear(v, o.lose ?? 220, o.reason ?? 'You wandered off', 20);
    const wait = this.every(() => run.pace(dist(this.me, v.pos) > 70 ? 3 : o.speed)); if (o.lines) this.banter(o.lines); this.hint = { kind: 'follow', target: v }; await this.until(() => end && dist(this.me, v.pos) < 25); left(); wait(); off();
  }

  /** Escort a friendly vehicle while waves of rivals try to spoil it. Honk near them, bump them or hit them with a gadget. The driver slows down when the player falls behind, so one missed corner can be made good. */
  async protect(ward: Vehicle, o: { route: XZ[]; speed: number; text: string; label: string; waves: { at: number; n: number }[]; spec: string; who: Person; reason: string; taunts?: readonly Line[]; /** Said when the driver starts waiting. */ waiting?: Line }): Promise<number> {
    this.objective(o.text); const bar = this.meter('ward', o.label), off = this.blip(ward, { icon: 'friend', color: '#8fb8d4', route: true }); let hp = 1, end = false, n = 0, t = 0; const run = this.circuit(ward, o.route, o.speed, { onEnd: () => { end = true; } }), waves = [...o.waves];
    interface Foe { v: Vehicle; key: string; d: Driver; off: () => void; scare: number; gone: boolean } const foes = new Set<Foe>();
    const spoil = (f: Foe) => { if (f.gone) return; f.gone = true; f.off(); foes.delete(f); const a = headingTo(ward.pos, f.v.pos); f.d.go({ x: f.v.pos.x + Math.cos(a) * 160, z: f.v.pos.z + Math.sin(a) * 160 }, { speed: 12 }); this.kit.litter.vehicle(f.v); this.cars.delete(f.key); this.dismiss(f.key); };
    const spawn = () => { const i = n++, key = 'foe' + i, a = ward.heading + Math.PI + (i % 2 ? 0.5 : -0.5), s = this.places.nearRoad(ward.pos.x + Math.cos(a) * 65, ward.pos.z + Math.sin(a) * 65), v = this.car(key, o.spec, s), p = this.person(key, { ...o.who, seed: o.who.name + i }, s); void this.seat(p, v, 0).catch(() => {}); this.spar(v, p); const f: Foe = { v, key, d: this.drive(v, () => ward.pos, { speed: o.speed * 1.45, aggressive: true, r: 6, roll: true }), off: this.blip(v, { icon: 'enemy', color: '#b83a4b' }), scare: 0, gone: false }; foes.add(f); if (o.taunts?.length) this.banter([o.taunts[i % o.taunts.length]]); };
    const evs = [this.on('impact', e => { const r = [e.a?.ref, e.b?.ref]; if (r.includes(this.ride) && this.ride) for (const f of [...foes]) if (r.includes(f.v)) spoil(f); }), this.on('gadgetHit', e => { for (const f of [...foes]) if (e.target === f.v || e.target === f.v.driver || e.target?.ref === f.v) spoil(f); }), this.on('knocked', e => { for (const f of [...foes]) if (e.char.data.mission === f.key) spoil(f); })];
    const g1 = this.guard('ward', o.reason, dt => { for (const f of [...foes]) { const d = dist(f.v.pos, ward.pos), me = dist(f.v.pos, this.me); if (d < 9 + ward.spec.size[0] / 2) hp -= dt * 0.035; f.scare += this.ride?.controls.horn && me < 18 ? dt : 0; if (f.scare > 0.6 || f.v.wrecked) spoil(f); } hp = clamp01(hp); bar.set(`${Math.round(hp * 100)}%`, hp, hp < 0.35); return hp <= 0 || ward.wrecked; }, ward);
    let slow = false, told = -60; const wait = this.every(() => { const d = dist(this.me, ward.pos); slow = d > (slow ? 70 : 100); run.pace(!slow ? o.speed : d > 150 ? 3 : 5.5); if (slow && o.waiting && t - told > 45) { told = t; this.banter([o.waiting]); } });
    const g2 = this.stayNear(ward, 300, 'You left them to it', 25); this.hint = { kind: 'protect', target: ward, foes, spoil };
    await this.until(dt => { t += dt; while (waves.length && t >= waves[0].at) { const w = waves.shift()!; for (let i = 0; i < w.n; i++) spawn(); } return end; });
    for (const f of [...foes]) spoil(f); g1(); g2(); wait(); off(); bar.done(); for (const f of evs) f(); return hp;
  }

  /** Vehicles hunting the player. Resolves once all are shaken off or wrecked. */
  async shake(o: { n: number; spec: string; who: Person; speed: number; text: string; far?: number; reason?: string }): Promise<void> {
    this.objective(o.text); const far = o.far ?? 130, cars: { v: Vehicle; off: () => void; stuck: number }[] = [], bar = this.meter('shake', 'Distance'); let box = 0, clear = 0, age = 0;
    for (let i = 0; i < o.n; i++) { const a = (this.ride?.heading ?? 0) + Math.PI + (i - (o.n - 1) / 2) * 0.7, s = this.places.nearRoad(this.me.x + Math.cos(a) * (55 + i * 12), this.me.z + Math.sin(a) * (55 + i * 12)), v = this.car('hunter' + i, o.spec, s), p = this.person('hunter' + i, { ...o.who, seed: o.who.name + i }, s); void this.seat(p, v, 0).catch(() => {}); this.spar(v, p); this.drive(v, () => ({ x: this.me.x, z: this.me.z }), { speed: o.speed, aggressive: true, r: 5 }); cars.push({ v, off: this.blip(v, { icon: 'enemy', color: '#b83a4b' }), stuck: 0 }); }
    const g1 = this.guard('caught', o.reason ?? 'They boxed you in', dt => { const near = cars.filter(c => !c.v.wrecked && dist(c.v.pos, this.me) < 7).length; /* one of them alone is not a box, so it takes twice as long */ box = near && this.pace < 2.5 ? box + dt * (near > 1 ? 1 : 0.5) : Math.max(0, box - dt); this.nudge(box > 1 ? 'They are boxing you in. Back out' : null); return box > 4; }, cars); this.hint = { kind: 'shake', cars, far };
    await this.until(dt => { age += dt; const d = Math.min(...cars.map(c => (c.v.wrecked ? 1e9 : dist(c.v.pos, this.me)))), need = Math.max(70, far - Math.max(0, age - 60) * 0.6); clear = d > need ? clear + dt : 0; bar.set(d > 9e8 ? 'clear' : `${Math.round(d)} m`, clamp01(d / need), d < 30); return clear > 3; });
    g1(); this.nudge(null); bar.done(); cars.forEach((c, i) => { c.off(); this.dismiss('hunter' + i); this.cars.delete('hunter' + i); this.kit.litter.vehicle(c.v); });
  }

  /** Can this person see the player? */
  sees(c: Character, range: number): boolean {
    const p = this.g.player, d = dist(c.pos, p.pos); if (d > range || c.down) return false; if (d > 2.5 && Math.abs(angDiff(c.heading, headingTo(c.pos, p.pos))) > 0.95) return false;
    const a = new THREE.Vector3(c.pos.x, c.pos.y + 1.6, c.pos.z), b = new THREE.Vector3(p.pos.x, p.pos.y + 1.2, p.pos.z).sub(a), L = b.length(); if (L < 0.5) return true; const h = this.g.physics.raycast(a.addScaledVector(b.normalize(), 0.6), b, L - 0.8, G.GROUND | G.STATIC); return !h;
  }
  /** Patrolling guards. Being watched fills a bar; when full, onSpotted runs or the script fails. Returns a stop function. */
  sentries(list: Sentry[], reason: string, onSpotted?: () => void): () => void {
    const bar = this.meter('eyes', 'Noticed'); let seen = 0, hit = false; const ps = list.map(s => { const c = this.person(s.key, s.who, s.beat[0], { cop: true }); let i = 0; const next = () => { i = (i + 1) % s.beat.length; if (this.live && s.beat.length > 1) this.walk(c, s.beat[i], { onArrive: () => void this.wait(2.5).then(next, () => {}) }); }; next(); return { c, range: s.range ?? 17, off: this.blip(c, { icon: 'guard', color: '#8fb8d4', edge: false }) }; });
    const watch = (dt: number) => { let up = 0; for (const p of ps) { const r = p.range * (this.ride ? 1.5 : 1); if (this.sees(p.c, r)) up = Math.max(up, 1.7 - dist(p.c.pos, this.me) / r); } seen = clamp01(seen + (up ? up * dt * 0.75 : -dt * 0.3)); bar.set(seen > 0 ? `${Math.round(seen * 100)}%` : 'no', seen, seen > 0.6); if (seen < 1 || hit) return false; hit = true; onSpotted?.(); return true; };
    const g = onSpotted ? this.every(dt => void watch(dt)) : this.guard('spotted', reason, watch, ps);
    return () => { g(); bar.done(); for (const p of ps) p.off(); };
  }

  /** Race through a course's gates, alone or against rivals. The player may use anything `ok` accepts. */
  async race(c: Course, o: { rivals?: Rival[]; text?: string; mount?: Vehicle | null; r?: number; limit?: number; countdown?: boolean; speed?: number; onGate?(i: number, t: number): void } = {}): Promise<RaceResult> {
    const r = o.r ?? 13, N = c.gates.length, pos = this.meter('place', 'Position'), gate = this.meter('gate', 'Gate'), time = this.meter('time', 'Time'), rivals = (o.rivals ?? []).map((q, i) => {
      const back = c.line.at(6 + 0), side = i % 2 ? 1 : -1, row = 4 + Math.floor(i / 2) * 7, p = c.line.at(row + 6), v = this.car('rival' + i, q.spec, { x: p.x - Math.sin(back.heading) * side * 2.2, z: p.z + Math.cos(back.heading) * side * 2.2, heading: p.heading }), d = this.person('rival' + i, q.person ?? { name: q.name }, p); void this.seat(d, v, 0).catch(() => {}); this.spar(v, d); return { ...q, v, s: 6, i: 1, d: null as Driver | null, done: 0, off: this.blip(v, { icon: 'racer', color: '#b83a4b', label: q.name, edge: false }) }; });
    // Line the player up behind the front row, so nobody starts sideways in the pack.
    if (rivals.length && this.ride && dist(this.me, c.start) < 40) { const p = c.line.at(1), h = p.heading; this.ride.teleport(new THREE.Vector3(p.x - Math.sin(h) * 2.4, this.ground(p.x - Math.sin(h) * 2.4, p.z + Math.cos(h) * 2.4) + 0.25, p.z + Math.cos(h) * 2.4), h); this.ride.vel.set(0, 0, 0); }
    let me = 0, t = 0, blips: (() => void)[] = [], place = 1; const mark = () => { for (const f of blips) f(); blips = []; if (me < N) blips.push(this.blip(c.gates[me], { route: true, icon: me === N - 1 ? 'finish' : 'gate' })); if (me + 1 < N) blips.push(this.blip(c.gates[me + 1], { icon: 'gate', scale: 0.6, edge: false })); };
    if (o.countdown !== false) { this.objective('Get ready'); this.g.player.lock('gameplay:grid'); const free = this.own(() => this.g.player.unlock('gameplay:grid')); for (const n of ['3', '2', '1']) { this.g.ui.big(n, undefined, 'info'); this.sound('countdown'); await this.wait(0.8); } free(); this.g.ui.big('Go', undefined, 'info'); this.sound('go'); }
    this.objective(o.text ?? (rivals.length ? 'Win the race' : 'Beat the clock')); mark(); const base = o.speed ?? 19, STEP = 60, legs = Math.max(2, Math.round(c.len / STEP)), send = (q: (typeof rivals)[0]) => {
      // Rivals ease off when far ahead and push when behind, within limits, so a race stays a race.
      const gap = mine() - q.s, sp = base * q.skill * (1 + Math.max(-0.18, Math.min(0.1, gap / 600))), dest = c.line.at((q.i / legs) * c.len); if (q.d) q.d.go(dest, { speed: sp }); else q.d = this.drive(q.v, dest, { speed: sp, aggressive: true, r: 14, roll: true });
    }, mine = () => { const from = me ? c.gates[me - 1].s : 0, to = me < N ? c.gates[me].s : c.len; return me >= N ? c.len : Math.max(from, Math.min(to, c.line.project(this.me.x, this.me.z, from - 10, to + 10).s)); }; rivals.forEach(send);
    const out = this.guard('left', 'You left the race', (() => { let off = 0; return (dt: number) => { off = o.mount && this.ride !== o.mount ? off + dt : 0; if (off > 1) this.nudge(`Get back on, ${Math.ceil(15 - off)} s`); else this.nudge(null); return off > 15; }; })(), o.mount), late = o.limit ? this.guard('timer', 'Too slow', () => t > o.limit!, { get left() { return o.limit! - t; }, set left(v: number) { t = o.limit! - v; } }) : null;
    this.hint = { kind: 'race', course: c, r, get next() { return me; }, by: o.mount ?? 'any' };
    await this.until(dt => {
      t += dt; for (const q of rivals) if (!q.done) { const a = (q.i - 1) * c.len / legs, b = q.i * c.len / legs; q.s = Math.max(q.s, c.line.project(q.v.pos.x, q.v.pos.z, a - 5, b + 5).s); if (dist(q.v.pos, c.line.at(b)) < (q.i === legs ? 13 : 24)) { q.s = Math.max(q.s, b - 24); if (++q.i > legs) { q.done = t; q.s = c.len; q.d?.stop(); } else send(q); } }
      if (dist(this.me, c.gates[me]) < r) { o.onGate?.(me, t); me++; this.sound('checkpoint'); if (me < N) mark(); }
      const at = mine(); place = 1 + rivals.filter(q => q.done || q.s > at).length;
      if (rivals.length) pos.set(`${place} of ${rivals.length + 1}`, undefined, place > 1); gate.set(`${me} of ${N}`, me / N); time.set(clockText(t)); return me >= N;
    });
    place = 1 + rivals.filter(q => q.done && q.done < t).length; out(); late?.(); for (const f of blips) f(); for (const m of [pos, gate, time]) m.done(); for (const [i, q] of rivals.entries()) { q.off(); if (!q.done) q.d?.stop(); this.dismiss('rival' + i); }
    return { place, time: t, field: rivals.length + 1 };
  }
  /** Convenience for targets that are people. */ near(t: Target, r: number) { return dist(this.me, posOf(t)) < r; }
}
