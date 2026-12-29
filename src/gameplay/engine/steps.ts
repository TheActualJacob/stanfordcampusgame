/** Everyday steps: go, enter, talk, pick up, drop off, look for, photograph, race the clock. */
import * as THREE from 'three';
import { MASK } from '../../core/mapdata';
import { G as GROUP } from '../../core/physics';
import { rng } from '../../core/rng';
import type { Character, CharacterAction, Vehicle } from '../../core/types';
import { angDiff, dist, headingTo, PLACES, type PlaceId, type XZ } from '../places';
import { playful } from '../peace';
import { routeLength } from '../routes';
import { Load, type LoadKind } from './load';
import { posOf, Scene, type Line, type Target } from './scene';

export type By = 'any' | 'foot' | 'vehicle' | Vehicle;
export interface GoOpts { r?: number; by?: By; /** must be nearly stopped */ stop?: boolean; label?: string; icon?: string; color?: string; /** leave the objective text alone */ quiet?: boolean }
/** What to do instead of a chase in calm mode. */ export interface Calm { text: string; reason: string }
export interface Clock { left: number; readonly total: number; add(s: number): void; stop(): void }
export interface Cargo { value: number; hit(n: number): void; stop(): void }
export const clockText = (s: number) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const nameOf = (v: Vehicle) => v.spec.name.replace(/^(?=[A-Z])/, 'the ');
const LEFT_BEHIND = 90;

export interface Customer { /** hand it over */ take(): void; /** too late: they walk off */ leave(): void }
export class Steps extends Scene {
  /** Player position: character or vehicle. */ get me() { return this.g.player.pos; }
  get ride(): Vehicle | null { return this.g.player.vehicle; }
  /** Speed of whatever the player is in or on. */ get pace() { const v = this.ride; return v ? v.vel.length() : (this.g.player.char?.vel.length() ?? 0); }
  private okBy(by: By) { const v = this.ride; return by === 'any' || (by === 'foot' ? !v : by === 'vehicle' ? !!v : v === by); }

  // ── standing conditions ──
  /** The script fails if this vehicle breaks down. */
  vital(v: Vehicle, reason = `${nameOf(v).replace(/^t/, 'T')} broke down`) { return this.guard('wreck', reason, () => v.wrecked || v.health <= 0 || !this.g.vehicles.all.has(v), v); }
  /** The script fails if the player wanders this far from something. */
  stayNear(t: Target, r: number, reason: string, grace = 10) { let out = 0; return this.guard('left', reason, dt => { const far = dist(this.me, posOf(t)) > r; out = far ? out + dt : 0; if (far && out > 1) this.nudge(`Go back, ${Math.ceil(grace - out)} s`); else if (!far) this.nudge(null); return out > grace; }, t); }
  /** The script fails if the player stays out of any vehicle this long. */
  stayOn(seconds: number, reason = 'You got out and stayed out') { let t = 0; return this.guard('left', reason, dt => { t = this.ride ? 0 : t + dt; return t > seconds; }); }
  /** Countdown on screen. Pauses during cutscenes. */
  /** A fair time limit from the real roads: metres through the stops in this order at an average `pace` (m/s), plus slack. */
  allow(stops: XZ[], pace: number, slack: number): number { let n = 0, at: XZ = this.me; for (const s of stops) { n += routeLength(this.g.map, at, s); at = s; } return Math.ceil((n / pace + slack) / 10) * 10; }
  clock(seconds: number, reason = 'Out of time', label = 'Time'): Clock {
    const m = this.meter('clock', label), c = { left: seconds, total: seconds } as Clock, off = this.guard('timer', reason, dt => { if (!this.inScene) c.left -= dt; m.set(clockText(c.left), Math.max(0, c.left / c.total), c.left < 15); return c.left <= 0; }, c);
    c.add = s => { c.left += s; }; c.stop = () => { off(); m.done(); }; return c;
  }
  /** Real cargo on a vehicle, see load.ts. The script fails when nothing is left of it. */
  load(v: Vehicle, id: LoadKind, reason = 'There is nothing left to deliver'): Load {
    this.check(); const l = new Load(this.g, v, id), { loads } = this.kit, shown = { name: l.kind.name, condition: 1, left: l.total, total: l.total }; loads.add(l); this.own(() => { loads.delete(l); l.close(); });
    const off = this.g.ui.feed?.('cargo', () => shown), m = off ? null : this.meter('load', l.kind.name); if (off) this.own(off); this.every(() => { shown.condition = l.value; shown.left = l.left; m?.set(l.total > 1 ? `${l.left} of ${l.total}` : `${Math.round(l.value * 100)}%`, l.value, l.value < 0.4); }); this.guard('cargo', reason, () => l.value <= 0.02, l); return l;
  }
  /** Fragile cargo: hard knocks lower it. Fails at zero unless `reason` is null. */
  cargo(v: () => Vehicle | null, label = 'Cargo', reason: string | null = 'Nothing left worth delivering', soft = 4): Cargo {
    const m = this.meter('cargo', label), vel = new THREE.Vector3(), c = { value: 1 } as Cargo; let last: Vehicle | null = null, t = 0;
    c.hit = n => { c.value = Math.max(0, c.value - n); };
    const tick = (dt: number) => { const q = v(); if (q !== last) { last = q; if (q) vel.copy(q.vel); t = 0; } if (q && (t += dt) >= 0.1) { const dv = vel.distanceTo(q.vel); vel.copy(q.vel); t = 0; if (dv > soft && dv < 45) c.hit((dv - soft) * 0.055); } m.set(`${Math.round(c.value * 100)}%`, c.value, c.value < 0.35); return c.value <= 0; };
    const off = reason === null ? this.every(dt => void tick(dt)) : this.guard('cargo', reason, tick, c); c.stop = () => { off(); m.done(); }; return c;
  }

