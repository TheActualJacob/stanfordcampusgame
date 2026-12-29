/** Motif-based melody writing: invent a short idea, judge it, then develop it over a phrase like a songwriter would. */
import type { Rng } from '../../core/rng';
import type { Note } from './song';
import { chordScale, mod12, snap, stepScale, type ChordSpan, type Mode } from './theory';

/** Rhythm for one or more bars: "x--x--x-x-------", x = onset, - = hold, . = rest, on a grid of `step` beats. */
export interface Cell { t: number; d: number }
export function rhythm(text: string, step: number): Cell[] { const s = text.replace(/[\s|]/g, ''), out: Cell[] = []; for (let i = 0; i < s.length; i++) if (s[i] === 'x') { let j = i + 1; while (j < s.length && s[j] === '-') j++; out.push({ t: i * step, d: (j - i) * step }); } return out; }
export const rhythmLength = (text: string, step: number) => text.replace(/[\s|]/g, '').length * step;

export interface Motif { cells: Cell[]; /** scale steps relative to the phrase anchor */ steps: number[]; beats: number }
/** Weighted random walk with leap recovery. */
function contour(r: Rng, n: number, leap: number): number[] { const s = [0]; let prev = 0; for (let i = 1; i < n; i++) { let d: number; if (Math.abs(prev) >= 3) d = -Math.sign(prev) * (1 + r.int(2)); else if (r.chance(leap)) d = (r.chance(.6) ? 1 : -1) * (2 + r.int(3)); else d = r.pick([1, 1, -1, -1, -1, 2, -2, 0]); s.push(s[i - 1] + d); prev = d; } return s; }
/** Higher is better: singable range, a clear peak, movement without wandering, few repeats. */
export function judge(steps: number[]): number {
  const hi = Math.max(...steps), lo = Math.min(...steps), range = hi - lo; let score = 0; score -= Math.abs(range - 5) * 1.2; score -= steps.filter(x => x === hi).length > 2 ? 2 : 0; let same = 0, turns = 0, big = 0;
  for (let i = 1; i < steps.length; i++) { const d = steps[i] - steps[i - 1]; if (!d) same++; if (Math.abs(d) > 4) big++; if (i > 1 && Math.sign(d) !== Math.sign(steps[i - 1] - steps[i - 2]) && d) turns++; }
  score -= Math.max(0, same - steps.length * .3) * 1.5 + big * 2 + Math.abs(turns - steps.length * .4) * .6; score -= Math.abs(steps.reduce((a, b) => a + b, 0) / steps.length) * .3; const peak = steps.indexOf(hi) / Math.max(1, steps.length - 1); if (peak > .3 && peak < .85) score += 1.5; return score;
}
export function inventMotif(r: Rng, text: string, step: number, leap = .16): Motif { const cells = rhythm(text, step); let best: number[] = [0], bs = -Infinity; for (let i = 0; i < 28; i++) { const s = contour(r, cells.length, leap), q = judge(s) + r() * .6; if (q > bs) { bs = q; best = s; } } return { cells, steps: best, beats: rhythmLength(text, step) }; }
/** Same idea, new ending: keeps the first part and rewrites the tail. */
export function vary(r: Rng, m: Motif, keep = .6): Motif { const k = Math.max(1, Math.floor(m.steps.length * keep)), s = m.steps.slice(0, k); while (s.length < m.steps.length) s.push(s[s.length - 1] + r.pick([-2, -1, -1, 1, 1, 2])); return { ...m, steps: s }; }
export const invert = (m: Motif): Motif => ({ ...m, steps: m.steps.map(s => -s) });

export interface Harmony { key: number; mode: Mode; spans: ChordSpan[]; /** length of the loop in beats */ beats: number }
export function chordAt(h: Harmony, t: number): ChordSpan { const q = ((t % h.beats) + h.beats) % h.beats; let c = h.spans[0]; for (const s of h.spans) if (s.at <= q + 1e-6) c = s; return c; }
export interface MelodyOptions { /** centre pitch */ around: number; lo: number; hi: number; /** 'open' ends on a waiting tone, 'closed' on the root or third */ ending: 'open' | 'closed'; vel?: number; /** legato overlap factor of note length */ hold?: number; /** pentatonic or blues colour used off the beat */ colour?: Mode }

