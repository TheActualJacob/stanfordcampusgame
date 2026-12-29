import { Signal } from './signal';
import type { Game } from '../../core/types';
/** The stack of things that capture input (menus, map, phone, chat), and the only code that touches pointer lock, input.blocked and pausing. */
export interface Layer {
  id: string; /** Freeze the world in single player. */ pauses?: boolean;
  /** Escape / B. Default closes the layer; return false to refuse. */ onBack?(): boolean | void;
  /** Runs exactly once, however the layer goes away. */ onClose?(): void;
  /** Survives "close everything" (Start button, Escape on pause). */ sticky?: boolean;
}
export class LayerStack {
  list: Layer[] = []; changed = new Signal();
  get top(): Layer | null { return this.list[this.list.length - 1] ?? null; }
  get captured() { return this.list.length > 0; } get pauses() { return this.list.some(l => l.pauses); }
  has(id: string) { return this.list.some(l => l.id === id); } find(id: string) { return this.list.find(l => l.id === id) ?? null; }
  push(l: Layer) { if (!this.list.includes(l)) { this.list.push(l); this.changed.emit(); } return l; }
  close(l: Layer | null | undefined) { if (!l) return; const i = this.list.indexOf(l); if (i < 0) return; this.list.splice(i, 1); this.changed.emit(); try { l.onClose?.(); } catch (e) { console.error(`[ui] closing ${l.id}`, e); } }
  back() { const t = this.top; if (!t) return; if (t.onBack && t.onBack() === false) return; this.close(t); }
  closeAll() { for (const l of [...this.list].reverse()) if (!l.sticky) this.close(l); }
}

/** Mirrors the layer stack onto the engine. `sync()` is idempotent and is also run every frame, so nothing can get stuck. */
export class Control {
  private held = false; private weLocked = false; private wePaused = false;
  constructor(private g: Game, private stack: LayerStack) { stack.changed.on(() => this.sync()); }
  sync() {
    const { g, stack } = this, cap = stack.captured, i = g.input;
    if (cap && !this.held) { this.held = true; g.player.lock('ui'); this.weLocked = true; Object.assign(i.virtual, { moveX: 0, moveY: 0, throttle: 0, brake: 0, active: false }); }
    if (cap) i.blocked = true;
    const pause = stack.pauses;
    if (pause && g.state === 'playing') { this.wePaused = true; g.setState('paused'); }
    else if (!pause && this.wePaused) { this.wePaused = false; if (g.state === 'paused') g.setState('playing'); }
    const released = !cap && this.held;
    if (released) { this.held = false; i.blocked = false; if (this.weLocked) g.player.unlock('ui'); this.weLocked = false; }
    const want = !cap && g.state === 'playing' && i.device !== 'touch' && !g.params.has('cam');
    if (i.wantLock !== want) i.wantLock = want;
    if (!want) { if (i.locked) i.unlock(); } else if (released && !i.locked && i.device === 'kbm') i.lock();
  }
}
