/** Arrow-key and gamepad focus movement. pick() is pure geometry so it can be tested. */
export interface Box { x: number; y: number; w: number; h: number }
export type Dir = 'up' | 'down' | 'left' | 'right';
/** Index of the best box in a direction from boxes[from], or -1. Prefers things that overlap on the other axis. */
export function pick(boxes: Box[], from: number, dir: Dir): number {
  const a = boxes[from]; if (!a) return boxes.length ? 0 : -1; const vertical = dir === 'up' || dir === 'down', sign = dir === 'down' || dir === 'right' ? 1 : -1; let best = -1, score = Infinity;
  boxes.forEach((b, i) => {
    if (i === from) return; const along = vertical ? (sign > 0 ? b.y - (a.y + a.h) : a.y - (b.y + b.h)) : (sign > 0 ? b.x - (a.x + a.w) : a.x - (b.x + b.w)); if (along < -2) return;
    const lo = vertical ? b.x : b.y, hi = lo + (vertical ? b.w : b.h), alo = vertical ? a.x : a.y, ahi = alo + (vertical ? a.w : a.h), gap = Math.max(0, lo - ahi, alo - hi); if (!vertical && gap > 0) return;
    const s = along + gap * 2 + Math.abs((lo + hi) / 2 - (alo + ahi) / 2) * .15; if (s < score) { score = s; best = i; }
  });
  return best;
}
const FOCUSABLE = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled])';
export function focusables(root: ParentNode): HTMLElement[] { return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(e => e.getClientRects().length > 0 && !e.closest('[inert]')); }
export function move(root: ParentNode, dir: Dir) {
  const list = focusables(root), i = list.indexOf(document.activeElement as HTMLElement); if (i < 0) { list[0]?.focus(); return; }
  const j = pick(list.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }), i, dir); if (j >= 0) { list[j].focus(); list[j].scrollIntoView({ block: 'nearest' }); }
}
/** Change a range or select from a gamepad or arrow key. Returns true if the element used it. */
export function nudge(e: Element | null, d: 1 | -1): boolean {
  if (e instanceof HTMLInputElement && e.type === 'range') d > 0 ? e.stepUp() : e.stepDown(); else if (e instanceof HTMLSelectElement) e.selectedIndex = Math.max(0, Math.min(e.options.length - 1, e.selectedIndex + d)); else return false;
  e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true;
}
/** Polls the first standard gamepad and turns buttons and the left stick into menu presses, with key repeat for directions. */
export class PadMenu {
  private held = new Map<string, number>(); private armed = false;
  constructor(private on: (b: Dir | 'ok' | 'back' | 'start') => void) {}
  /** Ignore buttons that are already down (after a screen change). */ disarm() { this.armed = false; }
  poll(now: number) {
    const p = navigator.getGamepads?.().find(q => q?.connected && q.mapping === 'standard'); if (!p) return; const b = (i: number) => !!p.buttons[i]?.pressed, x = p.axes[0] ?? 0, y = p.axes[1] ?? 0;
    const state: [Dir | 'ok' | 'back' | 'start', boolean][] = [['ok', b(0)], ['back', b(1)], ['start', b(9)], ['up', b(12) || y < -.6], ['down', b(13) || y > .6], ['left', b(14) || x < -.6], ['right', b(15) || x > .6]];
    if (!this.armed) { if (state.some(([, d]) => d)) return; this.armed = true; this.held.clear(); }
    for (const [k, d] of state) { if (!d) { this.held.delete(k); continue; } const t = this.held.get(k); if (t === undefined) { this.held.set(k, now + 420); this.on(k); if (!this.armed) return; } else if (now > t && k !== 'ok' && k !== 'back' && k !== 'start') { this.held.set(k, now + 130); this.on(k); } }
  }
}
