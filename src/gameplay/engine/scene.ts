/** A Script with hands: spawns people and vehicles, talks, moves the camera, draws blips. Everything it makes is cleaned up with it. */
import * as THREE from 'three';
import type { EventBus, Events } from '../../core/events';
import { MASK } from '../../core/mapdata';
import type { Blip, Character, Game, Vehicle, VehicleRole } from '../../core/types';
import { hash } from '../../core/rng';
import { angDiff, dist, headingTo, type PlaceId, type Places, type Spot, type XZ } from '../places';
import type { State } from '../state';
import type { Litter } from './litter';
import type { Load } from './load';
import { Driver, Walker, type Dest, type DriveOpts } from './driver';
import type { Goals } from '../economy/goal';
import type { Mail } from '../mail';
import type { Voice } from '../voice';
import type { Footing } from '../footing';
import { BIKES } from '../tracker';
import { MARKS } from './marks';
import { Script } from './script';
import { GOOD, type Sight, type Take } from './sight';
import { dropThing, makeThing, type ThingKind } from './things';

/** What scripts need from the rest of the gameplay system. */
/** Things on a pole, and how far below the hand they begin. */ const TALL: Partial<Record<ThingKind, number>> = { umbrella: 0.95, flag: 0.35 }, UP = new THREE.Vector3(0, 1, 0), TURN = new THREE.Quaternion(), YAW = new THREE.Quaternion();
export interface Kit { g: Game; state: State; places: Places; litter: Litter; /** Buttons a running script is waiting for. Shops and homes stay quiet next to them. */ asks: Set<Ask>; /** Fragile cargo on the move, stepped with the physics. */ loads: Set<Load>; /** What a camera can see. */ sight: Sight; /** Jumps count from the ground only. */ footing: Footing; /** Seconds for which the title of a mission is still on screen. */ titleT: number; /** Messages nobody asked for; they wait while friends play a party game. */ mail: Mail; /** What has just been said, so that nobody repeats themselves. */ voice: Voice; /** What the player is saving for; every shop tells it what was bought. */ goals?: Goals; /** The front door of a home, by its id. */ front?(id: string): XZ | null; /** Where a script last put a person in uniform etc. */ look(who: Person): string }
export interface Ask { pos: THREE.Vector3; r: number; label: string | (() => string | null) }
export interface Person { name: string; /** This outfit and face, if it exists. */ look?: string; /** Preferred appearance tags, best first. */ tags?: string[]; /** Seed so the same person always looks the same. */ seed?: string }
/** A small object in the world, see things.ts. */
export interface Prop { readonly kind: ThingKind; readonly object: THREE.Group; readonly pos: THREE.Vector3; put(p: XZ, o?: { up?: number; heading?: number; lie?: boolean }): void; /** Into somebody's hands; null puts it down again at their feet. */ hold(c: Character | null): void; remove(): void }
export type Target = XZ | Vehicle | Character | (() => XZ);
/** [speaker, line]. Speaker 'you' is the player. */
export type Line = readonly [string, string];
export const posOf = (t: Target): XZ => (typeof t === 'function' ? t() : 'pos' in t ? (t as Vehicle).pos : t);
/** Reading time in ms. */ export const readMs = (s: string) => Math.max(1500, Math.min(7000, 800 + s.length * 52));

export function pickLook(g: Game, who: Person): string {
  const all = g.characters.looks; if (!all.length) return 'look0'; if (who.look && all.some(l => l.id === who.look)) return who.look;
  for (const t of who.tags ?? ['student']) { const q = all.filter(l => l.tags.includes(t)); if (q.length) return q[hash(who.seed ?? who.name) % q.length].id; }
  const civ = all.filter(l => !l.tags.includes('cop')); return (civ.length ? civ : all)[hash(who.seed ?? who.name) % (civ.length || all.length)].id;
}

