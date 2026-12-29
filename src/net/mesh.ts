/**
 * Links between players on top of a transport: identity handshake, keepalive and round-trip time, silence timeouts,
 * rate limits, and one-hop relaying through a common neighbour for pairs whose networks refuse a direct connection.
 *
 * A "wire" is one transport connection (unproven until its Hello arrives), a "link" is the way to one player.
 */
import { BitReader, BitWriter } from './bits';
import { PLAYER_ID } from './code';
import { LINK, MAX_PLAYERS, PROTOCOL } from './config';
import { Timeline } from './timeline';
import type { Transport } from './transport/types';
import { Bucket, Msg, bool, cleanName, int, list, obj, packJson, readJson, str, type Infer } from './wire';

interface Wire { tid: string; id: string | null; helloAt: number; bytes: Bucket; messages: Bucket; forwarded: Bucket; strikes: number; strikeAt: number; blocked: boolean }
export interface Link {
  id: string; name: string; up: boolean; /** transport id when directly connected */ tid: string | null; /** player who relays for us */ via: string | null;
  /** Their session counter: another value means they lost our state and need everything again. */ incarnation: number;
  upSince: number; heardAt: number; pingAt: number; /** transport connection vanished at (0 = no) */ lostAt: number;
  /** ms, smoothed */ rtt: number; asleep: boolean; asleepSince: number; neighbours: Set<string>; timeline: Timeline;
  /** What they said about their session. */ host: string; term: number; size: number;
}
export type DownReason = 'left' | 'timeout' | 'lost' | 'blocked';

const HELLO = obj({ v: int(0, 1e6), id: str(8, PLAYER_ID), name: str(200), inc: int(0, 2 ** 31), ack: bool, host: str(8), term: int(0, 1e9), n: int(0, 64), peers: list(str(8), 64) });
type Hello = Infer<typeof HELLO>;
type Path = { tid: string } | { via: string };

/** What the session layer tells others about itself in every Hello and Ping. */
export interface SessionInfo { host: string; term: number; size: number; asleep: boolean; name: string }

export class Mesh {
  readonly links = new Map<string, Link>();
  private wires = new Map<string, Wire>(); private missing = new Map<string, { since: number; triedAt: number; tries: number }>();
  private incarnation = 1 + Math.floor(Math.random() * 1e6); private lastTick: number; private w = new BitWriter();

  onUp: (l: Link) => void = () => {};
  onDown: (l: Link, why: DownReason) => void = () => {};
  /** Fresh session info arrived with a Hello or Ping. */
  onInfo: (l: Link) => void = () => {};
  onMessage: (l: Link, type: Msg, data: Uint8Array) => void = () => {};
  onVersionMismatch: (theirs: number) => void = () => {};
  /** Players we should be connected to (the roster). */
  wanted: () => Iterable<string> = () => [];
  info: () => SessionInfo = () => ({ host: '', term: 0, size: 1, asleep: false, name: 'Player' });
  sharedTime: () => number = () => 0;
  onClock: (l: Link, rtt: number, sharedTime: number) => void = () => {};
  /** Payload bytes sent, for tuning and tests. */ sentBytes = 0; readonly sentByType: Record<number, number> = {};

  constructor(readonly selfId: string, private transport: Transport, private clock: () => number) {
    this.lastTick = clock();
    transport.onPeer = tid => { const now = clock(); this.wires.set(tid, { tid, id: null, helloAt: -1e9, bytes: new Bucket(LINK.bytesPerSecond, LINK.bytesBurst, now), messages: new Bucket(LINK.messagesPerSecond, LINK.messagesBurst, now), forwarded: new Bucket(LINK.forwardBytesPerSecond, LINK.forwardBytesBurst, now), strikes: 0, strikeAt: now, blocked: false }); this.hello({ tid }, false); };
    transport.onPeerGone = tid => this.wireGone(tid);
    transport.onData = (tid, data) => this.receive(tid, data);
  }

