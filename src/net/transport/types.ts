/**
 * A transport connects the tabs that opened the same room code. Everyone sees everyone (a mesh), addressed by an id
 * the transport picked. It knows nothing about players or the game.
 */
export interface Transport {
  readonly kind: 'webrtc' | 'tabs' | 'relay' | 'memory';
  /** Resolves once we are reachable (not once somebody is there). Rejects with a readable message. */
  open(room: string): Promise<void>;
  /** `reliable`: ordered and never lost while the peer stays connected. Otherwise best effort, may drop or reorder. */
  send(to: string, data: Uint8Array, reliable: boolean): void;
  close(): void;
  onPeer: (id: string) => void;
  onPeerGone: (id: string) => void;
  onData: (from: string, data: Uint8Array) => void;
  /** Something went wrong after open(); the transport keeps trying unless `fatal`. */
  onProblem: (message: string, fatal: boolean) => void;
}

export abstract class BaseTransport implements Transport {
  abstract readonly kind: Transport['kind'];
  onPeer: Transport['onPeer'] = () => {};
  onPeerGone: Transport['onPeerGone'] = () => {};
  onData: Transport['onData'] = () => {};
  onProblem: Transport['onProblem'] = () => {};
  abstract open(room: string): Promise<void>;
  abstract send(to: string, data: Uint8Array, reliable: boolean): void;
  abstract close(): void;
}
