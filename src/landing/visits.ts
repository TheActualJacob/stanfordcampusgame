import type { Game } from '../core/types';

/** The title screen's own save entry: enough to greet a returning player before any game system has loaded. */
export interface Visit { seconds: number; last: number; cash: number; done: number; total: number }
export const KEY = 'landing', NAMESPACE = 'farmrun.v1', RESET_FLAG = 'farmrun.startover';
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
export function parseVisit(v: unknown): Visit | null { if (!v || typeof v !== 'object') return null; const o = v as Record<string, unknown>, seconds = num(o.seconds); return seconds ? { seconds, last: num(o.last), cash: num(o.cash), done: num(o.done), total: num(o.total) } : null; }
/** Fold the live game into the stored entry. */
export function snapshot(g: Pick<Game, 'economy' | 'missions'>, prev: Visit | null, addSeconds: number, now = Date.now()): Visit {
  let story: { done: boolean }[] = []; try { story = g.missions.list().filter(m => m.kind === 'story'); } catch { /* missions not up yet */ }
  const seconds = (prev?.seconds ?? 0) + addSeconds, cash = Math.round(num(g.economy.cash)); if (prev && !cash && !story.length) return { ...prev, seconds, last: now }; // gameplay system absent: keep what we knew
  return { seconds, last: now, cash, done: story.filter(m => m.done).length, total: story.length };
}
/** A visit counts as a save worth continuing after half a minute of play. */
export const isReturning = (v: Visit | null) => !!v && v.seconds >= 30;
export function duration(seconds: number): string { const m = Math.max(1, Math.round(seconds / 60)), h = Math.floor(m / 60); return h ? (m % 60 ? `${h} h ${m % 60} min` : `${h} h`) : `${m} min`; }
/** One short line, only with facts that exist: "$1,240 · 3 of 14 story missions · 1 h 20 min played". */
export function summarise(v: Visit | null): string | null {
  if (!v || !isReturning(v)) return null; const parts: string[] = [];
  if (v.cash > 0) parts.push('$' + v.cash.toLocaleString('en-US')); if (v.done > 0 && v.total > 0) parts.push(`${v.done} of ${v.total} story missions`); parts.push(`${duration(v.seconds)} played`);
  return parts.map(p => p.replaceAll(' ', '\u00a0')).join(' · '); // break lines between facts, never inside one
}
/** Delete everything except settings. Runs before the engine reads storage, so no system can write its old state back. */
export function applyReset(local: Pick<Storage, 'getItem' | 'setItem'>, session: Pick<Storage, 'getItem' | 'removeItem'>) {
  if (session.getItem(RESET_FLAG) !== '1') return false; session.removeItem(RESET_FLAG);
  try { const all = JSON.parse(local.getItem(NAMESPACE) || '{}'); local.setItem(NAMESPACE, JSON.stringify(all.settings ? { settings: all.settings } : {})); } catch { local.setItem(NAMESPACE, '{}'); } return true;
}
