/**
 * What every station plays at every moment, worked out from the clock alone. Time is cut into blocks of four songs and
 * four breaks. Block contents depend only on station and block number, so all players agree and any moment can be looked up directly.
 */
import { hash, rng } from '../../core/rng';
import { talk, type TalkLine } from './scripts';
import type { Plan } from './song';
import { STATIONS, stationById, type StationDef } from './stations';

export const SONGS_PER_BLOCK = 4, BREAK: [number, number] = [15, 27];
export interface Item { /** unique per station and time */ key: string; station: string; kind: 'song' | 'talk'; start: number; end: number; seed: number; plan: Plan | null; lines: TalkLine[]; title: string; artist: string }
interface Block { index: number; start: number; items: Item[] }

const lengths = new Map<string, number>(), blocks = new Map<string, Block>();
/** Block length: average song length of the station plus a comfortable break, in whole seconds. */
export function blockSeconds(s: StationDef): number { let n = lengths.get(s.id); if (!n) { let sum = 0; for (let i = 0; i < 48; i++) sum += s.composer.plan(hash(`len|${s.id}|${i}`)).seconds; n = Math.round((sum / 48 + (BREAK[0] + BREAK[1]) / 2) * SONGS_PER_BLOCK); lengths.set(s.id, n); } return n; }
const offset = (s: StationDef) => (hash('offset|' + s.id) % 1000) / 1000 * blockSeconds(s);

/** Picks four songs that fill the block, leaving breaks as close to the ideal length as possible. */
function songsFor(s: StationDef, index: number): { plans: Plan[]; gap: number } {
  const len = blockSeconds(s), ideal = (BREAK[0] + BREAK[1]) / 2; let best: { plans: Plan[]; gap: number } | null = null, score = Infinity;
  for (let k = 0; k < 60; k++) { const r = rng(hash(`${s.id}|${index}|${k}`)), plans = Array.from({ length: SONGS_PER_BLOCK }, () => s.composer.plan((r() * 0x7fffffff) | 0)), gap = (len - plans.reduce((a, p) => a + p.seconds, 0)) / SONGS_PER_BLOCK, repeats = SONGS_PER_BLOCK - new Set(plans.map(p => p.title)).size, near = plans.filter((p, i) => i && p.bpm === plans[i - 1].bpm && p.key === plans[i - 1].key).length, bad = Math.abs(gap - ideal) + repeats * 100 + near * 2 + (gap < BREAK[0] ? (BREAK[0] - gap) * 20 : 0); if (bad < score) { score = bad; best = { plans, gap }; } if (bad < 1.5) break; }
  return best!;
}
export function block(s: StationDef, index: number): Block {
  const id = `${s.id}|${index}`, hit = blocks.get(id); if (hit) return hit; const len = blockSeconds(s), start = index * len + offset(s), { plans, gap } = songsFor(s, index), items: Item[] = []; let t = start;
  plans.forEach((p, i) => { items.push({ key: `${id}|s${i}`, station: s.id, kind: 'song', start: t, end: t + p.seconds, seed: p.seed, plan: p, lines: [], title: p.title, artist: p.artist }); t += p.seconds; const next = plans[i + 1] ?? null; items.push({ key: `${id}|t${i}`, station: s.id, kind: 'talk', start: t, end: t + gap, seed: hash(`${id}|bed${i}`) & 0x7fffffff, plan: null, lines: [], title: s.name, artist: s.host }); if (next) items[items.length - 1].lines = talk(s.id, s.host, index * SONGS_PER_BLOCK + i, gap, p, next); t += gap; });
  const last = items[items.length - 1], b = { index, start, items }; last.end = start + len; blocks.set(id, b); if (blocks.size > 40) blocks.delete(blocks.keys().next().value!);
  last.lines = talk(s.id, s.host, index * SONGS_PER_BLOCK + SONGS_PER_BLOCK - 1, last.end - last.start, plans[SONGS_PER_BLOCK - 1], songsFor(s, index + 1).plans[0]); return b;
}
/** What a station is playing at a time in seconds, and what comes next. */
export function onAir(id: string, time: number): { now: Item; next: Item } | null {
  const s = stationById(id); if (!s || !Number.isFinite(time)) return null; const i = Math.floor((time - offset(s)) / blockSeconds(s)), b = block(s, i); let k = b.items.findIndex(x => time < x.end); if (k < 0) k = b.items.length - 1; return { now: b.items[k], next: b.items[k + 1] ?? block(s, i + 1).items[0] };
}
export { STATIONS };
