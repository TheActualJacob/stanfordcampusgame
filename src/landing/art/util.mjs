/** Small helpers for the hero illustration generator. Everything is seeded, so a rebuild gives the same picture. */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, range: (lo, hi) => lo + (hi - lo) * next(), int: (lo, hi) => Math.floor(lo + (hi - lo + 1) * next()), pick: list => list[Math.floor(next() * list.length)] };
}
/** Shortest text for a number. */
export const n = (v, digits = 0) => { const s = String(+v.toFixed(digits)); return s === '-0' ? '0' : s.replace(/^(-?)0\./, '$1.'); };
/** Closed or open polyline as a compact relative path. */
export function poly(points, { close = true, digits = 0 } = {}) {
  const k = 10 ** digits, q = points.map(([x, y]) => [Math.round(x * k), Math.round(y * k)]);
  let [px, py] = q[0], out = `M${n(px / k, digits)} ${n(py / k, digits)}l`;
  for (const [x, y] of q.slice(1)) { const dx = n((x - px) / k, digits), dy = n((y - py) / k, digits); out += (dx[0] === '-' || out.endsWith('l') ? '' : ' ') + dx + (dy[0] === '-' ? '' : ' ') + dy; px = x; py = y; }
  return out + (close ? 'z' : '');
}
export const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
export const rect = (x, y, w, h, fill, extra = '') => `<path d="M${n(x, 1)} ${n(y, 1)}h${n(w, 1)}v${n(h, 1)}h${n(-w, 1)}z" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
/** Discs as zero-length round strokes, grouped by size: a third of the bytes of real circles. */
export function circles(list, fill) {
  const by = new Map(); for (const [x, y, r] of list) { const w = Math.max(3, Math.round((r * 2) / 3) * 3); (by.get(w) ?? by.set(w, []).get(w)).push([x, y]); }
  return `<g stroke="${fill}" stroke-linecap="round">${[...by].map(([w, l]) => { let px = 0, py = 0, d = ''; for (const [x, y] of l.map(p => p.map(Math.round))) { d += d ? `m${x - px} ${y - py}h0` : `M${x} ${y}h0`; px = x; py = y; } return `<path d="${d}" stroke-width="${w}"/>`; }).join('')}</g>`;
}
export const gradient = (id, stops, attrs) => `<linearGradient id="${id}" ${attrs}>${stops.map(([o, c, a]) => `<stop offset="${n(o, 3)}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('')}</linearGradient>`;
export const radial = (id, stops, attrs) => gradient(id, stops, attrs).replaceAll('linearGradient', 'radialGradient');
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export const mix = (a, b, t) => { const p = hex(a), q = hex(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * Math.max(0, Math.min(1, t))).toString(16).padStart(2, '0')).join(''); };
/** Smooth 1D value noise in -1..1. */
export function noise1(seed) { const r = rng(seed), t = Array.from({ length: 512 }, () => r.next() * 2 - 1); return x => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f), a = t[i & 511], b = t[(i + 1) & 511]; return a + (b - a) * s; }; }
/** One inline SVG layer. box = [x, y, width, height] in scene units; CSS turns that into pixels. */
export const layer = (name, [x, y, w, h], body) => `<svg class="${['layer', ...name.split(' ')].map(n => `t-${n}`).join(' ')}" viewBox="${x} ${y} ${w} ${h}" style="--x:${x};--y:${y};--w:${w};--h:${h}">${body}</svg>`;
