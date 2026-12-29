import type { Game, MenuItem, UiApi } from '../core/types';
import { CardQueue, Counters, HelpSlots, NoticeFeed, Rolling, SubtitleQueue } from './logic/feeds';
import { BlipRegistry } from './logic/blips';
import { Control, LayerStack, type Layer } from './logic/layers';
import { Messages } from './logic/messages';
import { RouteTracker, type TravelMode } from './logic/route';
import { applySetting, readUi, type UiSettings } from './logic/settings';
import { streetName } from './logic/places';
import { areaName, SteadyName } from './logic/areas';
import { Album, type PhotoIn } from './logic/album';
import { isFromSomebody, NOT_PEOPLE, say } from './logic/words';
import { LiveFeeds } from './api';
import { inParty } from './logic/play';
import { Hints, type HintWorld } from './logic/hints';
import { clean } from './logic/format';
import { Signal } from './logic/signal';

export type Screen = 'settings' | 'multiplayer' | 'credits' | 'controls' | 'map' | 'pause' | 'phone' | 'photo' | 'chat';
export interface MenuSpec { title: string; subtitle?: string; items: MenuItem[] | (() => MenuItem[]); onClose?(): void }
export interface PhoneApp { id: string; name: string; icon: string; render(root: HTMLElement): void | (() => void) }
/** What the browser adds on top of the logic. Absent in Node, where the API still works and never blocks a script. */
export interface View {
  menu(o: MenuSpec, words?: boolean): { close(): void; refresh(): void };
  choice(prompt: string, options: string[], done: (i: number) => void): void;
  fade(to: 0 | 1, ms: number): Promise<void>;
  open(screen: Screen, onClose?: () => void, arg?: string): void;
}
export interface ChatLine { id: number; name: string; text: string; age: number; own: boolean; system?: boolean }

/** Meters that show cargo, whoever draws them. */
export const isCargo = (id: string) => /(^|:)cargo$/.test(id);

/** All UI state and rules. No DOM in here: the views read it. */
export class UiCore {
  stack = new LayerStack(); control: Control;
  help = new HelpSlots(); subs = new SubtitleQueue(); cards = new CardQueue(); notices = new NoticeFeed(); counters = new Counters(); blips = new BlipRegistry(); messages: Messages; cash: Rolling;
  objective: string | null = null; waypoint: { x: number; z: number } | null = null; hudOn = true; letterbox = false;
  wayRoute: RouteTracker; jobRoute: RouteTracker; prefs: UiSettings; apps = new Map<string, PhoneApp>(); feeds = new LiveFeeds(); album: Album; hints: Hints; view: View | null = null;
  street = ''; zone = ''; /** Last known position while the police search. */ search: { x: number; z: number; r: number } | null = null;
  chat: ChatLine[] = []; chatVersion = 0; private chatIds = 1; cashDelta = 0; cashAge = 99; /** Bumped on every hit the player takes. */ hits: { angleFrom: { x: number; z: number }; id: number }[] = []; private hitIds = 1;
  /** Layout scale and reduced motion, set by the shell. */ unit = 1; still = false;
  /** Slow-changing things the menus show. */ changed = new Signal(); lastVehicle: { name: string; x: number; z: number } | null = null; station: { name: string; age: number } | null = null;
  private t = 0; private slow = 0; private placeT = 0; private lastWanted = 'none'; private zoneFrom: string | null = null; private later: { at: number; run(): void }[] = []; private choices: (() => void)[] = []; private area = new SteadyName(); private cargoOn = false; private party = false;
  /** Goodwill (null while nobody provides it) and its last change. */ goodwill: number | null = null; goodDelta = 0; goodAge = 99;
  /** How the last driving run ended. */ run: { score: number; how: 'banked' | 'crash' | 'scare'; age: number; best: boolean } | null = null;
  /** The shell takes a small picture for the album when a photo is filed. */ onPhoto: ((id: number, dropped: number[]) => void) | null = null;

  constructor(readonly g: Game) {
    this.control = new Control(g, this.stack); this.messages = new Messages(g.save); this.album = new Album(g.save); this.hints = new Hints(g.save); this.cash = new Rolling(g.economy.cash);
    this.wayRoute = new RouteTracker(g.map); this.jobRoute = new RouteTracker(g.map); this.prefs = readUi(g.settings);
  }

