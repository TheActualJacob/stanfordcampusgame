/** The Dish: atmospheric drum and bass. Fast drums over slow chords, deep sub, pads that arrive from far away. */
import { rng } from '../../../core/rng';
import { absolute, barsFor, crash, layout, makePlan, spansOf, type Composer } from '../arrange';
import { inventMotif, period, singMotifs, vary } from '../melody';
import { D, Score, type Plan, type Song, type Space } from '../song';
import { DRUMS, PATCH } from '../synth/patches';
import { place, voice } from '../theory';

const TITLES = ['Signal From Lot 4', 'Azimuth', 'Cattle Near the Antenna', 'Forty-Six Metres', 'Parallax Jog', 'Hydrogen Line', 'Nobody Calls Back', 'Low Orbit Commute', 'Foothill Telemetry', 'Slow Rotation', 'Static Over the Bay', 'Echo, Please Hold', 'Aperture', 'Gate Closes at Sunset'] as const;
const ARTISTS = ['Azimuth & Sons', 'Noise Floor', 'Grazing Rights', 'Deep Space Shuttle', 'Doppler Cow', 'Perigee'] as const;
const PROGS = ['0:m9 | 0:m9 | 8:maj9 | 8:maj9 | 3:maj9 | 3:maj9 | 10:6 | 10:9sus4', '0:m9 | 0:m9 | 5:m9 | 5:m9 | 8:maj9 | 8:maj9 | 7:m7 | 7:m7', '8:maj9 | 8:maj9 | 10:6 | 10:6 | 0:m9 | 0:m9 | 7:m7 | 7:m7', '3:maj9 | 3:maj9 | 7:m7 | 7:m7 | 8:maj9 | 8:maj9 | 10:9sus4 | 10:6'] as const;
interface Break { k: string; s: string; g: string; h: string }
const BREAKS: Break[] = [{ k: 'X.........x.....', s: '....X.......X...', g: '.......o.o.....o', h: 'x.x.x.x.x.x.x.x.' }, { k: 'X.x.......x.....', s: '....X.......X...', g: '.......o..o..o..', h: 'x.xox.x.x.xox.x.' }, { k: 'X.....x...x.....', s: '....X.......X...', g: '.o.....o.o.....o', h: 'xox.xox.xox.xox.' }, { k: 'X..x......xx....', s: '....X.......X..x', g: '.......o.o......', h: 'x.x.x.x.x.x.x.x.' }];
const TUNES = ['x-------....x---x-------------..', '........x---x-----x-----x-------', 'x-----x-----x-------....x-------', 'x---------x-x-------------......'] as const, PLUCKS = ['x..x..x...x..x..', 'x...x..x..x...x.', '..x..x..x..x..x.', 'x.....x..x....x.'] as const;
const SPACE: Space = { decay: 3.2, damp: .4, echo: .75, feedback: .48, lowDb: 1, highDb: 1.5, drive: .12 };

const plan = (seed: number): Plan => makePlan(seed, { titles: TITLES, artists: ARTISTS, keys: [41, 43, 44, 45, 40, 42], mode: 'minor', bpm: [171, 175], tail: 4, sections: r => { const a = r.pick(PROGS), b = r.pick(PROGS.filter(x => x !== a)), l = r.chance(.5); return [{ name: 'intro', bars: 16, energy: .2, prog: a }, { name: 'build', bars: 8, energy: .45, prog: a }, { name: 'drop', bars: 32, energy: .9, prog: a }, { name: 'space', bars: 16, energy: .25, prog: b }, { name: 'build', bars: 8, energy: .5, prog: b }, { name: 'drop', bars: l ? 32 : 24, energy: 1, prog: b }, { name: 'outro', bars: 16, energy: .3, prog: a }]; } });

