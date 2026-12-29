import { Cls } from '../dom';

/**
 * Keeps the HUD readable when a lot happens at once on a small screen.
 * Subtitles, prompts and chat stack upwards from the bottom by their real heights (--subh, --tiph). If that stack still
 * reaches the information at the top, notes give way first, then the objective, then the place name. A tip that would leave the screen or cover the timers is hidden last.
 * Measures only after something changed size, never per frame.
 */
export class Crowd {
  private dirty = true; private marks: { el: HTMLElement; cls: Cls }[]; private bottom: HTMLElement[]; private top: HTMLElement[]; private noTip: Cls;
  constructor(private root: HTMLElement, private subs: HTMLElement, hud: HTMLElement) {
    const q = (s: string) => hud.querySelector<HTMLElement>(s)!, tips = q('.hud-bc');
    this.bottom = [subs, tips]; this.top = [q('.counters'), q('.wallet')]; this.noTip = new Cls(root, 'no-tip'); this.marks = [['.feed', 'no-feed'], ['.roster', 'no-roster'], ['.objective', 'no-objective'], ['.place', 'no-place']].map(([s, c]) => ({ el: q(s), cls: new Cls(root, c) }));
    const ro = new ResizeObserver(es => {
      for (const e of es) if (e.target === subs || e.target === tips) this.root.style.setProperty(e.target === subs ? '--subh' : '--tiph', `${Math.ceil(e.contentRect.height)}px`);
      this.root.style.setProperty('--objh', `${Math.ceil(this.marks[2].el.getBoundingClientRect().height)}px`); this.dirty = true;
    });
    for (const e of [root, subs, tips, q('.counters'), q('.wallet'), ...this.marks.map(m => m.el)]) ro.observe(e);
  }
  update() {
    if (!this.dirty) return; this.dirty = false;
    const hit = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom + 2 && b.top < a.bottom + 2, tip = this.bottom[1].getBoundingClientRect();
    this.noTip.set(tip.height > 0 && (tip.top < 0 || this.top.some(e => { const r = e.getBoundingClientRect(); return r.height > 0 && hit(tip, r); })));
    const low = this.bottom.map(e => e.getBoundingClientRect()).filter(r => r.height > 0);
    for (const { el, cls } of this.marks) { const a = el.getBoundingClientRect(); cls.set(a.height > 0 && low.some(b => hit(a, b))); }
  }
}
