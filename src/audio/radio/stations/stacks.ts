/** The Stacks: lo-fi beats. Late snare, tape wobble, jazz chords on electric piano, one small tune that comes back. */
import { rng } from '../../../core/rng';
import { absolute, barsFor, layout, makePlan, spansOf, type Composer } from '../arrange';
import { inventMotif, period, singMotifs, vary } from '../melody';
import { D, Score, swung, type Plan, type Song, type Space } from '../song';
import { DRUMS, PATCH } from '../synth/patches';
import { chordScale, place, snap, stepScale, voice } from '../theory';

const TITLES = ['Problem Set, 2 a.m.', 'Overdue Since October', 'Quiet Floor', 'Someone Took My Carrel', 'Rain on the Reading Room', 'Citation Needed', 'Highlighter Dry', 'Third Coffee', 'Extension Granted', 'Soft Deadline', 'Bookmark', 'Asleep in the Annex', 'Office Hours Are Over', 'Margin Notes'] as const;
const ARTISTS = ['carrel 14', 'Dewey & Decimal', 'soft pencil', 'nap pod', 'The Annex Trio', 'low battery'] as const;
const MAJ = ['2:m9 | 7:13 | 0:maj9 | 9:m9', '5:maj9 | 4:m7 | 2:m9 | 0:maj9', '0:maj9 | 9:m9 | 2:m9 | 7:9sus4', '5:maj9 7:13 | 4:m7 9:m9 | 2:m9 7:13 | 0:maj9'] as const, MIN = ['0:m9 | 5:m9 | 10:13 | 3:maj9', '8:maj9 | 7:m7 | 0:m9 | 0:m9', '0:m9 | 8:maj9 | 5:m9 | 7:7#9', '5:m9 | 10:13 | 3:maj9 | 8:maj9'] as const;
const TUNES = ['..x-x---x-----x-x-------........', 'x---..x-x-x-....x-----..........', '....x-x-x---x-x-x-------........', 'x-x-x-------....x-x-x-----......', '..x---x-x---....x-x---x-........'] as const;
const KICKS = ['x.....x...x.....', 'x......x..x.....', 'x..x......x..x..', 'x.....x.x.......'] as const;
const SPACE: Space = { decay: 1.3, damp: .6, echo: .75, feedback: .28, lowDb: 1.5, highDb: 1, wow: 1, crackle: .55, lpMaster: 10500, drive: .2 };

const plan = (seed: number): Plan => makePlan(seed, { titles: TITLES, artists: ARTISTS, keys: [48, 50, 51, 53, 55, 57, 58], mode: ['major', 'minor'], bpm: [74, 86], swing: [.57, .63], tail: 3, sections: (r, mode) => { const set = mode === 'major' ? MAJ : MIN, a = r.pick(set), b = r.pick(set.filter(x => x !== a)); return [{ name: 'intro', bars: 4, energy: .2, prog: a }, { name: 'a', bars: 8, energy: .5, prog: a }, { name: 'a', bars: 8, energy: .7, prog: a }, { name: 'b', bars: 8, energy: .75, prog: b }, { name: 'a', bars: 8, energy: .7, prog: a }, { name: 'break', bars: 4, energy: .3, prog: b }, { name: 'a', bars: 8, energy: .8, prog: a }, { name: 'b', bars: r.chance(.5) ? 8 : 4, energy: .75, prog: b }, { name: 'outro', bars: 4, energy: .25, prog: a }]; } });

