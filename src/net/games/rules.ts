/** What the rules of one game look like. Rules run on the host only and change nothing but the NetGame they are given, so another host can carry on at any moment. */
import type { NetGame, NetGameField } from '../api';
import type { Context } from '../context';
import type { FieldUse } from './fields';
import type { Ask } from './model';

export interface Referee {
  readonly c: Context; /** shared clock, seconds */ readonly now: number;
  /** Send what changed. Without a call, changes of scores go out by themselves a few times per second. */ publish(g: NetGame): void;
  phase(g: NetGame, name: string, seconds: number): void; finish(g: NetGame, note?: string): void;
  /** Is this player so close to a place, as far as the host can see? */ near(id: string, x: number, z: number, d: number): boolean;
  /** Are these two within reach of each other? Allows for both being seen a moment late. */ touching(a: string, b: string): boolean;
  /** Scratch notes of the host, e.g. since when somebody is outside. Lost when the host changes, so nothing may depend on them for long. */ readonly memo: Map<string, number>;
  /** The ball of the running game, if it has one. */ ball: { readonly pos: { x: number; y: number; z: number }; readonly lastTouch: string } | null;
  at(id: string): { x: number; z: number } | null; field(use: FieldUse, id: string): NetGameField | null;
}
export interface Rules {
  title: string; /** one line for the lobby */ about: string; /** seconds until it starts */ lobby: number; teams?: boolean;
  /** Prepare when the lobby opens. False: not possible here. */ setup?(r: Referee, g: NetGame, by: string): boolean;
  start(r: Referee, g: NetGame): void;
  /** Several times per second. */ tick?(r: Referee, g: NetGame, dt: number): void;
  /** The time of the current phase is up. */ timeout(r: Referee, g: NetGame): void;
  /** A player says that something happened. Check it. */ act?(r: Referee, g: NetGame, from: string, a: Ask): void;
  /** Joined while it runs; already in `players`. */ join?(r: Referee, g: NetGame, id: string): void;
  /** Already removed from `players`. */ leave?(r: Referee, g: NetGame, id: string): void;
}

// ───────────── shared by several games ─────────────
/** Players in the order in which they came into the session: the same list for every host. */
export const lineUp = (r: Referee, g: NetGame) => Object.keys(g.players).sort((a, b) => r.c.session.order(a) - r.c.session.order(b) || (a < b ? -1 : 1));
export const set = (g: NetGame, id: string, state: string, now: number) => { const p = g.players[id]; if (p) { p.state = state; p.since = now; } };
export const having = (g: NetGame, role: string, state?: string) => Object.keys(g.players).filter(id => g.players[id].role === role && (state === undefined || g.players[id].state === state));
/** The smaller team; when both are equal, the one that is behind. */
export function smallerTeam(g: NetGame, except?: string): number {
  const n = [0, 0]; for (const [id, p] of Object.entries(g.players)) if (id !== except && p.team >= 0) n[p.team]++; return n[0] !== n[1] ? +(n[1] < n[0]) : +(g.teams[1] < g.teams[0]);
}
export function makeTeams(r: Referee, g: NetGame) { lineUp(r, g).forEach((id, i) => { g.players[id].team = i % 2; }); }
/** After somebody left: move the last one over when the teams differ by two or more. */
export function levelTeams(r: Referee, g: NetGame) {
  const ids = lineUp(r, g), of = (t: number) => ids.filter(id => g.players[id].team === t), a = of(0), b = of(1); if (Math.abs(a.length - b.length) < 2) return;
  const [big, to] = a.length > b.length ? [a, 1] : [b, 0], idle = big.filter(id => !g.items.some(i => i.by === id)), id = (idle.length ? idle : big).at(-1)!; g.players[id].team = to; set(g, id, '', r.now);
}
/** Everyone has a role once: `count` of them per round, moving down the list. */
export function rolesFor(ids: string[], round: number, count: number): Set<string> { const s = new Set<string>(); for (let i = 0; i < count; i++) s.add(ids[((round - 1) * count + i) % ids.length]); return s; }
/** One in five, at least one, never everybody. */
export const fewOf = (n: number) => Math.max(1, Math.min(n - 1, Math.round(n / 4.5)));
