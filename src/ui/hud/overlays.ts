import * as THREE from 'three';
import type { Game } from '../../core/types';
import type { UiCore } from '../core';
import { Cls, Txt, el, iconEl } from '../dom';
import { clean } from '../logic/format';
import { safeColour } from './radar';

/** Things that show with or without the HUD: subtitles, cards, letterbox, fades, chat log, name tags. */
export class Overlays {
  readonly subs = el('div', 'subs'); readonly cards = el('div', 'cards'); readonly bars = el('div', 'bars', el('i'), el('i')); readonly black = el('div', 'fade'); readonly chat = el('ol', 'chatlog'); readonly tags = el('div', 'tags');
  private speaker = new Txt(el('strong')); private line = new Txt(el('span')); private subOn = new Cls(this.subs, 'on'); private subBox = new Cls(this.subs, 'boxed'); private barsOn = new Cls(this.bars, 'on'); private card = 0; private chatSeen = -1; private chatOn = new Cls(this.chat, 'on'); private fadeDone: (() => void) | null = null; private fadeTimer = 0;
  constructor(private g: Game, private core: UiCore) {
    this.subs.append(el('p', '', this.speaker.el, this.line.el)); this.subs.setAttribute('role', 'status'); this.cards.setAttribute('role', 'status');
    this.subs.addEventListener('pointerdown', e => { e.preventDefault(); core.subs.skip(); });
  }
  /** Real time, so a fade also finishes behind the pause menu. A newer fade settles the older one. */
  fade(to: 0 | 1, ms: number): Promise<void> {
    this.fadeDone?.(); clearTimeout(this.fadeTimer); const b = this.black; b.style.transition = `opacity ${Math.max(0, ms)}ms linear`; void b.offsetWidth; b.style.opacity = String(to); b.classList.toggle('on', to === 1);
    return new Promise(res => { this.fadeDone = () => { this.fadeDone = null; res(); }; this.fadeTimer = window.setTimeout(() => this.fadeDone?.(), Math.max(0, ms) + 16); });
  }
  update(dt: number) {
    const { core, g } = this, live = g.state === 'playing', s = live ? core.subs.current : null, said = s && core.feeds.get('talk')?.line === s.text; /* the talking panel already shows it */ this.subOn.set(!!s && !said && core.prefs.subtitles); this.subBox.set(core.prefs.subtitleBox); if (s) { this.speaker.set(s.speaker); this.line.set(s.text); }
    this.barsOn.set(core.letterbox && g.state !== 'menu');
    const c = live ? core.cards.current : null; if ((c?.id ?? 0) !== this.card) { this.card = c?.id ?? 0; if (c) { const slip = c.style === 'busted' || c.style === 'wasted', e = slip ? el('div', `card slip ${c.style}`, el('div', 'paper', iconEl(c.style === 'busted' ? 'clipboard' : 'swirl'), el('h2', '', c.title), c.sub ? el('p', '', c.sub) : null)) : el('div', `card ${c.style}`, el('i', 'rule'), el('h2', '', c.title), c.sub ? el('p', '', c.sub) : null, el('i', 'rule')); this.cards.replaceChildren(e); if (c.style !== 'info') core.sound(`card_${c.style}`); } else { const old = this.cards.firstElementChild; old?.classList.add('out'); setTimeout(() => old?.isConnected && old.classList.contains('out') && old.remove(), 420); } }
    this.chatLines(live); this.nameTags(live, dt);
  }
  private chatLines(live: boolean) {
    const { core, g } = this, open = core.stack.has('chat'), recent = core.chat.length > 0 && core.chat[core.chat.length - 1].age < 9; this.chatOn.set(g.net.active && live && (open || recent)); this.chat.classList.toggle('all', open);
    if (core.chatVersion === this.chatSeen) return; this.chatSeen = core.chatVersion;
    this.chat.replaceChildren(...core.chat.slice(-8).map(m => el('li', m.system ? 'sys' : m.own ? 'own' : '', m.name ? el('b', '', m.name) : null, m.text)));
  }
  private pool: { e: HTMLElement; name: Txt; on: Cls }[] = []; private v = new THREE.Vector3(); private shown = 0;
  private nameTags(live: boolean, _dt: number) {
    const { g } = this; let n = 0;
    if (live && g.net.active && this.core.hudOn) { const w = innerWidth, h = innerHeight, cam = g.camera.position; for (const p of g.net.players.values()) { const c = p.char; if (p.id === g.net.selfId || !c || c.dead) continue; const o = c.vehicle ? c.vehicle.object.position : c.object.position, v = this.v.set(o.x, o.y + (c.vehicle ? c.vehicle.spec.size[1] + .7 : 2.05), o.z), d = v.distanceTo(cam); if (d > 90) continue; v.project(g.camera); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) continue; const t = (this.pool[n] ??= this.tag()); n++; t.on.set(true); t.name.set(clean(p.name, 20) || 'Player'); t.e.style.color = safeColour(p.color); t.e.style.transform = `translate(${((v.x + 1) * w / 2).toFixed(1)}px,${((1 - v.y) * h / 2).toFixed(1)}px) translate(-50%,-100%) scale(${Math.max(.72, Math.min(1, 14 / d + .5)).toFixed(2)})`; } }
    for (let i = n; i < this.shown; i++) this.pool[i].on.set(false); this.shown = n;
  }
  private tag() { const e = el('span', 'tag'); this.tags.append(e); return { e, name: new Txt(e), on: new Cls(e, 'on') }; }
}
