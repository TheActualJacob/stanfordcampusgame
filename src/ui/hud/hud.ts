import type { Game } from '../../core/types';
import type { UiCore } from '../core';
import { Cls, Prop, Txt, cap, el, iconEl } from '../dom';
import { cash, cashDelta, clean, speed, speedUnit } from '../logic/format';
import { BINDS, glyph, segments, touchKey, type Device } from '../logic/keys';
import type { TileCache } from '../map/tiles';
import { Radar, safeColour } from './radar';

/** The in-game overlay. Built once; afterwards only changed values touch the DOM. */
export class Hud {
  readonly el = el('div', 'hud'); readonly radar: Radar; private parts: { update(dt: number): void }[]; private shown = new Cls(this.el, 'on');
  constructor(private g: Game, private core: UiCore, tiles: TileCache) {
    this.radar = new Radar(g, core, tiles);
    const where = new Place(core), obj = new Objective(core), roster = new Roster(g), money = new Money(core), stars = new Stars(g), counters = new CounterList(core), feed = new Feed(core), hand = new InHand(g, core), prompt = new PromptLine(g, core), hits = new Hits(g, core);
    this.el.append(hits.el, el('div', 'hud-tl', obj.el, roster.el), el('div', 'hud-tr', el('div', 'wallet', money.el, stars.el), counters.el, feed.el), el('div', 'hud-bl', this.radar.canvas, where.el), el('div', 'hud-br', hand.el), el('div', 'hud-bc', prompt.el));
    this.parts = [where, obj, roster, money, stars, counters, feed, hand, prompt, hits];
  }
  update(dt: number) {
    const on = this.core.hudOn && this.g.state === 'playing' && !this.core.stack.has('photo'); this.shown.set(on); if (!on) return;
    this.radar.draw(dt); for (const p of this.parts) p.update(dt);
  }
}

class Place { el = el('div', 'place'); private street = new Txt(el('strong')); private zone = new Txt(el('span')); constructor(private core: UiCore) { this.el.append(this.street.el, this.zone.el); } update() {
    // Phones have no room beside the dial, so a station change borrows this line.
    const c = this.core, st = c.station; if (st && st.age < 4 && c.g.input.device === 'touch' && c.g.player.vehicle) { this.street.set(st.name); this.zone.set('Radio'); return; }
    this.street.set(c.street || c.zone); this.zone.set(c.street ? c.zone : '');
  } }

