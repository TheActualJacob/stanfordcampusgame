/** The shape of shared games on the wire. Everything a peer sends is checked here before anybody looks at it. */
import type { GameKind, NetGame, NetGameField, NetGameScore, PartyKind } from '../api';
import { NET_ID } from '../codec';
import { PLAYER_ID } from '../code';
import { bool, cleanChat, int, list, num, obj, oneOf, opt, orNull, str, type Check, type Infer } from '../wire';

export const MAX_GAMES = 6, MAX_POINTS = 48, MAX_ORDERS = 24;
export const PARTY: readonly PartyKind[] = ['ball', 'flag', 'hide', 'freeze', 'relay', 'bingo'];
export const isParty = (k: GameKind): k is PartyKind => (PARTY as readonly string[]).includes(k);
const WORD = /^[a-z]*$/, spot = num(-2800, 2800), time = num(0, 1e12), who = str(8, /^([a-z0-9]{8})?$/);

const point: Check<[number, number]> = v => { const a = list(spot, 2)(v); return a && a.length === 2 ? (a as [number, number]) : undefined; };
const pair: Check<[number, number]> = v => { const a = list(num(-1e6, 1e6), 2)(v); return a && a.length === 2 ? (a as [number, number]) : undefined; };
const text = (max: number): Check<string> => v => { const s = str(max)(v); return s === undefined ? undefined : cleanChat(s); };
const order = obj({ x: spot, z: spot, label: text(80), by: who, done: bool });
const FIELD: Check<NetGameField> = obj({ name: text(60), x: spot, z: spot, h: num(-7, 7), l: num(5, 150), w: num(0, 100) });
const ITEM = obj({ team: int(-1, 1), x: spot, z: spot, by: who, home: bool, since: time });
const CELL = obj({ kind: str(24), id: str(48), label: text(60) });
const PLAYER: Check<NetGameScore> = obj({ score: num(-1e6, 1e6), step: int(0, 1 << 25), finished: time, team: int(-1, 1), role: str(12, WORD), state: str(12, WORD), since: time });
const players: Check<Record<string, NetGameScore>> = v => {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length > 16) return undefined; const out: Record<string, NetGameScore> = {};
  for (const [k, x] of Object.entries(v)) { const s = PLAYER(x); if (!s || !PLAYER_ID.test(k)) return undefined; out[k] = s; } return out;
};
const ID = str(16, /^[a-z0-9]+$/);
export const GAME: Check<NetGame> = obj({
  id: ID, kind: oneOf<GameKind>('race', 'tag', 'delivery', ...PARTY), by: str(8, PLAYER_ID), title: text(120), state: oneOf('lobby', 'running', 'done'), rev: int(0, 1e9), startAt: time, endAt: time,
  phase: str(12, WORD), phaseEnd: time, round: int(0, 20), rounds: int(0, 20), players, teams: pair, field: orNull(FIELD), items: list(ITEM, 4), cells: list(CELL, 25), points: list(point, MAX_POINTS), orders: list(order, MAX_ORDERS),
  veh: v => { const s = str(40)(v); return s === undefined ? undefined : NET_ID.test(s) ? s : ''; }, holder: who, x: spot, z: spot, goal: num(0, 3600), note: text(120),
});
/** What the host sends: a whole game, the difference to the previous revision, or the end of one. */
const loose: Check<Record<string, unknown>> = v => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
export const UPDATE = obj({ set: opt(orNull(GAME), null), del: opt(str(16), ''), id: opt(str(16), ''), rev: opt(int(0, 1e9), 0), g: opt(loose, {}), p: opt(loose, {}), /** a game that cannot be played where the asker is */ no: opt(orNull(oneOf<PartyKind>(...PARTY)), null) });

export const ASK = obj({
  op: oneOf('race', 'tag', 'delivery', 'open', 'go', 'join', 'quit', 'cancel', 'step', 'take', 'deliver', 'act', 'sync'), id: opt(str(16), ''), kind: opt(oneOf<PartyKind>(...PARTY), 'freeze'),
  title: opt(str(120), ''), points: opt(list(point, MAX_POINTS), []), orders: opt(list(obj({ x: spot, z: spot, label: str(80) }), MAX_ORDERS), []),
  x: opt(spot, 0), z: opt(spot, 0), n: opt(int(0, MAX_POINTS), 0), countdown: opt(num(3, 120), 0), seconds: opt(num(20, 3600), 600), goal: opt(num(5, 1800), 60),
  /** 'act': what happened in a party game, and to whom */ what: opt(str(12, WORD), ''), who: opt(who, ''),
});
export type Ask = Infer<typeof ASK>;

export const newPlayer = (): NetGameScore => ({ score: 0, step: 0, finished: 0, team: -1, role: '', state: '', since: 0 });
export function newGame(kind: GameKind, by: string, title: string): NetGame {
  return { id: Math.random().toString(36).slice(2, 10) || 'g', kind, by, title, state: 'lobby', rev: 0, startAt: 0, endAt: 0, phase: '', phaseEnd: 0, round: 0, rounds: 0, players: {}, teams: [0, 0], field: null, items: [], cells: [], points: [], orders: [], veh: '', holder: '', x: 0, z: 0, goal: 0, note: '' };
}

type Loose = Record<string, unknown>;
const same = (a: unknown, b: unknown) => a === b || (typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));
const round = (_: string, v: unknown) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v);
/** A copy as it will arrive on the other side. */
export const snapshot = (g: NetGame): NetGame => JSON.parse(JSON.stringify(g, round));
/** Fields that changed between two snapshots; players one by one, null for those who left. */
export function difference(a: NetGame, b: NetGame): { g: Loose; p: Loose } {
  const g: Loose = {}, p: Loose = {}, x = a as unknown as Loose, y = b as unknown as Loose; for (const k in y) if (k !== 'players' && k !== 'rev' && !same(x[k], y[k])) g[k] = y[k];
  for (const id in b.players) { const was = a.players[id] as unknown as Loose | undefined, now = b.players[id] as unknown as Loose; if (!was) { p[id] = now; continue; } const d: Loose = {}; for (const k in now) if (was[k] !== now[k]) d[k] = now[k]; if (Object.keys(d).length) p[id] = d; }
  for (const id in a.players) if (!b.players[id]) p[id] = null; return { g, p };
}
/** Applies a difference and checks the result as if it had arrived whole. */
export function patched(old: NetGame, rev: number, g: Loose, p: Loose): NetGame | undefined {
  const all: Loose = {}; for (const id of Object.keys(old.players)) all[id] = old.players[id]; for (const id of Object.keys(p)) if (p[id] === null) delete all[id]; else all[id] = { ...(all[id] as object | undefined), ...(p[id] as object) };
  return GAME({ ...old, ...g, id: old.id, kind: old.kind, rev, players: all });
}
export function changeOf(old: NetGame | undefined, g: NetGame): 'new' | 'start' | 'done' | 'players' | 'phase' | 'progress' {
  if (!old) return 'new'; if (old.state !== g.state) return g.state === 'done' ? 'done' : 'start'; if (old.phase !== g.phase || old.round !== g.round) return 'phase';
  const a = Object.keys(old.players), b = g.players; return a.length !== Object.keys(b).length || a.some(k => !b[k]) ? 'players' : 'progress';
}