/** Objects worth a photo: name and half size. */
const SUBJECT: Partial<Record<ThingKind, [string, number]>> = { flamingo: ['A plastic flamingo', 0.6], gnome: ['A gnome', 0.35], duck: ['A rubber duck', 0.15], balloon: ['A lot of balloons', 0.4], dog: ['A good dog', 0.35], tuba: ['A lost tuba', 0.6], scarf: ['A statue with a scarf', 0.5] };
export class Scene extends Script {
  readonly g: Game; readonly places: Places;
  /** JSON-safe values that survive a checkpoint retry. */ data: Record<string, any> = {};
  readonly cars = new Map<string, Vehicle>(); readonly people = new Map<string, Character>();
  /** Step the script is on, for tests and for the pause menu. */ hint: { kind: string; [k: string]: any } | null = null;
  /** Set for scenes that run beside a mission: they leave the objective and the camera alone, and their blips have ids of their own. */ background = '';
  inScene = false; private skipping = false; private talkId = 0; private goal: string | null = null; private shown: string | null = null; private movers = new Set<Driver | Walker>(); private n = 0;
  constructor(readonly kit: Kit) { super(); this.g = kit.g; this.places = kit.places; }

  override update(dt: number) { const t = this.time; super.update(dt); if (this.inScene) this.time = t; if (!this.live) return; for (const m of [...this.movers]) m.update(dt); }
  override close() {
    if (this.closed) return; const { ui, player } = this.g; this.talkId++; for (const m of this.movers) m.stop(); this.movers.clear(); super.close();
    if (!this.background) { ui.objective(null); if (this.inScene) this.endScene(); player.camera.shot(null); }
    for (const c of this.people.values()) this.release(c);
    for (const v of this.cars.values()) { if (v === player.vehicle) v.role = 'player'; this.kit.litter.vehicle(v); }
    this.cars.clear(); this.people.clear();
  }
  override nextStage() { for (const m of this.movers) m.stop(); this.movers.clear(); super.nextStage(); this.goal = this.shown = null; }
  private release(c: Character) { this.kit.litter.character(c); }

  // ── world ──
  /** The mission vehicle under this key, spawned if needed. Same key after a checkpoint retry gives an equivalent vehicle. */
  car(key: string, spec: string, spot: Spot | (XZ & { heading: number }), o: { color?: number; role?: VehicleRole; locked?: boolean } = {}): Vehicle {
    this.check(); const old = this.cars.get(key); if (old && this.g.vehicles.all.has(old) && !old.wrecked) return old; if (old) this.dropCar(key);
    this.g.ai.clearArea(this.v3(spot), 6.5); // the enter key takes the nearest vehicle, so no parked car may stand beside the one that is meant
    const v = this.g.vehicles.spawn(spec, { x: spot.x, y: this.ground(spot.x, spot.z), z: spot.z }, spot.heading, { role: o.role ?? 'mission', color: o.color, locked: o.locked }); v.data.mission = key; this.cars.set(key, v); return v;
  }
  dropCar(key: string) { const v = this.cars.get(key); if (!v) return; this.cars.delete(key); for (const [k, c] of this.people) if (c.vehicle === v) this.dropPerson(k); if (this.g.vehicles.all.has(v)) this.g.vehicles.remove(v); }
  person(key: string, who: Person, spot: XZ & { heading?: number }, o: { cop?: boolean } = {}): Character {
    this.check(); const old = this.people.get(key); if (old && this.g.characters.all.has(old) && !old.dead) return old; if (old) this.dropPerson(key);
    const c = this.g.characters.spawn({ kind: o.cop ? 'cop' : 'npc', pos: { x: spot.x, y: this.ground(spot.x, spot.z), z: spot.z }, heading: spot.heading ?? 0, look: this.kit.look(who), name: who.name }); c.data.mission = key; this.people.set(key, c); return c;
  }
  dropPerson(key: string) { const c = this.people.get(key); if (!c) return; this.people.delete(key); if (this.g.characters.all.has(c)) this.g.characters.remove(c); }
  /** Hand a person over to ambient life; they vanish once you look away. */
  dismiss(key: string) { const c = this.people.get(key); if (!c) return; this.people.delete(key); this.release(c); }
  /** Everybody whose key starts like this. */ cast(prefix: string): Character[] { return [...this.people].filter(([k]) => k.startsWith(prefix)).map(([, c]) => c); }
  dismissAll(prefix: string) { for (const k of [...this.people.keys()]) if (k.startsWith(prefix)) this.dismiss(k); }
  /** A vehicle the story no longer needs drives on as ordinary traffic. */ letGo(key: string) { const v = this.cars.get(key); if (!v) return; this.cars.delete(key); this.kit.litter.vehicle(v); }
  /** Somebody fetches a vehicle: it is gone once the player is a little way off and looks elsewhere. */ fetched(key: string) { const off = this.every(() => { const v = this.cars.get(key); if (!v) return off(); const { player } = this.g; if (player.vehicle !== v && dist(v.pos, player.pos) > 18 && Math.cos(headingTo(player.pos, v.pos) - player.camera.yaw) < 0.2) { off(); this.dropCar(key); } }); }
  async unseat(c: Character): Promise<void> { if (c.vehicle) await this.ext(this.g.characters.alight(c, { instant: true })); }
  async seat(c: Character, v: Vehicle, seat: number, instant = true): Promise<void> { const ok = await this.ext(this.g.characters.board(c, v, seat, { instant, force: true })); if (!ok && !instant) await this.ext(this.g.characters.board(c, v, seat, { instant: true, force: true })); }
  /** Terrain or steps at a spot, never a roof above it. */
  ground(x: number, z: number) { const h = this.g.map.top(x, z); return this.g.physics.groundY(x, z, h + 0.6, 1) ?? h; }
  v3(p: XZ, up = 0) { return new THREE.Vector3(p.x, this.ground(p.x, p.z) + up, p.z); }