class Objective {
  el = el('div', 'objective'); private label = new Txt(el('small')); private text = el('p'); private last: string | null = ''; private on = new Cls(this.el, 'on');
  constructor(private core: UiCore) { this.el.setAttribute('aria-live', 'polite'); this.el.append(this.label.el, this.text); }
  update() { const o = this.core.objective, m = this.core.g.missions.active; this.on.set(!!o); this.label.set(m ? clean(m.name, 48) : 'Objective'); if (o !== this.last) { this.last = o; if (o) { this.text.textContent = o; if (this.el.animate && !this.el.closest('.calm')) this.el.animate([{ transform: 'translateX(-12px)', opacity: .3 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' }); } } }
}

/** Who else is here. Rebuilt at most twice a second. */
class Roster {
  el = el('ul', 'roster'); private t = 0; private sig = ''; constructor(private g: Game) {}
  update(dt: number) {
    if ((this.t -= dt) > 0) return; this.t = .5; const n = this.g.net, list = n.active ? [...n.players.values()].slice(0, 12) : [], sig = list.map(p => `${p.id}${p.name}${p.color}${p.stars ?? 0}${p.inVehicle ? 1 : 0}`).join('|'); if (sig === this.sig) return; this.sig = sig;
    this.el.replaceChildren(...list.map(p => { const li = el('li', p.id === n.selfId ? 'me' : ''), sw = el('i'); sw.style.background = safeColour(p.color); li.append(sw, clean(p.name, 20) || 'Player'); if (p.stars) { const b = el('b'); b.append(iconEl('star'), String(Math.min(5, Math.max(0, Math.round(p.stars))))); li.append(b); } return li; }));
  }
}

class Money { el = el('div', 'money'); private v = new Txt(el('span', 'num')); private d = new Txt(el('em')); private show = new Cls(this.d.el, 'on'); private neg = new Cls(this.d.el, 'neg'); constructor(private core: UiCore) { this.el.append(this.d.el, this.v.el); } update() { const c = this.core; this.v.set(cash(c.cash.shown)); const on = c.cashAge < 2.6 && !!c.cashDelta; if (on) this.d.set(cashDelta(c.cashDelta)); this.show.set(on); this.neg.set(c.cashDelta < 0); } }

class Stars {
  el = el('div', 'stars'); private on = new Cls(this.el, 'on'); private lit: Cls[] = []; private search = new Cls(this.el, 'search'); private bar = el('div', 'evade'); private fill = new Prop(this.bar.appendChild(el('i')), 'transform'); private bust = el('div', 'bust', el('span', '', 'Being detained'), el('i')); private bustOn = new Cls(this.bust, 'on'); private bustFill = new Prop(this.bust.lastElementChild as HTMLElement, 'transform'); private bump = 0;
  constructor(private g: Game) { const row = el('div', 'row'); for (let i = 0; i < 5; i++) { const s = iconEl('star'); row.append(s); this.lit.push(new Cls(s, 'lit')); } this.el.append(row, this.bar, this.bust); g.events.on('wanted', e => { if (e.stars > e.prev && row.animate) row.animate([{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' }); this.bump = 1.5; }); }
  update(dt: number) { const w = this.g.wanted; this.bump = Math.max(0, this.bump - dt); this.on.set(w.stars > 0 || this.bump > 0); for (let i = 0; i < 5; i++) this.lit[i].set(i < w.stars); this.search.set(w.state === 'search'); this.fill.set(`scaleX(${(w.state === 'search' ? w.evade : 0).toFixed(2)})`); this.bustOn.set(w.bust > .02); this.bustFill.set(`scaleX(${Math.min(1, w.bust).toFixed(2)})`); }
}

class CounterList {
  el = el('div', 'counters'); private seen = -1; private rows = new Map<string, { root: HTMLElement; label: Txt; value: Txt; bar: Prop; has: Cls; warn: Cls }>(); constructor(private core: UiCore) {}
  update() {
    const c = this.core.counters; if (c.version === this.seen) return; this.seen = c.version;
    for (const [id, r] of this.rows) if (!c.map.has(id)) { r.root.remove(); this.rows.delete(id); }
    for (const [id, v] of c.map) { let r = this.rows.get(id); if (!r) { const label = el('span'), value = el('b', 'num'), bar = el('i'), root = el('div', 'counter', label, value, bar); this.el.append(root); r = { root, label: new Txt(label), value: new Txt(value), bar: new Prop(bar, '--v'), has: new Cls(root, 'bar'), warn: new Cls(root, 'warn') }; this.rows.set(id, r); } r.label.set(v.label); r.value.set(v.value); r.has.set(v.bar !== undefined); if (v.bar !== undefined) r.bar.set(String(Math.max(0, Math.min(1, v.bar || 0)).toFixed(3))); r.warn.set(!!v.warn); }
  }
}

class Feed {
  el = el('div', 'feed'); private seen = -1; private rows = new Map<number, HTMLElement>(); constructor(private core: UiCore) { this.el.setAttribute('role', 'log'); }
  update() {
    const f = this.core.notices; if (f.version === this.seen) return; this.seen = f.version;
    for (const [id, r] of this.rows) if (!f.list.some(n => n.id === id)) { this.rows.delete(id); r.classList.add('out'); setTimeout(() => r.remove(), 260); }
    for (const n of f.list) { const old = this.rows.get(n.id); if (old) { const c = old.querySelector('.times'); if (c) c.textContent = n.count > 1 ? `×${n.count}` : ''; continue; } const body = el('div', 'body', n.title ? el('strong', '', n.title) : null, el('p', '', n.text)), r = el('div', 'note', iconEl(n.icon ?? (n.title ? 'chat' : 'info')), body, el('span', 'times')); this.rows.set(n.id, r); this.el.append(r); }
  }
}

/** Bottom right: the vehicle you drive, or the gadget you hold. */
class InHand {
  el = el('div', 'hand'); private car = new Cls(this.el, 'car'); private speed = new Txt(el('b', 'num')); private unit = new Txt(el('small')); private gear = new Txt(el('span', 'gear')); private name = new Txt(el('span', 'vname')); private dial = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); private needle: SVGPathElement; private rpm = -1; private hp: Prop; private hpLow: Cls; private boost: Cls;
  private gName = new Txt(el('span', 'gname')); private gAmmo = new Txt(el('b', 'num')); private gIcon = el('span', 'gicon'); private gId = ''; private radio = new Txt(el('span', 'radio')); private radioOn: Cls; private strip = el('ol', 'strip'); private stripOn = new Cls(this.strip, 'on'); private stripSig = ''; private vid = 0; private has = new Cls(this.el, 'armed');
  constructor(private g: Game, private core: UiCore) {
    const NS = 'http://www.w3.org/2000/svg', d = 'M6 74V60a44 44 0 0 1 88 0V74', mk = (c: string) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', c); p.setAttribute('pathLength', '100'); this.dial.append(p); return p; };
    this.dial.setAttribute('viewBox', '0 0 100 78'); this.dial.setAttribute('class', 'dial'); mk('bg'); this.needle = mk('fg'); const hp = el('i', 'vhp', el('i')); this.hp = new Prop(hp.firstElementChild as HTMLElement, 'transform'); this.hpLow = new Cls(hp, 'low'); this.radioOn = new Cls(this.radio.el, 'on');
    const speedo = el('div', 'speedo', this.dial as unknown as Node, el('div', 'read', this.speed.el, this.unit.el), this.gear.el); this.boost = new Cls(speedo, 'boost');
    this.el.append(this.strip, this.radio.el, el('div', 'drive', this.name.el, speedo, hp), el('div', 'gadget', el('div', 'gtext', this.gName.el, this.gAmmo.el), this.gIcon));
  }
  update() {
    const { g, core } = this, v = g.player.vehicle; this.car.set(!!v);
    const st = core.station; this.radioOn.set(!!st && st.age < 4 && !!v); if (st) this.radio.set(st.name);
    if (v) { const m = g.settings.metric; this.speed.set(String(speed(v.speed, m))); this.unit.set(speedUnit(m)); this.name.set(v.spec.name); this.gear.set(/^(bicycle|ebike|scooter|skateboard|cart)$/.test(v.spec.cls) ? '' : v.speed < -.5 ? 'R' : String(Math.max(1, v.gear || 1))); const r = Math.round(Math.max(0, Math.min(1, v.rpm)) * 60) / 60; if (r !== this.rpm) { this.rpm = r; this.needle.setAttribute('stroke-dasharray', `${(r * 100).toFixed(1)} 200`); } this.hp.set(`scaleX(${Math.max(0, v.health).toFixed(2)})`); this.hpLow.set(v.health < .35); this.boost.set(v.controls.boost); }
    else { const id = g.gadgets.current, d = g.gadgets.defs.find(q => q.id === id); this.has.set(!!d); if (d) { this.gName.set(d.name); const n = g.gadgets.owned[id]; this.gAmmo.set(Number.isFinite(n) && d.maxAmmo > 0 ? `${n}` : ''); if (this.gId !== id) { this.gId = id; this.gIcon.replaceChildren(iconEl(d.icon || d.id)); } } }
    this.gadgets();
  }
  /** Hold Tab: everything you carry, with number keys to pick. */
  private gadgets() {
    const { g } = this, i = g.input, open = i.down('wheel') && g.gadgets.defs.length > 0; this.stripOn.set(open); if (!open) return;
    const own = g.gadgets.defs.filter(d => g.gadgets.owned[d.id] !== undefined), sig = own.map(d => `${d.id}:${g.gadgets.owned[d.id]}`).join() + g.gadgets.current;
    if (sig !== this.stripSig) { this.stripSig = sig; this.strip.replaceChildren(...own.map((d, k) => { const li = el('li', d.id === g.gadgets.current ? 'cur' : '', el('kbd', 'cap', String((k + 1) % 10)), iconEl(d.icon || d.id), el('span', '', d.name), el('b', 'num', d.maxAmmo > 0 ? String(g.gadgets.owned[d.id]) : '')); return li; })); }
    if (i.digit > 0 && own[i.digit - 1]) g.gadgets.select(own[i.digit - 1].id);
  }
}

class PromptLine {
  el = el('div', 'prompts'); private p = el('div', 'prompt'); private t = el('div', 'tip'); private pOn = new Cls(this.p, 'on'); private tOn = new Cls(this.t, 'on'); private sig = ''; private tsig = '';
  constructor(private g: Game, private core: UiCore) { this.el.append(this.t, this.p); this.t.setAttribute('role', 'status'); this.p.addEventListener('pointerdown', e => { e.preventDefault(); this.tap(); }); }
  /** Touch: the prompt is the button. Held for a few frames so fixed-step readers see it too. */
  private tap() { const k = this.core.help.prompt?.key?.toUpperCase(), a = k && BINDS.find(b => b.key.toUpperCase() === k && b.where !== 'vehicle')?.action; if (!a) return; const i = this.g.input; i.press(a, 'prompt', true); setTimeout(() => i.press(a, 'prompt', false), 90); }
  update() {
    const { help } = this.core, d = this.g.input.device as Device, v = !!this.g.player.vehicle, p = help.prompt; this.pOn.set(!!p); this.tOn.set(!!help.tip);
    if (p) { const s = d + v + p.key + p.text; if (s !== this.sig) { this.sig = s; const k = p.key ? glyph(p.key, d, v) : ''; this.p.replaceChildren(...(d === 'touch' ? [iconEl(v ? 'door' : 'hand')] : k ? [cap(k)] : []), el('span', '', p.text)); } }
    if (help.tip) { const s = d + v + help.tip; if (s !== this.tsig) { this.tsig = s; this.t.replaceChildren(...segments(help.tip).map(q => { if ('text' in q) return document.createTextNode(q.text); if (d === 'touch') { const t = touchKey(q.key, v); return 'icon' in t ? el('kbd', 'cap', iconEl(t.icon)) : document.createTextNode(t.text); } const k = glyph(q.key, d, v); return k ? cap(k) : document.createTextNode(q.key); })); } }
  }
}

/** Damage direction arcs and the low-health edge. */
class Hits {
  el = el('div', 'hits'); private arcs = [0, 1, 2, 3].map(() => { const e = el('i', 'hit'); this.el.append(e); return { e, x: 0, z: 0, t: 0, rot: new Prop(e, 'transform'), op: new Prop(e, 'opacity') }; }); private low = el('i', 'edge'); private lowOp = new Prop(this.low, 'opacity'); private next = 0; private seen = 0; constructor(private g: Game, private core: UiCore) { this.el.append(this.low); }
  update(dt: number) {
    const { g, core } = this, P = g.player.pos, yaw = g.player.camera.yaw; for (const h of core.hits) if (h.id > this.seen) { this.seen = h.id; const a = this.arcs[this.next++ % 4]; a.x = h.angleFrom.x; a.z = h.angleFrom.z; a.t = 1.4; }
    for (const a of this.arcs) { if (a.t <= 0) { a.op.set('0'); continue; } a.t -= dt; const h = Math.atan2(a.z - P.z, a.x - P.x) - yaw; a.rot.set(`rotate(${h.toFixed(2)}rad)`); a.op.set(Math.min(1, Math.max(0, a.t)).toFixed(2)); }
    const hp = g.player.char?.health ?? 100; this.lowOp.set(hp < 30 ? (.35 + (30 - hp) / 60).toFixed(2) : '0');
  }
}
