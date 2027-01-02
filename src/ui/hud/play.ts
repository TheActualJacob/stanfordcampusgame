import type { UiCore } from '../core';
import { Cls, Prop, Txt, el, iconEl } from '../dom';
import { clean, group } from '../logic/format';

/** Goodwill: a small sun and a number. Absent until gameplay provides one. */
export class Goodwill {
  el = el('div', 'good'); private on = new Cls(this.el, 'on'); private v = new Txt(el('span', 'num')); private d = new Txt(el('em')); private show = new Cls(this.d.el, 'on'); private low = new Cls(this.el, 'low'); private less = new Cls(this.d.el, 'neg'); private glow = new Prop(this.el, '--g');
  constructor(private core: UiCore) { this.el.setAttribute('aria-label', 'Goodwill'); this.el.append(this.d.el, iconEl('sun'), this.v.el); }
  update() {
    const c = this.core, n = c.goodwill; this.on.set(n !== null); if (n === null) return; this.v.set(String(Math.round(n))); this.low.set(n < 25); this.less.set(c.goodDelta < 0); this.glow.set((.45 + n / 180).toFixed(2));
    const on = c.goodAge < 2.4 && Math.abs(c.goodDelta) >= .5; if (on) this.d.set(`${c.goodDelta > 0 ? '+' : '-'}${Math.round(Math.abs(c.goodDelta))}`); this.show.set(on);
  }
}

/** The clean driving run, above the speedometer: live from the `flow` feed, its end from the `flow` event. */
export class DriveRun {
  el = el('div', 'run'); private on = new Cls(this.el, 'on'); private n = new Txt(el('b', 'num')); private x = new Txt(el('span', 'num')); private what = new Txt(el('small')); private over = new Cls(this.el, 'over');
  constructor(private core: UiCore) { this.el.append(iconEl('flow'), this.n.el, this.x.el, this.what.el); }
  update() {
    const f = this.core.feeds.get('flow'), r = this.core.run, live = !!f && f.score > 0, end = !live && r && r.age < 2.6 && (r.how !== 'banked' || r.score > 0) ? r : null; this.on.set(live || !!end); this.over.set(!!end && end.how !== 'banked');
    if (live) { this.n.set(group(f.score)); this.x.set(f.combo && f.combo > 1 ? `×${+f.combo.toFixed(1)}` : ''); this.what.set(f.label ? clean(f.label, 24) : ''); }
    else if (end) { this.n.set(end.how === 'banked' ? `+${group(end.score)}` : ''); this.x.set(''); this.what.set({ banked: end.best ? 'Kept, your best yet' : 'Kept', crash: 'Run ended by a bump', scare: 'Run ended, someone had to jump' }[end.how]); }
  }
}
