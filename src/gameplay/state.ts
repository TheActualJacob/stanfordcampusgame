/** Persistent progress. One JSON blob under the `gameplay` save key, validated on load so an old or damaged save never breaks a session. */
import type { Game } from '../core/types';

export interface StoredVehicle { uid: string; spec: string; color: number; health: number; upgrades: Record<string, number>; home: string; /** bought rather than taken; only bought vehicles have resale value */ paid: boolean }
export interface ScriptRecord { n: number; best?: number; medal?: number }
export interface DailyState { date: string; progress: number[]; claimed: boolean[]; streak: number; last: string }
/** How the last delivery to somebody went. */ export type Mood = 'good' | 'late' | 'hurt';
export interface PeopleState { known: string[]; /** deliveries made to each */ n: Record<string, number>; last: Record<string, Mood>; /** who is waiting now */ next: string | null; /** order of asking */ turn: Record<string, number>; /** when you last said hello */ greeted: Record<string, string> }
export interface SaveData {
  v: 1; cash: number; owned: string[]; stats: Record<string, number>;
  /** Finished scripts by id. medal: 1 bronze, 2 silver, 3 gold. */ done: Record<string, ScriptRecord>;
  /** Story decisions, by key. */ choices: Record<string, number>;
  garage: StoredVehicle[]; /** Found collectibles, photo spots, fountains: list id → item ids. */ found: Record<string, string[]>;
  daily: DailyState; home: string; look: string | null; /** 0..5 courier rating */ rating: number; /** 0..100, see economy/goodwill.ts */ goodwill: number; /** day of the last free coffee */ coffee: string;
  /** Seconds of play since passive income was last paid. */ incomeClock: number; seenIntro: boolean; /** what the player is saving for, see economy/goal.ts */ goal: string | null; /** the people who order again, see activities/regulars.ts */ people: PeopleState;
}

export const SAVE_KEY = 'gameplay', START_CASH = 40, START_HOME = 'wilbur';
export const freshSave = (): SaveData => ({ v: 1, cash: START_CASH, owned: ['home:' + START_HOME], stats: {}, done: {}, choices: {}, garage: [], found: {}, daily: { date: '', progress: [], claimed: [], streak: 0, last: '' }, home: START_HOME, look: null, rating: 1, goodwill: 50, coffee: '', incomeClock: 0, seenIntro: false, goal: 'veh:ebike', people: { known: [], n: {}, last: {}, next: null, turn: {}, greeted: {} } });

const num = (v: unknown, d: number, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);
const strs = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string'))] : []);
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const nums = (v: unknown) => Object.fromEntries(Object.entries(rec(v)).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1])));

/** Rebuild a save from untrusted JSON, falling back field by field. */
export function parseSave(raw: unknown): SaveData {
  const d = freshSave(), r = rec(raw);
  if (r.v !== 1) return d;
  d.cash = Math.round(num(r.cash, d.cash, 0, 1e9));
  d.owned = [...new Set([...d.owned, ...strs(r.owned)])];
  d.stats = nums(r.stats); d.choices = nums(r.choices); delete d.stats.knockdowns; // no longer counted
  for (const [k, q] of Object.entries(rec(r.done))) { const e = rec(q); d.done[k] = { n: num(e.n, 1, 0) }; if (typeof e.best === 'number') d.done[k].best = num(e.best, 0); if (typeof e.medal === 'number') d.done[k].medal = num(e.medal, 1, 0, 3); }
  const p = rec(r.people); d.people = { known: strs(p.known), n: nums(p.n), last: Object.fromEntries(Object.entries(rec(p.last)).filter((e): e is [string, Mood] => /^(good|late|hurt)$/.test(String(e[1])))), next: typeof p.next === 'string' ? p.next : null, turn: nums(p.turn), greeted: Object.fromEntries(Object.entries(rec(p.greeted)).filter((e): e is [string, string] => typeof e[1] === 'string')) };
  delete d.done['t-mausoleum']; // the trial that used to run there
  if (Array.isArray(r.garage)) d.garage = r.garage.map(rec).filter(q => typeof q.spec === 'string').slice(0, 60).map((q, i) => ({ uid: str(q.uid, 'v' + i), spec: q.spec as string, color: num(q.color, 0xffffff, 0, 0xffffff), health: num(q.health, 1, 0, 1), upgrades: nums(q.upgrades), home: str(q.home, START_HOME), paid: q.paid === true }));
  for (const [k, q] of Object.entries(rec(r.found))) d.found[k] = strs(q);
  const y = rec(r.daily); d.daily = { date: str(y.date, ''), progress: Array.isArray(y.progress) ? y.progress.map(q => num(q, 0, 0)) : [], claimed: Array.isArray(y.claimed) ? y.claimed.map(Boolean) : [], streak: num(y.streak, 0, 0), last: str(y.last, '') };
  d.home = str(r.home, d.home); if (!d.owned.includes('home:' + d.home)) d.home = START_HOME;
  d.look = typeof r.look === 'string' ? r.look : null; d.rating = num(r.rating, 1, 0, 5); d.goodwill = num(r.goodwill, 50, 0, 100); d.coffee = str(r.coffee, ''); d.incomeClock = num(r.incomeClock, 0, 0); d.seenIntro = !!r.seenIntro; d.goal = typeof r.goal === 'string' ? r.goal : r.goal === null ? null : d.goal;
  return d;
}

export class State {
  d: SaveData; readonly fresh: boolean; private dirty = false; private t = 0;
  constructor(private g: Game) { const raw = g.save.get<unknown>(SAVE_KEY, null); this.fresh = !raw; this.d = parseSave(raw); }
  /** Mark changed; written at most once a second. */ touch() { this.dirty = true; }
  commit() { this.dirty = false; this.t = 0; this.g.save.set(SAVE_KEY, this.d); }
  update(dt: number) { this.t += dt; if (this.dirty && this.t > 1) this.commit(); }
  found(list: string) { return (this.d.found[list] ??= []); }
}
