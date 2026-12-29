/** Title screen controller: owns the DOM in #landing, runs the state in state.ts and hands over to the game. */
import type { Game } from '../core/types';
import { heroMode, LEAVE_MS, type HeroMode } from './config';
import { closeSheet, confirmSheet, controlsSheet, creditsSheet, currentSheet, friendsSheet, online, reasonFor, settingsSheet, type SheetHost } from './sheets';
import { focusables, move, nudge, PadMenu, type Dir } from './nav';
import { Prefs } from './prefs';
import { Progress } from './progress';
import { cleanCode, cleanName, describe, initial, reduce, type Action, type Intent, type Model } from './state';
import { explain } from './support';
import { isReturning, KEY, parseVisit, RESET_FLAG, snapshot, summarise } from './visits';

type Screen = 'settings' | 'multiplayer' | 'credits' | 'controls';
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById('landing-' + id) as T;
const text = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
const storage = (kind: 'localStorage' | 'sessionStorage') => { try { return window[kind]; } catch { return null; } };

export class Landing implements SheetHost {
  readonly mode: HeroMode; readonly prefs = new Prefs(storage('localStorage'));
  private m: Model; private g: Game | null = null; private bar = new Progress(); private waiting: ((g: Game) => void)[] = []; private external = false; private lobby = false; private seenCaptured = false; private idle = 0;
  private lastStep = performance.now(); private byGesture: 'mouse' | 'touch' | 'keys' | 'pad' | null = null; private calm = matchMedia('(prefers-reduced-motion: reduce)'); private html = document.documentElement; private stage: HTMLElement;
  private pad = new PadMenu(b => this.padPress(b));

  constructor(readonly root: HTMLElement, params: URLSearchParams) {
    this.mode = heroMode(params); this.stage = root.querySelector('.t-stage')!; const visit = parseVisit(this.prefs.raw(KEY)), name = cleanName(String(this.prefs.get('name', '')));
    this.m = initial({ code: cleanCode(params.get('join')), summary: summarise(visit), returning: isReturning(visit), name, askName: !name && !this.prefs.get('nameAsked', false) });
    this.html.classList.add('landing-open'); (window as any).__landing = this; this.wire(); this.render();
    const early = (window as any).__early as string | null; if (early) this.press(early); requestAnimationFrame(this.tick);
  }

  // ── called by main.ts ──
  codeLoaded() { this.bar.code(); this.dispatch({ type: 'progress', percent: this.bar.percent }); }
  progress(f: number, label: string) { this.bar.report(f); const was = this.m.percent; this.dispatch({ type: 'progress', percent: this.bar.percent, label }); if (this.m.percent > was) this.lastStep = performance.now(); }
  failed(e: unknown) { this.dispatch({ type: 'failed', reason: explain(e) }); }
  unsupported(reason: string) { this.dispatch({ type: 'unsupported', reason }); }
  ready(g: Game) {
    this.g = g; this.bar.done(); this.prefs.attach(g); this.block(true); if (this.mode === 'world') this.root.dataset.hero = 'world'; this.refreshSave();
    g.events.on('state', ({ to }) => { if (to === 'menu') this.comeBack(); else if (to === 'playing' && this.m.phase === 'ready') this.leave(); });
    for (const f of this.waiting.splice(0)) f(g); this.dispatch({ type: 'ready' });
  }

