import type { Action } from '../../core/input';
import type { Game } from '../../core/types';
import type { UiCore } from '../core';
import { Cls, Txt, el, iconEl } from '../dom';
import { steer, stick } from '../logic/stick';
import { gadgetIcon } from '../logic/words';
import type { Screen } from '../core';

interface Def { id: string; icon: string; label: string; act?: Action; pedal?: 'throttle' | 'brake'; when: 'foot' | 'vehicle' | 'both'; cls: string; /** press toggles hold */ latch?: boolean; show?(g: Game): boolean }
const armed = (g: Game) => g.gadgets.defs.some(d => g.gadgets.owned[d.id] !== undefined);
const BUTTONS: Def[] = [
  { id: 'jump', icon: 'jump', label: 'Jump', act: 'jump', when: 'foot', cls: 'b1' }, { id: 'attack', icon: 'wave', label: 'Wave or use gadget', act: 'attack', when: 'foot', cls: 'b2 big' }, { id: 'aim', icon: 'throw', label: 'Aim', act: 'aim', when: 'foot', cls: 'b3', latch: true }, { id: 'enter', icon: 'car', label: 'Get in', act: 'enter', when: 'foot', cls: 'b4', show: g => !!g.player.char && !!g.vehicles.nearest(g.player.char.pos, 5, v => !v.wrecked) }, { id: 'next', icon: 'balloon', label: 'Next gadget', act: 'nextGadget', when: 'foot', cls: 'b5', show: armed },
  { id: 'gas', icon: 'up', label: 'Accelerate', pedal: 'throttle', when: 'vehicle', cls: 'b2 big' }, { id: 'brake', icon: 'down', label: 'Brake and reverse', pedal: 'brake', when: 'vehicle', cls: 'b1 big' }, { id: 'hand', icon: 'brake', label: 'Handbrake', act: 'handbrake', when: 'vehicle', cls: 'b3' }, { id: 'boost', icon: 'bolt', label: 'Boost', act: 'boost', when: 'vehicle', cls: 'b8' }, { id: 'exit', icon: 'door', label: 'Get out', act: 'enter', when: 'vehicle', cls: 'b4' }, { id: 'horn', icon: 'horn', label: 'Horn', act: 'horn', when: 'vehicle', cls: 'b5' }, { id: 'station', icon: 'radio', label: 'Next station', act: 'radio', when: 'vehicle', cls: 'b6', show: g => g.audio.stations.length > 0 }, { id: 'flip', icon: 'wrench', label: 'Flip vehicle', act: 'reset', when: 'vehicle', cls: 'b7', show: g => { const v = g.player.vehicle; return !!v && !v.grounded && Math.abs(v.speed) < 2; } },
];

