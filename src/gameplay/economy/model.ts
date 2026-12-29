/**
 * All money maths in one place, as pure functions, so the 10-15 hour curve can be tuned and tested without playing.
 * Amounts are whole dollars; distances in metres; times in seconds.
 */
import { tipMult } from './goodwill';
export const TUNE = {
  /** Delivery base fee + per-metre rate, before multipliers. */ deliveryBase: 22, deliveryPerMetre: 0.045,
  /** Pay multiplier per courier rating point above 1 (rating 1..5). */ ratingBonus: 0.8,
  fragileBonus: 1.35, /** Per consecutive order, capped. */ streakStep: 0.05, streakCap: 10,
  /** Best tip as a share of the fee. */ tipShare: 0.6,
  /** Seconds allowed per metre of route, plus slack. */ patiencePerMetre: 0.15, patienceBase: 45,
  shuttleFare: 9, shuttlePerMetre: 0.016, taxiBase: 30, taxiPerMetre: 0.09,
  raceShare: { 1: 1, 2: 0.45, 3: 0.2 } as Record<number, number>, replayShare: 0.25,
  wastedFee: { share: 0.05, max: 350 }, bustedFee: { share: 0.06, perStar: 35, max: 600 },
  resale: 0.55, /** Seconds of play in one in-game day at the default clock, and how often a day's income is paid out. */ day: 2880, payoutsPerDay: 4,
} as const;

const GROUPED = new Intl.NumberFormat('en-US'); // toLocaleString makes a new one every time: 5 ms, 25 on a slow machine
export const money = (n: number) => (n < 0 ? '-$' : '$') + GROUPED.format(Math.abs(Math.round(n)));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface DeliveryTerms { dist: number; rating: number; fragile?: boolean; streak?: number; /** 0..1 patience left */ left: number; /** 0..1 cargo condition */ condition?: number; /** 0..100 */ goodwill?: number }
export const ratingMult = (rating: number) => 1 + TUNE.ratingBonus * clamp(rating - 1, 0, 4);
export const streakMult = (streak: number) => 1 + TUNE.streakStep * clamp(streak, 0, TUNE.streakCap);
/** Fee, tip and total for one completed order. */
export function deliveryPay(t: DeliveryTerms): { fee: number; tip: number; total: number } {
  const cond = clamp(t.condition ?? 1, 0, 1), fee = Math.round((TUNE.deliveryBase + t.dist * TUNE.deliveryPerMetre) * ratingMult(t.rating) * (t.fragile ? TUNE.fragileBonus : 1) * (0.4 + 0.6 * cond));
  const tip = Math.round(fee * TUNE.tipShare * clamp(t.left, 0, 1) * cond * streakMult(t.streak ?? 0) * tipMult(t.goodwill ?? 50));
  return { fee, tip, total: fee + tip };
}
export const patience = (dist: number) => Math.round(TUNE.patienceBase + dist * TUNE.patiencePerMetre);
/** Courier rating moves slowly up with good orders and faster down with ruined ones. */
export const nextRating = (r: number, quality: number) => clamp(r + (quality >= 0.5 ? 0.035 * quality : -0.12 * (1 - quality)), 1, 5);

export const shuttleFare = (dist: number, comfort: number) => Math.round((TUNE.shuttleFare + dist * TUNE.shuttlePerMetre) * (0.4 + 0.9 * clamp(comfort, 0, 1)));
export function taxiFare(dist: number, mood: number, left: number, goodwill = 50) { const fare = Math.round(TUNE.taxiBase + dist * TUNE.taxiPerMetre); return { fare, tip: Math.round(fare * 0.7 * clamp(mood, 0, 1) * clamp(left * 1.4, 0, 1) * tipMult(goodwill)) }; }

export const wastedFee = (cash: number) => Math.round(clamp(cash * TUNE.wastedFee.share, 0, TUNE.wastedFee.max));
export const bustedFee = (cash: number, stars: number) => Math.round(clamp(cash * TUNE.bustedFee.share + TUNE.bustedFee.perStar * stars, 0, Math.min(cash, TUNE.bustedFee.max)));
export const repairCost = (price: number, health: number) => Math.round(clamp(20 + (1 - clamp(health, 0, 1)) * Math.max(120, price * 0.05), 0, 2500));
export const resaleValue = (price: number, health: number, upgradeSpend = 0) => Math.round((price * TUNE.resale + upgradeSpend * 0.3) * (0.5 + 0.5 * clamp(health, 0, 1)));