  // ── state ──
  get visible() { return this.m.phase !== 'away'; }
  /** True while the 3D picture cannot be seen, so drawing it would be wasted work. */ get covering() { return this.mode === 'illustration' && this.m.phase !== 'away' && this.m.phase !== 'leaving'; }
  get filming() { return this.mode === 'world' && this.m.phase === 'ready'; }
  get model(): Readonly<Model> { return this.m; }
  private dispatch(a: Action) { const [m, effect] = reduce(this.m, a); if (m === this.m && !effect) return; this.m = m; this.render(); if (effect === 'start') void this.begin(); else if (effect === 'join') void this.join(); }
  private refreshSave() { if (!this.g) return; const prev = parseVisit(this.g.save.get(KEY, null)), v = prev && snapshot(this.g, prev, 0, prev.last); this.dispatch({ type: 'save', summary: summarise(v), returning: isReturning(v) }); }
  private render() {
    const d = describe(this.m), play = $<HTMLButtonElement>('play'), friends = $<HTMLButtonElement>('friends'), show = (e: HTMLElement, on: boolean) => { if (e.hidden === on) e.hidden = !on; }; this.root.dataset.phase = this.m.phase; this.root.toggleAttribute('data-invited', !!this.m.code);
    text($('play-text'), d.play); text($('play-sub'), d.sub ?? ''); show($('play-sub'), !!d.sub); text($('friends-text'), d.friends); $('fill').style.transform = `scaleX(${d.fill})`; play.classList.toggle('t-loading', this.m.phase === 'loading'); play.classList.toggle('queued', !!this.m.queued);
    play.setAttribute('aria-busy', String(d.busy)); friends.dataset.do = this.m.code ? 'alone' : 'friends'; play.dataset.do = this.m.code ? 'join' : 'play';
    show($('summary'), !!d.summary); text($('summary'), d.summary ?? ''); show($('hint'), !!d.hint); text($('hint'), d.hint ?? ''); show($('message'), !!this.m.message); text($('message'), this.m.message ?? ''); show($('name-row'), d.showName); show($('restart'), this.m.returning && this.m.phase === 'ready'); show($('buttons'), !d.notice); show($('notice'), !!d.notice);
    if (d.notice) { text($('notice-title'), d.notice.title); text($('notice-body'), d.notice.body); show($('retry'), d.notice.retry); } text($('live'), d.live);
  }

  // ── actions ──
  press(what: string) {
    switch (what) {
      case 'play': case 'join': return this.go(what);
      case 'alone': this.dispatch({ type: 'dropCode' }); history.replaceState(null, '', this.plainUrl()); return this.go('play');
      case 'friends': return this.open('multiplayer');
      case 'settings': case 'controls': case 'credits': return this.open(what);
      case 'retry': return location.reload();
      case 'restart': return confirmSheet(this, 'Start over?', 'This erases your progress on this device and begins a new game. Your settings are kept.', 'Erase and start over', () => { storage('sessionStorage')?.setItem(RESET_FLAG, '1'); location.reload(); });
    }
  }
  private go(intent: Intent) { this.saveName(); this.g?.audio.resume(); this.dispatch({ type: 'press', intent }); }
  private saveName() { const n = cleanName($<HTMLInputElement>('name').value); if (n) this.setName(n); if (this.m.askName) this.prefs.set('nameAsked', true); }
  setName(n: string) { if (n !== this.m.name) { this.prefs.set('name', n); $<HTMLInputElement>('name').value = n; this.dispatch({ type: 'name', name: n }); } }
  private plainUrl() { const u = new URL(location.href); u.searchParams.delete('join'); return u.pathname + u.search; }

  private open(screen: Screen) {
    const ui = this.g?.ui; if (ui?.open && this.m.phase === 'ready') {
      this.external = true; this.lobby = screen === 'multiplayer' && !this.g!.net.active; this.seenCaptured = false; this.idle = 0; this.html.classList.add('ui-screen'); this.root.inert = true; this.block(false);
      try { ui.open(screen, () => this.externalClosed()); return; } catch (e) { console.error('[landing] ui.open failed, using the built-in screen', e); this.externalClosed(); }
    }
    ({ settings: settingsSheet, controls: controlsSheet, credits: creditsSheet, multiplayer: (h: SheetHost) => friendsSheet(h, this.m.code) })[screen](this); this.pad.disarm();
  }
  private externalClosed() {
    if (!this.external) return; this.external = false; this.html.classList.remove('ui-screen'); this.root.inert = false; this.pad.disarm(); if (this.m.phase !== 'ready' || !this.g) return;
    this.block(true); this.refreshSave(); const n = cleanName(String(this.prefs.get('name', ''))); if (n !== this.m.name) { $<HTMLInputElement>('name').value = n; this.dispatch({ type: 'name', name: n }); } if (this.lobby && this.g.net.active) this.start(); else $('play').focus({ preventScroll: true });
  }

