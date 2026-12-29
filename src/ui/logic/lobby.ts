/** Room codes and share links. No DOM. */
/** Accepts a code, a code typed with spaces or dashes, or a whole share link. */
export function parseCode(raw: string): string {
  const s = String(raw ?? '').trim(), m = /[?&#]join=([^&#\s]+)/i.exec(s); let c = m ? m[1] : s;
  try { c = decodeURIComponent(c); } catch { /* keep as typed */ }
  return c.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 16);
}
export function shareLink(href: string, code: string): string { const u = new URL(href); u.search = ''; u.hash = ''; u.searchParams.set('join', code); return u.toString(); }
/** Plain words for whatever the network layer threw. */
export function joinError(e: unknown): string {
  const t = String((e as Error)?.message ?? e ?? '').toLowerCase();
  if (/full/.test(t)) return 'That session is full.';
  if (/version|mismatch/.test(t)) return 'That session runs a different version of the game. Reload both pages and try again.';
  if (/not ?found|no such|nobody|unknown room|no host/.test(t)) return 'No session with that code. Check it with the host.';
  if (/timed? ?out|timeout/.test(t)) return 'No answer from that session. It may have ended, or a firewall is in the way.';
  if (/permission|blocked|network|ice|webrtc|signal|relay|connect/.test(t)) return 'Could not connect. Some school and office networks block direct connections.';
  return 'Could not connect. Try again in a moment.';
}