/**
 * Lays motifs over the harmony starting at beat t0. Strong or long notes land on chord tones, the rest follow the scale of the moment.
 * The last note is the cadence.
 */
export function singMotifs(motifs: Motif[], h: Harmony, t0: number, o: MelodyOptions): Note[] {
  const out: Note[] = []; let t = t0, last = o.around; const vel = o.vel ?? .8, hold = o.hold ?? .92;
  for (const m of motifs) {
    const home = chordAt(h, t), scale0 = chordScale(h.key, h.mode, home.chord), anchor = snap(Math.round((o.around * 2 + last) / 3), home.chord.pcs, last < o.around ? 1 : -1); let base = snap(anchor, scale0);
    m.cells.forEach((c, i) => {
      const at = t + c.t, sp = chordAt(h, at), scale = o.colour && c.d <= .5 ? blend(chordScale(h.key, h.mode, sp.chord), h.key, o.colour) : chordScale(h.key, h.mode, sp.chord); let p = stepScale(snap(base, scale), m.steps[i], scale); const beat = at % 1, strong = c.d >= .74 || (beat < .01 && Math.round(at) % 2 === 0);
      if (strong) p = snap(p, sp.chord.pcs.slice(0, 4), p >= last ? -1 : 1); while (p > o.hi) p -= 12; while (p < o.lo) p += 12;
      if (i > 0 && Math.abs(p - last) > 9) { const q = p + (p > last ? -12 : 12); if (q >= o.lo && q <= o.hi) p = q; }
      out.push({ t: at, d: c.d * hold, p, v: vel * (strong ? 1 : .84) * (beat < .01 ? 1 : .94) }); last = p;
    }); t += m.beats;
  }
  const end = out[out.length - 1]; if (end) { const c = chordAt(h, end.t).chord, key = [h.key, mod12(h.key + 7), mod12(h.key + (h.mode === 'major' || h.mode === 'mixolydian' || h.mode === 'lydian' ? 4 : 3))], pool = o.ending === 'closed' ? c.pcs.slice(0, 2).filter(p => key.includes(p) || p === c.root) : [c.pcs[2] ?? c.pcs[1], c.pcs[1]]; end.p = snap(end.p, pool.length ? pool : c.pcs.slice(0, 3)); while (end.p > o.hi) end.p -= 12; while (end.p < o.lo) end.p += 12; }
  return out;
}
function blend(scale: Set<number>, key: number, colour: Mode): Set<number> { const c = chordScale(key, colour, { root: key, quality: '5', bass: key, pcs: [key, mod12(key + 7)] }), s = new Set([...scale].filter(p => c.has(p))); return s.size >= 4 ? s : scale; }
/** Eight-bar period from a two-bar idea: idea, idea, idea turned, cadence. */
export function period(r: Rng, m: Motif, h: Harmony, t0: number, o: MelodyOptions, cadence?: Motif): Note[] { return singMotifs([m, vary(r, m, .75), m, cadence ?? vary(r, m, .45)], h, t0, o); }
/** Small ornaments for a repeat: neighbour notes before long notes. */
export function ornament(r: Rng, notes: Note[], chance: number, h: Harmony): Note[] { const out: Note[] = []; for (const n of notes) { if (n.d >= .7 && r.chance(chance)) { const s = chordScale(h.key, h.mode, chordAt(h, n.t).chord); out.push({ t: n.t, d: .11, p: stepScale(snap(n.p, s), r.chance(.7) ? -1 : 1, s), v: n.v * .7 }, { ...n, t: n.t + .125, d: n.d - .125 }); } else out.push(n); } return out; }
/** Second voice a third or sixth below, in the scale of the moment. */
export function harmonise(notes: Note[], h: Harmony, steps = -2, level = .7): Note[] { return notes.map(n => { const c = chordAt(h, n.t).chord, s = chordScale(h.key, h.mode, c); let p = stepScale(snap(n.p, s), steps, s); if (n.d >= .74) p = snap(p, c.pcs, -1); if (p === n.p) p = stepScale(p, -1, s); return { ...n, p, v: n.v * level }; }); }
