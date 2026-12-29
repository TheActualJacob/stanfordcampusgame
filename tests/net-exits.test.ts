/** Every party game can be left or called off at any moment, and leaves nobody held, in the dark, in disguise or in a borrowed cart. */
import { expect, it } from 'vitest'; import { BAD_NETWORK, INSTALLED, party, type Peer } from './net-party'; import { begin, clean, game, id, me } from './net-bots'; import { PARTY } from '../src/net/games/model'; import type { SystemFactory } from '../src/core/types'; import { Subjects } from '../src/gadgets/subjects';
/** A picture that takes its time to fade, as in a browser, and a camera list for bingo. */
const screen: SystemFactory = g => { const s = { dark: 0 as 0 | 1, id: 'screen' }; g.landmarks.places = [{ id: 'oval', name: 'The Oval', x: 22, z: -283 }, { id: 'hoover', name: 'The tower', x: 130, z: 60 }, { id: 'gallery', name: 'The gallery', x: 180, z: -160 }]; const l = new Subjects(g); g.gadgets.photo = { add: x => l.add(x), list: () => l.list(), last: null }; g.ui.fade = to => { s.dark = to; return new Promise(r => { let n = 30; const wait = () => (n-- > 0 ? void Promise.resolve().then(() => pending.push(wait)) : r()); wait(); }); }; return s; };
/** Runs once per frame. */ const pending: (() => void)[] = []; const beat = () => { for (const f of pending.splice(0)) f(); };
const dark = (q: Peer) => (q.g.systems.get('screen') as unknown as { dark: number }).dark, far = { conditions: BAD_NETWORK, extra: [screen], at: (i: number): [number, number, number] => [430 + i * 4, 60, 0], ...(process.env.NET_REAL ? { world: INSTALLED } : {}) };
const free = (q: Peer, when: string) => { expect(q.g.player.locked, `${q.name} held after ${when}`).toBe(false); expect(dark(q), `${q.name} in the dark after ${when}`).toBe(0); };

it.each([...PARTY])('%s: leaving and calling off at many moments', async kind => {
  const p = await party(3, { ...far, seed: 31 }), [a, b, c] = p.peers;
  for (const [at, leave] of [[0, false], [.1, false], [.25, false], [.05, true], [.2, true], [.6, false], [1.2, true], [3, false], [7, true], [11, false]] as const) {
    b.g.net.games!.open(kind, { countdown: 20 }); await p.run(3, () => { beat(); return p.peers.every(q => game(q)?.state === 'lobby'); }); if (!game(a)) { expect(kind).toBe('relay'); return; } for (const q of [a, c]) q.g.net.games!.join(game(q)!.id); await p.run(3, () => { beat(); return Object.keys(game(b)?.players ?? {}).length === 3; }); b.g.net.games!.go(game(b)!.id); await p.run(6, () => { beat(); return [a, b, c].every(q => game(q)?.state === 'running'); }); await p.run(at, beat as () => void);
    if (leave && game(c)?.state === 'running') { c.g.net.games!.quit(game(c)!.id); await p.run(1.3, beat as () => void); expect(me(c), `${at}`).toBeUndefined(); free(c, `leaving ${kind} at ${at} s`); expect(c.g.player.vehicle?.netId.startsWith('pg:') ?? false).toBe(false); expect(c.g.player.char.object.visible).toBe(true); }
    if (game(b)?.state === 'running') { b.g.net.games!.cancel(game(b)!.id); } await p.run(1.6, beat as () => void); for (const q of p.peers) { free(q, `calling off ${kind} at ${at} s`); expect(q.t.errors).toEqual([]); } clean(p);
  }
}, 60_000);

it('whoever has taken on a job meanwhile stays with it', async () => {
  const p = await party(3, far), [a, b, c] = p.peers; b.g.net.games!.open('freeze', { countdown: 20 }); await p.run(1, beat as () => void); for (const q of [a, c]) q.g.net.games!.join(game(q)!.id); await p.run(1, beat as () => void); const at = c.g.player.pos.clone(); c.g.missions.active = { id: 's01' } as never; b.g.net.games!.go(game(b)!.id); await p.run(5, beat as () => void); expect(game(a)!.state).toBe('running'); expect(Object.keys(game(a)!.players).sort()).toEqual([id(a), id(b)].sort()); expect(c.g.player.pos.distanceTo(at)).toBeLessThan(2); expect(c.notes.at(-1)).toMatch(/starts without you/); free(c, 'staying behind');
}, 30_000);
void begin;
