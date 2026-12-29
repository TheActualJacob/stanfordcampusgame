/**
 * Rebindable keys. The game reads fixed physical codes (KEYS in core/input.ts, called canonical here); a binding says which
 * key the player presses for one of them. `remap.ts` translates events, so no other system has to know. No DOM in here.
 */
export interface Slot { code: string; label: string; group: 'move' | 'act' | 'open' }
export const SLOTS: Slot[] = [
  { code: 'KeyW', label: 'Forward, accelerate', group: 'move' }, { code: 'KeyS', label: 'Back, brake', group: 'move' }, { code: 'KeyA', label: 'Left', group: 'move' }, { code: 'KeyD', label: 'Right', group: 'move' },
  { code: 'Space', label: 'Jump, handbrake', group: 'move' }, { code: 'ShiftLeft', label: 'Sprint, boost', group: 'move' }, { code: 'ControlLeft', label: 'Crouch', group: 'move' },
  { code: 'KeyE', label: 'Interact, horn', group: 'act' }, { code: 'KeyF', label: 'Get in or out', group: 'act' }, { code: 'Mouse0', label: 'Wave or use gadget', group: 'act' }, { code: 'Mouse2', label: 'Aim', group: 'act' }, { code: 'Tab', label: 'Show gadgets', group: 'act' },
  { code: 'BracketRight', label: 'Next gadget', group: 'act' }, { code: 'BracketLeft', label: 'Previous gadget', group: 'act' }, { code: 'KeyB', label: 'Emote, siren', group: 'act' }, { code: 'KeyH', label: 'Headlights', group: 'act' }, { code: 'KeyR', label: 'Flip vehicle', group: 'act' }, { code: 'KeyQ', label: 'Change station', group: 'act' },
  { code: 'KeyV', label: 'Change camera', group: 'open' }, { code: 'KeyC', label: 'Look back', group: 'open' }, { code: 'KeyM', label: 'Map', group: 'open' }, { code: 'KeyP', label: 'Phone', group: 'open' }, { code: 'KeyT', label: 'Chat', group: 'open' },
];
const DEFAULTS = new Set(SLOTS.map(s => s.code));
const ALLOWED = /^(Key[A-Z]|Space|Tab|CapsLock|Shift(Left)|Control(Left)|Backquote|Minus|Equal|Bracket(Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|Intl\w+|Numpad(?!Enter)\w+|Insert|Delete|Home|End|PageUp|PageDown|Mouse[0-4])$/;
/** Left and right Shift and Ctrl count as one key, as in the core layout. */
export const sameKey = (code: string) => (code === 'ShiftRight' ? 'ShiftLeft' : code === 'ControlRight' ? 'ControlLeft' : code);
export const canBind = (code: string) => ALLOWED.test(sameKey(code));

export class Bindings {
  /** canonical code → the key the player chose. Only changes are kept. */ private to: Record<string, string> = {}; version = 0; /** Printed letters of the player's own keyboard, when the browser tells. */ layout: { get(code: string): string | undefined } | null = null;
  get changed() { return Object.keys(this.to).length > 0; }
  key(canonical: string) { return this.to[canonical] ?? canonical; }
  /** What a pressed key means to the game: a canonical code, or null when its old job moved elsewhere. Keys without a job pass through. */
  meaning(pressed: string): string | null { const p = sameKey(pressed); for (const c of DEFAULTS) if (this.key(c) === p) return p === sameKey(c) && !this.to[c] ? pressed : c; return DEFAULTS.has(p) ? null : pressed; }
  slotOf(pressed: string): Slot | null { const p = sameKey(pressed); return SLOTS.find(s => this.key(s.code) === p) ?? null; }
  /** Gives a job a new key. If that key had a job, the two swap, so nothing is ever left without a key. Returns the job that moved. */
  set(canonical: string, pressed: string): Slot | null {
    const p = sameKey(pressed); if (!DEFAULTS.has(canonical) || !canBind(p)) return null; const old = this.key(canonical), other = this.slotOf(p); if (old === p) return null;
    this.put(canonical, p); if (other) this.put(other.code, old); this.version++; return other;
  }
  private put(c: string, k: string) { if (c === k) delete this.to[c]; else this.to[c] = k; }
  reset() { this.to = {}; this.version++; }
  save(): Record<string, string> { return { ...this.to }; }
  /** Accepts only what makes sense: known jobs, allowed keys, one key per job. Anything else falls back to the defaults. */
  load(v: unknown) {
    const n: Record<string, string> = {}; if (v && typeof v === 'object') for (const [c, k] of Object.entries(v)) if (DEFAULTS.has(c) && typeof k === 'string' && canBind(k) && sameKey(k) !== c) n[c] = sameKey(k);
    const all = [...DEFAULTS].map(c => n[c] ?? c), ok = new Set(all).size === all.length, next = ok ? n : {}; if (JSON.stringify(next) !== JSON.stringify(this.to)) { this.to = next; this.version++; }
  }
  /** Name printed on a key. */
  name(code: string): string {
    const c = sameKey(code), own = /^(Key|Bracket|Semicolon|Quote|Comma|Period|Slash|Backquote|Minus|Equal|Backslash|Intl)/.test(c) ? this.layout?.get(c) : undefined; if (own?.trim()) return own.toUpperCase();
    return NAMES[c] ?? c.replace(/^Key/, '').replace(/^Numpad/, 'Num ').replace(/^Digit/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
  }
}
const NAMES: Record<string, string> = { ShiftLeft: 'Shift', ControlLeft: 'Ctrl', CapsLock: 'Caps', Escape: 'Esc', Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`', Minus: '-', Equal: '=', PageUp: 'Page up', PageDown: 'Page down' };
/** The one set of bindings in use. */
export const bindings = new Bindings();