  // ── SheetHost ──
  game() { return this.g; }
  whenReady() { return this.g ? Promise.resolve(this.g) : new Promise<Game>(r => this.waiting.push(r)); }
  start() { this.dispatch({ type: 'dropCode' }); if (this.m.phase === 'ready') this.dispatch({ type: 'press', intent: 'play' }); }
  onClosed() { this.pad.disarm(); }

  private async join() {
    const g = this.g!, code = this.m.code!; let limit: ReturnType<typeof setTimeout> | undefined;
    try { await Promise.race([g.net.join(code), new Promise((_, no) => { limit = setTimeout(() => { no(new Error('timed out')); g.net.leave(); }, 25000); })]); if (!online(g)) throw new Error('offline'); this.dispatch({ type: 'joined' }); }
    catch (e) { this.dispatch({ type: 'joinFailed', reason: reasonFor(e) }); } finally { clearTimeout(limit); }
  }
  /** Hand over: let the ground under the player arrive, switch the game on, then walk through the arch. */
  private async begin() {
    const g = this.g!; closeSheet(); if (g.player.char) g.focus.copy(g.player.pos); const p = g.focus, until = performance.now() + 3000; while (!g.ground.ready(p.x, p.z, 60) && performance.now() < until) await new Promise(r => setTimeout(r, 60));
    if (this.byGesture === 'pad') await this.padRelease(g);
    if (this.m.phase !== 'leaving') return; if (g.camera.view) g.camera.clearViewOffset(); this.block(false); g.audio.resume(); if (g.input.wantLock && (this.byGesture === 'mouse' || this.byGesture === 'keys') && navigator.userActivation?.isActive !== false) g.input.lock();
    const again = () => { g.audio.resume(); removeEventListener('pointerdown', again); removeEventListener('keydown', again); }; addEventListener('pointerdown', again); addEventListener('keydown', again); // audio may need a fresh gesture if this start was queued
    g.setState('playing'); this.leave();
  }
  /** Start also means pause, and A means jump: let the press that started the game pass before the game listens. */
  private async padRelease(g: Game) {
    const down = () => (navigator.getGamepads?.() ?? []).some(p => p?.buttons.some(b => b.pressed)), frame = g.time.frame, until = performance.now() + 1000;
    while ((down() || g.time.frame < frame + 2) && performance.now() < until) await new Promise(r => setTimeout(r, 16));
  }
  private leave() {
    closeSheet(); this.block(false); this.html.classList.remove('ui-screen'); this.root.inert = true; this.root.classList.add('t-leaving'); if (this.m.code) history.replaceState(null, '', this.plainUrl());
    this.dispatch({ type: 'taken' }); document.querySelector<HTMLMetaElement>('meta[name=theme-color]')?.setAttribute('content', '#14100e'); (document.activeElement as HTMLElement | null)?.blur();
    setTimeout(() => { if (this.g?.state === 'menu') return; this.dispatch({ type: 'left' }); this.root.hidden = true; this.root.classList.remove('t-leaving'); this.html.classList.remove('landing-open'); }, this.calm.matches ? 280 : LEAVE_MS);
  }
  private comeBack() { this.html.classList.add('landing-open'); this.root.hidden = false; this.root.inert = false; this.root.classList.remove('t-leaving'); this.block(true); this.g?.input.unlock(); this.pad.disarm(); document.querySelector<HTMLMetaElement>('meta[name=theme-color]')?.setAttribute('content', '#d9ba88'); this.dispatch({ type: 'back' }); this.refreshSave(); $('play').focus({ preventScroll: true }); }
  private block(on: boolean) { if (this.g) this.g.input.blocked = on; }

