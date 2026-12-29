import type { NetApi } from '../../core/types';
import type { PartyGame, UiFeedMap } from '../api';
/** Sums and conversions behind the phone's play apps. No DOM. */
type Golf = UiFeedMap['golf'];
/** Totals over the holes each player has finished, so a half-played round compares fairly with par. */
export function golfTotals(c: Golf) {
  return { par: c.holes.reduce((s, h) => s + h.par, 0), players: c.players.map(p => { let throws = 0, par = 0, played = 0; c.holes.forEach((h, i) => { const n = p.throws[i]; if (typeof n === 'number' && Number.isFinite(n)) { throws += n; par += h.par; played++; } }); return { throws, diff: throws - par, played }; }) };
}
export const toPar = (d: number) => (d === 0 ? 'even' : d > 0 ? `+${d}` : `-${-d}`);
export const count = (s: { items: { got: boolean }[] }) => s.items.filter(i => i.got).length;

type Net = Pick<NetApi, 'active' | 'chat' | 'selfId'> & { games?: { all: ReadonlyMap<string, { id: string; kind: string; title: string; state: string; players: Record<string, unknown> }>; join(id: string): void; quit(id: string): void } };
/** The session games net already has (races, golden bike), in the shape of the party feed. They start through net's own chat commands. */
export function partyFromNet(net: Net, name: (id: string) => string): UiFeedMap['party'] {
  const api = net.games; if (!api) return { games: [], start() {}, join() {}, leave() {} };
  const live: PartyGame[] = [...api.all.values()].filter(g => g.state !== 'done').map(g => ({ id: g.id, name: g.title || g.kind, icon: { race: 'flag', tag: 'bike', delivery: 'box' }[g.kind] ?? 'party', state: g.state === 'lobby' ? 'lobby' : 'running', players: Object.keys(g.players).map(name), joined: Object.hasOwn(g.players, net.selfId) }));
  const idle: PartyGame[] = [{ id: '/tag', name: 'Golden bike', desc: 'Hold on to the golden bike longer than anyone else.', icon: 'bike', min: 2, state: 'idle' }, { id: '/race', name: 'Race to a waypoint', desc: 'Set a waypoint on the map first. It becomes the finish line.', icon: 'flag', min: 2, state: 'idle' }];
  return { games: [...live, ...idle], start: id => net.chat(id), join: id => api.join(id), leave: id => api.quit(id) };
}
