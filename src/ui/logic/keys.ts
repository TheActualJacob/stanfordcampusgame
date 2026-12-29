import type { Action } from '../../core/input';
import { bindings } from './bindings';
/** Key names, prompt parsing and per-device glyphs. Must match KEYS and PAD in core/input.ts. */
export type Device = 'kbm' | 'pad' | 'touch';

interface Bind { action: Action; label: string; key: string; pad: string; where: 'foot' | 'vehicle' | 'both' }
export const BINDS: Bind[] = [
  { action: 'jump', label: 'Jump', key: 'Space', pad: 'A', where: 'foot' },
  { action: 'sprint', label: 'Sprint', key: 'Shift', pad: 'RB', where: 'foot' },
  { action: 'crouch', label: 'Crouch', key: 'Ctrl', pad: 'L3', where: 'foot' },
  { action: 'interact', label: 'Interact', key: 'E', pad: 'B', where: 'foot' },
  { action: 'enter', label: 'Get in or out', key: 'F', pad: 'Y', where: 'both' },
  { action: 'attack', label: 'Wave or use gadget', key: 'Left click', pad: 'RT', where: 'foot' },
  { action: 'aim', label: 'Aim', key: 'Right click', pad: 'LT', where: 'foot' },
  { action: 'wheel', label: 'Show gadgets (hold)', key: 'Tab', pad: 'LB', where: 'both' },
  { action: 'emote', label: 'Emote', key: 'B', pad: '', where: 'foot' },
  { action: 'handbrake', label: 'Handbrake', key: 'Space', pad: 'A', where: 'vehicle' },
  { action: 'boost', label: 'Boost', key: 'Shift', pad: 'RB', where: 'vehicle' },
  { action: 'horn', label: 'Horn', key: 'E', pad: 'L3', where: 'vehicle' },
  { action: 'lights', label: 'Headlights', key: 'H', pad: 'D-pad right', where: 'vehicle' },
  { action: 'siren', label: 'Siren', key: 'B', pad: '', where: 'vehicle' },
  { action: 'radio', label: 'Change station', key: 'Q', pad: 'D-pad left', where: 'vehicle' },
  { action: 'reset', label: 'Flip vehicle', key: 'R', pad: '', where: 'vehicle' },
  { action: 'camera', label: 'Change camera', key: 'V', pad: 'D-pad down', where: 'both' },
  { action: 'lookBack', label: 'Look back', key: 'C', pad: 'R3', where: 'both' },
  { action: 'map', label: 'Map', key: 'M', pad: 'View', where: 'both' },
  { action: 'phone', label: 'Phone', key: 'P', pad: 'D-pad up', where: 'both' },
  { action: 'chat', label: 'Chat', key: 'T', pad: '', where: 'both' },
  { action: 'pause', label: 'Pause', key: 'Esc', pad: 'Menu', where: 'both' },
];
/** Extra keyboard rows with no single action behind them. */
export const MOVE_KEYS = { foot: { label: 'Walk', key: 'W A S D', pad: 'Left stick' }, vehicle: { label: 'Accelerate, brake, steer', key: 'W A S D', pad: 'RT, LT, left stick' } };

/** On touch a key becomes the icon on the matching button, or words when there is no button. */
const TOUCH: Record<string, string> = { E: 'hand', F: 'car', Space: 'jump', M: 'map', P: 'phone', V: 'eye', Q: 'radio', R: 'wrench', T: 'chat', Esc: 'pause' };
const TOUCH_WORDS: Record<string, string> = { Shift: 'the stick all the way', Mouse: 'the right side of the screen', Look: 'the right side of the screen', Move: 'the left side of the screen' };
export function touchKey(key: string, vehicle = false): { icon: string } | { text: string } {
  const up = title(norm(key)); if (/^(left )?click$/i.test(up)) return { icon: 'wave' }; if (/^right click$/i.test(up)) return { icon: 'throw' };
  if (vehicle && up === 'Space') return { icon: 'brake' }; if (vehicle && up === 'E') return { icon: 'horn' }; if (vehicle && up === 'F') return { icon: 'door' }; if (vehicle && up === 'Shift') return { icon: 'bolt' };
  return TOUCH[up] ? { icon: TOUCH[up] } : { text: TOUCH_WORDS[up] ?? up };
}
const title = (k: string) => k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1).toLowerCase();
const norm = (k: string) => k.trim().replace(/^escape$/i, 'Esc').replace(/^control$/i, 'Ctrl').replace(/^spacebar$/i, 'Space').replace(/^enter$/i, 'Enter');
const KNOWN = new Set([...BINDS.map(b => b.key.toLowerCase()), 'enter', 'w', 'a', 's', 'd', 'g', 'x', 'z', 'l', 'n', 'k', 'j', 'click', 'mouse', 'move', 'look']);
const isKey = (k: string) => KNOWN.has(norm(k).toLowerCase());

