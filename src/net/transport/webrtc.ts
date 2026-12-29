import type { MessageAction, Room, TurnServerConfig } from 'trystero';
import { BaseTransport } from './types';

/**
 * WebRTC mesh through trystero with its default Nostr signalling: several public relays in parallel, no account and no
 * server of ours. The relays only see hashed topics and encrypted offers; game data goes directly between browsers.
 *
 * trystero's own channel is ordered and reliable, which stalls snapshots behind every lost packet. So each peer connection
 * gets a second, pre-negotiated data channel without ordering or resends. Until that channel is open (or if a browser
 * refuses it) snapshots use the reliable one.
 */
export interface WebRtcOptions { turn?: TurnServerConfig[]; /** own Nostr relays instead of the public defaults */ relays?: string[] }

const APP_ID = 'farm-run.campus-open-world';
const FAST_CHANNEL = 73;
const CONGESTED = 48 * 1024;

export class WebRtcTransport extends BaseTransport {
  readonly kind = 'webrtc';
  private room: Room | null = null; private action: MessageAction<Uint8Array> | null = null; private fast = new Map<string, RTCDataChannel>(); private peers = new Set<string>();
  constructor(private options: WebRtcOptions = {}) { super(); }

  async open(code: string) {
    if (typeof RTCPeerConnection === 'undefined') throw new Error('This browser does not support peer-to-peer connections.');
    const { joinRoom } = await import('trystero');
    const { turn, relays } = this.options;
    const room = (this.room = joinRoom({
      appId: APP_ID, identity: 'none', maxReceiveBytes: 256 * 1024,
      ...(turn?.length ? { turnConfig: turn } : {}),
      relayConfig: { warnOnRelayFailure: false, ...(relays?.length ? { urls: relays } : { redundancy: 6 }) },
    }, code));
    const action = (this.action = room.makeAction<Uint8Array>('m'));
    action.onMessage((d, { peerId }) => { const b = bytes(d); if (b) this.onData(peerId, b); });
    room.onPeerJoin(({ peerId }) => { this.peers.add(peerId); this.openFast(peerId); this.onPeer(peerId); });
    room.onPeerLeave(({ peerId }) => { if (!this.peers.delete(peerId)) return; this.fast.get(peerId)?.close(); this.fast.delete(peerId); this.onPeerGone(peerId); });
    room.onError(e => {
      if (e.code === 'relay-failed') this.onProblem('Could not reach the matchmaking relays.', false);
      else if (e.code === 'peer-connect-failed') this.onProblem(e.turnConfigured ? 'A player could not be reached.' : 'A direct connection to a player was blocked by a network.', false);
    });
  }

  private openFast(peerId: string) {
    const pc = this.room?.getPeers()[peerId]?.connection; if (!pc) return;
    try {
      const c = pc.createDataChannel('fast', { negotiated: true, id: FAST_CHANNEL, ordered: false, maxRetransmits: 0 }); c.binaryType = 'arraybuffer';
      c.onmessage = e => { const b = bytes(e.data); if (b && this.fast.get(peerId) === c) this.onData(peerId, b); };
      c.onclose = () => { if (this.fast.get(peerId) === c) this.fast.delete(peerId); };
      this.fast.set(peerId, c);
    } catch { /* keep using the reliable channel */ }
  }

  send(to: string, data: Uint8Array, reliable: boolean) {
    if (!this.peers.has(to)) return;
    if (!reliable) {
      const c = this.fast.get(to);
      if (c?.readyState === 'open') { if (c.bufferedAmount < CONGESTED) try { c.send(data as Uint8Array<ArrayBuffer>); } catch { /* closing */ } return; }
    }
    this.action?.send(data, { target: to }).catch(() => { /* peer left meanwhile; onPeerLeave follows */ });
  }
  close() {
    for (const c of this.fast.values()) c.close(); this.fast.clear(); this.peers.clear();
    const r = this.room; this.room = null; this.action = null; void r?.leave().catch(() => {});
  }
}
const bytes = (d: unknown): Uint8Array | null => (d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : null);
