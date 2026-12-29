/** Low Tide 1650: surf rock. Tremolo-picked tunes, spring reverb, a drummer who drinks too much coffee. */
import { rng } from '../../../core/rng';
import { absolute, barsFor, crash, fill, layout, makePlan, spansOf, type Composer } from '../arrange';
import { inventMotif, ornament, period, singMotifs, vary } from '../melody';
import { D, Score, type Note, type Plan, type Song, type Space } from '../song';
import { DRUMS, PATCH } from '../synth/patches';
import { chordScale, place, snap, stepScale, voice } from '../theory';

const TITLES = ['Forty Minutes to the Beach', 'Lake Lagunita, Theoretically', 'Longboard in the Hallway', 'Wax Off Campus', 'Tide Table', 'Kelp Yourself', 'Hang Eleven A.M.', 'Traffic on Seventeen', 'Riptide Registrar', 'Sand in the Syllabus', 'The Lifeguard Has Tenure', 'Undertow Avenue', 'Pelican Crossing', 'Wetsuit, Tie'] as const;
const ARTISTS = ['The Inland Surfers', 'Dry Lake Five', 'Los Bicicletas', 'The Reverberations of Reason', 'Sunblock & the Towels', 'Captain Dune'] as const;
const DARK = ['0:min | 0:min | 10:maj | 10:maj | 8:maj | 8:maj | 7:maj | 7:7', '0:min | 5:min | 0:min | 7:7', '0:min | 0:min | 5:min | 5:min | 8:maj | 7:7 | 0:min | 7:7', '0:min | 10:maj | 8:maj | 7:7'] as const, DARK_B = ['3:maj | 10:maj | 0:min | 0:min | 8:maj | 3:maj | 7:7 | 7:7', '5:min | 5:min | 0:min | 0:min | 8:maj | 8:maj | 7:7 | 7:7'] as const;
const SUN = ['0:maj | 9:min | 5:maj | 7:7', '0:maj | 0:maj | 5:maj | 5:maj | 0:maj | 7:7 | 0:maj | 7:7', '0:maj | 4:min | 5:maj | 7:7'] as const, SUN_B = ['5:maj | 5:maj | 0:maj | 0:maj | 2:7 | 2:7 | 7:7 | 7:7', '9:min | 4:min | 5:maj | 0:maj | 9:min | 4:min | 7:7 | 7:7'] as const;
/** Two-bar tunes in eighths. */
const TUNES = ['x-x-x---x-x-x---', 'x--x--x-x---x---', 'x-xxx-x-x-----x-', 'xxx-x-x-x---....', 'x---xxx-x---x-x-', '..x-x-xxx-----x-'] as const;
const SPACE: Space = { decay: 1.1, damp: .35, spring: 2.1, echo: .5, feedback: .15, lowDb: .5, highDb: 2, drive: .3 };

const plan = (seed: number): Plan => makePlan(seed, { titles: TITLES, artists: ARTISTS, keys: [52, 45, 50, 47, 55], mode: ['harmonic', 'harmonic', 'major'], bpm: [150, 168], tail: 3.4, sections: (r, mode) => { const a = r.pick(mode === 'major' ? SUN : DARK), b = r.pick(mode === 'major' ? SUN_B : DARK_B); return [{ name: 'intro', bars: 8, energy: .6, prog: a }, { name: 'a', bars: 16, energy: .75, prog: a }, { name: 'a', bars: 16, energy: .8, prog: a }, { name: 'b', bars: 8, energy: .85, prog: b }, { name: 'a', bars: 16, energy: .8, prog: a }, { name: 'solo', bars: 16, energy: .9, prog: a }, { name: 'drums', bars: 4, energy: .7, prog: '0:5' }, { name: 'b', bars: 8, energy: .9, prog: b }, { name: 'a', bars: 16, energy: 1, prog: a }, { name: 'outro', bars: 4, energy: .9, prog: a }]; } });

