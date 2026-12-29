/** Instrument definitions. Three synthesis methods plus a drum kit cover every station. */
export type Wave = 'saw' | 'square' | 'tri' | 'sine';
/** Subtractive: up to seven detuned oscillators → resonant 24 dB low-pass → envelope. */
export interface SubPatch { m: 'sub'; wave: Wave; uni?: number; /** cents across the unison stack */ det?: number; /** stereo spread 0..1 */ width?: number; second?: { wave: Wave; semi: number; level: number }; sub?: number; noise?: number; pw?: number; cut: number; res?: number; /** cutoff follows pitch 0..1 */ track?: number; /** filter envelope in octaves and its decay */ env?: number; fa?: number; fd?: number; fs?: number; a: number; d: number; s: number; r: number; vib?: [cents: number, hz: number, delay: number]; /** portamento s, makes the voice monophonic */ glide?: number; /** velocity opens the filter, octaves */ velCut?: number }
/** Two stacked FM pairs: electric pianos, bells, mallets, FM bass. */
export interface FmPatch { m: 'fm'; ops: { c: number; m: number; /** modulation index at full velocity */ i: number; /** index decay s */ id: number; /** index left after decay, 0..1 */ is: number; level: number; /** level decay s */ d: number }[]; a: number; s: number; r: number; /** decay shortens with pitch */ key?: number; det?: number }
/** Plucked string (Karplus-Strong): guitars, harpsichord, clavinet, bass guitar. */
export interface PluckPatch { m: 'pluck'; /** T60 at middle C, s */ decay: number; /** loop brightness 0..1 */ bright: number; /** pick hardness 0..1 */ pick: number; /** pick position along the string 0..0.5 */ pos: number; /** T60 after note-off */ r: number; /** second string: cents or an octave */ twin?: { cents: number; level: number }; vib?: [cents: number, hz: number, delay: number]; /** decay change per octave */ key?: number }
/** Drawbar organ: levels of harmonics 0.5, 1.5, 1, 2, 3, 4, 5, 6, 8. */
export interface OrganPatch { m: 'organ'; bars: number[]; click?: number; perc?: number; a?: number; r?: number }
export interface DrumPatch { m: 'drums' }
export type Patch = SubPatch | FmPatch | PluckPatch | OrganPatch | DrumPatch;
export const DRUMS: DrumPatch = { m: 'drums' };