function write(p: Plan, isBed: boolean): Song {
  const r = rng(p.seed ^ 0xd154), s = new Score(), key = p.key % 12, main = r.pick(BREAKS), alt = r.pick(BREAKS.filter(b => b !== main)), tune = inventMotif(r, r.pick(TUNES), .25, .14), pluck = r.pick(PLUCKS), cut: [number, number][] = [], padCut: [number, number][] = []; let prev: number[] | null = null;
  const hit = (t: number, b: Break, v = 1, hats = true, lite = false) => { if (!lite) { s.pattern('drums', t, .25, b.k, D.Kick, .86 * v, r, .03); s.pattern('drums', t, .25, b.s, D.Snare, .84 * v, r, .03); } s.pattern('drums', t, .25, b.g, D.Ghost, .8 * v, r, .15); if (hats) s.pattern('drums', t, .25, b.h, D.Hat, .4 * v, r, .12); };
  for (const q of layout(p)) {
    const { sec, t0, beats } = q, h = absolute(q), drop = sec.name === 'drop', build = sec.name === 'build', end = t0 + beats, spans = merge(spansOf(q));
    padCut.push([t0, sec.name === 'intro' ? 350 : drop ? 2600 : 1500], [end - .01, sec.name === 'intro' || build ? 3600 : sec.name === 'outro' ? 420 : 2600]); cut.push([t0, drop ? 420 : 200], [t0 + beats / 2, drop ? 1100 : 300], [end - .01, drop ? 520 : 260]);
    for (const c of spans) {
      const v = voice(c.chord, 4, 55, 72, prev, true); prev = v; s.chord('pad', c.at, c.beats * .97, [v[0], v[1], v[2], v[3] ?? v[0] + 12], .6); const root = place(c.chord.bass, 33, 29, 40);
      if (drop || (sec.name === 'outro' && c.at < t0 + beats / 2)) { const L = c.beats, step = L >= 8 ? [[0, 2.6], [3.5, 1.3], [5, 2.4]] : [[0, 2.4], [2.5, 1.3]]; for (const [o, d] of step) { const n = o === 5 && r.chance(.4) ? root + 7 : root; s.add('sub', c.at + o, d, n > 41 ? n - 12 : n, .9); if (drop) s.add('reese', c.at + o, d, (n > 41 ? n - 12 : n) + 12, .7); } if (drop) for (const [o, d] of [[1.5, .6], [4.75, .5], [6.5, .9]] as const) if (o < L) s.chord('keys', c.at + o, d, v, .5 + r() * .15, .01); }
      else if (sec.name !== 'intro') s.add('sub', c.at, c.beats * .9, root > 41 ? root - 12 : root, .5);
      if (sec.name !== 'outro' || c.at < t0 + beats / 2) for (let k = 0; k < c.beats * 4; k++) if (pluck[k % 16] === 'x' && (drop ? k % 3 !== 1 : true)) s.add('pluck', c.at + k * .25, .3, v[(k * 5 + ((k / 16) | 0)) % v.length] + (k % 7 === 0 ? 24 : 12), (drop ? .4 : .55) + r() * .12);
    }
    for (let b = 0; b < sec.bars; b++) {
      const t = t0 + b * 4, turn = b % 8 === 7; if (sec.name === 'intro') { if (b >= 8) s.pattern('drums', t, .25, main.h, D.Hat, .14 + .02 * b, r); if (b >= 12) s.pattern('drums', t, .25, '....x.......x...', D.Rim, .4); } else if (build) { hit(t, main, .5 + .06 * b, true, b < 4); if (b >= 4) s.pattern('drums', t, .25, b === 7 ? 'xxxxxxxxxxxxXXXX' : b === 6 ? 'x.x.x.x.x.x.x.x.' : 'x...x...x...x...', D.Snare, .3 + .07 * b); }
      else if (drop) { hit(t, turn ? alt : b % 4 === 3 ? { ...main, k: alt.k } : main); if (b % 16 >= 8) s.pattern('drums', t, .25, 'x...x...x...x...', D.Ride, .34, r); else s.pattern('drums', t, .25, '..x...x...x...x.', D.OpenHat, .2, r); if (turn) s.pattern('drums', t + 2, .25, r.pick(['x.xx.xxX', 'xx.x.xXX', '..x.xxxX']), D.Snare, .6); } else if (sec.name === 'space') { if (b >= 8) s.pattern('drums', t, .25, 'x.x.x.x.x.x.x.x.', D.Shaker, .25, r); if (b % 2 === 0) s.pattern('drums', t, .25, 'x...............', D.Kick, .5); } else { if (b < 8) hit(t, main, .75 - .05 * b); else if (b < 12) s.pattern('drums', t, .25, main.h, D.Hat, .22, r); }
      if (isBed) continue; if (drop && b % 16 === 0) crash(s, 'drums', t, .65);
    }
    if (isBed) continue; if (build) s.add('riser', end - 16, 15.8, 45, .7);
    // Tunes move at half speed: two-bar ideas stretched over four bars.
    const slow = { ...tune, cells: tune.cells.map(c => ({ t: c.t * 2, d: c.d * 2 })), beats: tune.beats * 2 }, opt = { around: 74, lo: 65, hi: 84, vel: .7 };
    if (drop) for (let k = 0; k + 64 <= beats; k += 64) for (const n of period(r, slow, h, t0 + k, { ...opt, ending: k + 128 > beats ? 'closed' : 'open' })) s.add('lead', n.t, n.d, n.p, n.v); if (sec.name === 'space') for (const n of singMotifs([slow, vary(r, slow, .5)], h, t0 + 16, { ...opt, ending: 'open' })) s.add('lead', n.t, n.d, n.p, n.v * .9);
  }
  if (!isBed && prev) s.chord('pad', p.bars * 4, 5, prev, .5);
  return { ...p, kit: 'orbit', space: SPACE, trim: 0, tracks: s.tracks([
    { id: 'drums', patch: DRUMS, gain: .54, reverb: .05, drive: .3 }, { id: 'sub', patch: PATCH.deepSub, gain: .62, duck: .35 }, { id: 'reese', patch: PATCH.reese, gain: .22, duck: .35, hp: 90, auto: [{ target: 'lp', points: cut }] }, { id: 'pad', patch: PATCH.nebula, gain: .24, hp: 200, reverb: .5, duck: .3, chorus: .5, auto: [{ target: 'lp', points: padCut }] },
    { id: 'keys', patch: PATCH.tines, gain: .3, hp: 260, reverb: .3, delay: .3, pan: -.2 }, { id: 'pluck', patch: PATCH.starPluck, gain: .22, hp: 350, reverb: .35, delay: .55, pan: .25 }, { id: 'lead', patch: PATCH.hushFlute, gain: .36, hp: 260, reverb: .5, delay: .4 }, { id: 'riser', patch: { m: 'sub', wave: 'sine', noise: .3, cut: 400, env: 4.4, fa: 4.6, fd: 9, fs: 1, a: 4.4, d: 9, s: 1, r: .08 }, gain: .1, hp: 300, reverb: .4 }]) };
}
/** Joins repeated chords so pads hold instead of re-striking. */
function merge<T extends { at: number; beats: number; chord: { root: number; quality: string } }>(a: T[]): T[] { const o: T[] = []; for (const c of a) { const l = o[o.length - 1]; if (l && l.chord.root === c.chord.root && l.chord.quality === c.chord.quality && l.beats < 8) l.beats += c.beats; else o.push({ ...c }); } return o; }
function bed(seed: number, seconds: number): Song { const base = plan(seed), bpm = 172, bars = barsFor(seconds, bpm); return write({ ...base, title: 'The Dish', artist: '', bpm, sections: [{ name: 'space', bars, energy: .3, prog: PROGS[seed % PROGS.length] }], bars, tail: 1.8, seconds }, true); }
export const dish: Composer = { plan, compose: p => write(p, false), bed };