  // ── input ──
  private wire() {
    this.root.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]'); if (b) this.press(b.dataset.do!); });
    addEventListener('pointerdown', e => { this.byGesture = e.pointerType === 'mouse' ? 'mouse' : 'touch'; delete this.root.dataset.input; }, true);
    $('name').addEventListener('change', () => this.saveName());
    // bubbling on document runs before the engine's listener on window, which would otherwise swallow Tab, Enter and Space
    document.addEventListener('keydown', e => { if (!this.visible || this.external || this.m.phase === 'leaving') return; e.stopPropagation(); this.byGesture = 'keys'; this.key(e); });
    addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || !this.visible || this.calm.matches) return; this.stage.style.setProperty('--px', ((e.clientX / innerWidth) * 2 - 1).toFixed(3)); this.stage.style.setProperty('--py', ((e.clientY / innerHeight) * 2 - 1).toFixed(3)); }, { passive: true });
    addEventListener('gamepadconnected', () => this.pad.disarm());
  }
  private key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return; const t = e.target as HTMLElement, typing = t instanceof HTMLInputElement && /text|search/.test(t.type), scope = currentSheet() ?? this.root, dir = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, Dir>)[e.key];
    if (dir) { if ((dir === 'left' || dir === 'right') && (typing || t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type === 'range'))) return; e.preventDefault(); this.root.dataset.input = 'keys'; this.focusMove(scope, dir); return; }
    if (e.key === 'Enter' && t === $('name')) { e.preventDefault(); this.saveName(); $('play').focus(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && (t === document.body || t === this.root) && !currentSheet()) { e.preventDefault(); if (!e.repeat) this.primary(); }
    if (e.key === 'Tab') this.root.dataset.input = 'keys';
  }
  private focusMove(scope: HTMLElement, dir: Dir) { if (scope === this.root && !this.root.contains(document.activeElement)) $('play').focus({ preventScroll: true }); else move(scope, dir); }
  private primary() { const n = $('notice'); if (!n.hidden) { if (!$('retry').hidden) this.press('retry'); } else this.press($('play').dataset.do!); }
  private padPress(b: Dir | 'ok' | 'back' | 'start') {
    this.byGesture = 'pad'; this.root.dataset.input = 'pad'; const s = currentSheet(), a = document.activeElement as HTMLElement | null, scope = s ?? this.root;
    if (b === 'back') closeSheet(); else if (b === 'start') { if (!s) this.primary(); } else if (b === 'ok') { if (a && scope.contains(a) && focusables(scope).includes(a)) a.click(); else if (!s) this.primary(); } else if (!((b === 'left' || b === 'right') && nudge(a, b === 'right' ? 1 : -1))) this.focusMove(scope, b);
  }
  private tick = (now: number) => {
    requestAnimationFrame(this.tick); if (!this.visible || this.m.phase === 'leaving') return;
    if (this.external) { const c = !!this.g?.ui.captured; if (c) { this.seenCaptured = true; this.idle = 0; } else if (this.seenCaptured && ++this.idle > 30) this.externalClosed(); return; } // safety net if a screen closes without telling us
    if (this.g && !this.g.input.blocked) this.block(true); // ui frees the input a frame after its last screen closes
    this.pad.poll(now); if (this.m.phase === 'loading' && !this.m.slow && now - this.lastStep > 12000) this.dispatch({ type: 'slow' });
  };
}
let current: Landing | null = null;
export const createLanding = (root: HTMLElement, params: URLSearchParams) => (current = new Landing(root, params));
/** The live title screen, or null when it was skipped (auto, cam, fly) or outside a browser. */
export const getLanding = () => current;