  // ───────────── sending ─────────────
  up(id: string): boolean { return !!this.links.get(id)?.up; }
  send(id: string, data: Uint8Array, reliable: boolean): void {
    const l = this.links.get(id); if (!l?.up) return;
    if (l.tid) this.raw(l.tid, data, reliable); else if (l.via) this.sendVia(l.via, id, data, reliable, false);
  }
  private raw(tid: string, data: Uint8Array, reliable: boolean) { this.sentBytes += data.length; this.sentByType[data[0]] = (this.sentByType[data[0]] ?? 0) + data.length; this.transport.send(tid, data, reliable); }
  /** Forward frame: [type][flags: 1 reliable, 2 second leg][player id][payload]. First leg names the receiver, second leg the sender. */
  private sendVia(relay: string, id: string, data: Uint8Array, reliable: boolean, secondLeg: boolean) {
    const tid = this.links.get(relay)?.tid; if (!tid) return;
    this.raw(tid, this.w.reset().uint(Msg.Forward, 8).uint(+reliable | (+secondLeg << 1), 8).str(id, 8).bytes(data).finish(), reliable);
  }
  private hello(path: Path, ack: boolean) {
    const i = this.info(), data = packJson(Msg.Hello, { v: PROTOCOL, id: this.selfId, name: i.name, inc: this.incarnation, ack, host: i.host, term: i.term, n: i.size, peers: this.directNeighbours() });
    if ('tid' in path) { const w = this.wires.get(path.tid); if (w) w.helloAt = this.clock(); this.raw(path.tid, data, true); }
  }
  private helloVia(via: string, id: string, ack: boolean) {
    const i = this.info(); this.sendVia(via, id, packJson(Msg.Hello, { v: PROTOCOL, id: this.selfId, name: i.name, inc: this.incarnation, ack, host: i.host, term: i.term, n: i.size, peers: this.directNeighbours() }), true, false);
  }
  private directNeighbours(): string[] { const o: string[] = []; for (const l of this.links.values()) if (l.up && l.tid) o.push(l.id); return o.slice(0, MAX_PLAYERS * 2); }

  // ───────────── receiving ─────────────
  private receive(tid: string, data: Uint8Array) {
    const wire = this.wires.get(tid); if (!wire || wire.blocked || !data.length) return;
    const now = this.clock();
    if (data.length > LINK.maxMessage) return this.strike(wire, 5);
    if (!wire.messages.take(1, now) || !wire.bytes.take(data.length, now)) return this.strike(wire, .2);
    const type = data[0] as Msg;
    if (type === Msg.Hello) return this.onHello({ tid }, data, wire);
    if (!wire.id) return;
    if (type === Msg.Forward) return this.onForward(wire, data, now);
    const l = this.links.get(wire.id); if (!l) return;
    // They still think we are connected, but we gave up on them (or they on us): start over.
    if (!l.up || l.tid !== tid) { if (now - wire.helloAt > 1000) this.hello({ tid }, false); return; }
    this.deliver(l, type, data, now);
  }
  private onForward(wire: Wire, data: Uint8Array, now: number) {
    const r = new BitReader(data, 1), flags = r.uint(8), id = r.str(), payload = data.subarray(r.pos >> 3), from = wire.id!;
    if (!r.ok || !payload.length || payload[0] === Msg.Forward || !PLAYER_ID.test(id)) return this.strike(wire, 1);
    if (!(flags & 2)) { // we are the relay
      const target = this.links.get(id); if (id === this.selfId || !target?.up || !target.tid || !this.links.get(from)?.up) return;
      if (!wire.forwarded.take(data.length, now)) return;
      return this.sendVia(id, from, payload, !!(flags & 1), true);
    }
    if (id === this.selfId || id === from) return;
    const type = payload[0] as Msg; if (type === Msg.Hello) return this.onHello({ via: from, id }, payload, wire);
    const l = this.links.get(id);
    if (l?.up && l.via === from) this.deliver(l, type, payload, now);
    else if (!l?.up && this.mayRetry(id, now)) this.helloVia(from, id, false);
  }
  private onHello(path: { tid: string } | { via: string; id: string }, data: Uint8Array, wire: Wire) {
    const h = readJson(data, HELLO); if (!h) return this.strike(wire, 3);
    if (h.v !== PROTOCOL) { this.onVersionMismatch(h.v); if ('tid' in path && !h.ack) this.hello(path, true); return; }
    if (h.id === this.selfId) return;
    if ('tid' in path ? wire.id !== null && wire.id !== h.id : path.id !== h.id) return this.strike(wire, 5);
    const now = this.clock(); let l = this.links.get(h.id);
    // Nobody can take over the identity of a player who is still talking to us on another connection.
    if (l?.up && l.tid && l.tid !== ('tid' in path ? path.tid : null) && now - l.heardAt < 3000) return;
    if (!l) this.links.set(h.id, (l = { id: h.id, name: '', up: false, tid: null, via: null, incarnation: 0, upSince: 0, heardAt: now, pingAt: 0, lostAt: 0, rtt: 120, asleep: false, asleepSince: 0, neighbours: new Set(), timeline: new Timeline(), host: '', term: 0, size: 1 }));
    const tid = 'tid' in path ? path.tid : null, via = 'tid' in path ? null : path.via, restart = !l.up || l.incarnation !== h.inc || l.tid !== tid || l.via !== via;
    if (tid) wire.id = h.id;
    l.tid = tid; l.via = via; l.lostAt = 0; l.incarnation = h.inc; l.name = cleanName(h.name); l.heardAt = now; l.neighbours = new Set(h.peers); this.setInfo(l, h.host, h.term, h.n);
    this.missing.delete(h.id);
    if (!h.ack) { if (tid) this.hello({ tid }, true); else this.helloVia(via!, h.id, true); }
    if (restart) { l.up = true; l.upSince = now; l.pingAt = 0; l.asleep = false; l.timeline = new Timeline(); this.onUp(l); }
    this.onInfo(l);
  }
  private setInfo(l: Link, host: string, term: number, size: number) { l.host = PLAYER_ID.test(host) ? host : ''; l.term = term; l.size = size; }

