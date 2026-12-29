/** Scales, chords and voicings. Pitches are MIDI numbers, pitch classes 0..11. */
export const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11], harmonic: [0, 2, 3, 5, 7, 8, 11], phrygianDominant: [0, 1, 4, 5, 7, 8, 10],
  majorPentatonic: [0, 2, 4, 7, 9], minorPentatonic: [0, 3, 5, 7, 10], blues: [0, 3, 5, 6, 7, 10],
} as const;
export type Mode = keyof typeof MODES;
const QUALITIES = {
  maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], maj7: [0, 4, 7, 11], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], '9': [0, 4, 7, 10, 14], '13': [0, 4, 10, 14, 21], m11: [0, 3, 7, 10, 17], sus2: [0, 2, 7], sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10], '9sus4': [0, 5, 10, 14], add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], '6': [0, 4, 7, 9], '69': [0, 4, 7, 9, 14], m6: [0, 3, 7, 9], m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9], '7b9': [0, 4, 7, 10, 13], '7#9': [0, 4, 7, 10, 15], '5': [0, 7],
} as const;
export type Quality = keyof typeof QUALITIES;
export interface Chord { /** pitch class of the root */ root: number; quality: Quality; /** pitch class of the bass */ bass: number; /** pitch classes, root first */ pcs: number[] }
export const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** "3:maj7" or "5:7/9": semitones above the key, quality, optional bass (semitones above the key). */
export function chord(key: number, spec: string): Chord {
  const [main, bass] = spec.split('/'), [deg, q] = main.split(':'), quality = q as Quality, iv = QUALITIES[quality]; if (!iv || !Number.isFinite(+deg)) throw new Error(`bad chord ${spec}`);
  const root = mod12(key + +deg); return { root, quality, bass: bass === undefined ? root : mod12(key + +bass), pcs: iv.map(i => mod12(root + i)) };
}
/** A progression such as "0:m9 | 8:maj7 3:maj7 | 10:7": bars split by |, chords in a bar share it evenly. */
export interface ChordSpan { chord: Chord; /** beats from the start of the progression */ at: number; beats: number }
export function progression(key: number, text: string, beatsPerBar: number): { spans: ChordSpan[]; bars: number } {
  const bars = text.split('|').map(b => b.trim().split(/\s+/).filter(Boolean)), spans: ChordSpan[] = []; bars.forEach((b, i) => b.forEach((c, j) => spans.push({ chord: chord(key, c), at: i * beatsPerBar + (j * beatsPerBar) / b.length, beats: beatsPerBar / b.length }))); return { spans, bars: bars.length };
}
/** Scale of the key bent to fit a chord: foreign chord tones replace their nearest scale neighbours. */
export function chordScale(key: number, mode: Mode, c: Chord): Set<number> {
  const s = new Set<number>(MODES[mode].map(i => mod12(key + i))); for (const p of c.pcs) if (!s.has(p)) { for (const n of [mod12(p - 1), mod12(p + 1)]) if (s.has(n) && !c.pcs.includes(n)) s.delete(n); s.add(p); } return s;
}
/** Nearest pitch whose class is in the set; ties go in direction dir. */
export function snap(p: number, set: ReadonlySet<number> | readonly number[], dir = 1): number { const has = (x: number) => (Array.isArray(set) ? (set as readonly number[]).includes(mod12(x)) : (set as ReadonlySet<number>).has(mod12(x))); for (let d = 0; d < 12; d++) { if (has(p + d * dir)) return p + d * dir; if (has(p - d * dir)) return p - d * dir; } return p; }
/** Move n steps along a scale from pitch p (which should be in it). */
export function stepScale(p: number, n: number, set: ReadonlySet<number>): number { const d = Math.sign(n); let k = Math.abs(n); while (k > 0) { p += d; if (set.has(mod12(p))) k--; } return p; }

/**
 * Close voicing of a chord with n notes centred in [lo, hi], chosen to move as little as possible from the previous one.
 * omitRoot leaves the root to the bass, which keeps extended chords clear.
 */
export function voice(c: Chord, n: number, lo: number, hi: number, prev: number[] | null, omitRoot = false): number[] {
  let pcs = [...new Set(c.pcs)]; if (omitRoot && pcs.length > n) pcs = pcs.slice(1); if (pcs.length > n) { const fifth = mod12(c.root + 7), i = pcs.indexOf(fifth); if (i >= 0) pcs.splice(i, 1); } pcs = pcs.slice(0, Math.max(n, 3)); if (pcs.length > n) pcs.length = n;
  let best: number[] | null = null, score = Infinity; const mid = (lo + hi) / 2;
  for (let start = lo; start < lo + 12; start++) {
    if (!pcs.includes(mod12(start))) continue; const v = [start]; let p = start; while (v.length < pcs.length) { p++; if (pcs.includes(mod12(p)) && !v.some(x => mod12(x) === mod12(p))) v.push(p); } while (v.length < n) { p++; if (pcs.includes(mod12(p))) v.push(p); }
    for (const w of [v, v.length > 3 ? drop2(v) : null]) { if (!w || w[w.length - 1] > hi + 2 || w[0] < lo - 1) continue; let s = Math.abs(w.reduce((a, b) => a + b, 0) / w.length - mid) * .6; if (prev) for (let i = 0; i < w.length; i++) s += Math.abs(w[i] - (prev[Math.min(i, prev.length - 1)] ?? w[i])); if (w[1] - w[0] === 1) s += 5; if (w[w.length - 1] - w[w.length - 2] === 1) s += 4; if (s < score) { score = s; best = w; } }
  }
  return best ?? pcs.map(p => snap(Math.round(mid), [p])).sort((a, b) => a - b);
}
function drop2(v: number[]): number[] { const w = [...v]; w[w.length - 2] -= 12; return w.sort((a, b) => a - b); }
/** Nearest octave of a pitch class to a target, inside [lo, hi]. */
export function place(pc: number, near: number, lo: number, hi: number): number { let p = snap(near, [pc]); while (p < lo) p += 12; while (p > hi) p -= 12; return p; }
