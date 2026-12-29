import { render, createContext, type ComponentChildren, type VNode } from 'preact';
import { useContext, useEffect, useReducer } from 'preact/hooks';
import type { Game } from '../../core/types';
import type { UiCore } from '../core';
import type { Layer } from '../logic/layers';
import type { Nav, Target } from '../nav';
import type { Signal } from '../logic/signal';
import type { TileCache } from '../map/tiles';

export interface OpenOpts { pauses?: boolean; cls?: string; label: string; onBack?(): boolean | void; onClose?(): void; sticky?: boolean; toggle?: string; padToggle?: number }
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
    const layer: Layer = { id, pauses: o.pauses, sticky: o.sticky, onBack: () => { const r = o.onBack?.(); if (r !== false) core.sound('ui_back'); return r; }, onClose: () => { const was = this.back.get(rec); this.back.delete(rec); this.open_ = this.open_.filter(q => q !== rec); render(null, el); el.remove(); if (!core.stack.captured) (document.activeElement as HTMLElement | null)?.blur?.(); else if (was?.isConnected) was.focus({ preventScroll: true }); else this.focusTop(); o.onClose?.(); } };
    const rec: Opened = { layer, el, close, rerender: draw, toggle: o.toggle, padToggle: o.padToggle };
    this.back.set(rec, document.activeElement as HTMLElement | null); this.open_.push(rec); this.el.append(el); draw(); core.stack.push(layer); this.nav.first(el); if (!el.contains(document.activeElement)) el.focus({ preventScroll: true }); core.sound('ui_open');
    return rec;
  }
  private focusTop() { const t = this.top(); if (t && !t.el.contains(document.activeElement)) this.nav.first(t.el); }
}

/** Re-render when a signal fires. */
export function useSignal(s: Signal) { const [, f] = useReducer((n: number, _: void) => n + 1, 0); useEffect(() => s.on(() => f()), [s]); }
/** Re-render on a timer, for values polled from other systems. */
export function useTick(ms: number) { const [, f] = useReducer((n: number, _: void) => n + 1, 0); useEffect(() => { const t = setInterval(() => f(), ms); return () => clearInterval(t); }, [ms]); }
export type Kids = { children?: ComponentChildren };
