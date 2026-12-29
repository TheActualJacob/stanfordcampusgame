/** Three challenges a day, the same for everybody, picked from the date. Progress counts anything that feeds economy.stat(). */
import { rng } from '../../core/rng';
import { money } from '../economy/model';
import type { Kit } from '../engine/scene';

export interface Challenge { id: string; text: string; stat: string; goal: number; cash: number }
const POOL: ((r: () => number) => Challenge)[] = [
  r => { const n = 5 + Math.floor(r() * 5); return { id: 'orders', text: `Deliver ${n} orders`, stat: 'orders', goal: n, cash: 40 * n }; }, r => { const n = 2 + Math.floor(r() * 2); return { id: 'fragile', text: `Deliver ${n} fragile orders in one piece`, stat: 'fragileOrders', goal: n, cash: 150 * n }; },
  () => ({ id: 'clean', text: 'Finish a delivery shift without a strike', stat: 'cleanShifts', goal: 1, cash: 350 }), r => { const n = 6 + Math.floor(r() * 7); return { id: 'pax', text: `Carry ${n} shuttle passengers`, stat: 'passengers', goal: n, cash: 30 * n }; },
  () => ({ id: 'fares', text: 'Finish 4 taxi fares', stat: 'fares', goal: 4, cash: 260 }), () => ({ id: 'race', text: 'Finish 2 races or trials', stat: 'racesRun', goal: 2, cash: 320 }), () => ({ id: 'dips', text: 'Hop into 4 fountains', stat: 'dips', goal: 4, cash: 180 }),
  () => ({ id: 'bike', text: 'Recover a stolen bike', stat: 'bikesRecovered', goal: 1, cash: 250 }), r => { const n = 4 + Math.floor(r() * 5); return { id: 'air', text: `Spend ${n} seconds in the air`, stat: 'airSeconds', goal: n, cash: 60 * n }; }, r => { const n = 3 + Math.floor(r() * 3); return { id: 'walk', text: `Walk or run ${n} hundred metres`, stat: 'walked', goal: n * 100, cash: 45 * n }; },
  r => { const n = 4 + Math.floor(r() * 5); return { id: 'drive', text: `Drive ${n} kilometres`, stat: 'driven', goal: n * 1000, cash: 45 * n }; }, () => ({ id: 'ride', text: 'Cycle 2 kilometres', stat: 'cycled', goal: 2000, cash: 220 }), () => ({ id: 'near', text: 'Have 10 near misses', stat: 'nearMisses', goal: 10, cash: 200 }), () => ({ id: 'yield', text: 'Stop for 3 people who are crossing', stat: 'yields', goal: 3, cash: 240 }), () => ({ id: 'flow', text: 'Bank 2,000 points of good driving', stat: 'flowBanked', goal: 2000, cash: 260 }), () => ({ id: 'eat', text: 'Eat something from 2 counters', stat: 'snacks', goal: 2, cash: 60 }),
];
export const dateKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function challengesFor(date: string): Challenge[] { const r = rng('daily:' + date), idx = POOL.map((_, i) => i), out: Challenge[] = []; while (out.length < 3) out.push(POOL[idx.splice(r.int(idx.length), 1)[0]](r)); return out; }
export const streakBonus = (streak: number) => 200 + 100 * Math.min(6, Math.max(0, streak - 1));
const dayBefore = (key: string) => { const [y, m, d] = key.split('-').map(Number); return dateKey(new Date(y, m - 1, d - 1)); };

export class Daily {
  list: Challenge[] = []; private t = 0;
  constructor(private kit: Kit, private today: () => string = dateKey) { this.roll(); }
  private roll() { const d = this.kit.state.d.daily, now = this.today(); if (d.date !== now) { if (d.last && d.last !== dayBefore(now) && d.last !== now) d.streak = 0; d.date = now; d.progress = [0, 0, 0]; d.claimed = [false, false, false]; this.kit.state.touch(); } this.list = challengesFor(now); while (d.progress.length < 3) d.progress.push(0); while (d.claimed.length < 3) d.claimed.push(false); }
  get state() { return this.kit.state.d.daily; }
  /** Hooked to every stat change. */
  bump(stat: string, n: number) {
    const d = this.state; for (const [i, c] of this.list.entries()) { if (c.stat !== stat || d.claimed[i] || n <= 0) continue; d.progress[i] = Math.min(c.goal, d.progress[i] + n); if (d.progress[i] < c.goal) continue; d.claimed[i] = true; const { g } = this.kit; g.economy.add(c.cash, 'Daily challenge'); this.kit.mail.result(c.text, { icon: 'daily', title: `Daily challenge done, ${money(c.cash)}` });
      if (d.claimed.every(Boolean)) { d.streak++; d.last = d.date; const b = streakBonus(d.streak); g.economy.add(b, 'Daily set'); g.ui.big('Daily set complete', `Day ${d.streak} · ${money(b)}`, 'pass'); } this.kit.state.commit(); }
  }
  update(dt: number) { if ((this.t += dt) > 20) { this.t = 0; if (this.state.date !== this.today()) { this.roll(); this.kit.mail.post('New daily challenges', { icon: 'daily' }); } } }
}
