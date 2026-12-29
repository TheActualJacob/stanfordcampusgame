import type { Game, Settings } from '../core/types';
import { NAMESPACE } from './visits';

/** Settings that can be read and changed before the engine exists; changes are handed over once it does. */
export class Prefs {
  private g: Game | null = null; private pending: Partial<Settings> = {}; private stored: Partial<Settings> = {};
  constructor(private store: Pick<Storage, 'getItem' | 'setItem'> | null) { try { this.stored = JSON.parse(store?.getItem(NAMESPACE) || '{}').settings ?? {}; } catch { /* first visit or blocked storage */ } }
  /** Any top-level entry of the save, read straight from storage. */
  raw(key: string): unknown { try { return JSON.parse(this.store?.getItem(NAMESPACE) || '{}')[key]; } catch { return undefined; } }
  attach(g: Game) { this.g = g; const p = this.pending; this.pending = {}; for (const k of Object.keys(p)) this.set(k, p[k]); }
  get<K extends keyof Settings>(k: K, def: Settings[K]): Settings[K] { return ((this.g ? this.g.settings[k] : this.pending[k] ?? this.stored[k]) as Settings[K]) ?? def; }
  set(k: string, v: unknown) {
    if (this.g) { (this.g.settings as Record<string, unknown>)[k] = v; this.g.save.set('settings', this.g.settings); this.g.events.emit('settings', { key: k }); return; }
    (this.pending as Record<string, unknown>)[k] = v; try { const all = JSON.parse(this.store?.getItem(NAMESPACE) || '{}'); all.settings = { ...all.settings, [k]: v }; this.store?.setItem(NAMESPACE, JSON.stringify(all)); } catch { /* blocked storage: kept in memory */ }
  }
}
