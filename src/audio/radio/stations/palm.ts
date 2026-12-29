/** Palm Drive FM: synthwave. Rolling octave bass, gated snare, wide pads, a lead with an actual hook. */
import { rng } from '../../../core/rng';
import { absolute, arpeggio, barsFor, crash, fill, layout, makePlan, spansOf, type Composer } from '../arrange';
import { harmonise, inventMotif, ornament, period, singMotifs, vary } from '../melody';
import { D, Score, type Plan, type Song, type Space } from '../song';
import { DRUMS, PATCH, type SubPatch } from '../synth/patches';
import { place, voice } from '../theory';

const TITLES = ['Sunset at the Oval', 'Two Palms Over', 'Neon Bike Lane', 'Eighty-Five in a Twenty-Five', 'Arboretum After Dark', 'Chrome Bicycle', 'Last Shuttle Tonight', 'Permit Zone C', 'Golden Hour, Lot 8', 'Miles of Eucalyptus', 'Your Tail Light Is Out', 'Endless Roundabout', 'Laser Tag Summer', 'Convertible Weather'] as const;
const ARTISTS = ['Magenta Permit', 'Turbo Sandstone', 'Vector Grove', 'Night Arcade', 'The Late Fees', 'Cassette Horizon'] as const;
const VERSE = ['0:min | 8:maj | 3:maj | 10:maj', '0:m7 | 0:m7 | 8:maj7 | 10:sus4', '0:min | 10:maj | 8:maj | 10:maj', '0:madd9 | 5:min | 8:maj | 7:min'] as const;
const CHORUS = ['8:maj | 10:maj | 0:min | 3:maj', '3:maj | 10:maj | 0:min | 8:maj', '5:min | 8:maj | 3:maj | 10:maj', '8:maj7 | 10:maj | 7:m7 | 0:min'] as const;
const PRE = ['8:maj | 8:maj | 10:sus4 | 10:maj', '5:min | 5:min | 10:sus4 | 10:maj'] as const, BRIDGE = ['5:m7 | 0:min | 8:maj7 | 10:sus4', '8:maj7 | 7:m7 | 5:m7 | 10:sus4'] as const;
/** Two-bar hook rhythms in sixteenths. */
const HOOKS = ['x-----x-----x---x---x---x-------', 'x---x---x-x-x---x-----x-x-------', '..x-x---x-----x-x---x---x-------', 'x-------x---x---x-----x---x-----', 'x-x-x-----x-----x-x-x-----x-----'] as const;
const CALLS = ['....x-x-x---x-------............', '........x-x-x-------x---........', 'x---x-------....................'] as const;
const SPACE: Space = { decay: 2.3, damp: .35, echo: .75, feedback: .36, lowDb: .5, highDb: 3.5, drive: .12 };
const RISER: SubPatch = { m: 'sub', wave: 'sine', noise: .35, cut: 500, env: 4.2, fa: 3.6, fd: 9, fs: 1, a: 3.6, d: 9, s: 1, r: .06 };

const plan = (seed: number): Plan => makePlan(seed, { titles: TITLES, artists: ARTISTS, keys: [45, 47, 48, 50, 52, 53, 43], mode: 'minor', bpm: [98, 114], sections: r => { const v = r.pick(VERSE), c = r.pick(CHORUS), p = r.pick(PRE), b = r.pick(BRIDGE), long = r.chance(.5); return [
  { name: 'intro', bars: 8, energy: .25, prog: v }, { name: 'verse', bars: long ? 16 : 8, energy: .5, prog: v }, { name: 'pre', bars: 4, energy: .6, prog: p }, { name: 'chorus', bars: 16, energy: .9, prog: c }, { name: 'verse', bars: 8, energy: .55, prog: v }, { name: 'pre', bars: 4, energy: .65, prog: p }, { name: 'chorus', bars: 16, energy: .95, prog: c }, { name: 'bridge', bars: 8, energy: .35, prog: b }, { name: 'chorus', bars: 8, energy: 1, prog: c }, { name: 'outro', bars: 4, energy: .3, prog: v }]; } });