export const PATCH = {
  // ── synthwave ──
  outrunBass: { m: 'sub', wave: 'saw', uni: 2, det: 9, width: 0, second: { wave: 'square', semi: -12, level: .5 }, cut: 260, res: .28, track: .3, env: 2.6, fd: .16, fs: .12, a: .002, d: .3, s: .7, r: .05, velCut: 1 } as SubPatch,
  junoPad: { m: 'sub', wave: 'saw', uni: 3, det: 16, width: .9, sub: .15, cut: 900, res: .12, track: .25, env: .8, fa: .7, fd: 2, fs: .6, a: .35, d: 1, s: .85, r: .9 } as SubPatch,
  hyperLead: { m: 'sub', wave: 'saw', uni: 3, det: 13, width: .5, second: { wave: 'square', semi: 0, level: .35 }, cut: 1700, res: .16, track: .4, env: 1.1, fd: .5, fs: .5, a: .008, d: .4, s: .8, r: .18, vib: [14, 5.4, .28], glide: .035 } as SubPatch,
  arpSquare: { m: 'sub', wave: 'square', uni: 2, det: 8, width: .6, cut: 900, res: .3, track: .4, env: 1.9, fd: .11, fs: .15, a: .002, d: .16, s: .25, r: .09 } as SubPatch,
  polyBrass: { m: 'sub', wave: 'saw', uni: 3, det: 12, width: .7, cut: 620, res: .1, track: .3, env: 2, fa: .05, fd: .35, fs: .45, a: .02, d: .4, s: .7, r: .16, velCut: .8 } as SubPatch,
  glassBell: { m: 'fm', ops: [{ c: 1, m: 3.5, i: 1.7, id: .5, is: .15, level: .8, d: 2.2 }, { c: 2, m: 7, i: .9, id: .2, is: .05, level: .25, d: .9 }], a: .001, s: 0, r: .7 } as FmPatch,
  // ── lo-fi ──
  tines: { m: 'fm', ops: [{ c: 1, m: 1, i: 1.15, id: .7, is: .3, level: .85, d: 3.4 }, { c: 1, m: 14, i: .42, id: .08, is: 0, level: .28, d: 1.3 }], a: .002, s: 0, r: .22, key: .35, det: 4 } as FmPatch,
  dustBass: { m: 'sub', wave: 'sine', second: { wave: 'tri', semi: 0, level: .35 }, cut: 420, track: .3, env: .8, fd: .12, fs: .4, a: .006, d: .6, s: .65, r: .09, glide: .03 } as SubPatch,
  vibes: { m: 'fm', ops: [{ c: 1, m: 4, i: .55, id: .12, is: .03, level: .9, d: 2.6 }, { c: 4, m: 1, i: .2, id: .2, is: 0, level: .1, d: .5 }], a: .001, s: 0, r: .4, key: .3 } as FmPatch,
  hushFlute: { m: 'sub', wave: 'tri', second: { wave: 'sine', semi: 12, level: .18 }, noise: .05, cut: 1500, track: .5, env: .4, fd: .2, fs: .7, a: .05, d: .2, s: .85, r: .14, vib: [16, 4.8, .25], glide: .03 } as SubPatch,
  nylon: { m: 'pluck', decay: 2.4, bright: .42, pick: .4, pos: .22, r: .18, key: .3 } as PluckPatch,
  // ── disco ──
  slapBass: { m: 'pluck', decay: 2.6, bright: .56, pick: .8, pos: .12, r: .05, key: .2 } as PluckPatch,
  subRound: { m: 'sub', wave: 'sine', second: { wave: 'saw', semi: 0, level: .16 }, cut: 500, track: .2, env: 1, fd: .1, fs: .3, a: .003, d: .25, s: .7, r: .04 } as SubPatch,
  chuck: { m: 'pluck', decay: .9, bright: .74, pick: .95, pos: .1, r: .035, key: .3 } as PluckPatch,
  clav: { m: 'pluck', decay: 1.3, bright: .86, pick: 1, pos: .08, r: .03, key: .3 } as PluckPatch,
  discoStrings: { m: 'sub', wave: 'saw', uni: 5, det: 22, width: 1, cut: 2600, res: .05, track: .3, env: .3, fa: .1, fd: .6, fs: .7, a: .07, d: .4, s: .88, r: .24, vib: [9, 5.6, .15] } as SubPatch,
  hornStab: { m: 'sub', wave: 'saw', uni: 3, det: 10, width: .5, cut: 900, res: .12, track: .4, env: 1.9, fa: .03, fd: .16, fs: .4, a: .012, d: .2, s: .7, r: .07, velCut: .8 } as SubPatch,
  funkLead: { m: 'sub', wave: 'square', uni: 2, det: 6, width: .2, second: { wave: 'saw', semi: 0, level: .5 }, cut: 1100, res: .35, track: .5, env: 1.5, fd: .25, fs: .4, a: .004, d: .3, s: .75, r: .1, vib: [18, 5.8, .2], glide: .05 } as SubPatch,
  // ── drum and bass ──
  reese: { m: 'sub', wave: 'saw', uni: 3, det: 34, width: 0, sub: .55, cut: 330, res: .1, track: .2, env: .5, fd: .5, fs: .6, a: .008, d: .4, s: .9, r: .09, glide: .06 } as SubPatch,
  deepSub: { m: 'sub', wave: 'sine', second: { wave: 'tri', semi: 0, level: .2 }, cut: 300, a: .006, d: .3, s: .95, r: .07, glide: .05 } as SubPatch,
  nebula: { m: 'sub', wave: 'saw', uni: 5, det: 26, width: 1, noise: .02, cut: 700, res: .14, track: .3, env: 1, fa: 1.6, fd: 3, fs: .6, a: .9, d: 2, s: .85, r: 1.6 } as SubPatch,
  starPluck: { m: 'fm', ops: [{ c: 1, m: 2, i: 1.3, id: .12, is: .1, level: .8, d: .8 }, { c: 3, m: 5, i: .6, id: .06, is: 0, level: .16, d: .3 }], a: .001, s: 0, r: .3, det: 5 } as FmPatch,
  // ── baroque ──
  harpsichord: { m: 'pluck', decay: 2.6, bright: .93, pick: 1, pos: .13, r: .09, twin: { cents: 1201, level: .32 }, key: .5 } as PluckPatch,
  violins: { m: 'sub', wave: 'saw', uni: 4, det: 13, width: .8, cut: 2300, res: .05, track: .45, env: .25, fa: .08, fd: .4, fs: .8, a: .055, d: .3, s: .85, r: .16, vib: [11, 5.5, .22] } as SubPatch,
  cello: { m: 'sub', wave: 'saw', uni: 2, det: 8, width: .3, cut: 1000, res: .08, track: .5, env: .4, fa: .05, fd: .3, fs: .7, a: .035, d: .3, s: .82, r: .13, vib: [9, 5.1, .25] } as SubPatch,
  recorder: { m: 'sub', wave: 'tri', second: { wave: 'square', semi: 0, level: .12 }, noise: .03, cut: 2600, track: .5, a: .03, d: .1, s: .92, r: .09, vib: [10, 5.2, .3] } as SubPatch,
  chamberOrgan: { m: 'organ', bars: [0, 0, 1, .55, .12, .3, 0, 0, .1], a: .02, r: .1 } as OrganPatch,
  // ── surf ──
  twang: { m: 'pluck', decay: 3.4, bright: .8, pick: .95, pos: .09, r: .09, key: .35, vib: [7, 5.5, .2] } as PluckPatch,
  strum: { m: 'pluck', decay: 2.2, bright: .7, pick: .8, pos: .16, r: .06, twin: { cents: 6, level: .5 }, key: .3 } as PluckPatch,
  pickBass: { m: 'pluck', decay: 2.4, bright: .5, pick: .75, pos: .15, r: .06, key: .2 } as PluckPatch,
  combo: { m: 'organ', bars: [0, 0, 1, .8, 0, .7, 0, .25, .4], click: .25, a: .003, r: .03 } as OrganPatch,
} satisfies Record<string, Patch>;
