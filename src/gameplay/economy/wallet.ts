import type { EconomyApi, Game } from '../../core/types';
import type { State } from '../state';
import { goodwillStep } from './goodwill';

/** Installs g.economy on top of the save. Cash never goes negative and is always a whole number. */
export function createWallet(g: Game, state: State, onStat?: (key: string, n: number) => void): EconomyApi {
  const owned = new Set(state.d.owned);
  // Set.add from other systems must persist too, so `owned` writes through.
  const add = owned.add.bind(owned), del = owned.delete.bind(owned), sync = () => { state.d.owned = [...owned]; state.touch(); };
  owned.add = v => { if (!owned.has(v)) { add(v); sync(); } return owned; };
  owned.delete = v => { const r = del(v); if (r) sync(); return r; };
  const change = (delta: number, reason?: string) => { if (!delta) return; const d = state.d; d.cash = Math.max(0, d.cash + delta); state.touch(); g.events.emit('cash', { cash: d.cash, delta, reason }); };
  const api: EconomyApi = {
    get cash() { return state.d.cash; }, set cash(n) { if (Number.isFinite(n)) change(Math.round(Math.max(0, n)) - state.d.cash, 'set'); },
    add(n, reason) { n = Math.round(n); if (!Number.isFinite(n)) return; if (n > 0) api.stat('earned', n); change(Math.max(n, -state.d.cash), reason); },
    spend(n, reason) { n = Math.round(n); if (!Number.isFinite(n) || n < 0 || state.d.cash < n) return false; if (n) { api.stat('spent', n); change(-n, reason); } return true; },
    get goodwill() { return state.d.goodwill; },
    addGoodwill(n, reason) { if (!Number.isFinite(n)) return; const d = goodwillStep(state.d.goodwill, n); if (Math.abs(d) < 0.02) return; state.d.goodwill = Math.round((state.d.goodwill + d) * 100) / 100; state.touch(); g.events.emit('goodwill', { value: state.d.goodwill, delta: Math.round(d * 100) / 100, reason }); },
    owned, own(id) { owned.add(id); }, get stats() { return state.d.stats; },
    stat(k, a = 0) { const s = state.d.stats; if (a && Number.isFinite(a)) { s[k] = (s[k] ?? 0) + a; state.touch(); onStat?.(k, a); } return s[k] ?? 0; },
  };
  return api;
}
