/** Players without people: they steer through the same input as everybody else. Shared by the party game tests. */
import { expect } from 'vitest'; import type { NetGame, PartyKind } from '../src/net/api'; import { snapshot } from '../src/net/games/model'; import { problems, type Party, type Peer } from './net-party';

export const id = (q: Peer) => q.g.net.selfId;
/** The party game as this player sees it. */
export const game = (q: Peer): NetGame | undefined => [...(q.g.net.games?.all.values() ?? [])].find(g => !['race', 'tag', 'delivery'].includes(g.kind));
export const me = (q: Peer) => game(q)?.players[id(q)];
type Spot = { x: number; z: number };
/** Head for a point on foot, or stand still. */
export function walk(q: Peer, to: Spot | null, sprint = true) {
  const i = q.t.input, p = q.g.player.pos, d = to ? Math.hypot(to.x - p.x, to.z - p.z) : 0; i.moveX = 0; i.moveY = to && d > .3 ? 1 : 0; i.hold('sprint', sprint && !!to && d > 3); if (to) q.g.player.camera.yaw = Math.atan2(to.z - p.z, to.x - p.x);
}
/** Drive towards a point; returns the distance. */
export function steer(q: Peer, to: Spot, speed = 1): number {
  const i = q.t.input, v = q.g.player.vehicle; if (!v) { i.throttle = i.brake = i.moveX = 0; return Infinity; } const d = Math.hypot(to.x - v.pos.x, to.z - v.pos.z), a = Math.atan2(to.z - v.pos.z, to.x - v.pos.x) - v.heading, off = Math.atan2(Math.sin(a), Math.cos(a));
  i.moveX = Math.max(-1, Math.min(1, off * 1.8)); const back = Math.abs(off) > 2.2 && d < 12; i.throttle = back ? 0 : Math.abs(off) > 1.2 ? .5 * speed : speed; i.brake = back ? 1 : 0; if (back) i.moveX = -i.moveX; return d;
}
export const idle = (q: Peer) => { const i = q.t.input; i.moveX = i.moveY = i.throttle = i.brake = 0; i.hold('sprint', false); i.hold('handbrake', false); };
/** Where another player is, as this one sees it. */
export const sees = (q: Peer, who: string): Spot | null => { if (who === id(q)) return q.g.player.pos; const c = q.net.running()!.context.avatars.get(who)?.ref; return c ? (('vehicle' in c && c.vehicle) || c).pos : null; };
export const closest = (q: Peer, ids: string[]) => { const p = q.g.player.pos; return ids.map(w => ({ w, at: sees(q, w) })).filter(o => o.at).sort((a, b) => Math.hypot(a.at!.x - p.x, a.at!.z - p.z) - Math.hypot(b.at!.x - p.x, b.at!.z - p.z))[0]; };

/** One player opens a game, the others accept, and it starts. */
export async function begin(p: Party, kind: PartyKind, who: Peer[] = p.peers, by = who[who.length - 1]) {
  by.g.net.games!.open(kind, { countdown: 30 }); await p.run(1); for (const q of p.peers) { expect(game(q)?.kind, q.name).toBe(kind); expect(game(q)!.state).toBe('lobby'); }
  for (const q of who) if (q !== by) q.g.net.games!.join(game(q)!.id); await p.run(1); expect(Object.keys(game(p.peers[0])!.players).sort()).toEqual(who.map(id).sort()); by.g.net.games!.go(game(by)!.id); await p.run(6, () => who.every(q => game(q)?.state === 'running')); await p.run(1);
}
/** Everybody has the same picture of the game, and nobody simulates anything twice. A change may be under way for a moment. */
export async function agree(p: Party) {
  const all = () => p.peers.map(q => { const g = game(q); return JSON.stringify(g && { ...snapshot(g), rev: 0 }); }); await p.run(1, () => new Set(all()).size === 1 && !problems(p).length); const [a, ...rest] = all(); for (const g of rest) expect(JSON.parse(g ?? 'null')).toEqual(JSON.parse(a ?? 'null')); expect(problems(p)).toEqual([]); expect(p.peers.flatMap(q => q.t.errors)).toEqual([]);
}
/** After a game nothing of it may stay behind. */
export function clean(p: Party) { for (const q of p.peers) { expect(q.g.player.locked, q.name).toBe(false); expect(q.g.scene.children.some(o => o.name === 'net-game'), q.name).toBe(false); expect([...q.g.vehicles.all].filter(v => v.netId.startsWith('pg:')).length, q.name).toBe(0); expect(q.g.player.char.object.visible, q.name).toBe(true); } }
/** Runs and measures: the highest upload of anybody over any whole second, in bytes per second. */
export async function metered(p: Party, seconds: number, each?: (t: number) => boolean | void) {
  const of = () => p.peers.map(q => q.net.running()?.mesh.sentBytes ?? 0); let last = of(), at = 0, worst = 0, sum = 0, n = 0; await p.run(seconds, t => { if (t - at >= 2) { const now = of(), up = now.map((b, i) => (b - last[i]) / (t - at)); worst = Math.max(worst, ...up); sum += Math.max(...up); n++; last = now; at = t; } return each?.(t); }); return { worst, mean: sum / Math.max(1, n) };
}
