import type { Game } from '../core/types';
import { pickNext, type Box, type Dir } from './logic/focus';
import type { LayerStack } from './logic/layers';
import { bindings } from './logic/bindings';
/** Keyboard and gamepad control of whatever screen is on top. Mouse and touch use the DOM directly. */
export type NavKey = Dir | 'ok' | 'back' | 'prev' | 'next' | 'alt' | 'alt2' | `digit${number}`;
export interface Target { el: HTMLElement; /** Close shortcut: the key that opened it. */ toggle?: string; padToggle?: number }
const KEY: Record<string, NavKey> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', KeyE: 'ok', Escape: 'back', Backspace: 'back', KeyQ: 'prev', KeyR: 'next', BracketLeft: 'prev', BracketRight: 'next', KeyX: 'alt', KeyF: 'alt2' };
const PAD_KEY: Record<number, NavKey> = { 0: 'ok', 1: 'back', 2: 'alt', 3: 'alt2', 4: 'prev', 5: 'next', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const SEL = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]';

export class Nav {
  /** Raw stick and trigger state for screens that pan or zoom. */ pad = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 };
  /** Keys currently held while a screen is open (map panning). */ keys = new Set<string>();
  private prev: boolean[] = []; private rep: { k: NavKey; t: number } | null = null; private openedAt = 0; private frame = 0;
  constructor(private g: Game, private stack: LayerStack, private top: () => Target | null, private root: HTMLElement) {
    g.input.rawKey.push(e => this.key(e));
    addEventListener('keyup', e => { this.keys.delete(e.code); if (stack.captured && e.code === 'Space' && (e.target as HTMLElement)?.tagName === 'BUTTON') e.preventDefault(); }, true);
    addEventListener('blur', () => { this.keys.clear(); this.take(null); });
    addEventListener('mousedown', e => { if (!this.grab) return; e.preventDefault(); e.stopImmediatePropagation(); const c = `Mouse${e.button}`; addEventListener('click', q => { q.preventDefault(); q.stopImmediatePropagation(); }, { capture: true, once: true }); setTimeout(() => this.take(c), 0); }, true);
    stack.changed.on(() => { this.openedAt = this.frame; this.rep = null; if (!stack.captured) { this.keys.clear(); this.take(null); } });
  }
  /** While set, the next key or mouse button goes here instead of moving around the screen (changing keys). Escape gives null. */ grab: ((code: string | null) => void) | null = null;
  private key(e: KeyboardEvent): boolean {
    const t = this.top(); if (!t) return false;
    if (this.grab) { e.preventDefault(); if (!e.repeat) this.take(e.code === 'Escape' ? null : e.code); return true; }
    const a = e.target as HTMLElement, typing = !!a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|range)$/.test((a as HTMLInputElement).type)));
    if (e.metaKey || e.ctrlKey || e.altKey || /^F\d+$/.test(e.code)) return true;
    this.g.input.device = 'kbm';
    if (typing) {
      if (e.code === 'Escape') { e.preventDefault(); this.stack.back(); } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { e.preventDefault(); this.press(KEY[e.code]); } else if (e.code === 'Tab') { e.preventDefault(); this.cycle(e.shiftKey ? -1 : 1); }
      return true;
    }
    if (!e.repeat) this.keys.add(e.code);
    if (e.code === 'Tab') { e.preventDefault(); this.root.classList.add('keys'); this.cycle(e.shiftKey ? -1 : 1); return true; }
    if (t.toggle && bindings.meaning(e.code) === t.toggle && !e.repeat) { e.preventDefault(); this.stack.back(); return true; }
    const d = /^(?:Digit|Numpad)(\d)$/.exec(e.code), k = d ? (`digit${+d[1]}` as NavKey) : KEY[e.code];
    if (k) { e.preventDefault(); if (!e.repeat || !/^(ok|back|digit)/.test(k)) this.press(k); }
    return true;
  }
  /** Sends a key to the focused element first (sliders, map, tabs), then falls back to moving focus. */
  press(k: NavKey) {
    const t = this.top(); if (!t) return; this.root.classList.add('keys');
    // Switching a tab removes the focused control: find a new one first, or the key would reach nobody.
    let at = this.active(t.el); if (!at && !/^(up|down|left|right|ok|back)$/.test(k)) { this.first(t.el); at = this.active(t.el); }
    const ev = new CustomEvent('uinav', { detail: k, bubbles: true, cancelable: true }); (at ?? t.el).dispatchEvent(ev); if (ev.defaultPrevented) return;
    if (k === 'back') { this.stack.back(); return; }
    if (k === 'ok') { if (at && at !== t.el) at.click(); else this.first(t.el); return; }
    if (k === 'up' || k === 'down' || k === 'left' || k === 'right') this.move(t.el, at, k);
  }
  private take(code: string | null) { const f = this.grab; this.grab = null; f?.(code); }
  private active(el: HTMLElement): HTMLElement | null { const a = document.activeElement as HTMLElement | null; return a && a !== el && el.contains(a) ? a : null; }
  focusables(el: HTMLElement) { return [...el.querySelectorAll<HTMLElement>(SEL)].filter(e => e.tabIndex >= 0 && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'); }
  /** Focus a sensible starting point: [data-first], or the first control. */
  first(el: HTMLElement) { const f = this.focusables(el), q = f.find(e => e.dataset.first !== undefined) ?? f[0]; q?.focus({ preventScroll: !q || q.dataset.first === undefined }); }
  private move(el: HTMLElement, at: HTMLElement | null, d: Dir) {
    const f = this.focusables(el); if (!at || !f.length) { this.first(el); return; }
    const box = (e: HTMLElement): Box => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, others = f.filter(e => e !== at), i = pickNext(box(at), others.map(box), d); if (i < 0) return;
    others[i].focus({ preventScroll: true }); others[i].scrollIntoView({ block: 'nearest', inline: 'nearest' }); this.onMove?.();
  }
  onMove?: () => void;
  private cycle(d: 1 | -1) { const t = this.top(); if (!t) return; const f = this.focusables(t.el), at = this.active(t.el); if (!f.length) return; const i = at ? f.indexOf(at) : d > 0 ? -1 : 0; f[(i + d + f.length) % f.length].focus(); this.onMove?.(); }

  /** Every frame: gamepad edges with key repeat. Buttons already held when a screen opens do nothing until released. */
  poll(dt: number) {
    this.frame++; const p = navigator.getGamepads?.().find(q => q?.connected && q.mapping === 'standard'); if (!p) { this.pad.lx = this.pad.ly = this.pad.rx = this.pad.ry = this.pad.lt = this.pad.rt = 0; return; }
    const dz = (v = 0) => (Math.abs(v) < .18 ? 0 : v); Object.assign(this.pad, { lx: dz(p.axes[0]), ly: dz(p.axes[1]), rx: dz(p.axes[2]), ry: dz(p.axes[3]), lt: p.buttons[6]?.value ?? 0, rt: p.buttons[7]?.value ?? 0 });
    const t = this.top(), fresh = this.frame - this.openedAt > 1; let held: NavKey | null = null;
    p.buttons.forEach((b, i) => {
      const was = this.prev[i]; this.prev[i] = b.pressed; const k = PAD_KEY[i]; if (!t) return;
      if (b.pressed && !was && fresh) { if (i === 9) { this.stack.closeAll(); return; } if (t.padToggle === i && i !== 12) { this.stack.back(); return; } if (k) this.press(k); }
      if (b.pressed && i >= 12 && k) held = k;
    });
    if (!t) { this.rep = null; return; }
    const { lx, ly } = this.pad; if (!held && Math.max(Math.abs(lx), Math.abs(ly)) > .55 && !t.el.querySelector('[data-stick]')) held = Math.abs(lx) > Math.abs(ly) ? (lx > 0 ? 'right' : 'left') : ly > 0 ? 'down' : 'up';
    const stick = held && !p.buttons.some((b, i) => i >= 12 && b.pressed);
    if (!held) this.rep = null; else if (this.rep?.k !== held) { this.rep = { k: held, t: .38 }; if (stick && fresh) this.press(held); } else if ((this.rep.t -= dt) <= 0) { this.rep.t = .11; this.press(held); }
  }
}