  /** Put a small object somewhere. It goes when the script ends. */
  prop(kind: ThingKind, at: XZ, o: { up?: number; heading?: number; lie?: boolean; tint?: number; text?: string } = {}): Prop {
    this.check(); const object = makeThing(kind, o), pos = new THREE.Vector3(), g = this.g; let holder: Character | null = null, up: (() => void) | null = null;
    const put: Prop['put'] = (p, q = {}) => { holder = null; pos.set(p.x, this.ground(p.x, p.z) + (q.up ?? 0), p.z); g.scene.add(object); object.position.copy(pos); object.rotation.set(0, -(q.heading ?? 0), q.lie ? 1.45 : 0); object.scale.setScalar(1); };
    put(at, o); const remove = this.own(() => dropThing(object)), known = SUBJECT[kind], cam = this.g.gadgets.photo; if (known && cam) this.own(cam.add({ id: 'thing:' + kind, kind: 'thing', name: known[0], h: known[1], w: known[1], rare: 0.5, at: out => (object.parent ? out.copy(object.position).setY(object.position.y + known[1]) : null) }));
    return { kind, object, pos, put, remove, hold: c => { up?.(); up = null; if (c) { holder = c; const hand = c.bone('handR'); hand.add(object); object.position.set(0, -0.12, 0); object.rotation.set(0, 0, 0); c.play('carry', { hold: true }); const low = TALL[kind]; if (low !== undefined) up = this.every(() => { /* a long pole stands upright, whatever the hand does */ hand.getWorldQuaternion(TURN).invert(); object.quaternion.copy(TURN).multiply(YAW.setFromAxisAngle(UP, -c.heading)); object.position.copy(UP).multiplyScalar(-low).applyQuaternion(TURN); }); } else if (holder) { const h = holder; h.stopAction(); put({ x: h.pos.x + Math.cos(h.heading) * 0.6, z: h.pos.z + Math.sin(h.heading) * 0.6 }); } } };
  }

  /** `sit` and `study` are chair poses, so whoever does them gets a stool. */ seated(c: Character, act: 'sit' | 'study' = 'sit', at: XZ = c.pos, heading = c.heading): Prop { c.play(act, { hold: true }); return this.prop('stool', { x: at.x - Math.cos(heading) * 0.32, z: at.z - Math.sin(heading) * 0.32 }); }
  /** One of the world's own props (docs/notes/props-visual.md), with its collider. It goes when the script ends. */ place(kind: string, at: XZ, heading = 0): () => void { this.check(); const p = this.g.props.place(kind, at.x, at.z, heading); return this.own(() => p.remove()); }
  drive(v: Vehicle, dest: Dest, o?: DriveOpts): Driver { this.check(); for (const m of this.movers) if (m instanceof Driver && m.v === v) { m.stop(false); this.movers.delete(m); } /* a driver who stopped left the brake on, and on a car that stands still that is reverse gear */ Object.assign(v.controls, { throttle: 0, brake: 0, steer: 0, handbrake: false }); const d = new Driver(this.g, v, dest, o); this.movers.add(d); return d; }
  walk(c: Character, dest: Dest, o?: { run?: boolean; r?: number; straight?: boolean; onArrive?(): void }): Walker { this.check(); for (const m of this.movers) if (m instanceof Walker && m.c === c) { m.stop(); this.movers.delete(m); } const w = new Walker(this.g, c, dest, o); this.movers.add(w); return w; }

