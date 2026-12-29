import type { Game } from '../../core/types';
import type { UiCore } from '../core';
import { Cls, Prop, Txt, cap, el, iconEl } from '../dom';
import { clean, group } from '../logic/format';
import { bindings } from '../logic/bindings';
import { glyph } from '../logic/keys';

/** Trouble with campus safety: up to five clipboards, and how close they are to writing you up. */
export class Trouble {
  el = el('div', 'stars'); private on = new Cls(this.el, 'on'); private lit: Cls[] = []; private search = new Cls(this.el, 'search'); private bar = el('div', 'evade'); private fill = new Prop(this.bar.appendChild(el('i')), 'transform'); /** Sits with the prompts, where nothing covers it. */ readonly bust = el('div', 'bust', el('span', '', 'Being written up'), el('i')); private bustOn = new Cls(this.bust, 'on'); private bustFill = new Prop(this.bust.lastElementChild as HTMLElement, 'transform'); private bump = 0;
  constructor(private g: Game) {
    const row = el('div', 'row'); row.setAttribute('role', 'img'); row.setAttribute('aria-label', 'Trouble'); for (let i = 0; i < 5; i++) { const s = iconEl('clipboard'); row.append(s); this.lit.push(new Cls(s, 'lit')); } this.el.append(row, this.bar);
    g.events.on('wanted', e => { if (e.stars > e.prev && row.animate) row.animate([{ transform: 'translateY(-5px)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' }); this.bump = 1.5; });
  }
  update(dt: number) { const w = this.g.wanted; this.bump = Math.max(0, this.bump - dt); this.on.set(w.stars > 0 || this.bump > 0); for (let i = 0; i < 5; i++) this.lit[i].set(i < w.stars); this.search.set(w.state === 'search'); this.fill.set(`scaleX(${(w.state === 'search' ? w.evade : 0).toFixed(2)})`); this.bustOn.set(w.bust > .02); this.bustFill.set(`scaleX(${Math.min(1, w.bust).toFixed(2)})`); }
}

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

/** Talking your way out: a line of the story and a needle to stop inside the gold. On touch the panel is the button. */
export class Story {
  el = el('div', 'story'); private on = new Cls(this.el, 'on'); private line = new Txt(el('p')); private round = new Txt(el('small', 'num')); private zone = el('i', 'ok'); private left = new Prop(this.zone, 'left'); private width = new Prop(this.zone, 'width'); private needle = el('i', 'needle'); private at = new Prop(this.needle, 'left'); private hit = new Cls(this.el, 'in'); private hint = el('span', 'how'); private sig = '';
  constructor(private core: UiCore) {
    this.el.setAttribute('role', 'group'); this.el.setAttribute('aria-label', 'Tell your story'); this.el.append(this.line.el, el('div', 'track', this.zone, this.needle), el('div', 'under', this.hint, this.round.el));
    this.el.addEventListener('pointerdown', e => { e.preventDefault(); const i = core.g.input; i.press('interact', 'story', true); setTimeout(() => i.press('interact', 'story', false), 90); });
  }
  update() {
    const t = this.core.feeds.get('talk'); this.on.set(!!t); if (!t) return; const u = (v: number) => Math.max(0, Math.min(1, +v || 0)), a = u(Math.min(t.from, t.to)), b = u(Math.max(t.from, t.to)), n = u(t.needle), d = this.core.g.input.device;
    this.line.set(clean(t.line, 160)); this.round.set(t.rounds ? `${Math.min(t.rounds, (t.round ?? 0) + 1)} of ${t.rounds}` : ''); this.left.set(`${(a * 100).toFixed(1)}%`); this.width.set(`${((b - a) * 100).toFixed(1)}%`); this.at.set(`${(n * 100).toFixed(1)}%`); this.hit.set(n >= a && n <= b);
    const s = d + bindings.version; if (s !== this.sig) { this.sig = s; this.hint.replaceChildren(...(d === 'touch' ? ['Tap in the gold'] : [cap(glyph('E', d)), 'in the gold'])); }
  }
}
