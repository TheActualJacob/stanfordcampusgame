import type { Save } from '../../core/save';
import { Signal } from './signal';
/** Phone messages: every titled notification is kept as a text from that sender. Persisted under "ui.messages". */
export interface Message { from: string; text: string; /** in-game hour */ tod: number; read: boolean; icon?: string }
export interface Thread { from: string; icon?: string; unread: number; items: Message[] }
const KEY = 'ui.messages', MAX = 80;
export class Messages {
  items: Message[]; changed = new Signal();
  constructor(private save: Pick<Save, 'get' | 'set'>) { const v = save.get<unknown>(KEY, []); this.items = Array.isArray(v) ? v.filter((m): m is Message => !!m && typeof m.from === 'string' && typeof m.text === 'string').slice(-MAX) : []; }
  add(from: string, text: string, tod: number, icon?: string) {
    const last = this.items[this.items.length - 1]; if (last && last.from === from && last.text === text) return;
    this.items.push({ from, text, tod: Number.isFinite(tod) ? tod : 0, read: false, icon }); if (this.items.length > MAX) this.items.splice(0, this.items.length - MAX); this.commit();
  }
  get unread() { let n = 0; for (const m of this.items) if (!m.read) n++; return n; }
  /** Newest conversation first. */
  threads(): Thread[] { const m = new Map<string, Thread>(); for (const i of this.items) { const t = m.get(i.from) ?? { from: i.from, unread: 0, items: [] }; m.delete(i.from); m.set(i.from, t); t.items.push(i); t.icon = i.icon ?? t.icon; if (!i.read) t.unread++; } return [...m.values()].reverse(); }
  markRead(from: string) { let c = false; for (const m of this.items) if (m.from === from && !m.read) { m.read = true; c = true; } if (c) this.commit(); }
  private commit() { this.save.set(KEY, this.items); this.changed.emit(); }
}