  on<K extends keyof Events>(k: K, cb: (e: Events[K]) => void): () => void { return this.own((this.g.events as EventBus).on(k, e => { if (this.live) cb(e); })); }

  // ── screen ──
  objective(text: string | null) { this.goal = text; this.show(text); }
  /** Temporary override ("Get back in the cart"); null restores the objective. */
  nudge(text: string | null) { this.show(text ?? this.goal); }
  private show(t: string | null) { if (t !== this.shown) { this.shown = t; this.g.ui.objective(t); } }
  blip(target: Target, o: Partial<Blip> = {}): () => void {
    this.check(); const p = posOf(target), b = this.g.ui.blip({ id: `gp:${this.background}${this.n++}`, icon: 'objective', color: '#e0a83a', edge: true, ...o, pos: { x: p.x, z: p.z } }); let x = p.x, z = p.z;
    const moving = typeof target === 'function' || 'pos' in target, stop = moving ? this.every(() => { const q = posOf(target); if (Math.abs(q.x - x) + Math.abs(q.z - z) > 0.4) { x = q.x; z = q.z; b.update({ pos: { x, z } }); } }) : null;
    return this.own(() => { stop?.(); b.remove(); });
  }
  prompt(pos: THREE.Vector3, r: number, label: string | (() => string | null), use: () => void, when: 'foot' | 'vehicle' | 'any' = 'foot'): () => void { this.check(); const ask: Ask = { pos, r, label }, off = this.g.interact.add({ pos, r, label, use: () => { if (this.live) use(); }, when, priority: 5 }); this.kit.asks.add(ask); return this.own(() => { this.kit.asks.delete(ask); off(); }); }
  /** A counter or bar that disappears with the script. */
  meter(id: string, label: string): { set(value: string, bar?: number, warn?: boolean): void; done(): void } {
    this.check(); const key = 'gp:' + id; let last = ''; const done = this.own(() => this.g.ui.stat(key, null));
    return { set: (value, bar, warn) => { const sig = value + '|' + (bar === undefined ? '' : Math.round(bar * 50)) + (warn ? '!' : ''); if (sig !== last) { last = sig; this.g.ui.stat(key, { label, value, bar, warn }); } }, done };
  }
  help(text: string, ms = 6000) { this.g.ui.help(text, ms); }
  /** Kerb nearest the player, for vehicles that have to turn up now. */
  get kerb(): Spot { const p = this.g.player.pos; return this.places.nearRoad(p.x, p.z); }
  sound(id: string, pos?: THREE.Vector3) { this.g.audio.play(id, { pos }); }

  // ── talk ──
  private lineId = 0; private readId = 0; /** Is a line still on screen? */ private get unread() { return this.readId < this.lineId; }
  get you() { return this.g.settings.name?.trim() || 'You'; }
  private skipped() { const i = this.g.input; return this.skipping || (i.pressed('ui_ok') && (this.inScene || i.device !== 'pad')); }
  async say(who: string, text: string, quiet = false): Promise<void> {
    if (this.skipping) return this.check(); if (quiet && this.kit.voice.heard(who, text)) return; this.kit.voice.note(who, text); const ms = readMs(text); let t = 0, ui = false; if (!quiet) this.hint = { kind: 'say', who, text };
    const c = [...this.people.values()].find(p => p.name === who); if (c && !c.down && !c.vehicle) c.play('talk'); else if (who === 'you' && this.inScene && !this.g.player.vehicle) this.g.player.char.play('talk');
    // The UI may finish a line early (its own skip). An instant answer means it does not report timing, so time it here.
    const n = ++this.lineId; void this.g.ui.subtitle(who === 'you' ? this.you : who, text, ms).then(() => { this.readId = Math.max(this.readId, n); if (t > 0.25) ui = true; }, () => {});
    await this.until(dt => { t += dt; return ui || t * 1000 > ms || (t > 0.12 && this.skipped()); });
  }
  /** Lines in order. A later talk() or banter() cuts an unfinished one off. */
  async talk(lines: readonly Line[], quiet = false): Promise<void> { const id = ++this.talkId; for (const [w, s] of quiet ? this.kit.voice.fresh(lines) : this.kit.voice.rest(lines)) { if (id !== this.talkId) return; await this.say(w, s, quiet); } }
  /** Talk in the background while the player gets on with it. */
  banter(lines: readonly Line[]) { void this.talk(lines, true).catch(() => {}); }

