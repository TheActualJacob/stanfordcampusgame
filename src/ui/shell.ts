import { thrift } from '../core/thrift';
import '../core/theme.css';
import './styles/base.css'; import './styles/hud.css'; import './styles/menus.css'; import './styles/map.css'; import './styles/phone.css'; import './styles/touch.css';
import type { Game } from '../core/types';
import type { UiCore } from './core';
import { Cls, Txt, el } from './dom';
import { Hud } from './hud/hud';
import { Overlays } from './hud/overlays';
import { parseCode } from './logic/lobby';
import { Drafter } from './map/drafter';
import { LEVELS, TileCache } from './map/tiles';
import { Host } from './menus/host';
import { Screens } from './menus/screens';
import { Nav } from './nav';
import { Touch } from './touch/touch';
import { installRemap } from './remap';
import { Pictures } from './phone/pictures';
import { shoot } from './phone/photo';
import { Crowd } from './hud/crowd';

/** Everything in the browser: builds the DOM, owns the frame order, and turns input into screens. */
export function mount(g: Game, core: UiCore) {
  const parent = document.getElementById('ui') ?? document.body, root = el('div', 'fr-ui'), drafter = new Drafter(g.map), tiles = new TileCache(g.map, drafter), hud = new Hud(g, core, tiles), over = new Overlays(g, core), host = new Host(g, core, tiles), screens = new Screens(g, core, host, over), touch = new Touch(g, core, s => screens.open(s)), nav = new Nav(g, core.stack, host.top, root), fps = new Txt(el('div', 'fps')), hint = el('div', 'lockhint', 'Click to look around');
  installRemap(g, core, document.getElementById('game') ?? g.renderer.domElement);
  // Album pictures: taken after the frame in which the photo was filed, so nothing renders twice inside one update.
  core.onPhoto = (id, dropped) => { for (const d of dropped) void Pictures.remove(d); setTimeout(() => void shoot(g, 'none', 480).then(b => b && Pictures.put(id, b)).then(() => core.changed.emit()).catch(() => {}), 0); };
  if (drafter.alive) core.wayRoute.planner = core.jobRoute.planner = (a, b, mask, oneway) => drafter.route(a, b, mask, oneway);
  host.nav = nav; nav.onMove = () => core.sound('ui_move'); core.view = screens;
  root.append(over.tags, touch.pad, hud.el, touch.el, over.chat, over.bars, over.cards, over.subs, hint, over.black, host.el, fps.el); parent.append(root);
  const touchy = new Cls(root, 'touching'), still = new Cls(root, 'still'), lettered = new Cls(root, 'lettered'), hinted = new Cls(hint, 'on'), driving = new Cls(root, 'driving'), indoors = new Cls(root, 'indoors'), online = new Cls(root, 'online'), carded = new Cls(root, 'carded'), asking = new Cls(root, 'asking'), slipped = new Cls(root, 'slipped'), lens = new Cls(root, 'lens'); let last = performance.now(), device = '', free = 0, wasLocked = false, reduce = matchMedia('(prefers-reduced-motion: reduce)'), cost = 0;

  /** Sizes: --s scales layout, --t scales text. Phones keep 1:1, large screens grow. */
  /** For panels that other systems draw outside our root: `hud-touch` (thumbs own the bottom corners), `hud-short` (a phone on its side), `hud-busy` (a phone, map or menu is open). */
  const page = document.documentElement, thumbs = new Cls(page, 'hud-touch'), busy = new Cls(page, 'hud-busy');
  const layout = () => {
    const w = innerWidth, h = innerHeight, p = core.prefs, phone = Math.min(w, h) < 500, base = phone ? 1 : Math.min(2.6, Math.max(.92, Math.min(w / 1440, h / 810))); core.unit = base * p.hudSize; root.classList.toggle('narrow', w < 620); root.classList.toggle('short', h < 480); root.classList.toggle('tight', w / core.unit < 1240);
    root.style.setProperty('--s', `${base}px`); root.style.setProperty('--h', `${core.unit}px`); root.style.setProperty('--t', `${base * p.textSize}px`); root.style.setProperty('--th', `${base * Math.min(p.textSize, phone ? (h < 480 ? 1.2 : 1.4) : 2)}px`); root.style.setProperty('--k', `${base * p.touchSize}px`); page.style.setProperty('--hud-k', `${base * p.touchSize}px`); page.classList.toggle('hud-short', root.classList.contains('short'));
    const u = core.unit * (phone ? .62 : device === 'touch' ? .8 : 1); hud.radar.resize(Math.round(186 * u), Math.round(208 * u), Math.min(2, devicePixelRatio || 1), Math.max(.72, u));
    still.set((core.still = p.motion === 'reduced' || (p.motion === 'auto' && reduce.matches)));
  };
  const chooseDevice = () => { if (g.params.has('touch') || (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches)) g.input.device = 'touch'; };
  const pause = () => { if (g.state === 'playing' && !core.stack.captured) screens.open('pause'); };

  addEventListener('resize', layout); reduce.addEventListener?.('change', layout); g.events.on('settings', () => { core.readPrefs(); layout(); });
  addEventListener('pointerdown', e => { const t = e.pointerType === 'touch'; if (t) g.input.device = 'touch'; else if (e.pointerType === 'mouse' && !g.params.has('touch')) g.input.device = 'kbm'; root.classList.remove('keys'); if (!touchUsed && t) touchUsed = true; }, true); let touchUsed = false;
  const crowd = new Crowd(root, over.subs, hud.el);
  // Escape releases pointer lock without a key event, so losing a lock we still want is the pause key while playing.
  document.addEventListener('pointerlockchange', () => { const now = g.input.locked; if (wasLocked && !now && g.input.wantLock) pause(); wasLocked = now; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && !g.net.active) pause(); });
  // Prevent long-press menus and double-tap zoom over the interface.
  root.addEventListener('contextmenu', e => { if (!(e.target as HTMLElement).closest('input,.link')) e.preventDefault(); });

  /** seconds the display has not seen yet, see core/thrift.ts */ let owed = 0;
  /** Keys that open things, read only when nothing was open at the start of the frame. */
  const shortcuts = () => {
    const i = g.input, free = !core.letterbox; if (g.state !== 'playing') return; // no map or phone in the middle of a scene
    if (i.pressed('pause')) screens.open('pause'); else if (free && i.pressed('map')) screens.open('map'); else if (free && i.pressed('phone')) screens.open('phone'); else if (i.pressed('chat') && g.net.active) screens.open('chat');
    else if (core.subs.current && (i.pressed('ui_ok') && (i.device === 'kbm' || g.player.locked || core.letterbox) || (g.player.locked && (i.pressed('jump') || i.pressed('interact') || i.pressed('attack'))))) core.subs.skip();
  };
  return {
    init() { layout(); const P = g.focus; tiles.want(LEVELS - 1, P.x - 3000, P.z - 3000, P.x + 3000, P.z + 3000); tiles.want(1, P.x - 260, P.z - 260, P.x + 260, P.z + 260); for (let t = 0; tiles.busy && t < 40; t++) tiles.work(20); },
    start() {
      chooseDevice(); layout(); screens.warm();
      const landing = g.systems.get('landing'), code = parseCode(g.params.get('join') ?? ''), present = !!landing && !!(landing.init || landing.start || landing.update || landing.late);
      // Without a landing page (?sys= runs, or before that system exists) go straight into the game.
      if (!present) setTimeout(() => { if (g.state === 'menu') g.setState('playing'); if (code && g.state === 'playing' && !g.systems.has('net')) screens.open('multiplayer', undefined, code); /* net joins by itself */ }, 0);
    },
    update() {
      const now = performance.now(), dt = Math.min(.1, (now - last) / 1000), was = core.stack.captured; last = now;
      nav.poll(dt); if (!was) shortcuts(); core.update(dt); if (g.input.device !== device) { device = g.input.device; root.dataset.device = device; touchy.set(device === 'touch'); layout(); }
      const v = !!g.player.vehicle, q = g.player.vehicle?.speed ?? 0; driving.set(v); online.set(g.net.active); indoors.set(!!g.interiors.current); lettered.set(core.letterbox); crowd.update(); carded.set(!!core.cards.current); slipped.set(/busted|wasted/.test(core.cards.current?.style ?? '')); asking.set(core.stack.has('choice')); lens.set(!!g.gadgets.finder?.on); thumbs.set(device === 'touch'); busy.set(core.stack.captured || g.state !== 'playing');
      free = g.state === 'playing' && !core.stack.captured && g.input.wantLock && !g.input.locked && device === 'kbm' ? free + dt : 0; hinted.set(free > 2.5 && !g.params.has('fly') && !navigator.webdriver);
      touch.update(dt); if (!core.stack.has('map')) tiles.work(g.state === 'playing' ? (Math.abs(q) > 25 ? .8 : .5) : 6);
      if (screens.photo) screens.photo.update(dt, nav); fps.el.hidden = !g.settings.showFps; if (g.settings.showFps) { const f = (g as unknown as { cost?: { frame?: number } }).cost?.frame; fps.set(f ? `${Math.round(1000 / f)} fps, ${f.toFixed(1)} ms` : ''); }
      cost += performance.now() - now;
    },
    late() {
      const t = performance.now(), dt = Math.min(.1, g.time.dt || 1 / 60); if (screens.photo) screens.photo.update(0, nav); owed += dt; if (g.state === 'playing' || g.state === 'paused') { if (g.time.frame % thrift(g).hud === 0) { const d = Math.min(.1, owed); owed = 0; hud.update(d); over.update(d); } } else { owed = 0; hud.update(0); }
      const all = cost + performance.now() - t; cost = 0; stats.ms = stats.ms * .97 + all * .03; stats.max = Math.max(stats.max * .999, all); (root as unknown as { __cost: unknown }).__cost = stats;
    },
  };
}
const stats = { ms: 0, max: 0 };