function write(p: Plan, isBed: boolean): Song {
  const r = rng(p.seed ^ 0x10f1), s = new Score(), key = p.key % 12, tune = inventMotif(r, r.pick(TUNES), .25, .12), tail = vary(r, tune, .5), kick = r.pick(KICKS), kick2 = r.pick(KICKS.filter(k => k !== kick)), voiceId = r.pick(['vibes', 'flute', 'nylon'] as const), pushed = r.pick([1.5, 2.5, 2.75]), sw = (t: number) => swung(t, p.swing, .25), hum = (x: number) => (r() - .5) * x; let prev: number[] | null = null; const pent = p.mode === 'major' ? 'majorPentatonic' as const : 'minorPentatonic' as const;
  for (const q of layout(p)) {
    const { sec, t0, beats } = q, h = absolute(q), beat = sec.name !== 'intro' && sec.name !== 'outro', drop = sec.name === 'break', spans = spansOf(q);
    spans.forEach((c, i) => {
      const v = voice(c.chord, 4, 53, 69, prev, true); prev = v; const vel = .5 + .2 * r(); s.chord('ep', c.at + Math.abs(hum(.02)), Math.min(c.beats, pushed) * .96, v, vel, .018); if (c.beats >= 4) { s.chord('ep', sw(c.at + pushed) + hum(.015), (4 - pushed) * .8, v, vel * .72, .012); if (r.chance(.35)) s.add('ep', sw(c.at + 3.5), .4, v[v.length - 1] + (r.chance(.5) ? 0 : 12), vel * .5); }
      if (sec.name === 'intro' || isBed && i % 2) return; const root = place(c.chord.bass, 36, 31, 43), nx = spans[i + 1]?.chord ?? spans[0].chord, scale = chordScale(key, p.mode, c.chord), to = place(nx.bass, root, 31, 43), lead = Math.abs(to - root) < 1 ? place((c.chord.root + 7) % 12, root, 31, 43) : stepScale(snap(to, scale), to > root ? -1 : 1, scale);
      s.add('bass', c.at, drop ? c.beats * .9 : Math.min(c.beats, 2.2) * .9, root, .8); if (!drop && c.beats >= 4) { s.add('bass', sw(c.at + 2.5), .9, r.chance(.3) ? root + 12 : root, .66); s.add('bass', sw(c.at + 3.5), .45, lead, .62); }
    });
    for (let b = 0; b < sec.bars && beat; b++) {
      const t = t0 + b * 4, lastBar = b === sec.bars - 1, hit = (pat: string, d: D, v: number, late = 0) => { [...pat].forEach((c, i) => { if (c !== '.') s.add('drums', sw(t + i * .25) + late + hum(.012), .2, d, v * (c === 'o' ? .45 : c === 'X' ? 1.15 : 1) * (.93 + .14 * r())); }); };
      if (!drop && !(lastBar && sec.name === 'b')) hit(b % 4 === 3 ? kick2 : kick, D.Kick, .85); hit(drop ? '............x...' : b % 8 === 7 ? '....x.......x..o' : '....x.......x...', b % 2 && drop ? D.Rim : D.Snare, .74, .03); hit(b % 2 ? 'x.x.x.xox.x.x.x.' : 'x.x.x.x.x.xox.x.', D.Hat, .4, .008); if (r.chance(.5)) hit(r.pick(['.......o........', '..........o.....', '.............o.o']), D.Ghost, .6, .02); if (b % 4 === 1) hit('..............x.', D.OpenHat, .24); if (sec.energy > .72) hit('..x...x...x...x.', D.Shaker, .3);
    }
    if (isBed) continue; const opt = { around: 72, lo: 64, hi: 84, vel: .62, colour: pent, hold: .95 };
    if ((sec.name === 'a' && q.nth > 0) || sec.name === 'b') { const notes = sec.bars >= 8 ? period(r, sec.name === 'b' ? vary(r, tune, .3) : tune, h, t0, { ...opt, ending: sec.name === 'b' ? 'open' : 'closed' }, tail) : singMotifs([tune, tail], h, t0, { ...opt, ending: 'open' }); for (const n of notes) s.add(sec.name === 'b' && voiceId !== 'vibes' ? 'vibes' : voiceId, sw(n.t) + .02 + hum(.02), n.d, n.p, n.v * (.9 + .2 * r())); }
    if (sec.name === 'outro' || drop) for (const n of singMotifs([tune], h, t0, { ...opt, ending: 'closed' })) s.add('vibes', sw(n.t), n.d * 1.4, n.p, n.v * .8);
  }
  if (!isBed && prev) { const end = p.bars * 4; s.chord('ep', end, 4, prev, .5, .05); s.add('bass', end, 3.5, place(key, 36, 31, 43), .7); }
  return { ...p, kit: 'dusty', space: SPACE, trim: 0, tracks: s.tracks([
    { id: 'drums', patch: DRUMS, gain: .56, reverb: .05, drive: .15 }, { id: 'bass', patch: PATCH.dustBass, gain: .62, duck: .3, drive: .2 }, { id: 'ep', patch: PATCH.tines, gain: .42, hp: 130, reverb: .16, duck: .25, chorus: .4, trem: [.35, 1.9], lp: 5200 },
    { id: 'vibes', patch: PATCH.vibes, gain: .3, hp: 260, reverb: .3, delay: .25, pan: .2, trem: [.3, 4.6] }, { id: 'flute', patch: PATCH.hushFlute, gain: .3, hp: 300, reverb: .32, delay: .22, pan: -.15 }, { id: 'nylon', patch: PATCH.nylon, gain: .5, hp: 180, reverb: .24, delay: .14, pan: .18 }]) };
}
function bed(seed: number, seconds: number): Song { const base = plan(seed), bpm = 78, bars = barsFor(seconds, bpm), r = rng(seed); return write({ ...base, title: 'The Stacks', artist: '', bpm, sections: [{ name: 'a', bars, energy: .4, prog: r.pick(base.mode === 'major' ? MAJ : MIN) }], bars, tail: 1.4, seconds }, true); }
export const stacks: Composer = { plan, compose: p => write(p, false), bed };