  /** Small talk for a long drive: one exchange every so often, never on top of another, never in a scene. Ends with the stage. */
  chatter(parts: readonly (readonly Line[])[], every = 38) { let t = 0, i = 0; this.every(dt => { while (i < parts.length && !this.kit.voice.fresh(parts[i]).length) i++; if (i >= parts.length || this.inScene) return; t += dt; if (t < every || this.unread) return; t = 0; this.banter(parts[i++]); }); }

  /** Cutscene: letterbox, no HUD, no control, no crimes. Back/Backspace skips to the end. */
  async cutscene(play: () => Promise<void>): Promise<void> {
    this.check(); const { ui, player, conduct } = this.g; this.talkId++; this.inScene = true; this.skipping = false; ui.letterbox(true); ui.hud(false); player.lock('gameplay:scene'); conduct.immune(6); if (!player.vehicle) player.char?.move(0, 0);
    const stop = this.every(() => { if (this.g.input.pressed('ui_back')) this.skipping = true; });
    try { await play(); } finally { stop(); if (this.inScene) this.endScene(); }
  }
  /** when the last scene ended */ protected sceneAt = -99;
  private endScene() { const { ui, player } = this.g; this.inScene = false; this.sceneAt = this.g.time.now; this.skipping = false; ui.letterbox(false); ui.hud(true); player.unlock('gameplay:scene'); player.camera.shot(null); }
  /** Hold for a beat inside a cutscene (skippable). */
  async beat(seconds: number) { let t = seconds; await this.until(dt => (t -= dt) <= 0 || this.skipping); }
  /** Camera at `from`, looking at `look`, heights above ground. */
  shot(from: XZ, look: XZ, o: { up?: number; lookUp?: number; fov?: number; blend?: number } = {}) { if (this.inScene) this.g.player.camera.shot({ pos: this.v3(from, o.up ?? 1.7), look: this.v3(look, o.lookUp ?? 1.4), fov: o.fov ?? 45, blend: o.blend ?? 0 }); }
  private takes: { side: 1 | -1; to: Take; from: Take; score: number } | null = null;
  /**
   * Get a conversation ready to film: both people within arm's reach, passers-by and parked cars out of the way, and a spot where the camera sees both faces.
   * They move a few steps if that makes the picture clearly better, or where the scene asks for a `mark` (see marks.ts). A scene starts with a cut, so nobody sees them move.
   */
  private compose(other: Character, mark?: PlaceId) {
    const { player, ai } = this.g, me = player.char, { sight } = this.kit, ride = me.vehicle, pair = () => ({ a: me.pos, b: other.pos, in: [ride, other.vehicle] }), at = () => ({ x: (me.pos.x + other.pos.x) / 2, z: (me.pos.z + other.pos.z) / 2 });
    const apart = dist(me.pos, other.pos); if ((apart > 3.4 || (apart < 1.1 && !ride)) && !other.vehicle) { const spots = ride ? [Math.PI / 2, -Math.PI / 2, 0].map(a => { const h = ride.heading + a, d = (a ? ride.spec.size[2] : ride.spec.size[0]) / 2 + 0.95, c = a ? me.pos : ride.pos; return { x: c.x + Math.cos(h) * d, z: c.z + Math.sin(h) * d }; }) : [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, 3.1].map(a => { const h = headingTo(me.pos, other.pos) + a; return { x: me.pos.x + Math.cos(h) * 1.7, z: me.pos.z + Math.sin(h) * 1.7 }; }); let top: { q: XZ; s: number } | null = null; for (const q of spots) { if (!this.places.open(q.x, q.z, 0.5)) continue; const p = this.v3(q); if (Math.abs(p.y - me.pos.y) > 1.2) continue; other.teleport(p, headingTo(p, me.pos)); const s = sight.pair(pair()).score; if (!top || s > top.s) top = { q, s }; } const q = top?.q ?? spots[0]; other.teleport(this.v3(q), headingTo(q, me.pos)); }
    const here = at(); ai.clearArea(this.v3(here), 7); /** nobody talks in the middle of the road: a car comes, and one of the two jumps out of the picture */ const road = (p: XZ) => !!this.g.map.onEdge(p.x, p.z, MASK.drive, 1.2); let best = sight.pair(pair()); if (!ride && !other.vehicle) {
      const street = road(here); if (street) best.score -= 3;
      const near = (mark ? [MARKS[mark]] : Object.values(MARKS)).filter(q => q && dist({ x: q[0], z: q[1] }, here) < (mark ? 40 : 18)).sort((p, q) => dist({ x: p![0], z: p![1] }, here) - dist({ x: q![0], z: q![1] }, here)).slice(0, 1).map(q => q!), y = me.pos.y, put = (x: number, z: number, h: number) => { const f = (d: number) => this.v3({ x: x + Math.cos(h) * d, z: z + Math.sin(h) * d }); me.teleport(f(-0.85), h); other.teleport(f(0.85), h + Math.PI); };
      const steps = mark || best.score >= GOOD ? [] : (street ? [5, 8, 12] : [3, 6]).flatMap(r => (street ? [0, 0.8, 1.6, 2.4, 3.1, 3.9, 4.7, 5.5] : [0, 2.1, 4.2]).map(a => [here.x + Math.cos(a) * r, here.z + Math.sin(a) * r, a] as [number, number, number])).filter(q => this.places.open(q[0], q[1], 1.4) && !road({ x: q[0], z: q[1] })); let keep = [me.pos.clone(), other.pos.clone()];
      for (const [k, t] of [...near, ...steps].entries()) { put(...t); if (Math.abs(me.pos.y - other.pos.y) > 0.4 || Math.abs(me.pos.y - y) > 3) continue; const p = sight.pair(pair()), wanted = mark && k === 0; if (wanted || p.score > best.score + 0.4) { best = p; keep = [me.pos.clone(), other.pos.clone()]; if (wanted || p.score > GOOD + 0.6) break; } }
      me.teleport(keep[0], headingTo(keep[0], keep[1])); other.teleport(keep[1], headingTo(keep[1], keep[0])); if (dist(at(), here) > 1) ai.clearArea(this.v3(at()), 7);
    }
    this.takes = best;
  }
  /** Nobody talks while rolling away: whatever they came in stands still, and people get off anything with two wheels. */
  private async standStill(c: Character) { const v = c.vehicle; if (!v) return; if (v.driver === c) v.teleport(v.pos.clone(), v.heading); if (BIKES.has(v.spec.cls) || v.spec.cls === 'motorcycle') await this.ext(this.g.characters.alight(c, { instant: true })); }
  /** Anybody else who speaks stands with them, turned to them, where neither camera has them behind somebody's back. */
  private gather(other: Character, lines: readonly Line[]) {
    const me = this.g.player.char, t = this.takes; if (!t) return; const names = new Set(lines.map(l => l[0])), /** who says nothing may stay, unless they are in the picture */ blocks = (c: Character) => [t.to, t.from].some(k => { const d = dist(k.pos, c.pos), w = dist(k.pos, k.look) + 1; return d < 0.9 || (d < w && Math.abs(angDiff(headingTo(k.pos, c.pos), headingTo(k.pos, k.look))) < 0.75); }), said = (c: Character) => (names.has(c.name) ? 0 : 1), more = [...this.people.values()].filter(c => c !== other && !c.vehicle && dist(c.pos, me.pos) < 14 && (names.has(c.name) || blocks(c))).sort((a, b) => said(a) - said(b)).slice(0, 5), far = headingTo(me.pos, other.pos) - t.side * (Math.PI / 2), m = { x: (me.pos.x + other.pos.x) / 2, z: (me.pos.z + other.pos.z) / 2 }, there: XZ[] = [me.pos, other.pos], stay = [...this.people.values()].filter(c => c !== other && !more.includes(c) && dist(c.pos, me.pos) < 8).map(c => c.pos);
    for (const c of more) {
      let best: XZ | null = null, top = -1e9; for (const r of [1.2, 1.5, 1.9, 2.4, 3]) for (let a = -1.5; a <= 1.5; a += 0.15) {
        const q = { x: m.x + Math.cos(far + a) * r, z: m.z + Math.sin(far + a) * r }; if (!this.places.open(q.x, q.z, 0.4) || there.some(o => dist(o, q) < 0.8) || stay.some(o => dist(o, q) < 0.8)) continue;
        /* free space between two people as each camera sees them, in radians, and how far off the middle of the picture */ let gap = 9, edge = 0; for (const k of [t.to, t.from]) { const h = headingTo(k.pos, q), w = 0.3 / dist(k.pos, q); for (const o of there) gap = Math.min(gap, Math.abs(angDiff(h, headingTo(k.pos, o))) - w - 0.3 / dist(k.pos, o)); edge = Math.max(edge, Math.abs(angDiff(h, headingTo(k.pos, k.look)))); }
        const score = Math.min(gap, 0.06) * 10 - Math.max(0, edge - 0.42) * 6 - Math.abs(a) * 0.05 - r * 0.05; if (score > top) { top = score; best = q; }
      }
      if (!best) continue; const p = this.v3(best); if (Math.abs(p.y - me.pos.y) > 0.7) continue; c.teleport(p, headingTo(p, m)); c.face(headingTo(p, m)); there.push(best);
    }
  }
  /** While the mission's title is up, or an earlier line is still being read, show the place instead of two half covered faces. */
  private async establish(other: Character) {
    const { player } = this.g, busy = () => this.kit.titleT > 0 || this.unread; if (!busy()) return; const w = this.kit.sight.wide({ a: player.char.pos, b: other.pos, in: [player.vehicle, other.vehicle] }, this.takes!.side); if (!w) return; const h = headingTo(player.char.pos, other.pos); if (!other.vehicle) other.face(h + Math.PI); if (!player.vehicle) player.char.face(h);
    player.camera.shot({ pos: w.from.pos, look: w.from.look, fov: w.from.fov, blend: 0 }); await this.beat(0.05); player.camera.shot({ pos: w.to.pos, look: w.to.look, fov: w.to.fov, blend: 5 }); let t = 0; await this.until(dt => (t += dt) > 5 || !busy() || this.skipping || (t > 0.4 && this.skipped())); player.camera.shot(null); // so that the next shot is a cut and not the rest of this move
  }
  /** Two-shot of the player and someone else, from behind the player (1) or from behind them (-1). Always from the same side, so nobody swaps places on screen. */
  frame(other: Character, lean: 1 | -1 = 1) {
    const h = headingTo(this.g.player.char.pos, other.pos); if (!this.takes) this.compose(other); const t = lean === 1 ? this.takes!.to : this.takes!.from; if (this.inScene) this.g.player.camera.shot({ pos: t.pos, look: t.look, fov: t.fov, blend: 0 });
    if (!other.vehicle) other.face(h + Math.PI); if (!this.g.player.vehicle) this.g.player.char.face(h);
  }
  /** Conversation cutscene with one person. `mark` says where to stand, for scenes that should look their best. */
  async meet(other: Character, all: readonly Line[], mark?: PlaceId) {
    const lines = this.kit.voice.rest(all); if (!lines.length) return; /* a retry within three minutes: everybody still knows */
    await this.cutscene(async () => { this.takes = null; await this.standStill(this.g.player.char); await this.standStill(other); this.compose(other, mark); this.gather(other, lines); await this.establish(other); let lean: 1 | -1 = 1; this.frame(other, lean); for (const [i, l] of lines.entries()) { if (i && i % 3 === 0) this.frame(other, (lean = -lean as 1 | -1)); await this.say(l[0], l[1]); } }); this.takes = null; this.g.player.char?.face(null); other.face(null);
  }
  async choose(prompt: string, options: string[], key?: string): Promise<number> { const was = this.hint, mine: typeof was = { kind: 'choose', prompt, options }; this.hint = mine; let i = await this.ext(this.g.ui.choice(prompt, options)); if (!(i >= 0 && i < options.length)) i = 0; if (key) { this.kit.state.d.choices[key] = i; this.kit.state.touch(); } if (this.hint === mine) this.hint = was; return i; }
}
