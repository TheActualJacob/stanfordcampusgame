/** The real transports that work without a browser: the WebSocket relay (against tools/relay.mjs) and BroadcastChannel. */
import { afterEach, expect, it } from 'vitest';
import { RelayTransport } from '../src/net/transport/relay'; import { TabsTransport } from '../src/net/transport/broadcast'; import { pickTransport } from '../src/net/transport/index';
import type { Transport } from '../src/net/transport/types';
// @ts-expect-error plain JavaScript tool
import { startRelay } from '../tools/relay.mjs';

const cleanup: (() => unknown)[] = []; afterEach(async () => { for (const f of cleanup.splice(0).reverse()) await f(); });
const until = async (what: string, f: () => boolean, ms = 3000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise(r => setTimeout(r, 5)); } };
/** Wraps a transport and records what it reports. */
function tap<T extends Transport>(t: T) {
  const seen = { t, peers: [] as string[], data: [] as { from: string; bytes: number[] }[], problems: [] as string[] };
  t.onPeer = id => { seen.peers.push(id); }; t.onPeerGone = id => { seen.peers.splice(seen.peers.indexOf(id), 1); }; t.onData = (from, d) => { seen.data.push({ from, bytes: [...d] }); }; t.onProblem = m => { seen.problems.push(m); }; cleanup.push(() => t.close()); return seen;
}
const relay = async (limits = {}, origins: string[] = []) => { const r = await startRelay({ port: 0, limits, origins }); cleanup.push(() => r.close()); return { url: `ws://localhost:${r.port}`, close: r.close as () => Promise<void>, port: r.port as number }; };

it('the relay connects a room, keeps rooms apart and announces arrivals and departures', async () => {
  const { url } = await relay(), [a, b, c, other] = Array.from({ length: 4 }, () => tap(new RelayTransport(url)));
  await a.t.open('BCDFG'); await b.t.open('BCDFG'); await other.t.open('XXXXX'); await until('a sees b', () => a.peers.length === 1 && b.peers.length === 1);
  await c.t.open('BCDFG'); await until('three', () => a.peers.length === 2 && b.peers.length === 2 && c.peers.length === 2);
  a.t.send(a.peers[0], new Uint8Array([1, 2, 3]), true); await until('b hears a', () => b.data.length === 1); expect(b.data[0]).toEqual({ from: b.peers[0], bytes: [1, 2, 3] });
  const big = Uint8Array.from({ length: 60_000 }, (_, i) => i & 255); c.t.send(c.peers[1], big, true); await until('b hears c', () => b.data.length === 2); expect(b.data[1].bytes).toEqual([...big]); expect(b.data[1].from).toBe(b.peers[1]);
  expect(c.data).toEqual([]); expect(other.peers).toEqual([]); b.t.close(); await until('b left', () => a.peers.length === 1 && c.peers.length === 1);
});
it('the relay refuses a full room, foreign origins, bad rooms and oversized messages', async () => {
  const { url } = await relay({ perRoom: 2 }), [a, b, c] = Array.from({ length: 3 }, () => tap(new RelayTransport(url))); await a.t.open('BCDFG'); await b.t.open('BCDFG');
  await expect(c.t.open('BCDFG')).rejects.toThrow('full'); await expect(c.t.open('no such room')).rejects.toThrow('relay'); await until('peers', () => a.peers.length === 1);
  a.t.send(a.peers[0], new Uint8Array(70_000), true); await until('cut off', () => a.problems.length > 0); expect(b.data).toEqual([]);
  const strict = await relay({}, ['https://game.example']); await expect(tap(new RelayTransport(strict.url)).t.open('BCDFG')).rejects.toThrow('relay');
  await expect(tap(new RelayTransport('http://nope')).t.open('BCDFG')).rejects.toThrow('not valid');
});
it('the relay client reconnects by itself after an outage', async () => {
  const first = await relay(), a = tap(new RelayTransport(first.url)), b = tap(new RelayTransport(first.url)); await a.t.open('BCDFG'); await b.t.open('BCDFG'); await until('met', () => a.peers.length === 1 && b.peers.length === 1);
  await first.close(); await until('noticed', () => !a.peers.length && !b.peers.length); const again = await startRelay({ port: first.port }); cleanup.push(() => again.close());
  await until('back', () => a.peers.length === 1 && b.peers.length === 1, 8000); a.t.send(a.peers[0], new Uint8Array([7]), true); await until('talking', () => b.data.length === 1);
}, 12_000);
it('tabs find each other over BroadcastChannel', async () => {
  const [a, b, c] = Array.from({ length: 3 }, () => tap(new TabsTransport())); await a.t.open('BCDFG'); await b.t.open('BCDFG'); await until('two', () => a.peers.length === 1 && b.peers.length === 1);
  await c.t.open('BCDFG'); await until('three', () => [a, b, c].every(x => x.peers.length === 2)); a.t.send(a.peers[1], new Uint8Array([9, 8]), false); await until('data', () => c.data.length === 1); expect(c.data[0].bytes).toEqual([9, 8]); expect(b.data).toEqual([]);
  a.t.close(); await until('gone', () => b.peers.length === 1 && c.peers.length === 1);
});
it('picks the transport from the address, WebRTC by default', () => {
  const kind = (q: string, env = {}) => pickTransport(new URLSearchParams(q), env).kind; expect([kind(''), kind('net=tabs'), kind('relay=wss://x.y'), kind('net=relay'), kind('net=webrtc', { VITE_RELAY_URL: 'wss://x.y' })]).toEqual(['webrtc', 'tabs', 'relay', 'relay', 'webrtc']);
});
