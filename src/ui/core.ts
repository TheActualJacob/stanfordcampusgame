import type { Game, MenuItem, UiApi } from '../core/types';
import { CardQueue, Counters, HelpSlots, NoticeFeed, Rolling, SubtitleQueue } from './logic/feeds';
import { BlipRegistry } from './logic/blips';
import { Control, LayerStack, type Layer } from './logic/layers';
import { Messages } from './logic/messages';
import { RouteTracker, type TravelMode } from './logic/route';
import { applySetting, readUi, type UiSettings } from './logic/settings';
import { streetName, zoneName } from './logic/places';
import { clean } from './logic/format';
import { Signal } from './logic/signal';

export type Screen = 'settings' | 'multiplayer' | 'credits' | 'controls' | 'map' | 'pause' | 'phone' | 'photo' | 'chat';
export interface MenuSpec { title: string; subtitle?: string; items: MenuItem[] | (() => MenuItem[]); onClose?(): void }
export interface PhoneApp { id: string; name: string; icon: string; render(root: HTMLElement): void | (() => void) }
/** What the browser adds on top of the logic. Absent in Node, where the API still works and never blocks a script. */
export interface View {
  menu(o: MenuSpec): { close(): void; refresh(): void };
  choice(prompt: string, options: string[], done: (i: number) => void): void;
  fade(to: 0 | 1, ms: number): Promise<void>;
  open(screen: Screen, onClose?: () => void, arg?: string): void;
}
export interface ChatLine { id: number; name: string; text: string; age: number; own: boolean; system?: boolean }

/** All UI state and rules. No DOM in here: the views read it. */
export class UiCore {
  stack = new LayerStack(); control: Control;
  help = new HelpSlots(); subs = new SubtitleQueue(); cards = new CardQueue(); notices = new NoticeFeed(); counters = new Counters(); blips = new BlipRegistry(); messages: Messages; cash: Rolling;
  objective: string | null = null; waypoint: { x: number; z: number } | null = null; hudOn = true; letterbox = false;
  wayRoute: RouteTracker; jobRoute: RouteTracker; prefs: UiSettings; apps = new Map<string, PhoneApp>(); view: View | null = null;
  street = ''; zone = ''; /** Last known position while the police search. */ search: { x: number; z: number; r: number } | null = null;
  chat: ChatLine[] = []; chatVersion = 0; private chatIds = 1; cashDelta = 0; cashAge = 99; /** Bumped on every hit the player takes. */ hits: { angleFrom: { x: number; z: number }; id: number }[] = []; private hitIds = 1;
  /** Layout scale and reduced motion, set by the shell. */ unit = 1; calm = false;
  /** Slow-changing things the menus show. */ changed = new Signal(); lastVehicle: { name: string; x: number; z: number } | null = null; station: { name: string; age: number } | null = null;
  private t = 0; private slow = 0; private placeT = 0; private lastWanted = 'none'; private zoneFrom: string | null = null; private later: { at: number; run(): void }[] = []; private choices: (() => void)[] = [];

  constructor(readonly g: Game) {
    this.control = new Control(g, this.stack); this.messages = new Messages(g.save); this.cash = new Rolling(g.economy.cash);
    this.wayRoute = new RouteTracker(g.map); this.jobRoute = new RouteTracker(g.map); this.prefs = readUi(g.settings);
  }