  api(): UiApi {
    const c = this;
    return {
      notify(text, o = {}) {
        // The end of a driving run is already on the speedometer, and the money beside the cash: a note would be the third time.
        if (o.icon === 'flow' && c.run && c.run.age < 1) { c.run.best = /best/i.test(text); return; } c.notices.push(text, o); if (o.title && isFromSomebody(o.title, o.icon, c.people())) c.messages.add(clean(o.title, 40), clean(text, 400), c.g.env.tod, o.icon); c.sound('ui_notify'); },
      subtitle: (speaker, text, ms) => c.subs.push(speaker, text, ms),
      big: (title, sub, style) => c.cards.push(say(title), sub, style),
      help: (text, ms) => c.help.set(text, ms),
      objective(text) { c.objective = text || null; },
      stat: (id, v) => c.counters.set(id, v),
      blip: b => c.blips.add(b),
      get waypoint() { return c.waypoint; }, set waypoint(p) { c.setWaypoint(p); },
      setWaypoint: p => c.setWaypoint(p, true),
      menu: o => (c.view ? c.view.menu(o) : c.headlessMenu(o)),
      choice: (prompt, options) => c.choice(prompt, options),
      fade: (to, ms = 500) => (c.view ? c.view.fade(to, ms) : Promise.resolve()),
      hud(v) { c.hudOn = v; }, letterbox(on) { c.letterbox = on; },
      get captured() { return c.stack.captured; }, set captured(_v) { /* derived from what is open */ },
      open(screen, onClose) { if (c.view) c.view.open(screen, onClose); else onClose?.(); },
      feed(id, read) { const off = c.feeds.add(id, read); c.changed.emit(); return () => { off(); c.changed.emit(); }; },
      phoneApp(a) { c.apps.set(a.id, a); c.changed.emit(); },
    };
  }

  /** `led`: the game leads the way to the next story. Arriving there says enough by itself. */
  setWaypoint(p: { x: number; z: number } | null, led = false) { this.led = led; this.waypoint = p && Number.isFinite(p.x) && Number.isFinite(p.z) ? { x: p.x, z: p.z } : null; this.wayRoute.set(null); this.wayRoute.set(this.waypoint); this.slow = 0; this.changed.emit(); }
  sound(id: string) { try { this.g.audio.play(id, { bus: 'ui' }); } catch { /* sound is optional */ } }
  /** Only one question at a time; later ones wait their turn. */
  private choice(prompt: string, options: string[]): Promise<number> {
    if (!options.length || !this.view) return Promise.resolve(0);
    return new Promise(res => { const run = () => this.view!.choice(prompt, options, i => { this.choices.shift(); res(i); this.choices[0]?.(); }); this.choices.push(run); if (this.choices.length === 1) run(); });
  }
  private headlessMenu(o: MenuSpec) { const l: Layer = { id: 'menu', onClose: o.onClose }; this.stack.push(l); return { close: () => this.stack.close(l), refresh() {} }; }
  after(ms: number, run: () => void) { this.later.push({ at: this.t + ms / 1000, run }); }

