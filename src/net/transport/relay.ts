import { BaseTransport } from './types';

/**
 * Client of tools/relay.mjs, for networks that block WebRTC. One WebSocket; the server forwards by slot number.
 * Text frames are control ({t:'welcome'|'join'|'leave'|'full'}), binary frames are [slot][payload], where slot is the
 * receiver on the way up and the sender on the way down.
 */
const RETRY = [500, 1000, 2000, 4000, 8000];
/** Drop best-effort packets while this much is still queued in the socket. */
const CONGESTED = 64 * 1024;

export class RelayTransport extends BaseTransport {
  readonly kind = 'relay';
  private ws: WebSocket | null = null; private slots = new Map<number, string>(); private ids = new Map<string, number>(); private closed = false; private tries = 0; private room = ''; private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(private url: string) { super(); }

  open(room: string): Promise<void> { this.room = room; this.closed = false; return this.connect(); }

  private connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      let url: URL; try { url = new URL(this.url); if (!/^wss?:$/.test(url.protocol)) throw 0; url.searchParams.set('room', this.room); } catch { return reject(new Error('The relay address is not valid.')); }
      const ws = (this.ws = new WebSocket(url)); ws.binaryType = 'arraybuffer'; let up = false;
      ws.onmessage = e => {
        if (this.ws !== ws) return;
        if (typeof e.data !== 'string') { const b = new Uint8Array(e.data as ArrayBuffer), from = this.slots.get(b[0]); if (from && b.length > 1) this.onData(from, b.subarray(1)); return; }
        let m: { t?: string; slot?: number; peers?: number[] }; try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'welcome') { up = true; this.tries = 0; resolve(); for (const s of m.peers ?? []) this.add(s); }
        else if (m.t === 'join' && typeof m.slot === 'number') this.add(m.slot);
        else if (m.t === 'leave' && typeof m.slot === 'number') this.remove(m.slot);
        else if (m.t === 'full') { this.closed = true; reject(new Error('That game is full.')); this.onProblem('That game is full.', true); }
      };
      ws.onclose = () => {
        if (this.ws !== ws) return; this.ws = null; for (const s of [...this.slots.keys()]) this.remove(s);
        if (!up) reject(new Error('Could not reach the relay server.'));
        if (this.closed || !up && !this.tries) return;
        this.onProblem('Connection to the relay lost. Reconnecting.', false);
        this.timer = setTimeout(() => void this.connect().catch(() => {}), RETRY[Math.min(this.tries++, RETRY.length - 1)]);
      };
    });
  }
  /** Slots are reused by the server, so ids carry a counter. */
  private serial = 0;
  private add(slot: number) { if (this.slots.has(slot)) return; const id = `s${slot}.${++this.serial}`; this.slots.set(slot, id); this.ids.set(id, slot); this.onPeer(id); }
  private remove(slot: number) { const id = this.slots.get(slot); if (!id) return; this.slots.delete(slot); this.ids.delete(id); this.onPeerGone(id); }

  send(to: string, data: Uint8Array, reliable: boolean) {
    const ws = this.ws, slot = this.ids.get(to); if (!ws || slot === undefined || ws.readyState !== 1 || (!reliable && ws.bufferedAmount > CONGESTED)) return;
    const b = new Uint8Array(data.length + 1); b[0] = slot; b.set(data, 1); ws.send(b);
  }
  close() { this.closed = true; if (this.timer) clearTimeout(this.timer); const ws = this.ws; this.ws = null; ws?.close(); this.slots.clear(); this.ids.clear(); }
}