  api(): UiApi {
    const c = this;
    return {
      notify(text, o = {}) { c.notices.push(text, o); if (o.title) c.messages.add(clean(o.title, 40), clean(text, 400), c.g.env.tod, o.icon); c.sound('ui_notify'); },
      subtitle: (speaker, text, ms) => c.subs.push(speaker, text, ms),
      big: (title, sub, style) => c.cards.push(title, sub, style),
      help: (text, ms) => c.help.set(text, ms),
      objective(text) { c.objective = text || null; },
      stat: (id, v) => c.counters.set(id, v),
      blip: b => c.blips.add(b),
      get waypoint() { return c.waypoint; }, set waypoint(p) { c.setWaypoint(p); },
      setWaypoint: p => c.setWaypoint(p),
      menu: o => (c.view ? c.view.menu(o) : c.headlessMenu(o)),
      choice: (prompt, options) => c.choice(prompt, options),
      fade: (to, ms = 500) => (c.view ? c.view.fade(to, ms) : Promise.resolve()),
      hud(v) { c.hudOn = v; }, letterbox(on) { c.letterbox = on; },
      get captured() { return c.stack.captured; }, set captured(_v) { /* derived from what is open */ },
      open(screen, onClose) { if (c.view) c.view.open(screen, onClose); else onClose?.(); },
      phoneApp(a) { c.apps.set(a.id, a); c.changed.emit(); },
    };
  }

  setWaypoint(p: { x: number; z: number } | null) { this.waypoint = p && Number.isFinite(p.x) && Number.isFinite(p.z) ? { x: p.x, z: p.z } : null; this.wayRoute.set(null); this.wayRoute.set(this.waypoint); this.slow = 0; this.changed.emit(); }
  sound(id: string) { try { this.g.audio.play(id, { bus: 'ui' }); } catch { /* sound is optional */ } }
  /** Only one question at a time; later ones wait their turn. */
  private choice(prompt: string, options: string[]): Promise<number> {
    if (!options.length || !this.view) return Promise.resolve(0);
    return new Promise(res => { const run = () => this.view!.choice(prompt, options, i => { this.choices.shift(); res(i); this.choices[0]?.(); }); this.choices.push(run); if (this.choices.length === 1) run(); });
  }
  private headlessMenu(o: MenuSpec) { const l: Layer = { id: 'menu', onClose: o.onClose }; this.stack.push(l); return { close: () => this.stack.close(l), refresh() {} }; }
  after(ms: number, run: () => void) { this.later.push({ at: this.t + ms / 1000, run }); }

  readPrefs() { this.prefs = readUi(this.g.settings); }
  start() {
    const g = this.g, ev = g.events; applySetting(g); this.cash.snap(g.economy.cash);
    const playing = () => g.state === 'playing' || g.state === 'paused';
    ev.on('settings', () => this.readPrefs());
    ev.on('cash', e => { this.cash.set(e.cash); if (!playing() || !e.delta) return; this.cashDelta = this.cashAge < 2.5 && Math.sign(this.cashDelta) === Math.sign(e.delta) ? this.cashDelta + e.delta : e.delta; this.cashAge = 0; });
    // The gameplay system normally draws these cards itself; this covers the case where nobody does.
    ev.on('busted', () => this.after(300, () => { if (!this.cards.recent('busted', 2)) this.cards.push('Detained', 'Campus safety would like a word', 'busted'); }));
    ev.on('wasted', e => this.after(300, () => { if (!this.cards.recent('wasted', 2)) this.cards.push('Out cold', e.cause || 'Off to the health centre', 'wasted'); }));
    ev.on('missionEnd', e => this.after(500, () => { const s = e.passed ? 'pass' : 'fail'; if (!this.cards.recent(s, 3)) this.cards.push(e.passed ? 'Job done' : 'Job failed', e.name, s); }));
    ev.on('hurt', e => { if (e.char !== g.player.char) return; const by = e.by as { pos?: { x: number; z: number } } | null | undefined; if (by?.pos) { this.hits.push({ angleFrom: { x: by.pos.x, z: by.pos.z }, id: this.hitIds++ }); if (this.hits.length > 6) this.hits.shift(); } });
    ev.on('zone', e => { this.zoneFrom = clean(e.name, 60); });
    ev.on('interior', e => { this.changed.emit(); if (!e.id) this.placeT = 0; });
    ev.on('radio', e => { if (e.station || this.station) this.station = { name: e.station ? e.name : 'Radio off', age: 0 }; });
    ev.on('vehicleExit', e => { if (e.char === g.player.char) { this.lastVehicle = { name: e.vehicle.spec.name, x: e.vehicle.pos.x, z: e.vehicle.pos.z }; this.changed.emit(); } });
    ev.on('chat', e => this.addChat(e.name, e.text, e.from === g.net.selfId));
    ev.on('playerJoin', e => { this.addChat('', `${clean(e.name, 24) || 'Someone'} joined`, false, true); this.changed.emit(); });
    ev.on('playerLeave', e => { this.addChat('', `${clean(e.name, 24) || 'Someone'} left`, false, true); this.changed.emit(); });
    if (!this.messages.items.length) this.messages.add('Campus welcome desk', 'Welcome. Your phone has your jobs, your contacts and a map. Anything with a door, a seat or a grudge can be interacted with.', g.env.tod, 'info');
  }
  addChat(name: string, text: string, own: boolean, system = false) { const t = clean(text, 200); if (!t) return; this.chat.push({ id: this.chatIds++, name: clean(name, 24) || (system ? '' : 'Player'), text: t, age: 0, own, system }); if (this.chat.length > 60) this.chat.shift(); this.chatVersion++; }

