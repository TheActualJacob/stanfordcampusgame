/**
 * Real browsers, real tabs: NET_BROWSER=1 npx vitest run tests/net-browser.test.ts   (needs Chromium; about two minutes)
 * Covers BroadcastChannel, tools/relay.mjs, and WebRTC end to end with a local stand-in for the public signalling relays.
 * NET_PUBLIC=1 also tries the public relays the game uses by default. Without NET_BROWSER everything here is skipped.
 */
import type { Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript tool
import { startRelay } from '../tools/relay.mjs';
import { makeRoomCode } from '../src/net/code'; import { tabs, until, type Tabs } from './net-tabs';

const ON = !!process.env.NET_BROWSER, PUBLIC = ON && !!process.env.NET_PUBLIC, CODE = PUBLIC ? makeRoomCode() : 'BRTVW';
describe.skipIf(!ON)('in real browsers', () => {
  let T: Tabs; beforeAll(async () => { T = await tabs({ publicRelays: PUBLIC }); }, 60_000);
  afterEach(async () => { for (const c of T?.browser.contexts() ?? []) await c.close(); }); // also after a failure, or its pages disturb the next test
  afterAll(async () => { await T?.close(); });
  /** Host in one page, join from another, move, drive, chat, leave. */
  async function play(query: string, separate: boolean) {
    const { errors, open } = T; errors.length = 0; const one = await T.context(), two = separate ? await T.context() : one; const t0 = Date.now();
    const a = await open(one, `host=${CODE}&${query}`); await until(a, '__game.net.active'); const b = await open(two, `join=${CODE}&${query}`), loaded = Date.now(); await until(b, '__game.net.active && __game.net.players.size === 2 && [...__game.net.players.values()].every(p => p.char)', 40_000); await until(a, '__game.net.players.size === 2 && [...__game.net.players.values()].every(p => p.char)'); const joined = Date.now();
    await a.evaluate('window.__said = []; __game.events.on("chat", e => __said.push(e.name + ": " + e.text))'); await b.evaluate('__game.settings.name = "Tab two"; __game.net.chat("hello <b>you</b>")'); await until(a, '__said.length > 0'); expect(await a.evaluate('__said[0]')).toMatch(/: hello ‹b›you‹\/b›$/);
    await a.evaluate('(async () => { const g = __game, c = g.player.char, e = g.map.nearestEdge(c.pos.x, c.pos.z, 63, 300), v = window.__car = g.vehicles.spawn("sedan", { x: e.x, z: e.z }, e.heading, { role: "player" }); window.__from = v.pos.toArray(); await g.characters.board(c, v, 0, { instant: true, force: true }); })()'); await a.bringToFront(); await a.keyboard.down('KeyW'); await a.waitForTimeout(4000); await a.keyboard.up('KeyW'); await a.keyboard.down('Space'); await until(a, '__car.vel.length() < .05 && __car.pos.lengthSq() > 0'); await a.waitForTimeout(500); await b.bringToFront(); await b.waitForTimeout(1500); // in one window only the front tab runs
    const where = (p: Page) => p.evaluate(`(() => { const o = [...__game.vehicles.all].find(v => v.netId === ${JSON.stringify('ID')}.replace('ID', window.__id)); return { p: o.pos.toArray(), driver: o.driver?.name ?? '', remote: o.remote }; })()`) as Promise<{ p: number[]; driver: string; remote: boolean }>;
    const id = await a.evaluate('__car.netId'); for (const p of [a, b]) await p.evaluate(`window.__id = ${JSON.stringify(id)}`); const [x, y] = await Promise.all([where(a), where(b)]); const from = await a.evaluate('__from') as number[], moved = Math.hypot(x.p[0] - from[0], x.p[2] - from[2]), off = Math.hypot(x.p[0] - y.p[0], x.p[1] - y.p[1], x.p[2] - y.p[2]);
    const net = await b.evaluate('({ ping: [...__game.net.players.values()].find(p => p.id !== __game.net.selfId).ping, up: Math.round(__game.net.traffic.up), kind: 0 })'); console.log(query || 'webrtc', JSON.stringify({ load: loaded - t0, join: joined - loaded, moved: +moved.toFixed(1), off: +off.toFixed(3), ...(net as object) })); if (!query) expect(await Promise.all([a, b].map(p => p.evaluate('[...__game.systems.get("net").running().transport.fast.values()].map(c => c.readyState + (c.ordered ? " ordered" : "") + c.maxRetransmits)')))).toEqual([['open0'], ['open0']]); // snapshots go through the lossy channel
    expect(y.remote).toBe(true); expect(moved).toBeGreaterThan(3); expect(off).toBeLessThan(.15);
    await a.close(); await until(b, '__game.net.players.size === 1 && __game.net.isHost', 15_000); expect(errors).toEqual([]);
  }
  it('playing alone loads no networking code and opens no connection', async () => {
    const { errors, open, base } = T; errors.length = 0; const c = await T.context(), asked: string[] = [], sockets: string[] = []; c.on('page', p => { p.on('request', r => asked.push(r.url())); p.on('websocket', w => sockets.push(w.url())); });
    const a = await open(c, 'x=1'); await a.waitForTimeout(1500); expect(asked.length).toBeGreaterThan(5); expect(asked.filter(u => /trystero|nostr/i.test(u) || !u.startsWith(base) && !/^(data|blob):/.test(u))).toEqual([]); expect(sockets.filter(u => !u.startsWith('ws://localhost'))).toEqual([]); expect(await a.evaluate('[__game.net.active, __game.net.status, __game.net.players.size, __game.state]')).toEqual([false, 'offline', 0, 'playing']); expect(errors).toEqual([]);
  }, 60_000);
  it('two tabs over BroadcastChannel', () => play('net=tabs', false), 120_000);
  it('two browsers through tools/relay.mjs', async () => { const r = await startRelay({ port: 0 }); try { await play(`relay=${encodeURIComponent(`ws://localhost:${r.port}`)}`, true); } finally { await r.close(); } }, 120_000);
  it(PUBLIC ? 'two browsers over WebRTC, matched by the public relays' : 'two browsers over WebRTC, matched by a local relay', async () => { await play('', true); if (!PUBLIC) expect(T.signal.count()).toBeGreaterThan(0); }, 120_000);
});