  // ── movement ──
  /** Get to a target. Shows a routed blip; if a specific vehicle is required, asks for it back when the player leaves it. */
  async goTo(t: Target, text: string, o: GoOpts = {}): Promise<void> {
    const by = o.by ?? 'any', r = o.r ?? (by === 'foot' ? 3 : 7), need = typeof by === 'object' ? by : null; if (!o.quiet) this.objective(text);
    const offs = [this.blip(t, { route: true, label: o.label, icon: o.icon ?? 'objective', color: o.color })]; let back: (() => void) | null = null;
    this.hint = { kind: 'goto', target: t, r, by, stop: o.stop };
    await this.until(() => {
      if (need) { const out = this.ride !== need; if (out && !back) { this.nudge(`Get back in ${nameOf(need)}`); back = this.blip(need, { icon: 'vehicle', color: '#8fb8d4' }); } else if (!out && back) { back(); back = null; this.nudge(null); } }
      return this.okBy(by) && dist(this.me, posOf(t)) < r && (!o.stop || this.pace < 1.5);
    });
    for (const f of offs) f(); (back as (() => void) | null)?.();
  }
  /** Get in a vehicle. */
  async enter(v: Vehicle, text: string, seat?: number): Promise<void> {
    if (this.ride === v && (seat === undefined || this.g.player.char.seat === seat)) return; this.objective(text); this.hint = { kind: 'enter', vehicle: v }; if (this.g.time.now - this.sceneAt < 0.6 && !this.ride && dist(this.me, v.pos) < 60) this.g.player.camera.yaw = headingTo(this.me, v.pos); /* after a scene, look at what was just talked about */ const off = this.blip(v, { icon: 'vehicle', color: '#8fb8d4', route: true });
    // The enter key takes the nearest vehicle, which may be the one the player just got off. When it would, this button takes the right one.
    const { player, vehicles, characters } = this.g, at = v.pos.clone(), move = this.every(() => void at.copy(v.pos)), wrong = () => { const n = vehicles.nearest(player.pos, 6, q => !q.wrecked); return !!n && n !== v; };
    const ask = this.prompt(at, 3 + v.spec.size[0] / 2, () => (wrong() ? text : null), () => void characters.board(player.char, v, seat ?? 0, { force: true }));
    await this.until(() => this.ride === v); off(); move(); ask();
  }
  /** Get in anything that fits. */
  async enterAny(text: string, ok: (v: Vehicle) => boolean = () => true): Promise<Vehicle> { this.objective(text); this.hint = { kind: 'enterAny', ok }; await this.until(() => this.ride && ok(this.ride)); return this.ride!; }
  async leave(text: string): Promise<void> { this.objective(text); this.hint = { kind: 'leave' }; await this.until(() => !this.ride); }

