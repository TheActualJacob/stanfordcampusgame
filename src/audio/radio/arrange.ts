/** Shared arranging tools: laying out sections, planning lengths, drum fills, bass walks. */
import { rng, type Rng } from '../../core/rng';
import type { Harmony } from './melody';
import { D, planSeconds, type Plan, type Score, type Section, type Song } from './song';
import { chordScale, mod12, place, progression, snap, stepScale, type Chord, type ChordSpan, type Mode } from './theory';

/** What a station's composer provides. `plan` is cheap and fixes the length; `compose` writes the notes. */
export interface Composer { plan(seed: number): Plan; compose(plan: Plan): Song; /** Quiet loop under speech. */ bed(seed: number, seconds: number): Song }

export interface Part { sec: Section; /** first beat */ t0: number; beats: number; h: Harmony; i: number; prev: Section | null; next: Section | null; /** how many sections of this name came before */ nth: number }
export function layout(p: Plan): Part[] { let t = 0; const n = new Map<string, number>(); return p.sections.map((sec, i) => { const g = progression(p.key, sec.prog, p.beatsPerBar), beats = sec.bars * p.beatsPerBar, nth = n.get(sec.name) ?? 0; n.set(sec.name, nth + 1); const part: Part = { sec, t0: t, beats, h: { key: p.key, mode: p.mode, spans: g.spans, beats: g.bars * p.beatsPerBar }, i, prev: p.sections[i - 1] ?? null, next: p.sections[i + 1] ?? null, nth }; t += beats; return part; }); }
/** Every chord change inside a part, in absolute beats, cut at the section end. */
export function spansOf(p: Part): ChordSpan[] { const o: ChordSpan[] = []; for (let t = 0; t < p.beats; t += p.h.beats) for (const s of p.h.spans) if (t + s.at < p.beats) o.push({ chord: s.chord, at: p.t0 + t + s.at, beats: Math.min(s.beats, p.beats - t - s.at) }); return o; }
/** Harmony with absolute time origin at the part, so melodies can use absolute beats. */
export function absolute(p: Part): Harmony { const spans = p.h.spans, shift = p.t0 % p.h.beats; if (!shift) return p.h; const moved = spans.map(s => ({ ...s, at: (s.at + shift) % p.h.beats })).sort((a, b) => a.at - b.at); if (moved[0].at > 0) { const last = moved[moved.length - 1]; moved.unshift({ ...last, at: 0 }); } return { ...p.h, spans: moved }; }

export interface PlanInput { titles: readonly string[]; artists: readonly string[]; keys: readonly number[]; mode: Mode | readonly Mode[]; bpm: [number, number]; beatsPerBar?: number; swing?: [number, number]; tail?: number; sections(r: Rng, mode: Mode): Section[] }
export function makePlan(seed: number, o: PlanInput): Plan {
  const r = rng(seed), mode = typeof o.mode === 'string' ? o.mode : r.pick(o.mode), sections = o.sections(r, mode), bars = sections.reduce((s, x) => s + x.bars, 0), p = { seed, title: r.pick(o.titles), artist: r.pick(o.artists), key: r.pick(o.keys), mode, bpm: Math.round(r.range(...o.bpm)), beatsPerBar: o.beatsPerBar ?? 4, swing: o.swing ? r.range(...o.swing) : .5, sections, bars, tail: o.tail ?? 2.6, seconds: 0 }; p.seconds = planSeconds(p); return p;
}
/** Bars needed to fill a number of seconds, at least one. */
export const barsFor = (seconds: number, bpm: number, bpb = 4, tail = 1.4) => Math.max(1, Math.floor(((seconds - tail) * bpm) / 60 / bpb));

/** Tom and snare fill over the last `beats` beats before `end`. Bigger energy, busier fill. */
export function fill(s: Score, r: Rng, track: string, end: number, beats: number, energy: number) {
  const n = Math.round(beats * 4), toms = [D.TomHi, D.TomHi, D.TomMid, D.TomMid, D.TomLo, D.TomLo], shape = r.int(3); for (let i = 0; i < n; i++) { const u = i / n, on = i % 2 === 0 || r() < .35 + energy * .5; if (!on) continue; const p = shape === 0 ? (u < .4 ? D.Snare : toms[Math.min(5, Math.floor(u * 6))]) : shape === 1 ? toms[Math.min(5, Math.floor(u * 6))] : (i % 4 === 3 ? D.TomLo : D.Snare); s.add(track, end - beats + i * .25, .2, p, .5 + .4 * u); } if (energy > .5) s.add(track, end - .5, .2, D.Kick, .7);
}
export const crash = (s: Score, track: string, t: number, v = .7) => s.add(track, t, 2, D.Crash, v);
/** One bar of walking bass towards the next chord: root, chord tones, then a step into the next root. */
export function walk(r: Rng, c: Chord, next: Chord, key: number, mode: Mode, prev: number, lo: number, hi: number, steps: number): number[] {
  const scale = chordScale(key, mode, c), root = place(c.bass, prev, lo, hi), goal = place(next.bass, root, lo, hi), out = [root]; let p = root;
  for (let i = 1; i < steps; i++) { const left = steps - i; if (left === 1) { const d = goal > p ? -1 : 1, a = stepScale(snap(goal, scale), d, scale); p = Math.abs(a - goal) <= 2 ? a : goal + d; } else if (left <= 3) p = stepScale(snap(p, scale), goal > p ? 1 : -1, scale); else p = i % 2 ? stepScale(snap(p, scale), r.chance(.6) ? 1 : -1, scale) : place(r.pick(c.pcs.slice(0, 3)), p + (r.chance(.5) ? 3 : -3), lo, hi); if (p < lo) p += 12; if (p > hi) p -= 12; out.push(p); } return out;
}
/** Up, down or mixed arpeggio order over a voicing extended by octaves. */
export function arpeggio(v: number[], octaves: number, shape: number): number[] { const up: number[] = []; for (let o = 0; o < octaves; o++) for (const p of v) up.push(p + 12 * o); const down = [...up].reverse(); return shape === 0 ? up : shape === 1 ? [...up, ...down.slice(1, -1)] : shape === 2 ? down : up.flatMap((p, i) => (i % 2 ? [p, up[0]] : [p])); }
export { mod12 };