  private deliver(l: Link, type: Msg, data: Uint8Array, now: number) {
    l.heardAt = now;
    if (type === Msg.Ping) this.onPing(l, data, now);
    else if (type === Msg.Pong) this.onPong(l, data, now);
    else if (type === Msg.Bye) this.down(l, 'left');
    else this.onMessage(l, type, data);
  }
  private ping(l: Link, now: number) {
    const i = this.info(), n = this.directNeighbours(); l.pingAt = now;
    this.w.reset().uint(Msg.Ping, 8).uint(+i.asleep, 8).uint(now >>> 0, 32).str(i.host, 8).uint(i.term, 32).uint(i.size, 8).uint(n.length, 8); for (const id of n) this.w.str(id, 8);
    this.send(l.id, this.w.finish(), false);
  }
  /** Tell everyone right away, e.g. that we fall asleep or wake up. */
  pingAll() { const now = this.clock(); for (const l of this.links.values()) if (l.up) this.ping(l, now); }
  private onPing(l: Link, data: Uint8Array, now: number) {
    const r = new BitReader(data, 1), asleep = r.uint(8) === 1, t = r.uint(32), host = r.str(), term = r.uint(32), size = r.uint(8), n = Math.min(r.uint(8), 64), ids = new Set<string>();
    for (let i = 0; i < n; i++) ids.add(r.str()); if (!r.ok) return this.punish(l.id, 1);
    if (asleep !== l.asleep) { l.asleep = asleep; l.asleepSince = now; }
    l.neighbours = ids; this.setInfo(l, host, term, size);
    const shared = Math.max(0, Math.round(this.sharedTime() * 10_000));
    this.send(l.id, this.w.reset().uint(Msg.Pong, 8).uint(t, 32).uint(shared % 2 ** 32, 32).uint(Math.floor(shared / 2 ** 32), 21).align().finish(), false);
    this.onInfo(l);
  }
  private onPong(l: Link, data: Uint8Array, now: number) {
    const r = new BitReader(data, 1), t = r.uint(32), shared = (r.uint(32) + r.uint(21) * 2 ** 32) / 10_000; if (!r.ok) return this.punish(l.id, 1);
    const rtt = (now >>> 0) - t + (now % 1); if (rtt < 0 || rtt > 10_000) return;
    l.rtt += (rtt - l.rtt) * (now - l.upSince < LINK.freshFor ? .5 : .15); this.onClock(l, rtt, shared);
  }

