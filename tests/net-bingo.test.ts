/** Photo bingo: the card, finds from the camera's `photo` event, the first row wins. */
import { expect, it } from 'vitest'; import type { SystemFactory } from '../src/core/types'; import { Subjects } from '../src/gadgets/subjects'; import gadgets from '../src/gadgets/index'; import { BAD_NETWORK, INSTALLED, party, type Party, type Peer } from './net-party'; import { agree, begin, clean, game, id, me, metered } from './net-bots'; import { BINGO, LINES, fits, lineIn, makeCard } from '../src/net/games/bingo';

/** A few landmarks and the camera's own list of subjects, without its lens. */
const camera: SystemFactory = g => { g.landmarks.places = [{ id: 'oval', name: 'The Oval', x: 22, z: -283 }, { id: 'hoover', name: 'The tower', x: 130, z: 60 }, { id: 'gallery', name: 'The gallery', x: 180, z: -160 }, { id: 'dish', name: 'The Dish', x: -1800, z: 1900 }, { id: 'church', name: 'The church', x: -67, z: 65 }]; const list = new Subjects(g); g.gadgets.photo = { add: s => list.add(s), list: () => list.list(), last: null }; return { id: 'camera' }; };
const start = async (p: Party, who = p.peers) => { await begin(p, 'bingo', who); await p.run(12, () => p.peers.every(q => game(q)?.phase === 'play')); await p.run(.5); };
/** A photo of these cells. */
const snap = (q: Peer, cells: number[], score = 60) => q.g.events.emit('photo', { score, subjects: cells.map(i => { const c = game(q)!.cells[i]; return { kind: c.kind, id: c.id, name: c.label, score }; }), pos: q.g.player.pos.clone() });

it('the card holds nine different things one can find here, with a friend in the middle, and nothing from quiet or far places', async () => {
  const p = await party(2, { conditions: BAD_NETWORK, extra: [camera], world: INSTALLED }), g = p.peers[0].g, all = g.gadgets.photo!.list(); const seen = new Set<string>(); for (let k = 0; k < 40; k++) { const c = makeCard(g, all, { x: 22, z: -283 })!; expect(c.length).toBe(9); expect(new Set(c.map(x => x.id)).size).toBe(9); expect(c[4].id).toBe('friend'); for (const x of c) { seen.add(x.id); expect(x.id).not.toMatch(/church|dish|sky:|glide|kite/); expect(x.label.length).toBeGreaterThan(2); if (x.id.startsWith('vehicle:') && x.id !== 'vehicle:air') { const s = g.vehicles.specs[x.id.slice(8)]; expect(s.traffic + s.parked).toBeGreaterThanOrEqual(1); } } } expect(seen.size).toBeGreaterThan(12); expect(fits({ kind: 'friend', id: 'friend', label: '' }, { id: 'friend:air', kind: 'friend' })).toBe(true); expect(lineIn(0b000010011)).toBeUndefined(); expect(lineIn(0b100010001)).toEqual([0, 4, 8]); expect(makeCard(g, [], { x: 0, z: 0 })).toBeNull();
});

it('finds count once, only while good enough and at a believable pace; the first full row wins', async () => {
  const p = await party(3, { conditions: BAD_NETWORK, extra: [camera] }), [a, b, c] = p.peers; await start(p); for (const q of p.peers) expect(game(q)!.cells).toEqual(game(a)!.cells); await agree(p); snap(b, [0]); snap(b, [0]); snap(b, [1], BINGO.least - 5); await p.run(1); expect(me(b)!.step).toBe(1); expect(me(b)!.score).toBe(1); expect(game(a)!.state).toBe('running');
  snap(c, [0, 4]); await p.run(1); expect(me(c)!.score).toBe(2); expect(me(b)!.step).toBe(1); await p.run(.5); expect(b.notes.join('|')).toMatch(/P2 needs only one more photo/); // everybody has their own marks
  c.g.net.games!.quit(game(c)!.id); await p.run(1); expect(me(c)).toBeUndefined(); c.g.net.games!.join(game(c)!.id); await p.run(1); expect(me(c)!.score).toBe(0); a.g.net.leave(); p.peers.shift(); await p.run(4); expect(me(b)!.step).toBe(1); expect(game(b)!.state).toBe('running'); // the host left
  snap(b, [1]); await p.run(1); snap(b, [2]); await p.run(1); for (const q of p.peers) { expect(game(q)!.state).toBe('done'); expect(game(q)!.note).toMatch(/^[34] photos and a full row$/); } /* a friend in mid-air also counts as a friend */ expect(me(b)!.score).toBeGreaterThanOrEqual(6); expect(b.notes.at(-1)).toMatch(/win/i); await agree(p); clean(p);
}, 30_000);

it('a dishonest player cannot fill the card at once', async () => {
  const p = await party(2, { conditions: BAD_NETWORK, extra: [camera] }), [a, evil] = p.peers; await start(p); const g = game(evil)!, ask = (n: number) => evil.net.running()!.games.request({ op: 'act', id: g.id, what: 'found', n }); for (const n of [0, 1, 3, 5, 7, 8, 2, 4, 6]) ask(n); ask(30); await p.run(1); expect(game(a)!.state).toBe('running'); expect(me(evil)!.score ?? 0).toBeLessThanOrEqual(BINGO.burst); expect(game(a)!.players[id(evil)].score).toBe(BINGO.burst);
});

it('works with the real camera, which is lent and given back', async () => {
  const p = await party(2, { conditions: BAD_NETWORK, extra: [gadgets], world: INSTALLED }), [a, b] = p.peers; a.g.landmarks.places = camera(a.g) && a.g.landmarks.places; delete a.g.gadgets.owned.camera; const was = a.g.gadgets.current; await start(p); expect(a.g.gadgets.owned.camera).toBe(1); expect(a.g.gadgets.current).toBe('camera'); snap(a, LINES[7]); await p.run(1.5); expect(game(b)!.state).toBe('done'); expect(a.g.gadgets.owned.camera).toBeUndefined(); expect(a.g.gadgets.current).toBe(was); clean(p);
});

it('twelve photographers cost next to nothing', async () => {
  const p = await party(12, { conditions: BAD_NETWORK, extra: [camera], seed: 21 }); await start(p); const up = await metered(p, 12, t => { const q = p.peers[Math.floor(t * 4) % 12]; if (Math.abs(t * 4 - Math.round(t * 4)) < .02 && game(q)?.state === 'running') snap(q, [[1], [3], [5], [7]][Math.floor(t / 3) % 4]); }); expect(up.worst).toBeLessThan(25_000); expect(Object.values(game(p.peers[0])!.players).some(x => x.score > 0)).toBe(true); await agree(p);
}, 60_000);
