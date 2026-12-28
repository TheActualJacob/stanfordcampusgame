export type Action = 'jump' | 'sprint' | 'crouch' | 'enter' | 'interact' | 'attack' | 'aim' | 'wheel' | 'nextGadget' | 'prevGadget' | 'handbrake' | 'horn' | 'siren' | 'lights' | 'boost' | 'camera' | 'lookBack' | 'radio' | 'map' | 'phone' | 'pause' | 'chat' | 'emote' | 'reset' | 'ui_up' | 'ui_down' | 'ui_left' | 'ui_right' | 'ui_ok' | 'ui_back' | 'debug';
/** Keyboard/mouse layout. On foot and in vehicles share physical keys; each consumer reads its own actions. */
const KEYS: Record<string, Action[]> = {
  Space: ['jump', 'handbrake'], ShiftLeft: ['sprint', 'boost'], ShiftRight: ['sprint', 'boost'], ControlLeft: ['crouch'], KeyC: ['lookBack'], KeyF: ['enter'], KeyE: ['interact', 'horn'], KeyH: ['lights'], KeyB: ['siren', 'emote'], KeyV: ['camera'], Tab: ['wheel'], KeyQ: ['radio'],
  KeyM: ['map'], KeyP: ['phone'], Escape: ['pause', 'ui_back'], KeyT: ['chat'], KeyR: ['reset'], ArrowUp: ['ui_up'], ArrowDown: ['ui_down'], ArrowLeft: ['ui_left'], ArrowRight: ['ui_right'], Enter: ['ui_ok'], Backspace: ['ui_back'], BracketRight: ['nextGadget'], BracketLeft: ['prevGadget'], F3: ['debug'], Mouse0: ['attack'], Mouse2: ['aim'], Mouse1: ['camera'],
};
/** Standard gamepad mapping. */
const PAD: Record<number, Action[]> = { 0: ['jump', 'handbrake', 'ui_ok'], 1: ['interact', 'ui_back'], 2: ['attack'], 3: ['enter'], 4: ['wheel'], 5: ['sprint', 'boost', 'nextGadget'], 6: ['aim'], 7: ['attack'], 8: ['map'], 9: ['pause'], 10: ['horn', 'crouch'], 11: ['lookBack'], 12: ['phone', 'ui_up'], 13: ['camera', 'ui_down'], 14: ['radio', 'ui_left'], 15: ['lights', 'ui_right'] };
export class Input {
  private held = new Map<Action, Set<string>>(); private edge = new Set<Action>(); private rel = new Set<Action>(); private keys = new Set<string>();
  /** Accumulated look delta (radians-ish, sensitivity applied) for this frame. */ lookX = 0; lookY = 0; wheel = 0; device: 'kbm' | 'pad' | 'touch' = 'kbm'; sensitivity = 1; invertY = false;
  /** Virtual (touch) axes, set by the UI. */ virtual = { moveX: 0, moveY: 0, throttle: 0, brake: 0, active: false };
  private pad = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 }; private padPrev: boolean[] = [];
  /** When true, gameplay actions read as idle (menus, chat). ui_* and pause still fire. */ blocked = false;
  /** Raw keydown listeners for UI (return true to swallow). */ rawKey: ((e: KeyboardEvent) => boolean | void)[] = [];
  constructor(private el: HTMLElement) {
    addEventListener('keydown', e => { for (const f of this.rawKey) if (f(e)) return; const t = e.target as HTMLElement; if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return; if (e.metaKey || e.altKey) return; if (e.repeat) { if (KEYS[e.code]) e.preventDefault(); return; } this.device = 'kbm'; this.keys.add(e.code); this.set(e.code, true); if (KEYS[e.code] || /^Arrow|^Key[WASD]$/.test(e.code)) e.preventDefault(); if (/^Digit\d$/.test(e.code)) this.digit = +e.code[5]; });
    addEventListener('keyup', e => { this.keys.delete(e.code); this.set(e.code, false); });
    addEventListener('blur', () => { this.keys.clear(); for (const s of this.held.values()) s.clear(); });
    el.addEventListener('mousedown', e => { this.device = 'kbm'; if (!this.locked && this.wantLock) this.lock(); this.set('Mouse' + e.button, true); }); addEventListener('mouseup', e => this.set('Mouse' + e.button, false)); el.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { if (this.locked && Math.abs(e.movementX) < 400) this.look(e.movementX * .0022, e.movementY * .0022); });
    el.addEventListener('wheel', e => { this.wheel += Math.sign(e.deltaY); if (this.locked) this.fire(e.deltaY > 0 ? 'nextGadget' : 'prevGadget'); }, { passive: true });
  }
  /** Number key pressed this frame (0-9) or -1. */ digit = -1;
  wantLock = false; get locked() { return document.pointerLockElement === this.el; }
  lock() { try { (this.el.requestPointerLock as any)?.call(this.el)?.catch?.(() => {}); } catch { /* unsupported */ } } unlock() { if (this.locked) document.exitPointerLock(); }
  look(dx: number, dy: number) { this.lookX += dx * this.sensitivity; this.lookY += dy * this.sensitivity * (this.invertY ? -1 : 1); }
  private set(src: string, on: boolean) { for (const a of KEYS[src] ?? []) this.press(a, src, on); }
  /** Press/release an action from any source (touch UI uses this). */
  press(a: Action, src: string, on: boolean) { let s = this.held.get(a); if (!s) this.held.set(a, (s = new Set())); if (on) { if (!s.size) this.edge.add(a); s.add(src); } else if (s.delete(src) && !s.size) this.rel.add(a); }
  private fire(a: Action) { this.edge.add(a); }
  private free(a: Action) { return /^ui_|^pause|^chat|^debug|^map|^phone/.test(a); }
  down(a: Action) { return (!this.blocked || this.free(a)) && !!this.held.get(a)?.size; }
  /** True during the one rendered frame in which it was pressed. Read in update()/late(), not fixed(). */ pressed(a: Action) { return (!this.blocked || this.free(a)) && this.edge.has(a); }
  released(a: Action) { return this.rel.has(a); } key(code: string) { return !this.blocked && this.keys.has(code); }
  /** -1..1 strafe / steer (right positive). */
  get moveX() { if (this.blocked) return 0; const k = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0); return Math.max(-1, Math.min(1, k + this.pad.lx + this.virtual.moveX)); }
  /** -1..1 forward positive. */
  get moveY() { if (this.blocked) return 0; const k = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0); return Math.max(-1, Math.min(1, k - this.pad.ly + this.virtual.moveY)); }
  get throttle() { if (this.blocked) return 0; return Math.min(1, (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) + this.pad.rt + this.virtual.throttle); }
  get brake() { if (this.blocked) return 0; return Math.min(1, (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) + this.pad.lt + this.virtual.brake); }
  poll(dt: number) {
    const p = navigator.getGamepads?.().find(q => q?.connected && q.mapping === 'standard'); if (!p) return; const dz = (v: number) => (Math.abs(v) < .14 ? 0 : (v - Math.sign(v) * .14) / .86); this.pad = { lx: dz(p.axes[0]), ly: dz(p.axes[1]), rx: dz(p.axes[2]), ry: dz(p.axes[3]), lt: p.buttons[6]?.value ?? 0, rt: p.buttons[7]?.value ?? 0 };
    if (this.pad.rx || this.pad.ry) this.look(this.pad.rx * Math.abs(this.pad.rx) * 3.2 * dt, this.pad.ry * Math.abs(this.pad.ry) * 2.2 * dt); if (Object.values(this.pad).some(v => Math.abs(v) > .2)) this.device = 'pad';
    p.buttons.forEach((b, i) => { if (b.pressed !== !!this.padPrev[i]) { this.padPrev[i] = b.pressed; if (b.pressed) this.device = 'pad'; for (const a of PAD[i] ?? []) this.press(a, 'pad' + i, b.pressed); } });
  }
  rumble(strong: number, weak: number, ms: number) { if (this.device === 'pad') (navigator.getGamepads?.().find(q => q?.connected) as any)?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch?.(() => {}); }
  /** Engine calls this at the end of each frame. */ endFrame() { this.edge.clear(); this.rel.clear(); this.lookX = this.lookY = this.wheel = 0; this.digit = -1; }
}
