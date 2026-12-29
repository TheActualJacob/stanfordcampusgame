/** Money: pay formulas, fees, the wallet, the save file and the length of the whole curve. */
import { describe, expect, it } from 'vitest';
import * as M from '../src/gameplay/economy/model'; import { PROPERTIES } from '../src/gameplay/economy/property'; import { freshSave, parseSave } from '../src/gameplay/state'; import { createWallet } from '../src/gameplay/economy/wallet';
import { challengesFor, streakBonus } from '../src/gameplay/activities/daily'; import { rig } from './gameplay.bot';
const base = { dist: 700, rating: 1, left: 0.5 };
describe('pay', () => {
  it('rises with distance, rating, stars, streak, care and speed', () => { const p = (o: Partial<M.DeliveryTerms>) => M.deliveryPay({ ...base, ...o }).total, b = p({}); expect(b).toBeGreaterThan(40); expect(p({ dist: 1400 })).toBeGreaterThan(b); expect(p({ rating: 5 })).toBeGreaterThan(b * 3); expect(p({ stars: 3 })).toBeGreaterThan(b * 1.6); expect(p({ streak: 8 })).toBeGreaterThan(b); expect(p({ left: 0 })).toBeLessThan(b); expect(p({ fragile: true, condition: 1 })).toBeGreaterThan(b); expect(p({ fragile: true, condition: 0.1 })).toBeLessThan(b); });
  it('caps what can be farmed', () => { const p = (o: Partial<M.DeliveryTerms>) => M.deliveryPay({ ...base, ...o }).total; expect(p({ streak: 1000 })).toBe(p({ streak: 10 })); expect(p({ stars: 50 })).toBe(p({ stars: 5 })); expect(p({ rating: 99 })).toBe(p({ rating: 5 })); expect(p({ left: 9 })).toBe(p({ left: 1 })); });
  it('fees hurt a little and never more than you have', () => { for (const c of [0, 10, 500, 5000, 1e6]) for (const s of [1, 3, 5]) { expect(M.bustedFee(c, s)).toBeLessThanOrEqual(Math.min(c, M.TUNE.bustedFee.max)); expect(M.wastedFee(c)).toBeLessThanOrEqual(c); } expect(M.bustedFee(1e6, 5)).toBeGreaterThan(M.bustedFee(1000, 1)); });
  it('never pays to buy, upgrade and resell, and theft is scrap', () => { for (const price of [120, 900, 6000, 42000, 90000]) { const ups = { engine: 3, brakes: 3, tyres: 3, armour: 3 }, spent = M.upgradeSpend(price, ups); expect(M.resaleValue(price, 1, spent)).toBeLessThan(price + spent); expect(M.scrapValue(price, 1)).toBeLessThanOrEqual(220); if (price > 800) expect(M.scrapValue(price, 1)).toBeLessThan(M.resaleValue(price, 0)); } });
  it('ratings move slowly up, faster down, inside 1 to 5', () => { let r = 1; for (let i = 0; i < 400; i++) r = M.nextRating(r, 1); expect(r).toBe(5); const d = M.nextRating(3, 0); expect(3 - d).toBeGreaterThan(M.nextRating(3, 1) - 3); for (let i = 0; i < 100; i++) r = M.nextRating(r, 0); expect(r).toBe(1); });
  it('medals and purses', () => { expect([90, 115, 140, 200].map(t => M.timeMedal(t, 100))).toEqual([3, 2, 1, 0]); expect(M.racePurse(1000, 1)).toBe(1000); expect(M.racePurse(1000, 4)).toBe(0); });
});
describe('curve', () => {
  it('takes a normal player 10 to 15 hours to afford everything, with nothing free early', async () => {
    const t = await rig(), rewards = [...t.gp.engine.defs.values()].filter(d => d.kind === 'story').map(d => d.reward ?? 0), c = M.simulateCurve({ storyRewards: rewards, prices: [250, 900, 6000, 9000, 16000, 42000], incomes: PROPERTIES.filter(p => p.price).map(p => ({ price: p.price, perDay: p.perDay })) });
    expect(rewards.length).toBe(14); expect(c.hoursAll, JSON.stringify(c)).toBeGreaterThan(10); expect(c.hoursAll, JSON.stringify(c)).toBeLessThan(15); expect(c.hoursStory).toBeGreaterThan(5); expect(c.hourly[0]).toBeLessThan(4000); for (let i = 1; i < rewards.length; i++) expect(rewards[i]).toBeGreaterThanOrEqual(rewards[i - 1]);
  });
  it('a home pays itself back in hours, not minutes', () => { for (const p of PROPERTIES) if (p.price) { const h = p.price / p.perDay * M.TUNE.day / 3600; expect(h, p.id).toBeGreaterThan(4); expect(h, p.id).toBeLessThan(12); } });
});
describe('wallet', () => {
  it('never goes negative, ignores nonsense and reports changes', async () => {
    const t = await rig(), e = t.g.economy; e.cash = 100; expect(e.spend(101, 'x')).toBe(false); expect(e.spend(-5, 'x')).toBe(false); expect(e.spend(NaN, 'x')).toBe(false); expect(e.cash).toBe(100); e.add(-500, 'fine'); expect(e.cash).toBe(0); e.add(Infinity, 'x'); e.add(NaN, 'x'); e.cash = NaN; e.cash = -4; expect(e.cash).toBe(0); e.add(12.6, 'tip'); expect(e.cash).toBe(13); expect(t.log.cash!.at(-1)).toMatchObject({ cash: 13, delta: 13, reason: 'tip' }); e.owned.add('thing'); expect(t.gp.kit.state.d.owned).toContain('thing'); e.owned.delete('thing'); expect(t.gp.kit.state.d.owned).not.toContain('thing'); expect(typeof createWallet).toBe('function');
  });
});
describe('save', () => {
  it('round-trips', async () => { const t = await rig(); t.g.economy.add(777, 'x'); t.gp.kit.state.d.done.s01 = { n: 1, medal: 2, best: 90 }; t.gp.garage.add('sedan', { paid: true }); t.gp.kit.state.commit(); const raw = t.g.save.get<any>('gameplay', null), u = await rig({ save: raw }); expect(u.gp.kit.state.d).toEqual(parseSave(raw)); expect(u.g.economy.cash).toBe(t.g.economy.cash); expect(u.gp.engine.done('s01')).toBe(true); expect(u.gp.garage.list[0]).toMatchObject({ spec: 'sedan', paid: true }); });
  it('survives anything', async () => {
    for (const bad of [null, 4, 'x', [], {}, { v: 2 }, { v: 1 }, { v: 1, cash: 'lots', owned: 7, stats: { a: 'b', c: 1 }, done: [1], garage: [{}, null, { spec: 5 }, { spec: 'sedan', color: -1, health: 9 }], found: { acorn: 'all' }, daily: 3, home: 'moon', rating: 99, look: 4, incomeClock: 'z' }]) { const d = parseSave(bad); expect(Object.keys(d).sort()).toEqual(Object.keys(freshSave()).sort()); expect(d.cash).toBeGreaterThanOrEqual(0); expect(d.owned).toContain('home:wilbur'); expect(d.home).toBe('wilbur'); expect(d.rating).toBeLessThanOrEqual(5); }
    const t = await rig({ save: { v: 1, cash: 1e99, garage: [{ spec: 'spaceship' }], look: 'gone', home: 'hill', done: { s99: {} } } }); await t.play(1); expect(t.errors).toEqual([]); t.gp.homes.openGarage(); expect(t.gp.garage.order(t.gp.garage.list[0].uid, 0)).toBeTruthy();
  });
});
describe('daily', () => {
  it('is the same for everybody, three different ones, and pays once', async () => {
    expect(challengesFor('2030-01-02')).toEqual(challengesFor('2030-01-02')); const ids = new Set<string>(); for (let i = 1; i < 28; i++) { const l = challengesFor(`2030-02-${String(i).padStart(2, '0')}`); expect(new Set(l.map(c => c.id)).size).toBe(3); l.forEach(c => ids.add(c.id)); } expect(ids.size).toBeGreaterThan(10); expect(streakBonus(99)).toBe(streakBonus(7));
    const t = await rig(), d = t.gp.daily; for (const c of d.list) { const before = t.g.economy.cash; t.g.economy.stat(c.stat, c.goal); expect(t.g.economy.cash).toBeGreaterThanOrEqual(before + c.cash); } expect(d.state.claimed).toEqual([true, true, true]); expect(d.state.streak).toBe(1); const cash = t.g.economy.cash; for (const c of d.list) t.g.economy.stat(c.stat, c.goal); expect(t.g.economy.cash).toBe(cash); expect(t.ui.big.at(-1)).toContain('Daily set complete');
  });
});
