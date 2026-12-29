/** Room codes and share links. */

/** No vowels (no accidental words) and no look-alikes: 0/O, 1/I/L, 2/Z, 5/S, 6/G and 8/B never both appear. */
const ALPHABET = 'BCDFGHJKMNPQRTVWXY23479';
const LENGTH = 5;
const LOOKALIKE: Record<string, string> = { Z: '2', '8': 'B', '6': 'G' };

const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export function makeRoomCode(): string {
  let s = '';
  // Rejection sampling keeps every symbol equally likely.
  while (s.length < LENGTH) for (const b of randomBytes(16)) if (b < 230 && s.length < LENGTH) s += ALPHABET[b % ALPHABET.length];
  return s;
}

/** Forgiving parser: case, spaces, dashes, look-alikes, or a whole pasted share link. Null if it cannot be a code. */
export function parseRoomCode(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 500) return null;
  const link = /[?&#]join=([^&#\s]+)/i.exec(input);
  let raw = input;
  if (link) try { raw = decodeURIComponent(link[1]); } catch { return null; }
  const code = [...raw.toUpperCase().replace(/[^A-Z0-9]/g, '')].map(c => LOOKALIKE[c] ?? c).join('');
  return code.length === LENGTH && [...code].every(c => ALPHABET.includes(c)) ? code : null;
}

/** Address a friend can open. Carries the transport choice, because both sides must use the same one. */
export function shareLink(code: string, params: URLSearchParams, base?: string): string {
  const root = base ?? (typeof location === 'undefined' ? '' : location.origin + location.pathname);
  const q = new URLSearchParams({ join: code });
  for (const k of ['net', 'relay']) { const v = params.get(k); if (v) q.set(k, v); }
  return `${root}?${q}`;
}

/** Eight characters, 40 bits: unique per tab, used as player id and as prefix of entity ids. */
export function makePlayerId(): string {
  const abc = 'abcdefghjkmnpqrstvwxyz0123456789';
  return Array.from(randomBytes(8), b => abc[b & 31]).join('');
}
export const PLAYER_ID = /^[a-z0-9]{8}$/;