/** What a vehicle without papers fetches, so stealing cars is transport and never a career. */
export const scrapValue = (price: number, health: number) => Math.round(Math.min(220, 40 + price * 0.01) * (0.4 + 0.6 * clamp(health, 0, 1)));

export const UPGRADES = [
  { id: 'engine', name: 'Engine', desc: ['A tune by someone who owns a laptop', 'Forced induction and forced optimism', 'Illegal in nine counties'] },
  { id: 'brakes', name: 'Brakes', desc: ['Pads that contain pad', 'Vented discs', 'Stops before you decide to'] },
  { id: 'tyres', name: 'Tyres', desc: ['All-season, like the season', 'Soft compound', 'Softer compound, harder payments'] },
  { id: 'armour', name: 'Bumpers', desc: ['Foam and good intentions', 'Steel', 'A second, larger bumper'] },
] as const;
export const UPGRADE_MAX = 3;
/** Price of going from `level` to `level + 1`. Cheap vehicles are cheap to upgrade, but never free. */
export const upgradeCost = (price: number, level: number) => Math.round((90 + price * 0.07) * (level + 1));
export const upgradeSpend = (price: number, ups: Record<string, number>) => Object.values(ups).reduce((s, l) => { for (let i = 0; i < l; i++) s += upgradeCost(price, i); return s; }, 0);
export const paintCost = (price: number) => Math.round(40 + price * 0.01);

/** Race purse by finishing position. */
export const racePurse = (purse: number, place: number) => Math.round(purse * (TUNE.raceShare[place] ?? 0));
/** 0 none, 1 bronze, 2 silver, 3 gold for a time against a gold target. */
export const timeMedal = (t: number, gold: number) => (t <= gold ? 3 : t <= gold * 1.2 ? 2 : t <= gold * 1.5 ? 1 : 0);

export interface CurveInput { storyRewards: number[]; prices: number[]; incomes: { price: number; perDay: number }[]; /** cash an activity-minded player earns per hour at each rating 1..5 */ sideShare?: number }
/**
 * Rough model of a normal player: a story mission every ~35 minutes until the story ends, the rest of the time split between
 * deliveries, better-paid side work and wandering about. Buys homes as soon as they are affordable. Returns hours to afford everything.
 */
export function simulateCurve(c: CurveInput): { hoursStory: number; hoursAll: number; earned: number; hourly: number[] } {
  let t = 0, cash = START, rating = 1, earned = 0, story = 0, hoursStory = 0, income = 0, spentOn = 0; const step = 1 / 60, homes = [...c.incomes].sort((a, b) => a.price - b.price), goods = [...c.prices].sort((a, b) => a - b), hourly: number[] = [];
  while (t < 60) {
    const work = deliveryPay({ dist: 700, rating, left: 0.5, streak: 3 }).total * 19 * (c.sideShare ?? 0.5); // ~19 orders an hour at full tilt
    const gain = work * step + (income / TUNE.day) * 3600 * step; cash += gain; earned += gain; hourly[Math.floor(t)] = (hourly[Math.floor(t)] ?? 0) + gain; rating = Math.min(5, rating + 0.45 * step);
    if (story < c.storyRewards.length && t >= (story + 1) * 0.5) { cash += c.storyRewards[story]; earned += c.storyRewards[story]; hourly[Math.floor(t)] += c.storyRewards[story]; if (++story === c.storyRewards.length) hoursStory = t; }
    if (homes.length && cash >= homes[0].price * 1.1) { cash -= homes[0].price; income += homes.shift()!.perDay; } else if (spentOn < goods.length && cash >= goods[spentOn] * 1.15) cash -= goods[spentOn++];
    t += step; if (!homes.length && spentOn === goods.length) break;
  }
  return { hoursStory, hoursAll: t, earned: Math.round(earned), hourly: hourly.map(Math.round) };
}
const START = 40;