  travelMode(): TravelMode { const v = this.g.player.vehicle; if (!v) return 'foot'; return /^(bicycle|ebike|scooter|skateboard)$/.test(v.spec.cls) ? 'bike' : 'drive'; }
  /** True while game time runs; feeds hold still behind the pause menu. */
  get running() { const g = this.g; return g.state === 'playing' || (g.state === 'paused' && g.net.active); }

  /** dt in real seconds. */
  update(dt: number) {
    const g = this.g; this.t += dt; this.control.sync();
    if (this.later.length) { const due = this.later.filter(l => l.at <= this.t); if (due.length) { this.later = this.later.filter(l => l.at > this.t); for (const l of due) l.run(); } }
    if (g.state === 'boot' || g.state === 'menu') return;
    this.help.update(this.running ? dt : 0);
    if (this.running) { this.subs.update(dt); this.cards.update(dt); this.notices.update(dt); if (this.station) this.station.age += dt; for (const c of this.chat) c.age += dt; this.cashAge += dt; }
    if (this.cash.target !== g.economy.cash) this.cash.set(g.economy.cash);
    this.cash.update(dt);
    if ((this.slow -= dt) <= 0) { this.slow = .22; this.routes(); this.wanted(); }
    if ((this.placeT -= dt) <= 0) { this.placeT = .5; this.places(); }
  }
  private routes() {
    const g = this.g, p = g.player.pos, mode = this.travelMode(), w = this.waypoint;
    if (w && Math.hypot(w.x - p.x, w.z - p.z) < (g.player.vehicle ? 24 : 12)) { this.setWaypoint(null); this.notices.push('You have arrived', { icon: 'pin' }); this.sound('ui_waypoint'); }
    if (this.waypoint) this.wayRoute.update(p, mode, this.t);
    const b = this.blips.routed(); this.jobRoute.set(b ? b.pos : null); if (b) this.jobRoute.update(p, mode, this.t);
  }
  private wanted() {
    const w = this.g.wanted, p = this.g.player.pos;
    if (w.state === 'search' && this.lastWanted !== 'search') this.search = { x: p.x, z: p.z, r: 90 + 45 * w.stars };
    else if (w.state !== 'search') this.search = null;
    this.lastWanted = w.state;
  }
  private places() {
    const g = this.g, p = g.player.pos, inside = g.interiors.current;
    if (inside) { this.street = ''; return; }
    this.street = streetName(g.map, p.x, p.z, !!g.player.vehicle);
    const z = this.zoneFrom ?? zoneName(g.map, p.x, p.z); if (z) this.zone = z; else if (!this.street) this.zone = ''; if (this.zone === this.street) this.zone = '';
  }
}