  // ── interaction ──
  /** Walk up to a point and press interact. */
  async use(t: Target, label: string, text: string, o: { r?: number; when?: 'foot' | 'vehicle' | 'any'; icon?: string; blip?: boolean } = {}): Promise<void> {
    this.objective(text); const p = posOf(t), pos = this.v3(p, 0.2); let used = false; const offs = [this.prompt(pos, o.r ?? 2.8, label, () => { used = true; }, o.when)]; if (o.blip !== false) offs.push(this.blip(t, { route: true, icon: o.icon ?? 'objective' }));
    if (typeof t === 'function' || 'pos' in t) offs.push(this.every(() => { const q = posOf(t); pos.set(q.x, this.g.map.height(q.x, q.z) > pos.y + 3 ? this.ground(q.x, q.z) : pos.y, q.z); if ('pos' in t) pos.y = (t as Character).pos.y; }));
    this.hint = { kind: 'use', target: t, r: o.r ?? 2.8, when: o.when ?? 'foot' }; await this.until(() => used); for (const f of offs) f(); if (!this.ride && !this.inScene) this.g.player.char.play('pickup');
  }
  /** Go to someone and start talking. */
  async greet(c: Character, text: string, lines: readonly Line[]): Promise<void> { await this.use(c, `Talk to ${c.name}`, text, { r: 3.2 }); await this.meet(c, lines); }

