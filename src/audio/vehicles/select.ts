/** Chooses which vehicles are audible. Pure. */
export interface Candidate<T> { ref: T; /** squared distance */ d2: number; /** multiplies closeness: player's own car, sirens, revving */ weight: number }
/**
 * Keeps vehicles in their slots while they stay in the top set, so sounds do not hop between generators.
 * `current` is slot → vehicle or null; returns the new assignment. A newcomer must beat an incumbent by 15%.
 */
export function assignSlots<T>(cands: Candidate<T>[], current: (T | null)[], maxDist: number): (T | null)[] {
  const n = current.length, held = new Set<T | null>(current.filter(x => x !== null)), m2 = maxDist * maxDist;
  const ranked = cands.filter(c => c.d2 < m2 || c.weight >= 50).map(c => ({ c, s: (c.weight * (held.has(c.ref) ? 1.3 : 1)) / (25 + c.d2) })).sort((a, b) => b.s - a.s).slice(0, n), keep = new Set(ranked.map(r => r.c.ref)), out: (T | null)[] = current.map(x => (x !== null && keep.has(x) ? x : null)), placed = new Set<T | null>(out.filter(x => x !== null)), rest = ranked.filter(r => !placed.has(r.c.ref));
  for (let i = 0; i < n && rest.length; i++) if (out[i] === null) out[i] = rest.shift()!.c.ref; return out;
}