function compose(p: Plan): Song {
  const r = rng(p.seed ^ 0x51ab), s = new Score(), parts = layout(p), key = p.key % 12, hook = inventMotif(r, r.pick(HOOKS), .25, .2), hookEnd = vary(r, hook, .4), call = inventMotif(r, r.pick(CALLS), .25, .1), arpShape = r.int(4), arpGate = r.pick(['xxxxxxxxxxxxxxxx', 'x.xxx.xxx.xxx.xx', 'xx.xx.xxxx.xx.xx']), bassRoll = r.chance(.5), lp: [number, number][] = [], lpArp: [number, number][] = [], leadLo = 60 + (key > 6 ? -3 : 0);
  let prev: number[] | null = null; const start = p.sections;
  for (const q of parts) {
    const { sec, t0, beats } = q, h = absolute(q), e = sec.energy, end = t0 + beats, big = sec.name === 'chorus', drums = !(sec.name === 'intro' || sec.name === 'outro'), thin = sec.name === 'bridge';
    lp.push([t0, sec.name === 'intro' ? 420 : 1500 + 4200 * e], [end - .01, sec.name === 'outro' ? 500 : sec.name === 'intro' ? 1700 : 1800 + 4600 * e]); lpArp.push([t0, sec.name === 'intro' ? 500 : 1400 + 5200 * e], [end - .01, sec.name === 'outro' ? 500 : 2200 + 5200 * e]);
    // harmony
    for (const c of spansOf(q)) {
      const v = voice(c.chord, 4, 55, 72, prev); prev = v; s.chord('pad', c.at, c.beats * .98, v, .55 + .25 * e);
      const root = place(c.chord.bass, 33, 28, 40);
      if (sec.name !== 'intro' || c.at >= t0 + beats / 2) for (let i = 0; i < c.beats * 4; i++) { const t = c.at + i * .25, on8 = i % 2 === 0; if (thin ? i % 8 !== 0 : !on8 && !(big && bassRoll)) continue; const oct = big ? (i % 4 === 2 || (bassRoll && i % 8 === 7)) : i % 8 === 6; s.add('bass', t, thin ? 1.9 : .2, root + (oct ? 12 : 0), .72 + (i % 4 === 0 ? .14 : 0)); }
      if (big || sec.name === 'intro' || sec.name === 'pre' || q.nth > 0) { const a = arpeggio(voice(c.chord, 3, 60, 72, null), 2, arpShape); for (let i = 0; i < c.beats * 4; i++) if (arpGate[i % 16] === 'x') s.add('arp', c.at + i * .25, .2, a[(i + Math.round((c.at - t0) * 4)) % a.length], .5 + .2 * (i % 4 === 0 ? 1 : 0)); }
      if (big && c.beats >= 4) for (const [o, d] of [[1.5, .4], [3.5, .4]] as const) s.chord('brass', c.at + o, d, v.map(x => x + (x < 60 ? 12 : 0)), .6);
    }
    // drums
    for (let b = 0; b < sec.bars && drums; b++) {
      const t = t0 + b * 4, last = b === sec.bars - 1, turn = b % 4 === 3; if (thin) { s.pattern('drums', t, .25, 'x.......x.......', D.Kick, .8); s.pattern('drums', t, .25, '..x...x...x...x.', D.Hat, .35, r); if (last) fill(s, r, 'drums', t + 4, 2, .7); continue; }
      s.pattern('drums', t, .25, big ? 'X...x...x...x...' : turn ? 'X.....x.x.....x.' : 'X.......x.......', D.Kick, .85, r, .03); s.pattern('drums', t, .25, last && sec.name === 'pre' ? 'x.x.x.x.xxxxXXXX' : '....X.......X...', D.Snare, .82, r, .03);
      s.pattern('drums', t, .25, big ? 'xoxoxoxoxoxoxoxo' : 'x.x.x.x.x.x.x.x.', D.Hat, .42, r); if (big) { s.pattern('drums', t, .25, '..x...x...x...x.', D.OpenHat, .34, r); s.pattern('drums', t, .25, '....x.......x...', D.Clap, .45); } if (last && sec.name !== 'pre') fill(s, r, 'drums', t + 4, e > .7 ? 2 : 1, e); else if (turn && r.chance(.5)) fill(s, r, 'drums', t + 4, .5, e);
    }
    if (big || (sec.name === 'verse' && q.nth === 0)) crash(s, 'drums', t0, .75); if (sec.name === 'outro') { crash(s, 'drums', t0, .6); s.add('drums', t0, .3, D.Kick, .9); }
    if (sec.name === 'pre') s.add('riser', t0 + beats - 8, 7.9, 48, .7);
    // melody
    if (big) { const opt = { around: leadLo + 9, lo: leadLo, hi: leadLo + 19, vel: .82 }; for (let k = 0; k < beats / 32; k++) { const last = k === Math.ceil(beats / 32) - 1, notes = period(r, hook, h, t0 + k * 32, { ...opt, around: opt.around + (q.nth === 2 ? 2 : 0), ending: last ? 'closed' : 'open' }, hookEnd), sung = q.nth > 0 ? ornament(r, notes, .22, h) : notes; for (const n of sung) if (n.t < end) { s.add('lead', n.t, n.d, n.p, n.v); if (q.nth === 2 || k % 2) s.add('bell', n.t, n.d, n.p + 12, n.v * .5); } if (q.nth > 0) for (const n of harmonise(notes, h, -2, .55)) if (n.t < end) s.add('lead2', n.t, n.d, n.p, n.v); } }
    else if (sec.name === 'verse' || thin) for (let t = t0; t < end; t += 16) for (const n of singMotifs([call, vary(r, call, .5)], h, t, { around: leadLo + 6, lo: leadLo - 3, hi: leadLo + 14, ending: r.chance(.5) ? 'open' : 'closed', vel: .7 })) s.add(thin ? 'lead' : 'bell', n.t, n.d, n.p + (thin ? 0 : 12), n.v);
  }
  const bars = start.reduce((a, b) => a + b.bars, 0) * 4, home = { root: key, bass: key }; s.chord('pad', bars, 3, [key + 48, key + 55, key + 60, key + 63], .5); s.add('bass', bars, 2.5, place(home.bass, 33, 28, 40), .8); s.add('drums', bars, 1, D.Kick, .8); crash(s, 'drums', bars, .5);
  return { ...p, kit: 'neon', space: SPACE, trim: 0, tracks: s.tracks([
    { id: 'drums', patch: DRUMS, gain: .46, reverb: .06 }, { id: 'bass', patch: PATCH.outrunBass, gain: .5, duck: .45, hp: 32 }, { id: 'pad', patch: PATCH.junoPad, gain: .15, duck: .35, hp: 190, reverb: .3, chorus: .7, auto: [{ target: 'lp', points: lp }] }, { id: 'arp', patch: PATCH.arpSquare, gain: .29, pan: .2, hp: 260, delay: .4, reverb: .2, duck: .25, auto: [{ target: 'lp', points: lpArp }] },
    { id: 'brass', patch: PATCH.polyBrass, gain: .19, hp: 240, reverb: .25, pan: -.15 }, { id: 'lead', patch: PATCH.hyperLead, gain: .33, hp: 220, delay: .32, reverb: .26, drive: .15 }, { id: 'lead2', patch: PATCH.hyperLead, gain: .2, hp: 220, delay: .2, reverb: .25, pan: -.3 }, { id: 'bell', patch: PATCH.glassBell, gain: .34, hp: 400, delay: .45, reverb: .4, pan: .3 }, { id: 'riser', patch: RISER, gain: .1, hp: 300, reverb: .4 }]) };
}
function bed(seed: number, seconds: number): Song {
  const r = rng(seed ^ 77), bpm = 104, bars = barsFor(seconds, bpm), base = plan(seed), p: Plan = { ...base, title: 'Palm Drive FM', artist: '', bpm, sections: [{ name: 'bed', bars, energy: .4, prog: r.pick(VERSE) }], bars, tail: 1.4, seconds }, s = new Score(), [q] = layout(p); let prev: number[] | null = null;
  for (const c of spansOf(q)) { const v = voice(c.chord, 4, 55, 71, prev); prev = v; s.chord('pad', c.at, c.beats * .98, v, .5); const root = place(c.chord.bass, 33, 28, 40); for (let i = 0; i < c.beats * 2; i++) s.add('bass', c.at + i * .5, .2, root + (i % 4 === 3 ? 12 : 0), .6); } for (let b = 0; b < bars; b++) { s.pattern('drums', b * 4, .25, 'x.......x.......', D.Kick, .7); s.pattern('drums', b * 4, .25, '..x...x...x...x.', D.Hat, .3, r); s.pattern('drums', b * 4, .25, '....x.......x...', D.Rim, .5); }
  return { ...p, kit: 'neon', space: SPACE, trim: 0, tracks: s.tracks([{ id: 'drums', patch: DRUMS, gain: .4, reverb: .06 }, { id: 'bass', patch: PATCH.outrunBass, gain: .36, duck: .3 }, { id: 'pad', patch: PATCH.junoPad, gain: .2, hp: 190, reverb: .3, chorus: .7, lp: 2600 }]) };
}
export const palm: Composer = { plan, compose, bed };
