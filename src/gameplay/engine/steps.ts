/** Everyday steps: go, enter, talk, pick up, drop off, look for, photograph, race the clock. */
import * as THREE from 'three';
import type { Character, Vehicle } from '../../core/types';
import { angDiff, dist, headingTo, type XZ } from '../places';
import { routeLength } from '../routes';
import { posOf, Scene, type Line, type Target } from './scene';

export type By = 'any' | 'foot' | 'vehicle' | Vehicle;
export interface GoOpts { r?: number; by?: By; /** must be nearly stopped */ stop?: boolean; label?: string; icon?: string; color?: string; /** leave the objective text alone */ quiet?: boolean }
export interface Clock { left: number; readonly total: number; add(s: number): void; stop(): void }
export interface Cargo { value: number; hit(n: number): void; stop(): void }
export const clockText = (s: number) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const nameOf = (v: Vehicle) => v.spec.name.replace(/^(?=[A-Z])/, 'the ');
const LEFT_BEHIND = 90;

export class Steps extends Scene {
  /** Player position: character or vehicle. */ get me() { return this.g.player.pos; }
  get ride(): Vehicle | null { return this.g.player.vehicle; }
  /** Speed of whatever the player is in or on. */ get pace() { const v = this.ride; return v ? v.vel.length() : (this.g.player.char?.vel.length() ?? 0); }
  private okBy(by: By) { const v = this.ride; return by === 'any' || (by === 'foot' ? !v : by === 'vehicle' ? !!v : v === by); }

  // ── standing conditions ──
  /** The script fails if this vehicle is wrecked. */
  vital(v: Vehicle, reason = `You wrecked ${nameOf(v)}`) { return this.guard('wreck', reason, () => v.wrecked || v.health <= 0 || !this.g.vehicles.all.has(v), v); }
  /** The script fails if this person is knocked out for good. */
  alive(c: Character, reason = `${c.name} is out of the game`) { return this.guard('dead', reason, () => c.dead || !this.g.characters.all.has(c), c); }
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
    if (this.ride === v && (seat === undefined || this.g.player.char.seat === seat)) return; this.objective(text); this.hint = { kind: 'enter', vehicle: v }; const off = this.blip(v, { icon: 'vehicle', color: '#8fb8d4', route: true });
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

  /** Visit several targets in any order. onEach runs at each and may be async. */
  async visitAll(list: { at: Target; label: string }[], text: (left: number) => string, o: GoOpts & { use?: string; onEach?(i: number): Promise<void> | void } = {}): Promise<void> {
    const left = new Set(list.keys()), offs = new Map(list.map((q, i) => [i, this.blip(q.at, { label: q.label, icon: o.icon ?? 'objective', color: o.color })])), by = o.by ?? 'any', r = o.r ?? 7;
    while (left.size) {
      this.objective(text(left.size)); let hit = -1; const removers = o.use ? [...left].map(i => this.prompt(this.v3(posOf(list[i].at), 0.2), r, o.use!, () => { hit = i; }, by === 'vehicle' ? 'vehicle' : by === 'foot' ? 'foot' : 'any')) : [];
      this.hint = { kind: o.use ? 'use' : 'goto', get target() { const i = left.values().next().value; return i === undefined ? undefined : list[i].at; }, r, by, stop: o.stop, when: by === 'any' ? 'any' : by === 'vehicle' ? 'vehicle' : 'foot' };
      await this.until(() => { if (!o.use) for (const i of left) if (this.okBy(by) && dist(this.me, posOf(list[i].at)) < r && (!o.stop || this.pace < 1.5)) hit = i; return hit >= 0; });
      for (const f of removers) f(); left.delete(hit); offs.get(hit)!(); await o.onEach?.(hit);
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
  /** Shake off campus safety. */
  async loseHeat(stars: number, text = 'Lose campus safety'): Promise<void> { const w = this.g.wanted; if (stars > w.stars) w.set(stars); if (w.stars <= 0) return; this.objective(text); this.hint = { kind: 'heat' }; await this.until(() => w.stars <= 0); }
  /** Stay in it for a while. */
  async hold(seconds: number, text: string, each?: (left: number, dt: number) => void): Promise<void> { this.objective(text); const m = this.meter('hold', 'Hold on'); this.hint = { kind: 'hold', seconds }; let t = seconds; await this.until(dt => { t -= dt; each?.(t, dt); m.set(clockText(t), 1 - t / seconds); return t <= 0; }); m.done(); }
}