  // ───────────── lifecycle ─────────────
  private wireGone(tid: string) {
    this.wires.delete(tid);
    for (const l of this.links.values()) if (l.tid === tid) { l.tid = null; if (l.up) { l.lostAt = this.clock(); this.missing.set(l.id, { since: -1e9, triedAt: -1e9, tries: 0 }); } }
  }
  private down(l: Link, why: DownReason) {
    if (!l.up) return; l.up = false; l.via = null; l.lostAt = 0; this.incarnation++;
    if (why === 'left') this.missing.set(l.id, { since: this.clock() + 5000, triedAt: -1e9, tries: 0 });
    this.onDown(l, why);
    for (const o of this.links.values()) if (o.up && o.via === l.id) { o.via = null; o.lostAt = this.clock(); this.missing.set(o.id, { since: -1e9, triedAt: -1e9, tries: 0 }); }
  }
  private mayRetry(id: string, now: number): boolean {
    let m = this.missing.get(id); if (!m) this.missing.set(id, (m = { since: now, triedAt: -1e9, tries: 0 }));
    if (now - m.triedAt < 1500) return false; m.triedAt = now; m.tries++; return true;
  }

  tick() {
    const now = this.clock(), gap = now - this.lastTick; this.lastTick = now;
    // We were asleep, not they: do not blame them for the silence.
    if (gap > 2000) for (const l of this.links.values()) l.heardAt += gap - 1000;
    for (const w of this.wires.values()) if (!w.blocked && !(w.id && this.links.get(w.id)?.tid === w.tid && this.up(w.id)) && now - w.helloAt > 3000) this.hello({ tid: w.tid }, false);
    for (const l of [...this.links.values()]) {
      if (!l.up) continue;
      if (now - l.heardAt > LINK.timeout) { this.down(l, 'timeout'); continue; }
      if (l.lostAt && now - l.lostAt > 3500) { this.down(l, 'lost'); continue; }
      if (now - l.pingAt >= (now - l.upSince < LINK.freshFor ? LINK.pingEveryFresh : LINK.pingEvery)) this.ping(l, now);
    }
    this.findRelays(now);
  }
  private findRelays(now: number) {
    for (const id of this.wanted()) {
      if (id === this.selfId) continue; const l = this.links.get(id); if (l?.up && !l.lostAt) { this.missing.delete(id); continue; }
      let m = this.missing.get(id); if (!m) this.missing.set(id, (m = { since: now, triedAt: -1e9, tries: 0 }));
      if (now - m.since < LINK.relayAfter || now - m.triedAt < 1500) continue;
      const via = [...this.links.values()].filter(r => r.up && r.tid && r.id !== id && r.neighbours.has(id)); if (!via.length) continue;
      const host = this.info().host; via.sort((a, b) => +(b.id === host) - +(a.id === host) || a.rtt - b.rtt);
      m.triedAt = now; this.helloVia(via[m.tries++ % via.length].id, id, false);
    }
  }

  /** Count an offence by a player; enough of them and we stop listening. */
  punish(id: string, amount: number) { const tid = this.links.get(id)?.tid, w = tid && this.wires.get(tid); if (w) this.strike(w, amount); }
  private strike(w: Wire, amount: number) {
    const now = this.clock(); w.strikes = Math.max(0, w.strikes - (now - w.strikeAt) / 1000) + amount; w.strikeAt = now;
    if (w.strikes < LINK.maxStrikes || w.blocked) return;
    w.blocked = true; const l = w.id && this.links.get(w.id); if (l && l.tid === w.tid) this.down(l, 'blocked');
  }

  /** Say goodbye so the others do not wait for a timeout. */
  close() { const bye = new Uint8Array([Msg.Bye]); for (const l of this.links.values()) if (l.up) this.send(l.id, bye, true); this.transport.close(); this.links.clear(); this.wires.clear(); }
}
