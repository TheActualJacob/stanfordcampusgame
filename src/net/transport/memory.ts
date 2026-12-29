import { BaseTransport } from './types';
import { rng, type Rng } from '../../core/rng';

/**
 * In-process network for tests: any number of transports share one MemoryNetwork with simulated latency, jitter, loss,
 * broken links and dead tabs. Time only moves through advance(), so runs are deterministic.
 */
export interface NetworkConditions { /** one way, ms */ latency: number; /** extra random delay up to this, ms */ jitter: number; /** 0..1, unreliable packets only; reliable ones are delayed by a resend instead */ loss: number }
interface Packet { at: number; order: number; from: string; to: string; data: Uint8Array }

export class MemoryNetwork {
  now = 0; private queue: Packet[] = []; private order = 0; private ids = 0; private random: Rng;
  private rooms = new Map<string, Map<string, MemoryTransport>>(); private lastReliable = new Map<string, number>(); private blocked = new Set<string>(); private links = new Set<string>();
  /** Payload bytes and packets sent, by transport id. */ stats = new Map<string, { bytes: number; packets: number; received: number }>();

  constructor(public conditions: NetworkConditions = { latency: 0, jitter: 0, loss: 0 }, seed: number | string = 1) { this.random = rng(seed); }

  transport(): MemoryTransport { return new MemoryTransport(this, 'mem' + ++this.ids); }
  private pair(a: string, b: string) { return a < b ? `${a}|${b}` : `${b}|${a}`; }

  /** Two peers that can never reach each other directly (failed NAT traversal), or a cut cable when used later. */
  block(a: MemoryTransport, b: MemoryTransport, on = true) {
    const k = this.pair(a.id, b.id); if (on) { this.blocked.add(k); this.unlink(a, b); } else { this.blocked.delete(k); if (a.room && a.room === b.room) this.link(a, b); }
  }
  /** Freeze a peer without any goodbye: nothing gets in or out, and no disconnect is signalled. */
  frozen = new Set<string>();

  /** Simulated milliseconds. */
  advance(ms: number) {
    const end = this.now + ms;
    for (;;) {
      let best = -1; for (let i = 0; i < this.queue.length; i++) { const p = this.queue[i]; if (p.at <= end && (best < 0 || p.at < this.queue[best].at || (p.at === this.queue[best].at && p.order < this.queue[best].order))) best = i; }
      if (best < 0) break;
      const p = this.queue[best]; this.queue[best] = this.queue[this.queue.length - 1]; this.queue.pop(); this.now = Math.max(this.now, p.at);
      if (!this.links.has(this.pair(p.from, p.to)) || this.frozen.has(p.to)) continue;
      const t = this.find(p.to); if (t) { this.stat(p.to).received += p.data.length; t.onData(p.from, p.data); }
    }
    this.now = end;
  }
  private find(id: string) { for (const r of this.rooms.values()) { const t = r.get(id); if (t) return t; } return undefined; }
  stat(id: string) { let s = this.stats.get(id); if (!s) this.stats.set(id, (s = { bytes: 0, packets: 0, received: 0 })); return s; }

  join(t: MemoryTransport, room: string) {
    let r = this.rooms.get(room); if (!r) this.rooms.set(room, (r = new Map())); r.set(t.id, t);
    for (const o of r.values()) if (o !== t) this.link(t, o);
  }
  private link(a: MemoryTransport, b: MemoryTransport) { const k = this.pair(a.id, b.id); if (this.blocked.has(k) || this.links.has(k)) return; this.links.add(k); a.onPeer(b.id); b.onPeer(a.id); }
  private unlink(a: MemoryTransport, b: MemoryTransport) { if (this.links.delete(this.pair(a.id, b.id))) { a.onPeerGone(b.id); b.onPeerGone(a.id); } }
  leave(t: MemoryTransport) {
    const r = this.rooms.get(t.room ?? ''); if (!r) return;
    // What was sent before closing still arrives, like data flushed by a closing socket.
    for (const p of this.queue) if (p.from === t.id) { const o = r.get(p.to); if (o && this.links.has(this.pair(p.from, p.to))) o.onData(p.from, p.data); }
    this.queue = this.queue.filter(p => p.from !== t.id && p.to !== t.id); r.delete(t.id); for (const o of [...r.values()]) this.unlink(t, o);
  }
  send(from: MemoryTransport, to: string, data: Uint8Array, reliable: boolean) {
    const s = this.stat(from.id); s.bytes += data.length; s.packets++;
    if (this.frozen.has(from.id) || !this.links.has(this.pair(from.id, to))) return;
    const c = this.conditions, lost = this.random() < c.loss; let at = this.now + c.latency + this.random() * c.jitter;
    if (reliable) { if (lost) at += c.latency * 2 + 60; const k = `${from.id}>${to}`; at = Math.max(at, this.lastReliable.get(k) ?? 0); this.lastReliable.set(k, at); } else if (lost) return;
    this.queue.push({ at, order: this.order++, from: from.id, to, data: data.slice() });
  }
}

export class MemoryTransport extends BaseTransport {
  readonly kind = 'memory'; room: string | null = null;
  constructor(private net: MemoryNetwork, readonly id: string) { super(); }
  async open(room: string) { this.room = room; this.net.join(this, room); }
  send(to: string, data: Uint8Array, reliable: boolean) { this.net.send(this, to, data, reliable); }
  close() { this.net.leave(this); this.room = null; }
}