  /** Offer several things at once and return the one the player used. `best` marks the sensible choice, for test bots. */
  async pick<T>(list: { at: Target; label: string; item: T; best?: boolean }[], text: string, o: { r?: number; icon?: string; when?: 'foot' | 'any' } = {}): Promise<T> {
    this.objective(text); let got: T | undefined, done = false; const r = o.r ?? 2.4, offs = list.flatMap(q => [this.prompt(this.v3(posOf(q.at), 0.2), r, q.label, () => { got = q.item; done = true; }, o.when), this.blip(q.at, { icon: o.icon ?? 'objective', scale: 0.7, edge: false })]);
    const me = () => this.me, want = list.some(q => q.best) ? list.filter(q => q.best) : list; this.hint = { kind: 'use', get target() { return want.reduce((a, b) => (dist(me(), posOf(b.at)) < dist(me(), posOf(a.at)) ? b : a)).at; }, r, when: o.when ?? 'foot' };
    await this.until(() => done); for (const f of offs) f(); if (!this.ride) this.g.player.char.play('pickup'); return got as T;
  }
  /** The same thing several times: press, press, press. */
  async mash(at: Target, label: string, n: number, text: (left: number) => string, each: (i: number) => void, r = 3): Promise<void> { for (let i = 0; i < n; i++) { await this.pick([{ at, label, item: 0 }], text(n - i), { r }); each(i); await this.wait(0.12); } }
  /** Passers-by who stop, look at something and enjoy it. */
  onlookers(c: XZ, n: number, acts: CharacterAction[] = ['laugh', 'photo', 'point', 'clap']): Character[] {
    return this.around(c, n, 9, 14, 'crowd').map((p, i) => { const q = this.person('crowd' + i, { name: 'Passer-by', seed: `crowd${Math.round(c.x)}:${i}` }, p), a = headingTo(p, c), stop = { x: c.x - Math.cos(a) * (3.5 + (i % 3)), z: c.z - Math.sin(a) * (3.5 + (i % 3)) }; this.walk(q, this.places.open(stop.x, stop.z) ? stop : p, { onArrive: () => { q.face(a); q.play(acts[i % acts.length], { hold: true }); } }); return q; });
  }
  /** Is a tree, a statue or a wall within arm's reach? Only sees what physics has loaded near the player. */
  private trunk(p: XZ): boolean { const y = this.g.map.height(p.x, p.z) + 0.9; for (let i = 0; i < 6; i++) { const a = i * 1.047; if (this.g.physics.raycast(new THREE.Vector3(p.x, y, p.z), new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), 1.1, GROUP.STATIC)) return true; } return false; }
  /** `n` open spots around a point, on level ground off the road, at least 3 m apart. The same seed gives the same spots. */
  around(c: XZ, n: number, near: number, far: number, seed: string): XZ[] {
    const { map } = this.g, r = rng(`${seed}:${Math.round(c.x)},${Math.round(c.z)}`), h = map.height(c.x, c.z), out: XZ[] = [];
    for (let i = 0; out.length < n && i < n * 40; i++) { const wide = i > n * 20 ? 1.5 : 1, a = r() * Math.PI * 2, d = near + (far * wide - near) * r(), p = { x: c.x + Math.cos(a) * d, z: c.z + Math.sin(a) * d }; if (this.places.open(p.x, p.z, 1.2) && !this.trunk(p) && Math.abs(map.height(p.x, p.z) - h) < 2.5 && !map.onEdge(p.x, p.z, MASK.street, 0.5) && [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].every(([a, b]) => !map.areasAt(p.x + a, p.z + b).some(q => /water|pool|fountain/.test(q.kind))) && playful(map, p, 12) && out.every(q => dist(q, p) > 3)) out.push(p); }
    while (out.length < n) { const a = (out.length / n) * Math.PI * 2; out.push(this.places.nearFoot(c.x + Math.cos(a) * near, c.z + Math.sin(a) * near)); } return out;
  }

  /**
   * Somebody who ordered. They wait beside the spot, look your way, wave when you come close and catch the bag, so that a delivery is made to a person.
   * `at` is where the player stops, `stand` where they are if not on the nearest free ground.
   */
  customer(at: XZ, name: string, stand?: XZ, look?: string): Customer {
    const key = `door:${name}:${Math.round(at.x)},${Math.round(at.z)}`, p = stand ?? this.around(at, 1, 2.6, 6.2, key)[0]; let c: Character | null = null, waved = false, done = false;
    const stop = this.every(() => { const d = dist(this.me, p); if (!c) { if (d > 150) return; c = this.person(key, { name, seed: key, look }, { ...p, heading: headingTo(p, at) }); } if (d < 60) c.face(headingTo(c.pos, this.me)); if (d < 38 && !waved) { waved = true; c.play('wave', { hold: true }); } });
    const end = (act: CharacterAction) => { if (done) return; done = true; stop(); if (!c) return; const who = c; who.stopAction(); void (async () => { await this.wait(act === 'annoyed' ? 0.1 : 1.4); if (!who.action || who.action === 'carry') who.play(act); await this.wait(2.6); who.face(null); this.dismiss(key); })().catch(() => {}); };
    return { leave: () => end('annoyed'), take: () => {
      if (done) return; if (c) { const who = c, bag = this.prop('bag', this.me), o = bag.object, a = this.v3(this.me, this.ride ? 1.5 : 1.2), u = new THREE.Vector3(); let t = 0; const fly = this.every(dt => { t = Math.min(1, t + dt / 0.45); u.set(who.pos.x, who.pos.y + 1.1, who.pos.z); o.position.lerpVectors(a, u, t); o.position.y += Math.sin(t * Math.PI) * 0.9; o.rotation.x = t * 4; if (t >= 1) { fly(); bag.hold(who); this.g.audio.play('pickup', { pos: who.pos, volume: 0.6 }); } }); if (!this.ride) this.g.player.char.play('throw'); }
      end('cheer');
    } };
  }
  /** Visit several targets in any order. onEach runs at each and may be async. */
  async visitAll(list: { at: Target; label: string }[], text: (left: number) => string, o: GoOpts & { use?: string; /** who waits at each of them */ who?: { name: string; stand?: XZ }[]; onEach?(i: number): Promise<void> | void } = {}): Promise<void> {
    const doors = o.who?.map((w, i) => this.customer(posOf(list[i].at), w.name, w.stand)); const left = new Set(list.keys()), offs = new Map(list.map((q, i) => [i, this.blip(q.at, { label: q.label, icon: o.icon ?? 'objective', color: o.color })])), by = o.by ?? 'any', r = o.r ?? 7;
    while (left.size) {
      this.objective(text(left.size)); let hit = -1; const removers = o.use ? [...left].map(i => this.prompt(this.v3(posOf(list[i].at), 0.2), r, o.use!, () => { hit = i; }, by === 'vehicle' ? 'vehicle' : by === 'foot' ? 'foot' : 'any')) : [];
      this.hint = { kind: o.use ? 'use' : 'goto', get target() { const i = left.values().next().value; return i === undefined ? undefined : list[i].at; }, r, by, stop: o.stop, when: by === 'any' ? 'any' : by === 'vehicle' ? 'vehicle' : 'foot' };
      await this.until(() => { if (!o.use) for (const i of left) if (this.okBy(by) && dist(this.me, posOf(list[i].at)) < r && (!o.stop || this.pace < 1.5)) hit = i; return hit >= 0; });
      for (const f of removers) f(); left.delete(hit); offs.get(hit)!(); doors?.[hit].take(); await o.onEach?.(hit); if (doors) await this.wait(left.size ? 0.6 : 1.6); // until the bag is caught
    }
  }
  /** Find a place from a riddle. No marker until `after` seconds have passed, then a wide hint area. */
  async search(t: XZ, riddle: string, o: { r?: number; after?: number; hint?: string } = {}): Promise<void> {
    this.objective(riddle); const m = this.meter('search', 'Signal'), r = o.r ?? 9, after = o.after ?? 75; let age = 0, off: (() => void) | null = null, best = 1e9; this.hint = { kind: 'goto', target: t, r, by: 'any' };
    await this.until(dt => { age += dt; const d = dist(this.me, t); best = Math.min(best, d); m.set(d < 40 ? 'hot' : d < 120 ? 'warm' : d < 350 ? 'tepid' : 'cold', Math.max(0.03, 1 - d / 700)); if (!off && age > after) { off = this.blip(t, { label: 'Somewhere here', icon: 'search', scale: 2.4 }); if (o.hint) this.objective(o.hint); } return d < r; });
    (off as (() => void) | null)?.(); m.done();
  }
  /** Stand within r of a subject, look at it, press interact. */
  async photo(t: Target, text: string, o: { r?: number; label?: string } = {}): Promise<void> {
    this.objective(text); const pos = new THREE.Vector3(), r = o.r ?? 25; let shot = false; const facing = () => { const q = posOf(t); return Math.abs(angDiff(this.g.player.camera.yaw, headingTo(this.me, q))) < 0.45 && dist(this.me, q) < r; };
    const offs = [this.blip(t, { icon: 'camera', route: true, label: o.label }), this.every(() => pos.copy(this.g.player.pos)), this.prompt(pos, 6, () => (facing() ? 'Take the photo' : dist(this.me, posOf(t)) < r ? 'Point the camera at it' : null), () => { if (facing()) shot = true; }, 'any')];
    this.hint = { kind: 'photo', target: t, r }; await this.until(() => shot); this.sound('camera'); for (const f of offs) f();
  }
  /** Calm mode is on: no trouble, and nobody comes after the player. */ get calm() { return !!(this.g.settings as { calm?: boolean }).calm; }
  /** Calm mode's stand-in for a chase: be somewhere across campus in time. "PLACE" in the text becomes its name. */
  async rush(o: Calm): Promise<void> {
    const far = (Object.keys(PLACES) as PlaceId[]).map(id => ({ id, d: Math.abs(dist(this.places.road(id), this.me) - 620) })).sort((a, b) => a.d - b.d)[0].id, to = this.places.road(far), c = this.clock(this.allow([to], 8, 45), o.reason);
    await this.goTo(to, o.text.replace('PLACE', PLACES[far].name.replace(/^The /, 'the ')), { r: 16 }); c.stop(); this.sound('checkpoint');
  }
  /** Shake off campus safety. In calm mode it is a rush across campus instead, or nothing. */
  async loseHeat(stars: number, text = 'Lose campus safety', calm: Calm | null = null): Promise<void> { if (this.calm) return calm ? this.rush(calm) : undefined; const w = this.g.wanted; if (stars > w.stars) w.set(stars); if (w.stars <= 0) return; this.objective(text); this.hint = { kind: 'heat' }; await this.until(() => w.stars <= 0); }
  /** Stay in it for a while. */
  async hold(seconds: number, text: string, each?: (left: number, dt: number) => void): Promise<void> { this.objective(text); const m = this.meter('hold', 'Hold on'); this.hint = { kind: 'hold', seconds }; let t = seconds; await this.until(dt => { t -= dt; each?.(t, dt); m.set(clockText(t), 1 - t / seconds); return t <= 0; }); m.done(); }
}
