/**
 * Time does not pass evenly: the good hours last longer. Position in the day is still only `tod`; this says how fast it moves.
 * Knots are [hour, real minutes since midnight] for a day of 48 real minutes; other lengths scale the whole table.
 */
const NIGHT = 9 / 9.55, KNOTS: [number, number][] = (() => {
  // hour at which each part starts, and how many minutes it lasts
  const parts: [number, number][] = [[5.3, 4 /* sunrise */], [7.4, 25 /* day */], [17.4, 7 /* golden hour and sunset */], [18.95, 3 /* blue hour */], [19.75, 9 /* night */]];
  const k: [number, number][] = [[0, 0]]; let m = 5.3 * NIGHT; for (const [h, len] of parts) { k.push([h, m]); m += len; } k.pop(); k.push([19.75, m - 9]); k.push([24, 48]); return k;
})();
const N = KNOTS.length, slopes = (() => { // monotone cubic (Fritsch-Carlson), closed over midnight, so the speed changes smoothly and never stops
  const d = KNOTS.slice(1).map((k, i) => (k[1] - KNOTS[i][1]) / (k[0] - KNOTS[i][0])), h = KNOTS.slice(1).map((k, i) => k[0] - KNOTS[i][0]), mean = (a: number, b: number, u: number, v: number) => (3 * (u + v)) / ((2 * v + u) / a + (v + 2 * u) / b);
  return KNOTS.map((_, i) => (i === 0 || i === N - 1 ? mean(d[N - 2], d[0], h[N - 2], h[0]) : mean(d[i - 1], d[i], h[i - 1], h[i])));
})();
const wrap = (x: number, n: number) => (x >= 0 && x < n ? x : ((x % n) + n) % n);
/** Real minutes since midnight at an hour, in a 48 minute day. */
export function minutesAt(tod: number): number {
  const t = wrap(tod, 24); let i = 0; while (i < N - 2 && t >= KNOTS[i + 1][0]) i++; const [x0, y0] = KNOTS[i], [x1, y1] = KNOTS[i + 1], w = x1 - x0, u = (t - x0) / w, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * w * slopes[i] + (3 * u2 - 2 * u3) * y1 + (u3 - u2) * w * slopes[i + 1];
}
/** The hour after `minutes` since midnight. */
export function todAt(minutes: number): number {
  const m = wrap(minutes, 48); let i = 0; while (i < N - 2 && m >= KNOTS[i + 1][1]) i++; let a = KNOTS[i][0], b = KNOTS[i + 1][0]; for (let k = 0; k < 46; k++) { const c = (a + b) / 2; if (minutesAt(c) < m && c < 24) a = c; else b = c; } return wrap((a + b) / 2, 24);
}
/** Where the clock stands after some real seconds. Depends on nothing else, so every machine gets the same answer. */
export const advanceTod = (tod: number, seconds: number, dayLength: number): number => (seconds === 0 ? wrap(tod, 24) : todAt(minutesAt(tod) + (seconds / dayLength) * 48));
