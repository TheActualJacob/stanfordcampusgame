/** Spatial focus movement for arrow keys and gamepad. Pure geometry. */
export type Dir = 'up' | 'down' | 'left' | 'right';
export interface Box { x: number; y: number; w: number; h: number }
/** Index of the best candidate in a direction from `cur`, or -1. With `wrap`, falls back to the far side. */
export function pickNext(cur: Box, list: Box[], dir: Dir, wrap = true): number {
  const horiz = dir === 'left' || dir === 'right', sign = dir === 'right' || dir === 'down' ? 1 : -1;
  const lo = (b: Box) => (horiz ? b.x : b.y), hi = (b: Box) => (horiz ? b.x + b.w : b.y + b.h), oLo = (b: Box) => (horiz ? b.y : b.x), oHi = (b: Box) => (horiz ? b.y + b.h : b.x + b.w);
  const mid = (b: Box) => (lo(b) + hi(b)) / 2, gapO = (b: Box) => Math.max(0, oLo(b) - oHi(cur), oLo(cur) - oHi(b)), offO = (b: Box) => Math.abs((oLo(b) + oHi(b) - oLo(cur) - oHi(cur)) / 2);
  let best = -1, bs = Infinity;
  for (let i = 0; i < list.length; i++) {
    const b = list[i], ahead = (mid(b) - mid(cur)) * sign; if (ahead < 1) continue;
    const gap = sign > 0 ? lo(b) - hi(cur) : lo(cur) - hi(b); if (gap < -Math.min(hi(b) - lo(b), hi(cur) - lo(cur)) * .5) continue;
    const s = Math.max(0, gap) + gapO(b) * 3 + offO(b) * .2; if (s < bs) { bs = s; best = i; }
  }
  if (best >= 0 || !wrap || horiz) return best;
  for (let i = 0; i < list.length; i++) { const b = list[i], ahead = (mid(b) - mid(cur)) * sign; if (ahead > -1) continue; const s = ahead + gapO(b) * 3 + offO(b) * .2; if (s < bs) { bs = s; best = i; } }
  return best;
}