/** Key name as written in prompts → the physical key the game reads. */
const codeOf = (k: string): string | null => (/^[A-Z]$/.test(k) ? 'Key' + k : { Space: 'Space', Shift: 'ShiftLeft', Ctrl: 'ControlLeft', Tab: 'Tab', 'Left click': 'Mouse0', Click: 'Mouse0', 'Right click': 'Mouse2' }[k] ?? null);

/** Glyph for a keyboard key on the device in use, as the player has bound it. `vehicle` disambiguates shared keys. */
export function glyph(key: string, device: Device, vehicle = false): string {
  const k = norm(key), up = title(k);
  if (device === 'kbm') { const c = codeOf(up); return c ? bindings.name(bindings.key(c)) : up; }
  if (device === 'touch') return '';
  const m = BINDS.filter(b => b.key.toLowerCase() === k.toLowerCase());
  // "E" prompts inside a vehicle still come from the interact action (pad B), not the horn.
  const b = m.find(q => q.action === 'interact') ?? m.find(q => q.where === (vehicle ? 'vehicle' : 'foot')) ?? m[0];
  return k.toLowerCase() === 'enter' ? 'A' : b?.pad || up;
}

/** Movement and looking are several keys, or none: what to show for [Move] and [Look]. Null for ordinary keys. */
export function manyKeys(key: string, device: Device): { keys: string[] } | { text: string } | null {
  const k = key.toLowerCase(); if (k !== 'move' && k !== 'look') return null; if (device === 'touch') return { text: TOUCH_WORDS[k === 'move' ? 'Move' : 'Look'] };
  if (device === 'pad') return { keys: [k === 'move' ? 'Left stick' : 'Right stick'] }; return k === 'look' ? { text: 'the mouse' } : { keys: ['W', 'A', 'S', 'D'].map(q => glyph(q, 'kbm')) };
}
export interface Prompt { key: string | null; text: string }
/** "E: Order a latte", "E — Order a latte", "[E] Order a latte" → key + label. */
export function parsePrompt(s: string): Prompt {
  const m = /^\s*(?:\[([^\]]{1,12})\]\s*[:\-–—]?|([A-Za-z]{1,6})\s*(?::|\s[\-–—]))\s+(.+)$/s.exec(s);
  if (m && isKey(m[1] ?? m[2])) return { key: norm(m[1] ?? m[2]), text: m[3] };
  return { key: null, text: s };
}
/**
 * Texts from other systems name keys in plain words ("Walk with WASD. Press F ..."). Turns those into [F] tokens, so they show the
 * player's own key, button or thumb control. Leaves everything else alone.
 */
export const markKeys = (s: string) => s.replace(/(?<!\[)\bWASD\b(?!\])/g, '[Move]').replace(/\b([Pp]ress(?:ing)?|[Hh]old(?:ing)?|[Tt]ap|[Uu]se) (interact|[A-Z]|Space|Shift|Ctrl|Tab)(?=[\s.,;:!?)]|$)/g, (all, w: string, k: string) => (k === 'interact' ? `${w} [E]` : isKey(k) ? `${w} [${k}]` : all));
export type Seg = { key: string } | { text: string };
/** Splits "[Shift] to sprint, [Space] to jump" into key caps and text. */
export function segments(s: string): Seg[] {
  const o: Seg[] = []; let at = 0;
  for (const m of s.matchAll(/\[([^\]]{1,12})\]/g)) {
    if (!isKey(m[1])) continue;
    if (m.index > at) o.push({ text: s.slice(at, m.index) });
    o.push({ key: norm(m[1]) }); at = m.index + m[0].length;
  }
  if (at < s.length) o.push({ text: s.slice(at) });
  return o;
}