/** Thumb controls. The left half is a floating stick, the right half looks around, buttons follow the situation. */
export class Touch {
  /** Buttons go over the HUD; the pad goes under it, so an on-screen prompt can still be tapped. */
  readonly el = el('div', 'touch'); readonly pad = el('div', 'tpad'); private on = new Cls(this.el, 'on'); private padOn = new Cls(this.pad, 'on'); private ammo = new Txt(el('b', 'ammo num')); private useBtn: HTMLElement | null = null; private gadgetIcon = ''; private base = el('i', 'tbase'); private knob = el('i', 'tknob'); private stickId = -1; private ox = 0; private oy = 0; private lookId = -1; private lx = 0; private ly = 0; private sprint = false; private btns: { d: Def; e: HTMLButtonElement; on: Cls }[] = []; private slow = 0; private held = new Map<number, () => void>(); private latched = new Set<Action>(); private active = false; private lastTap = 0;
  constructor(private g: Game, private core: UiCore, open: (s: Screen) => void) {
    this.base.append(this.knob); this.pad.append(this.base); this.pad.addEventListener('contextmenu', e => e.preventDefault());
    for (const d of BUTTONS) { const e = this.button(d.icon, d.label, d.cls); this.press(e, down => this.fire(d, down, e)); this.btns.push({ d, e, on: new Cls(e, 'show') }); this.el.append(e); if (d.id === 'attack') { e.append(this.ammo.el); this.useBtn = e; } }
    const top = el('div', 'ttop'); for (const [icon, label, s] of [['pause', 'Pause', 'pause'], ['map', 'Map', 'map'], ['phone', 'Phone', 'phone'], ['chat', 'Chat', 'chat']] as const) { const b = this.button(icon, label, `tm t-${s}`); b.addEventListener('click', () => open(s)); top.append(b); } const cam = this.button('eye', 'Change camera', 'tm t-cam'); this.press(cam, d => g.input.press('camera', 'touch', d)); top.append(cam); this.el.append(top);
    const p = this.pad; p.addEventListener('pointerdown', this.down); p.addEventListener('pointermove', this.move); p.addEventListener('pointerup', this.up); p.addEventListener('pointercancel', this.up); p.addEventListener('lostpointercapture', this.up);
    this.el.addEventListener('contextmenu', e => e.preventDefault()); core.stack.changed.on(() => { if (core.stack.captured) this.release(); });
  }
  private button(icon: string, label: string, cls: string) { const b = el('button', `tb ${cls}`, iconEl(icon)); b.type = 'button'; b.setAttribute('aria-label', label); b.tabIndex = -1; return b; }
  private press(b: HTMLElement, f: (down: boolean) => void) {
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.g.input.device = 'touch'; b.classList.add('down'); f(true); this.held.set(e.pointerId, () => { b.classList.remove('down'); f(false); }); });
    const end = (e: PointerEvent) => { const h = this.held.get(e.pointerId); if (h) { this.held.delete(e.pointerId); h(); } }; b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('lostpointercapture', end);
  }
  private fire(d: Def, down: boolean, e: HTMLElement) {
    const i = this.g.input; if (d.pedal) { i.virtual[d.pedal] = down ? 1 : 0; return; }
    if (d.latch) { if (!down) return; const a = d.act!, on = !this.latched.has(a); if (on) this.latched.add(a); else this.latched.delete(a); i.press(a, 'touch', on); e.classList.toggle('lit', on); return; }
    i.press(d.act!, 'touch', down);
  }
  private down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && this.g.input.device !== 'touch') return; e.preventDefault(); this.g.input.device = 'touch'; if (this.core.letterbox) { this.core.subs.skip(); return; } // a scene: a tap anywhere goes on
    this.pad.setPointerCapture(e.pointerId);
    if (e.clientX < innerWidth * .44 && this.stickId < 0 && e.clientY > innerHeight * .22) { this.stickId = e.pointerId; const r = this.radius, m = r + 8; this.ox = Math.max(m, e.clientX); this.oy = Math.min(innerHeight - m, e.clientY); this.base.style.transform = `translate(${this.ox}px,${this.oy}px)`; this.base.classList.add('on'); this.steer(e); }
    else if (this.lookId < 0) { this.lookId = e.pointerId; this.lx = e.clientX; this.ly = e.clientY; const now = performance.now(); if (now - this.lastTap < 280 && this.g.player.vehicle) { this.g.input.press('lookBack', 'touch', true); } this.lastTap = now; }
  };
  private get radius() { return 54 * this.core.unit * this.core.prefs.touchSize; }
  private steer(e: PointerEvent) { const s = stick(e.clientX - this.ox, e.clientY - this.oy, this.radius), v = this.g.input.virtual, car = !!this.g.player.vehicle; this.knob.style.transform = `translate(${s.knobX}px,${s.knobY}px)`; v.moveX = car ? steer(s.x) : s.x; v.moveY = car ? 0 : s.y; const run = s.sprint && !car; if (run !== this.sprint) { this.sprint = run; this.base.classList.toggle('run', run); this.g.input.press('sprint', 'touch', run); } }
  private move = (e: PointerEvent) => { if (e.pointerId === this.stickId) this.steer(e); else if (e.pointerId === this.lookId) { const k = 5.2 / Math.min(1100, Math.max(innerWidth, innerHeight)); this.g.input.look((e.clientX - this.lx) * k, (e.clientY - this.ly) * k); this.lx = e.clientX; this.ly = e.clientY; } };
  private up = (e: PointerEvent) => { if (e.pointerId === this.stickId) this.dropStick(); else if (e.pointerId === this.lookId) { this.lookId = -1; this.g.input.press('lookBack', 'touch', false); } };
  private dropStick() { this.stickId = -1; this.base.classList.remove('on', 'run'); const v = this.g.input.virtual; v.moveX = v.moveY = 0; if (this.sprint) { this.sprint = false; this.g.input.press('sprint', 'touch', false); } }
  /** The big button wears the gadget in hand and what is left of it. */
  private gadget() { const G = this.g.gadgets, d = G.defs.find(q => q.id === G.current), icon = d ? gadgetIcon(d) : 'wave', n = d && d.maxAmmo > 0 ? G.owned[d.id] : undefined; this.ammo.set(Number.isFinite(n) ? String(n) : ''); if (icon !== this.gadgetIcon && this.useBtn) { this.gadgetIcon = icon; this.useBtn.querySelector('svg')?.replaceWith(iconEl(icon)); } }
  /** Let go of everything: a menu opened, or the device changed. */
  release() { this.dropStick(); this.lookId = -1; this.g.input.press('lookBack', 'touch', false); for (const h of [...this.held.values()]) h(); this.held.clear(); for (const a of this.latched) this.g.input.press(a, 'touch', false); this.latched.clear(); this.el.querySelectorAll('.lit').forEach(b => b.classList.remove('lit')); const v = this.g.input.virtual; v.throttle = v.brake = 0; }

  update(dt: number) {
    const { g } = this, show = g.input.device === 'touch' && g.state === 'playing' && !this.core.stack.captured; this.on.set(show); this.padOn.set(show); if (show !== this.active) { this.active = show; if (!show) this.release(); } g.input.virtual.active = show; if (!show) return;
    if ((this.slow -= dt) > 0) return; this.slow = .12; const car = !!g.player.vehicle; if (!car) g.input.virtual.throttle = g.input.virtual.brake = 0; else g.input.virtual.moveY = 0;
    if (!car) this.gadget();
    for (const b of this.btns) b.on.set((b.d.when === 'both' || (b.d.when === 'vehicle') === car) && (!b.d.show || b.d.show(g)));
  }
}
