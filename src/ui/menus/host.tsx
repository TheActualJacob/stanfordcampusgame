import { render, createContext, type ComponentChildren, type VNode } from 'preact';
import { useContext, useEffect, useReducer } from 'preact/hooks';
import type { Game } from '../../core/types';
import type { UiCore } from '../core';
import type { Layer } from '../logic/layers';
import type { Nav, Target } from '../nav';
import type { Signal } from '../logic/signal';
import type { TileCache } from '../map/tiles';

export interface OpenOpts { pauses?: boolean; cls?: string; label: string; onBack?(): boolean | void; onClose?(): void; sticky?: boolean; toggle?: string; padToggle?: number; /** The view moves focus itself once it has something to focus. */ ownFocus?: boolean; silent?: boolean }
export interface Opened extends Target { layer: Layer; close(): void; rerender(): void }
export interface Env { g: Game; core: UiCore; host: Host; close(): void }
export const EnvCtx = createContext<Env>(null as unknown as Env);
export const useEnv = () => useContext(EnvCtx);

/** Mounts Preact screens as layers and keeps DOM focus in step with the stack. */
export class Host {
  readonly el = document.createElement('div'); nav!: Nav; private open_: Opened[] = []; private back = new Map<Opened, HTMLElement | null>();
  constructor(readonly g: Game, readonly core: UiCore, readonly tiles: TileCache) { this.el.className = 'layers'; }
  top = (): Target | null => { const l = this.core.stack.top; return l ? this.open_.find(o => o.layer === l) ?? null : null; };

  open(id: string, view: () => VNode, o: OpenOpts): Opened {
    const el = document.createElement('div'); el.className = `layer ${o.cls ?? ''}`; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', o.label); el.tabIndex = -1;
    const { core, g } = this, close = () => core.stack.close(layer), env: Env = { g, core, host: this, close }, draw = () => render(<EnvCtx.Provider value={env}>{view()}</EnvCtx.Provider>, el);
    const layer: Layer = { id, pauses: o.pauses, sticky: o.sticky, onBack: () => { const r = o.onBack?.(); if (r !== false) core.sound('ui_back'); return r; }, onClose: () => { const was = this.back.get(rec), under = this.open_.at(-1) !== rec; this.back.delete(rec); this.open_ = this.open_.filter(q => q !== rec); /* a menu that opened another one before it closed: whatever would have gone back to it goes one further */ if (under) for (const [r, e] of this.back) if (e && el.contains(e)) this.back.set(r, was ?? null); render(null, el); el.remove(); if (!core.stack.captured) (document.activeElement as HTMLElement | null)?.blur?.(); else if (under) { /* the one on top keeps the focus */ } else if (was?.isConnected) was.focus({ preventScroll: true }); else this.focusTop(); o.onClose?.(); } };
    const rec: Opened = { layer, el, close, rerender: draw, toggle: o.toggle, padToggle: o.padToggle };
    this.back.set(rec, document.activeElement as HTMLElement | null); this.open_.push(rec); this.el.append(el); draw(); core.stack.push(layer); if (!o.ownFocus) this.nav.first(el); if (!el.contains(document.activeElement)) el.focus({ preventScroll: true }); if (!o.silent) core.sound('ui_open');
    return rec;
  }
  /** Draws screens once out of sight, behind the loading screen: the first time is five times as slow as the second. */
  warm(views: (() => VNode)[]) {
    const el = document.createElement('div'); el.className = 'layer phonewrap'; el.style.cssText = 'visibility:hidden;pointer-events:none'; for (let i = 0; i < 3; i++) this.open('warm', () => <i />, { label: '', ownFocus: true, silent: true }).close(); el.inert = true; this.el.append(el); const env: Env = { g: this.g, core: this.core, host: this, close() {} };
    for (const v of views) try { render(<EnvCtx.Provider value={env}>{v()}</EnvCtx.Provider>, el); void el.offsetHeight; render(null, el); } catch (e) { console.warn('[ui] warm-up', e); } el.remove();
  }
  private focusTop() { const t = this.top(); if (t && !t.el.contains(document.activeElement)) this.nav.first(t.el); }
}

/** Re-render when a signal fires. */
export function useSignal(s: Signal) { const [, f] = useReducer((n: number, _: void) => n + 1, 0); useEffect(() => s.on(() => f()), [s]); }
/** Re-render on a timer, for values polled from other systems. */
export function useTick(ms: number) { const [, f] = useReducer((n: number, _: void) => n + 1, 0); useEffect(() => { const t = setInterval(() => f(), ms); return () => clearInterval(t); }, [ms]); }
export type Kids = { children?: ComponentChildren };