/** Holds longer notes as fast repeated picking. */
function tremolo(ns: Note[], min: number): Note[] { return ns.flatMap(n => { if (n.d < min) return [n]; const k = Math.round(n.d / .25), o: Note[] = []; for (let i = 0; i < k; i++) o.push({ t: n.t + i * .25, d: .24, p: n.p, v: n.v * (i ? .62 + .18 * (i / k) : 1) }); return o; }); }

function write(p: Plan, isBed: boolean): Song {
  const r = rng(p.seed ^ 0x5caf), s = new Score(), key = p.key % 12, text = r.pick(TUNES), tune = inventMotif(r, text, .5, .14), end2 = vary(r, tune, .4), bTune = inventMotif(r, r.pick(TUNES.filter(t => t !== text)), .5, .22), shake = r.chance(.65), chunk = r.pick(['x.xxx.xx', 'xxxxxxxx', 'x.x.x.x.', '.x.x.x.x']), low = key >= 9 ? 45 + key - 9 : 45 + key + 3; let prev: number[] | null = null; const lo = low, hi = low + 24;
  for (const q of layout(p)) {
    const { sec, t0, beats } = q, h = absolute(q), e = sec.energy, end = t0 + beats, spans = spansOf(q), solo = sec.name === 'solo', dr = sec.name === 'drums';
    if (!dr) spans.forEach((c, i) => {
      const v = voice(c.chord, 3, 52, 67, prev); prev = v; const root = place(c.chord.bass, 36, 31, 43), nx = (spans[i + 1] ?? spans[0]).chord, to = place(nx.bass, root, 31, 43), sc = chordScale(key, p.mode, c.chord); if (!(sec.name === 'intro' && c.at < t0 + 16)) for (let k = 0; k < c.beats * 2; k++) { const m = k % 8; let n = m < 4 ? (m === 3 ? root + 7 : root) : m === 6 ? root + 12 : m === 7 ? (to === root ? root + 7 : stepScale(snap(to, sc), to > root ? -1 : 1, sc)) : m === 5 ? root + 7 : root; if (n > 48) n -= 12; s.add('bass', c.at + k * .5, .44, n, m % 2 ? .72 : .86); } if (sec.name !== 'intro') for (let k = 0; k < c.beats * 2; k++) if (chunk[k % 8] === 'x') s.chord('rhythm', c.at + k * .5, k % 2 ? .16 : .3, v, k % 2 ? .7 : .52, .008);
      if (sec.name === 'b' || solo) s.chord('organ', c.at, c.beats * .96, v.map(x => x + 12), .45);
    });
    for (let b = 0; b < sec.bars; b++) {
      const t = t0 + b * 4, last = b === sec.bars - 1; if (dr) { for (let k = 0; k < 16; k++) { const tom = [D.TomLo, D.TomLo, D.TomMid, D.TomLo, D.TomHi, D.TomLo, D.TomMid, D.TomLo][(k + b) % 8]; s.add('drums', t + k * .25, .2, tom, k % 4 === 0 ? .9 : .5 + .15 * r()); } s.pattern('drums', t, .5, 'x.x.x.x.', D.Kick, .75); if (last) fill(s, r, 'drums', t + 4, 2, 1); continue; }
      if (sec.name === 'intro' && b < 4) { s.pattern('drums', t, .5, 'x...x...', D.TomLo, .8); s.pattern('drums', t, .5, '..xx..x.', D.TomMid, .6, r); continue; }
      s.pattern('drums', t, .5, b % 4 === 3 ? 'X..xx...' : 'X...x...', D.Kick, .85, r, .03); s.pattern('drums', t, .5, '..Xx..X.', D.Snare, .74, r, .05); s.pattern('drums', t, .5, sec.name === 'b' || solo ? 'XxXxXxXx' : 'xxxxxxxx', sec.name === 'b' || solo ? D.Ride : D.Hat, .42, r); if (e > .85) s.pattern('drums', t, .5, 'x.x.x.x.', D.Tamb, .25, r); if (isBed) continue; if (last) fill(s, r, 'drums', t + 4, 2, 1); else if (b % 8 === 7) fill(s, r, 'drums', t + 4, 1, .8); if (b % 8 === 0) crash(s, 'drums', t, .6);
    }
    if (isBed) continue; const opt = { around: low + 14, lo, hi, vel: .82, hold: .95 };
    if (sec.name === 'intro' || sec.name === 'outro') { const sc = chordScale(key, p.mode, spans[0].chord); let n = snap(low + 24, sc); const at = sec.name === 'intro' ? t0 + 12 : t0; for (let k = 0; k < 16; k++) { s.add('lead', at + k * .25, .24, n, .75 + .01 * k); if (k % 2) n = stepScale(n, -1, sc); } if (sec.name === 'intro') for (const x of tremolo(singMotifs([tune, end2], h, t0 + 16, { ...opt, ending: 'open' }), shake ? .9 : 1.4)) s.add('lead', x.t, x.d, x.p, x.v); }
    else if (sec.name === 'a') for (let t = t0, k = 0; t < end; t += 32, k++) { const ns = period(r, tune, h, t, { ...opt, ending: t + 32 >= end ? 'closed' : 'open' }, end2), line = q.nth > 1 ? ornament(r, ns, .3, h) : ns; for (const x of tremolo(line, shake && k % 2 === 1 ? .9 : 1.9)) s.add('lead', x.t, x.d, x.p, x.v); if (q.nth === 3) for (const x of ns) s.add('organLead', x.t, x.d, x.p + 12, x.v * .6); }
    else if (sec.name === 'b') for (const x of singMotifs([bTune, vary(r, bTune, .6), bTune, vary(r, bTune, .3)], h, t0, { ...opt, around: low + 19, hi: hi + 3, ending: 'open' })) s.add('lead', x.t, x.d, x.p, x.v);
    else if (solo) for (let t = t0; t < end; t += 32) for (const x of ornament(r, period(r, vary(r, bTune, .5), h, t, { around: 72, lo: 64, hi: 84, ending: t + 32 >= end ? 'closed' : 'open', vel: .75, hold: .85 }), .3, h)) s.add('organLead', x.t, x.d, x.p, x.v);
  }
  if (!isBed) { const end = p.bars * 4, third = p.mode === 'major' ? 4 : 3; s.chord('rhythm', end, 5, [key + 52 - (key > 6 ? 12 : 0), key + 59 - (key > 6 ? 12 : 0), key + 64 - (key > 6 ? 12 : 0)].map(x => snap(x, [key, (key + third) % 12, (key + 7) % 12])), .9, .03); s.add('bass', end, 4, place(key, 36, 31, 43), .95); s.add('drums', end, 1, D.Kick, .95); crash(s, 'drums', end, .9); s.add('lead', end, 4, place((key + 7) % 12, low + 12, lo, hi), .8); }
  return { ...p, kit: 'boardwalk', space: SPACE, trim: 0, tracks: s.tracks([
    { id: 'drums', patch: DRUMS, gain: .52, reverb: .05 }, { id: 'bass', patch: PATCH.pickBass, gain: 1.05, hp: 40, lp: 2600, drive: .2 }, { id: 'rhythm', patch: PATCH.strum, gain: .4, hp: 180, pan: .42, reverb: .14, drive: .3 }, { id: 'lead', patch: PATCH.twang, gain: .85, hp: 140, pan: -.12, reverb: .3, delay: .12, drive: .42, trem: [.12, 6.2] },
    { id: 'organ', patch: PATCH.combo, gain: .14, hp: 260, pan: -.4, reverb: .12, chorus: .8 }, { id: 'organLead', patch: PATCH.combo, gain: .3, hp: 260, pan: .1, reverb: .16, chorus: .8 }]) };
}
function bed(seed: number, seconds: number): Song { const base = plan(seed), bpm = 152, bars = barsFor(seconds, bpm); return write({ ...base, title: 'Low Tide 1650', artist: '', bpm, sections: [{ name: 'a', bars, energy: .5, prog: (base.mode === 'major' ? SUN : DARK)[seed % 3] }], bars, tail: 1.8, seconds }, true); }
export const lowtide: Composer = { plan, compose: p => write(p, false), bed };
