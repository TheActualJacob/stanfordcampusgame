import type { Transport } from './types';
import { TabsTransport } from './broadcast';
import { RelayTransport } from './relay';
import { WebRtcTransport } from './webrtc';

/**
 * URL: ?net=webrtc (default) | tabs | relay, and ?relay=wss://host for the relay address (implies net=relay).
 * Build-time env: VITE_RELAY_URL, VITE_NOSTR_RELAYS (comma separated), VITE_TURN_URLS (comma separated),
 * VITE_TURN_USERNAME, VITE_TURN_CREDENTIAL. TURN credentials in a static build are public: use a rate-limited account.
 */
export function pickTransport(params: URLSearchParams, env: Record<string, string | undefined> = (import.meta as { env?: Record<string, string> }).env ?? {}): Transport {
  const split = (s?: string) => (s ?? '').split(',').map(x => x.trim()).filter(Boolean);
  const relay = params.get('relay') ?? env.VITE_RELAY_URL, kind = params.get('net') ?? (params.has('relay') ? 'relay' : 'webrtc');
  if (kind === 'tabs' || kind === 'bc') return new TabsTransport();
  if (kind === 'relay' || kind === 'ws') return new RelayTransport(relay || 'ws://localhost:8787');
  const urls = split(env.VITE_TURN_URLS);
  return new WebRtcTransport({
    relays: split(env.VITE_NOSTR_RELAYS),
    turn: urls.length ? [{ urls, username: env.VITE_TURN_USERNAME, credential: env.VITE_TURN_CREDENTIAL }] : [],
  });
}
