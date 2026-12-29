import { BaseTransport } from './types';

/** Tabs of one browser on one machine, through BroadcastChannel. For trying multiplayer alone and for tests. */
interface Envelope { k: 'hi' | 'yo' | 'bye' | 'beat' | 'data'; from: string; to?: string; d?: Uint8Array }

const BEAT = 1000, GONE = 6000;

export class TabsTransport extends BaseTransport {
  readonly kind = 'tabs';
  private id = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
  private channel: BroadcastChannel | null = null; private seen = new Map<string, number>(); private timer: ReturnType<typeof setInterval> | null = null;
  private bye = () => this.post({ k: 'bye', from: this.id });

  async open(room: string) {
    if (typeof BroadcastChannel === 'undefined') throw new Error('This browser cannot connect tabs.');
    const c = (this.channel = new BroadcastChannel('farm-run/' + room)); c.onmessage = e => this.receive(e.data as Envelope);
    this.post({ k: 'hi', from: this.id });
    // Background tabs run timers about once a second at worst, so GONE leaves room for a few missed beats.
    this.timer = setInterval(() => { this.post({ k: 'beat', from: this.id }); const now = performance.now(); for (const [id, t] of this.seen) if (now - t > GONE) this.drop(id); }, BEAT);
    (this.timer as { unref?(): void }).unref?.();
    globalThis.addEventListener?.('pagehide', this.bye);
  }
  private post(e: Envelope) { try { this.channel?.postMessage(e); } catch { /* closed */ } }
  private drop(id: string) { if (this.seen.delete(id)) this.onPeerGone(id); }
  private receive(e: Envelope) {
    if (!e || typeof e.from !== 'string' || e.from === this.id || (e.to !== undefined && e.to !== this.id)) return;
    if (e.k === 'bye') return this.drop(e.from);
    const known = this.seen.has(e.from); this.seen.set(e.from, performance.now());
    if (!known) { if (e.k !== 'yo') this.post({ k: 'yo', from: this.id, to: e.from }); this.onPeer(e.from); }
    if (e.k === 'data' && e.d instanceof Uint8Array) this.onData(e.from, e.d);
  }
  send(to: string, data: Uint8Array) { if (this.seen.has(to)) this.post({ k: 'data', from: this.id, to, d: data }); }
  close() {
    this.bye(); if (this.timer) clearInterval(this.timer); this.timer = null; globalThis.removeEventListener?.('pagehide', this.bye);
    this.channel?.close(); this.channel = null; this.seen.clear();
  }
}