  /** Everybody who hands out stories and favours. Events, races and trials have givers too, but those are not people. */
  people(): Set<string> { return new Set(this.g.missions.list().filter(m => m.kind === 'story' || m.kind === 'side').map(m => m.giver).filter(n => n && !NOT_PEOPLE.test(n))); }
  readPrefs() { this.prefs = readUi(this.g.settings); }
  start() {
    const g = this.g, ev = g.events; applySetting(g); this.cash.snap(g.economy.cash);
    const playing = () => g.state === 'playing' || g.state === 'paused';
    ev.on('settings', () => this.readPrefs());
    ev.on('state', e => { if (e.from === 'menu' || e.from === 'boot') this.playing = 0; });
    ev.on('cash', e => { this.cash.set(e.cash); if (!playing() || !e.delta) return; this.cashDelta = this.cashAge < 2.5 && Math.sign(this.cashDelta) === Math.sign(e.delta) ? this.cashDelta + e.delta : e.delta; this.cashAge = 0; });
    // The gameplay system normally draws these cards itself; this covers the case where nobody does.
    ev.on('busted', () => this.after(300, () => { if (!this.cards.recent('busted', 2)) this.cards.push('Written up', 'Campus safety would like a word', 'busted'); }));
    ev.on('wasted', () => this.after(300, () => { if (!this.cards.recent('wasted', 2)) this.cards.push('Wiped out', 'Sit down for a minute. It happens to everyone', 'wasted'); }));
    ev.on('missionEnd', e => this.after(500, () => { const s = e.passed ? 'pass' : 'fail'; if (!this.cards.recent(s, 3)) this.cards.push(e.passed ? 'Job done' : 'Not this time', e.name, s); }));
    ev.on('hurt', e => { if (e.char !== g.player.char) return; const by = e.by as { pos?: { x: number; z: number } } | null | undefined; if (by?.pos) { this.hits.push({ angleFrom: { x: by.pos.x, z: by.pos.z }, id: this.hitIds++ }); if (this.hits.length > 6) this.hits.shift(); } });
    ev.on('zone', e => { this.zoneFrom = clean(e.name, 60); });
    ev.on('interior', e => { this.changed.emit(); if (!e.id) this.placeT = 0; });
    ev.on('radio', e => { if (e.station || this.station) this.station = { name: e.station ? e.name : 'Radio off', age: 0 }; });
    ev.on('vehicleExit', e => { if (e.char === g.player.char) { this.lastVehicle = { name: e.vehicle.spec.name, x: e.vehicle.pos.x, z: e.vehicle.pos.z }; this.changed.emit(); } });
    ev.on('dodged', e => { if (e.vehicle === g.player.vehicle) this.jumpedAt = this.t; });
    ev.on('goodwill', e => { this.goodDelta = this.goodAge < 2.5 ? this.goodDelta + e.delta : e.delta; this.goodAge = 0; });
    ev.on('flow', e => { if (e.vehicle === g.player.vehicle) this.run = { score: e.score, how: e.ended, age: 0, best: false }; });
    ev.on('photo', e => { this.usedAt = this.t; this.photo(e); });
    ev.on('chat', e => this.addChat(e.name, e.text, e.from === g.net.selfId));
    ev.on('playerJoin', () => this.changed.emit()); // net says so in a note
    ev.on('playerLeave', () => this.changed.emit()); // net says so in a note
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
    if (this.running) { this.subs.update(dt); this.cards.update(dt); this.playing += dt; this.notices.hush = this.playing < 2.5 || !!this.cards.current || this.stack.pauses || this.stack.has('multiplayer'); /* behind a full page nobody would see them */ this.notices.update(dt); if (this.station) this.station.age += dt; for (const c of this.chat) c.age += dt; this.cashAge += dt; this.goodAge += dt; if (this.run) this.run.age += dt; }
    if (this.cash.target !== g.economy.cash) this.cash.set(g.economy.cash);
    this.cash.update(dt);
    if ((this.slow -= dt) <= 0) { this.slow = .22; this.routes(); this.wanted(); this.live(); }
    if ((this.tipT -= dt) <= 0) { this.tipT = .31; this.teach(.31); }
    if ((this.placeT -= dt) <= 0) { this.placeT = .5; this.places(); }
  }
  /** Outside a job only an explicit route counts: other systems may just be showing places. */
  private goal() { const p = this.g.player.pos; return this.g.missions.active ? this.blips.goal(p.x, p.z) : this.blips.routed(); }
  private routes() {
    const g = this.g, p = g.player.pos, mode = this.travelMode(), w = this.waypoint;
    if (w && Math.hypot(w.x - p.x, w.z - p.z) < (g.player.vehicle ? 24 : 12)) { if (!this.led) this.notices.push('You have arrived', { icon: 'pin' }); this.setWaypoint(null); this.sound('ui_waypoint'); }
    if (this.waypoint) this.wayRoute.update(p, mode, this.t);
    const b = this.goal(); this.jobRoute.set(b ? b.pos : null); if (b) this.jobRoute.update(p, mode, this.t);
  }
  private walked = 0; private from = { x: 0, z: 0 }; private jumpedAt = -99; private tipT = .1; /** seconds since the player came from the title */ private playing = 0; private usedAt = -99; private news = 4; private told: Set<string> | null = null;
  /** First-time tips, about five times a second. Facts come from the contracts only, so a system that is missing just stays quiet. */
  private teach(dt: number) {
    const g = this.g, c = g.player.char, p = g.player.pos, v = g.player.vehicle; if (!c || !this.running) { this.hints.current = null; return; }
    const step = Math.hypot(p.x - this.from.x, p.z - this.from.z); this.from = { x: p.x, z: p.z }; if (!v && !c.data.carried && step < 3) this.walked += step; if (/^(wave|highfive)$/.test(c.action ?? '')) this.usedAt = this.t;
    if ((this.news -= dt) <= 0) { this.news = 3; this.announce(); }
    if (!this.prefs.hints || this.party) { this.hints.current = null; return; } // a party game explains itself
    const b = this.goal(), job = g.missions.active; // during a job, only the vehicle the job wants
    const near = v || c.data.carried ? null : g.vehicles.nearest(p, 4.5, q => !q.wrecked && !q.locked && !q.driver && (!job || (!!b && Math.hypot(b.pos.x - q.pos.x, b.pos.z - q.pos.z) < 3))), who = v ? null : g.characters.nearest(p, 3.2, q => q !== c && !q.vehicle && !q.down && q.kind !== 'cop'), L = g.missions.list(), bike = (s: string) => /^(bicycle|ebike|scooter|skateboard|motorcycle)$/.test(s);
    const air = !!g.gadgets.glider?.flight, up = air || !!g.gadgets.balloon?.riding, w: HintWorld = { onFoot: !v && !up, gliding: air, asked: this.help.prompt?.key === 'F', tee: g.gadgets.golf?.hole?.state === 'ready' && g.gadgets.current === 'disc', vehicle: v ? { bike: /^(bicycle|ebike)$/.test(v.spec.cls) } : null, speed: Math.hypot(c.vel.x, c.vel.z), walked: this.walked, sprinting: !v && g.input.down('sprint') && step > .5, near: near && { name: near.spec.name, bike: bike(near.spec.cls) }, person: !!who, gadget: g.gadgets.current, gadgets: Object.keys(g.gadgets.owned).length, used: this.t - this.usedAt < 1,
      target: b ? Math.hypot(b.pos.x - p.x, b.pos.z - p.z) : null, delivering: !!job && (job.kind === 'delivery' || /deliver|drop off|bring/i.test(this.objective ?? '')), cargo: [...this.counters.map.keys()].some(isCargo), trouble: g.wanted.stars, jumped: this.t - this.jumpedAt < 4, goodwill: this.goodwill !== null,
      free: !job && g.wanted.stars === 0, done: L.reduce((n, m) => n + +m.done, 0), unread: this.messages.unread, phone: this.stack.has('phone'), map: this.stack.has('map'), cool: c.health, friends: g.net.active ? g.net.players.size - 1 : 0 };
    this.hints.update(dt, w, g.state === 'playing' && this.hudOn && !this.letterbox && !this.stack.captured && !g.player.locked && !this.help.tip && !this.cards.current && !this.feeds.get('talk'), !this.subs.current);
  }
  /** A new story or favour is a text from the person who has it. One at a time, and never in the middle of a job. */
  private announce() {
    const g = this.g; if (this.party || g.missions.active || g.wanted.stars > 0 || g.player.locked || this.letterbox || this.cards.current || !this.notices.idle) return; this.told ??= new Set(g.save.get<string[]>('ui.told', []));
    const m = g.missions.list().filter(q => q.available && !q.done && (q.kind === 'story' || q.kind === 'side') && q.giver && !NOT_PEOPLE.test(q.giver) && !this.told!.has(q.id)).sort((a, b) => +(b.kind === 'story') - +(a.kind === 'story'))[0]; if (!m) return;
    this.told.add(m.id); g.save.set('ui.told', [...this.told]); const text = `${m.name}? Come and find me, I will explain.`; this.messages.add(m.giver, text, g.env.tod, 'chat'); this.notices.push(text, { title: m.giver, icon: 'chat' }); this.sound('ui_notify'); this.news = 25;
  }
  /** Goodwill, and cargo shown as an ordinary meter. Gameplay's own cargo meter wins if it is up. */
  private live() {
    // A party game takes over the player when it begins: whatever is open gets out of the way.
    const party = inParty(this.g.net); if (party && !this.party) this.stack.closeAll(); this.party = party;
    const n = this.g.economy.goodwill; this.goodwill = typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
    const c = this.feeds.get('cargo'), own = [...this.counters.map.keys()].some(k => k !== 'feed:cargo' && isCargo(k)); if (c && !own) { const v = Math.max(0, Math.min(1, +c.condition || 0)); this.counters.set('feed:cargo', { label: clean(c.name, 28) || 'Cargo', value: c.total ? `${Math.max(0, c.left ?? c.total)} of ${c.total}` : `${Math.round(v * 100)}%`, bar: v, warn: v < .35 }); this.cargoOn = true; } else if (this.cargoOn) { this.counters.set('feed:cargo', null); this.cargoOn = false; }
  }
  /** Files a photo in the album and says so when it shows something new. */
  photo(e: PhotoIn) { const r = this.album.add(e, this.g.env.tod); this.onPhoto?.(r.id, r.dropped); if (r.fresh.length && !this.feeds.get('album')) /* gameplay announces its own */ this.notices.push(`New in your album: ${r.fresh.slice(0, 3).join(', ')}`, { icon: 'camera' }); this.changed.emit(); return r.id; }
  private wanted() {
    const w = this.g.wanted, p = this.g.player.pos;
    // Calm mode: nothing counts as trouble, and trouble a mission sets goes away again.
    if (this.prefs.calm) { w.immune(3); if (w.stars > 0) w.clear(); }
    if (w.state === 'search' && this.lastWanted !== 'search') this.search = { x: p.x, z: p.z, r: 90 + 45 * w.stars };
    else if (w.state !== 'search') this.search = null;
    this.lastWanted = w.state;
  }
  private led = false; room: { id: string; name: string } | null = null;
  private places() {
    const g = this.g, p = g.player.pos, inside = g.interiors.current;
    if (inside) { if (this.room?.id !== inside) this.room = { id: inside, name: clean(g.interiors.list?.().find(r => r.id === inside)?.name ?? '', 40) }; this.street = ''; this.zone = this.room.name; return; }
    this.street = streetName(g.map, p.x, p.z, !!g.player.vehicle);
    const z = this.area.see(this.zoneFrom ?? areaName(g.map, p.x, p.z)); this.zone = z === this.street ? '' : z;
  }
}
