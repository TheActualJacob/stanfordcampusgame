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

type Net = Pick<NetApi, 'active' | 'chat' | 'selfId' | 'isHost' | 'now'> & { games?: { all: ReadonlyMap<string, { id: string; kind: string; title: string; by: string; state: string; startAt: number; players: Record<string, unknown> }>; join(id: string): void; quit(id: string): void; cancel(id: string): void; go?(id: string): void } };
/** What net can play (src/net/games). Each starts through its chat command, which also checks that the player is free and says why not. */
const NET: (Omit<PartyGame, 'state'> & { kind: string })[] = [
  { id: '/hide', kind: 'hide', party: true, name: 'Hide and seek', desc: 'Turn into a bin, a bush, a scooter or a sign. Whoever is found helps to search.', icon: 'eye' }, { id: '/ball', kind: 'ball', party: true, name: 'Cart ball', desc: 'Two teams, golf carts and one huge ball. First to five.', icon: 'target' },
  { id: '/flag', kind: 'flag', party: true, name: 'Splash flag', desc: 'Two teams, two flags, water balloons. Soaked players walk back to base to dry off.', icon: 'balloon' }, { id: '/freeze', kind: 'freeze', party: true, name: 'Freeze tag', desc: 'Catchers freeze you with a touch. A friend can free you.', icon: 'hand' },
  { id: '/race', kind: 'race', name: 'Race to a waypoint', desc: 'Set a waypoint on the map first. It becomes the finish line.', icon: 'flag' }, { id: '/tag', kind: 'tag', name: 'Golden bike', desc: 'Hold on to the golden bike longer than anyone else.', icon: 'bike' },
];
const SIDE = /^(race|tag|delivery)$/;
/** Net's games in the shape of the party feed. `offered`: somebody already lists what can be opened, so only add the rest. One party game runs at a time; races and the golden bike run beside it. */
export function partyFromNet(net: Net, name: (id: string) => string, offered = false): UiFeedMap['party'] {
  const api = net.games; if (!api) return { games: [], start() {}, join() {}, leave() {} };
  const open = [...api.all.values()].filter(g => g.state !== 'done'), live: PartyGame[] = open.map(g => { const k = NET.find(n => n.kind === g.kind); return { id: g.id, name: g.title || k?.name || 'Game', icon: k?.icon ?? (g.kind === 'delivery' ? 'box' : 'party'), state: g.state === 'lobby' ? 'lobby' : 'running', players: Object.keys(g.players).map(name), joined: Object.hasOwn(g.players, net.selfId), party: !SIDE.test(g.kind), boss: g.by === net.selfId || net.isHost, startsIn: g.state === 'lobby' ? Math.max(0, Math.ceil(g.startAt - net.now())) : undefined }; });
  const busy = live.some(g => g.party), idle: PartyGame[] = NET.filter(n => (n.party ? !busy && !offered : !open.some(g => g.kind === n.kind))).map(({ kind: _, ...n }) => ({ ...n, min: 2, state: 'idle' }));
  return { games: [...live, ...idle], start: id => net.chat(id), join: id => api.join(id), leave: id => api.quit(id), go: id => api.go?.(id), cancel: id => api.cancel(id) };
}
/** Are we in a party game that has begun? */
export const inParty = (net: { games?: { all: ReadonlyMap<string, { kind: string; state: string; players: Record<string, unknown> }> }; selfId: string }) => { if (net.games) for (const g of net.games.all.values()) if (g.state === 'running' && Object.hasOwn(g.players, net.selfId) && !SIDE.test(g.kind)) return true; return false; };
/** Why the player cannot take part in a party game right now, in net's own words. */
export const notFree = (g: { missions: { active: unknown }; wanted: { stars: number } }) => (g.missions.active ? 'Finish your current job first.' : g.wanted.stars > 0 ? 'Shake off campus safety first.' : null);
