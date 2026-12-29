/** Data model of a piece of music, shared by composers, the synthesiser and the tests. */
import type { Rng } from '../../core/rng';
import type { Patch } from './synth/patches';
import type { Mode } from './theory';

/** Time and length in beats, pitch as MIDI (drums: DRUM index), velocity 0..1. */
export interface Note { t: number; d: number; p: number; v: number }
export interface Track {
  id: string; patch: Patch; notes: Note[]; gain: number; /** -1..1 */ pan?: number; /** sends 0..1 */ reverb?: number; delay?: number; /** Hz */ hp?: number; lp?: number; /** saturation 0..1 */ drive?: number;
  /** level dip on every kick, 0..1 */ duck?: number; chorus?: number; /** tremolo/auto-pan depth and Hz */ trem?: [number, number]; /** automation in beats: value scales gain or replaces lp */ auto?: { target: 'gain' | 'lp'; points: [number, number][] }[];
}
export interface Section { name: string; bars: number; /** 0..1 */ energy: number; prog: string }
export interface Plan { seed: number; title: string; artist: string; key: number; mode: Mode; bpm: number; beatsPerBar: number; swing: number; sections: Section[]; bars: number; /** ring-out after the last bar, seconds */ tail: number; seconds: number }
export interface Space { /** plate decay s */ decay: number; damp: number; spring?: number; /** echo time in beats */ echo: number; feedback: number; /** master flavour */ lowDb?: number; highDb?: number; wow?: number; crackle?: number; drive?: number; lpMaster?: number }
export interface Song extends Plan { kit: string; tracks: Track[]; space: Space; /** make-up gain in dB so all stations play equally loud */ trim: number; /** slow down over the last bars: factor at the very end */ rit?: number }

export const enum D { Kick, Snare, Clap, Hat, OpenHat, Ride, Crash, TomLo, TomMid, TomHi, Rim, Shaker, Tamb, Conga, CongaHi, Cowbell, Ghost, Brush, COUNT }

/** Collects notes for a song by track id. */
export class Score {
  readonly map = new Map<string, Note[]>();
  add(track: string, t: number, d: number, p: number, v: number) { let a = this.map.get(track); if (!a) this.map.set(track, (a = [])); if (Number.isFinite(t + d + p + v) && d > 0 && t >= 0) a.push({ t, d, p, v: Math.min(1, Math.max(.02, v)) }); }
  chord(track: string, t: number, d: number, ps: number[], v: number, strum = 0) { ps.forEach((p, i) => this.add(track, t + i * strum, Math.max(.05, d - i * strum), p, v)); }
  /** Drum pattern on a grid: x normal, X accent, o ghost, . rest. Spaces and bar lines are ignored. */
  pattern(track: string, t0: number, step: number, pat: string, p: number, v: number, r?: Rng, wobble = .08) { let i = 0; for (const c of pat) { if (c === ' ' || c === '|') continue; if (c !== '.') this.add(track, t0 + i * step, step * .9, p, v * (c === 'X' ? 1.2 : c === 'o' ? .45 : 1) * (1 + (r ? (r() - .5) * 2 * wobble : 0))); i++; } }
  tracks(defs: Omit<Track, 'notes'>[]): Track[] { return defs.map(d => ({ ...d, notes: (this.map.get(d.id) ?? []).sort((a, b) => a.t - b.t || a.p - b.p) })).filter(t => t.notes.length); }
}
/** Swing: delays every second subdivision. amount .5 = straight, .66 = triplet feel. grid in beats (.25 = sixteenths). */
export function swung(t: number, amount: number, grid: number): number { const pair = grid * 2, k = Math.floor(t / pair + 1e-6) * pair, f = (t - k) / pair; return amount === .5 ? t : k + pair * (f < .5 ? f * 2 * amount : amount + (f - .5) * 2 * (1 - amount)); }
export const planSeconds = (p: Pick<Plan, 'bars' | 'beatsPerBar' | 'bpm' | 'tail'>) => (p.bars * p.beatsPerBar * 60) / p.bpm + p.tail;
/** Tempo map: constant, with an optional ritardando over the last two bars. */
export function beatToSec(s: Pick<Song, 'bpm' | 'bars' | 'beatsPerBar' | 'rit'>): (beat: number) => number {
  const q = 60 / s.bpm; if (!s.rit || s.rit <= 1) return b => b * q; const end = s.bars * s.beatsPerBar, L = Math.min(end, 2 * s.beatsPerBar), a = end - L, k = s.rit - 1; return b => (b <= a ? b * q : b <= end ? (b + (k * (b - a) ** 2) / (2 * L)) * q : (end + (k * L) / 2 + (b - end) * s.rit!) * q);
}
