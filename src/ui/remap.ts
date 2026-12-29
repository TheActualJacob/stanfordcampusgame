import type { Game } from '../core/types';
import type { UiCore } from './core';
import { bindings, sameKey } from './logic/bindings';
/**
 * Makes rebound keys work everywhere without other systems knowing: the pressed key's event is stopped before the game sees it
 * and sent again as the key the game listens for (src/core/input.ts). Menus and text fields always get the real keys.
 */
export function installRemap(g: Game, core: UiCore, canvas: HTMLElement) {
  const own = new WeakSet<Event>(), down = new Map<string, string>();
  const send = (code: string, on: boolean) => {
    const mouse = /^Mouse(\d)$/.exec(code), o = { bubbles: true, cancelable: true };
    const e = mouse ? new MouseEvent(on ? 'mousedown' : 'mouseup', { ...o, button: +mouse[1] }) : new KeyboardEvent(on ? 'keydown' : 'keyup', { ...o, code, key: code });
    own.add(e); (mouse ? canvas : window).dispatchEvent(e);
  };
  const press = (e: Event, code: string, repeat = false) => {
    if (own.has(e) || !bindings.changed || core.stack.captured || g.state === 'menu' || g.state === 'boot') return false; const m = bindings.meaning(code); if (m === code) return false;
    e.stopImmediatePropagation(); e.preventDefault(); if (m && !repeat && !down.has(sameKey(code))) { down.set(sameKey(code), m); send(m, true); } return true;
  };
  const lift = (e: Event, code: string) => { if (own.has(e)) return; const k = sameKey(code), m = down.get(k); if (!m) return; down.delete(k); e.stopImmediatePropagation(); send(m, false); };
  addEventListener('keydown', e => { if (e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? '')) return; press(e, e.code, e.repeat); }, true);
  addEventListener('keyup', e => lift(e, e.code), true);
  // A click that means something else still has to give the game the pointer.
  addEventListener('mousedown', e => { if (e.target === canvas && press(e, 'Mouse' + e.button) && !g.input.locked && g.input.wantLock) g.input.lock(); }, true);
  addEventListener('mouseup', e => lift(e, 'Mouse' + e.button), true);
  addEventListener('blur', () => down.clear());
  // Keyboards that are not QWERTY: show the letters printed on them.
  void (navigator as unknown as { keyboard?: { getLayoutMap?(): Promise<Map<string, string>> } }).keyboard?.getLayoutMap?.().then(m => { bindings.layout = m; bindings.version++; }).catch(() => {});
}
