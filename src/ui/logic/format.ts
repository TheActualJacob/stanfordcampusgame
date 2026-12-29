/** Pure text formatting. No DOM. */
/** 12345 → "12,345". By hand: the browser's own formatter takes milliseconds the first time it is used. */
export const group = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export function cash(n: number): string {
  if (!Number.isFinite(n)) n = 0;
  const a = Math.abs(n), s = Math.round(n) < 0 ? '-' : '';
  return a >= 1e8 ? `${s}$${(a / 1e6).toFixed(1)}M` : `${s}$${group(a)}`;
}
export const cashDelta = (n: number) => (n >= 0 ? '+' : '') + cash(n);

const FT = 3.28084, MILE = 1609.344;
export function distance(m: number, metric: boolean): string {
  if (!Number.isFinite(m)) return '';
  m = Math.max(0, m);
  if (metric) return m < 995 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 9950 ? 1 : 0)} km`;
  const ft = m * FT;
  return ft < 975 ? `${Math.round(ft / 50) * 50} ft` : `${(m / MILE).toFixed(m < 9.95 * MILE ? 1 : 0)} mi`;
}
/** A length that matters to the metre, such as a hole of disc golf. */
export const length = (m: number, metric: boolean) => (metric ? `${Math.round(m)} m` : `${Math.round(m * FT)} ft`);
export const speed = (ms: number, metric: boolean) => Math.round(Math.abs(ms) * (metric ? 3.6 : 2.236936));
export const speedUnit = (metric: boolean) => (metric ? 'km/h' : 'mph');

/** 14.25 → "2:15 pm" */
export function clock(tod: number): string {
  const t = Math.floor((((tod % 24) + 24) % 24) * 60 + 1e-6), h = Math.floor(t / 60), m = t % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
export function duration(s: number): string {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, q = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${q}` : `${m}:${q}`;
}
/** How long a line of dialogue should stay up. */
export const readMs = (text: string) => Math.min(9000, Math.max(1800, 1300 + text.length * 55));

/** camelCase or snake_case stat keys → "Sentence case". */
export function humanise(key: string): string {
  const s = key.replace(/[_\-.]+/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2').trim().toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}
export function initials(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return w.length ? (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase() : '?';
}
/** Trim untrusted text (names, chat) to something that fits: no control or direction-override characters. */
export function clean(s: unknown, max = 160): string {
  const t = String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  const c = [...t];
  return c.length > max ? c.slice(0, max - 1).join('') + '…' : t;
}
/** Alphabetical, ignoring case. By hand for the same reason as `group`. */
export const byName = (a: string, b: string) => { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; };
