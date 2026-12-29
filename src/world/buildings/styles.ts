/** Architectural grammars: turns use, size, age and a per-building random stream into the numbers the generators work from. */
import { rng, hash2, type Rng } from '../../core/rng';
import { rgb, type RGB } from './mesh';
import { S, Win } from './types';
import type { Site } from './site';
import { PLAIN, rhythmOf, type Rhythm } from './rhythm';

export interface WindowStyle { kind: Win; w: number; h: number; sill: number; arch: boolean; reveal: number; /** Frame width. */ frame: number; /** Vertical / horizontal glazing bars. */ mx: number; my: number; sillBox: boolean; lintel: boolean; shutters: boolean; /** Two lights with a post between them. */ pair?: boolean; /** Several single windows per bay. */ split?: number; /** A door onto a balcony with this rail. */ balcony?: 'iron' | 'glass' | 'solid' }
export interface RoofStyle { kind: 'hip' | 'gable' | 'flat' | 'skillion'; slope: number; eave: number; slot: number; tint: RGB; /** Parapet height on flat roofs, 0 = plain edge with a small overhang. */ parapet: number; /** Exposed rafter tails under the eaves. */ rafters: boolean }
export type Form = 'block' | 'house' | 'shed' | 'canopy' | 'deck' | 'stand';
export interface Style {
  id: string; form: Form; wall: number; wallTint: RGB; /** Rough or darker bottom of the wall. */ plinth: { h: number; slot: number; tint: RGB } | null; trimTint: RGB; doorTint: RGB; metalTint: RGB; fabricTint: RGB;
  /** Floor height, bay width, blank wall at corners. */ fh: number; bay: number; margin: number; win: WindowStyle;
  /** Ground floor where it differs. */ ground: { h: number; bay: number; win: WindowStyle; /** Walk-in arcade behind the arches. */ loggia: boolean; /** Only on street sides; the rest uses `win`. */ streetOnly: boolean } | null;
  roof: RoofStyle; course: boolean; /** Cornice height under a parapet or eave. */ cornice: number; corner: 'none' | 'quoin' | 'board'; gutters: boolean;
  porch: 'none' | 'gable' | 'shed' | 'slab'; garage: boolean; chimney: boolean; /** Share of bays with balconies. */ balcony: number; awning: number; /** Roof machines per 100 m². */ equipment: number; canopy: boolean;
  rhythm: Rhythm; /** Material of large mouldings, arch rings and columns. */ cut: number; /** Piers between the bays: width and depth. */ piers: { w: number; d: number } | null; /** Depth of the sun shelves over the windows. */ shelf: number; /** Upright fins beside the windows. */ blades: boolean; /** Carved brackets under the eaves. */ brackets: boolean; rail: 'iron' | 'glass' | 'solid';
}
const W = (o: Partial<WindowStyle>): WindowStyle => ({ kind: Win.Punched, w: 1.2, h: 1.5, sill: .9, arch: false, reveal: .12, frame: .06, mx: 1, my: 0, sillBox: true, lintel: false, shutters: false, ...o });
const tone = (r: Rng, hexes: number[], jitter = .05): RGB => { const c = rgb(r.pick(hexes)), f = 1 + (r() - .5) * 2 * jitter; return [Math.min(255, c[0] * f), Math.min(255, c[1] * f), Math.min(255, c[2] * f)]; };
const SAND = [0xd9c39a, 0xd3bb90, 0xdcc8a4, 0xcfb588], CREAM = [0xe6d9bd, 0xe9dfc8, 0xdfcfae, 0xeadcc0], HOUSE = [0xece5d8, 0xd9d2c3, 0xc9c5b8, 0xb9c0b8, 0xaeb9c2, 0xd8c7a8, 0xe5dcc6, 0xa8a190, 0xf0ece2, 0xc2b49a, 0x8f9a8c, 0x7d8a96], WOOD = [0x8a6a4a, 0x7a5b40, 0x9b7b58, 0x6f665a, 0x86796a];
const TILE = [0xa66a52, 0x99604a, 0xad785c, 0x8e5b48], SHINGLE = [0x5b5751, 0x6b6257, 0x4e4d4c, 0x77695a, 0x66605c], FLAT = [0xb9b5ab, 0xa8a49b, 0xcac7bf, 0x9a968e], BRICK = [0x8d6657, 0x815a4d, 0x997462, 0x745246];
const DOORS = [0x6b3f2a, 0x2f3b45, 0x7a2f2a, 0x3d4a38, 0x5a4632, 0x2a2a2c, 0x8a6a3c], CLOTH = [0x7a2a2a, 0x2f4a3a, 0x27384f, 0xb08a3e, 0x8a8478, 0x5a2f44];
const cssColor = (c?: string): RGB | null => { if (!c) return null; const named: Record<string, number> = { maroon: 0x85564a, black: 0x2c2c2e, darkgrey: 0x5a5a5a, red: 0x935f51, white: 0xf0eee8, brown: 0x6b4a35, grey: 0x8a8a8a, beige: 0xe0d3b5 }; if (c[0] === '#' && c.length === 7) return rgb(parseInt(c.slice(1), 16)); return c in named ? rgb(named[c]) : null; };

/** Sandstone and tile whatever OSM calls their use. */
const HISTORIC = /^(Main Quad|Old Union|Encina (Hall|Commons|Gym)|Memorial (Church|Hall|Auditorium)|Green Library)/;
/** Halls of residence that the map files under other uses. Cream stucco under tiles, the two oldest with arched windows. */
const RESIDENCE = /^(Toyon Hall|Branner Hall|Roble Hall|Florence Moore Hall|Wilbur Dining Hall|Ricker Dining Hall|Kappa Sigma|Sigma Chi|Sigma Nu|Xanadu)$/, ARCHED = /^(Toyon|Branner) Hall$/;

export function pickStyle(site: Site): Style {
  const { b } = site, r = rng(site.hash ^ 0x51ed), H = site.top - site.floor, A = site.area;
  // streets of similar houses: blend a neighbourhood stream with the building's own
  const hood = rng(hash2(Math.floor(b.cx / 170), Math.floor(b.cz / 170))), local = r.chance(.45) ? hood : r;
  const flat = (parapet = .9, tint = tone(r, FLAT)): RoofStyle => ({ kind: 'flat', slope: 0, eave: 0, slot: S.roofing, tint, parapet, rafters: false });
  const tiled = (slope: number, eave: number, kind: 'hip' | 'gable' = 'hip'): RoofStyle => ({ kind, slope, eave, slot: S.tile, tint: tone(r, TILE, .08), parapet: 0, rafters: true });
  const shingled = (slope: number, eave: number, kind: 'hip' | 'gable'): RoofStyle => ({ kind, slope, eave, slot: S.shingle, tint: tone(local, SHINGLE, .1), parapet: 0, rafters: false });
  let s: Style = { id: 'plain', form: 'block', wall: S.stucco, wallTint: tone(r, CREAM), plinth: null, trimTint: rgb(0xf1ebdc), doorTint: tone(r, DOORS), metalTint: rgb(0x55585a), fabricTint: tone(r, CLOTH), fh: 3.6, bay: 3.2, margin: .9, win: W({}), ground: null, roof: flat(), course: false, cornice: 0, corner: 'none', gutters: false, porch: 'none', garage: false, chimney: false, balcony: 0, awning: 0, equipment: 0, canopy: false, rhythm: PLAIN, cut: S.trim, piers: null, shelf: 0, blades: false, brackets: false, rail: 'iron' };

  if (HISTORIC.test(b.name ?? '') || RESIDENCE.test(b.name ?? '')) campus(); else switch (b.use) {
    case 'campus': case 'dorm': case 'stadium': case 'church': campus(); break;
    case 'house': b.campus && (A > 260 || b.name || b.part) ? campus() : house(); break;
    case 'apartments': apartments(); break;
    case 'office': office(); break;
    case 'retail': retail(); break;
    case 'medical': medical(); break;
    case 'school': school(); break;
    case 'garage': s = { ...s, id: 'parking', form: 'deck', wall: S.concrete, wallTint: tone(r, [0xc9c3b6, 0xbdb8ae, 0xd3ccbc]), fh: 3.1, bay: 8.4, margin: 1.2, win: W({ kind: Win.Deck, w: 7.6, h: 1.65, sill: 1.05, reveal: .35, frame: 0, mx: 0, sillBox: false }), roof: flat(1.05, rgb(0xaaa79f)) }; break;
    case 'shed': b.campus && H > 6 ? campus() : shed(); break;
    case 'canopy': s = { ...s, id: 'canopy', form: 'canopy', roof: { ...flat(0), slot: S.metal, tint: tone(r, [0xc9ccd0, 0xb5babd, 0xd8d6cf]) } }; break;
  }

  function campus() {
    const n = b.name ?? '', modern = /Engineering|Science|Clark|Packard|Gates|Lab|Bio|Chem|Medic|Cancer|Imaging|Research|Computing|Nano|Beckman|Lokey|Clinic|Pool|Sports|Athletic|Pavilion|Gym/i.test(n), big = A > 3600 || H > 18, y = parseInt(b.year ?? '') || 0;
    const old = HISTORIC.test(n), home = b.use === 'dorm' || RESIDENCE.test(n), mission = old || RESIDENCE.test(n) || (b.use === 'dorm' ? !big || r.chance(.6) : b.use === 'church' || (y ? y < 1945 : modern || big ? r.chance(.35) : r.chance(.72)));
    if (mission) {
      const stone = !home && (r.chance(.6) || old), arch = r.chance(home ? .15 : .4) || ARCHED.test(n);
      s = { ...s, id: stone ? 'quad' : 'mission', wall: stone ? S.stone : S.stucco, wallTint: stone ? tone(r, SAND, .04) : tone(r, CREAM, .04), plinth: { h: H < 4.6 ? .4 : .75, slot: S.stone, tint: tone(r, [0xb9a27c, 0xc2ad88]) }, trimTint: stone ? rgb(0xe0cfaa) : rgb(0xd9c8a5), fh: home ? 3.3 : 3.9, bay: home ? 2.9 : 3.5, margin: 1.1,
        win: W({ w: home ? 1.25 : 1.45, h: arch ? 2.3 : 1.9, sill: .85, arch, reveal: stone ? .28 : .2, mx: 1, my: 1, lintel: !arch && stone }), ground: A > 420 && H > 5.5 && !home ? { h: 4.3, bay: 3.8, loggia: true, streetOnly: false, win: W({ kind: Win.Arcade, w: 2.75, h: 3.45, sill: 0, arch: true, reveal: .5, frame: 0, mx: 0, sillBox: false }) } : null,
        roof: tiled(r.range(.42, .55), r.range(.8, 1.15)), course: H > 6.5, cornice: .3, corner: stone && r.chance(.5) ? 'quoin' : 'none', gutters: true, chimney: r.chance(.12), porch: 'slab' };
      if (b.use === 'church') { s = { ...s, id: 'church', win: W({ w: 1.3, h: 3.4, sill: 1.3, arch: true, reveal: .3, mx: 1, my: 2 }), fh: Math.max(4.5, Math.min(7, H * .8)), bay: 4.2, ground: null, roof: { ...tiled(.7, .5, 'gable'), slot: r.chance(.5) ? S.tile : S.shingle, rafters: false } }; if (s.roof.slot === S.shingle) s.roof.tint = tone(r, SHINGLE); }
    } else {
      const glassy = r.chance(.5), tile = r.chance(big ? .45 : .6);
      s = { ...s, id: 'academic', wall: r.chance(.55) ? S.stone : r.chance(.5) ? S.stucco : S.concrete, wallTint: tone(r, [...SAND, ...CREAM, 0xe3dccb], .04), plinth: { h: .5, slot: S.concrete, tint: rgb(0xb8b0a0) }, trimTint: rgb(0x8d8a80), metalTint: rgb(0x4a4f52), fh: 4.1, bay: glassy ? 3.4 : 4.4, margin: 1.4,
        win: glassy ? W({ kind: Win.Curtain, w: 2.75, h: 3, sill: .45, reveal: .38, mx: 1, my: 2, sillBox: false }) : W({ w: 2.2, h: 2.1, sill: .9, reveal: .3, mx: 2, my: 0, sillBox: true }), ground: H > 7 && A > 700 ? { h: 4.7, bay: glassy ? 3.4 : 4.4, loggia: false, streetOnly: false, win: W({ kind: Win.Curtain, w: 3, h: 3.6, sill: .2, reveal: .4, mx: 1, my: 1, sillBox: false }) } : null,
        roof: tile ? tiled(.36, 1.25) : flat(1.0), course: true, cornice: tile ? .25 : .45, equipment: .55, canopy: true };
    }
    if (b.use === 'stadium' && (b.part ? H < 13 || b.roofShape === 'skillion' : A < 1200 || H < 3)) s = { ...s, id: 'stand', form: 'stand', wall: S.concrete, wallTint: rgb(0xc4bcab) };
  }
  function house() {
    const two = H > 6.1, t = local(), style = !two && H < 4.3 && t < .5 ? 'eichler' : t < .24 ? 'spanish' : t < .52 ? 'craftsman' : t < .85 ? 'ranch' : 'modern', kind = r.chance(.55) ? 'gable' : 'hip';
    s = { ...s, id: style, form: 'house', wall: S.siding, wallTint: tone(r, HOUSE, .06), trimTint: rgb(0xf4f1ea), fh: 2.85, bay: 3.3, margin: .7, win: W({ w: 1.35, h: 1.3, sill: .9, reveal: .09, frame: .09, mx: 1, my: r.chance(.4) ? 1 : 0, shutters: r.chance(.12) }), roof: shingled(r.range(.33, .5), r.range(.4, .65), kind), corner: 'board', gutters: true, porch: r.chance(.55) ? 'gable' : 'shed', garage: A > 95, chimney: r.chance(.5) };
    if (style === 'spanish') Object.assign(s, { wall: S.stucco, wallTint: tone(r, [0xf0e7d6, 0xeadcc4, 0xe6d3b4, 0xf3eee4], .03), trimTint: rgb(0x6d4a32), corner: 'none', roof: { ...tiled(r.range(.28, .38), .45, kind), rafters: true }, win: W({ w: 1.15, h: 1.45, sill: .8, arch: r.chance(.35), reveal: .2, mx: 1, my: 1 }), porch: r.chance(.5) ? 'shed' : 'slab' });
    if (style === 'craftsman') Object.assign(s, { win: W({ w: 1.15, h: 1.45, sill: .8, reveal: .09, frame: .12, mx: 1, my: 1, lintel: true }), roof: { ...shingled(r.range(.42, .58), .75, 'gable'), rafters: true }, porch: 'gable', plinth: { h: .5, slot: S.brick, tint: tone(r, BRICK) } });
    if (style === 'eichler') Object.assign(s, { wallTint: tone(r, WOOD, .08), trimTint: rgb(0x3b332b), corner: 'none', win: W({ kind: Win.Curtain, w: 2.2, h: 2.0, sill: .25, reveal: .08, frame: .07, mx: 1, my: 0, sillBox: false }), roof: r.chance(.6) ? { ...flat(0), eave: .7 } as RoofStyle : { ...shingled(.16, .8, 'gable') }, porch: 'slab', chimney: r.chance(.25), gutters: false });
    if (style === 'modern') Object.assign(s, { wall: S.stucco, wallTint: tone(r, [0xe8e5de, 0xcfcac0, 0x9a968e, 0xf2f0eb]), trimTint: rgb(0x3d3f41), corner: 'none', win: W({ w: 1.9, h: 1.7, sill: .6, reveal: .14, mx: 1, sillBox: false }), roof: r.chance(.45) ? flat(.45) : shingled(.3, .5, 'hip'), porch: 'slab' });
    if (style === 'ranch' && r.chance(.35)) Object.assign(s, { wall: S.stucco, corner: 'none' });
  }
  function shed() { const g = A > 16 && r.chance(.7); s = { ...s, id: 'shed', form: 'shed', wall: r.chance(.7) ? S.siding : S.stucco, wallTint: tone(r, HOUSE, .08), trimTint: rgb(0xeeeae0), fh: 3, bay: 3.4, margin: .8, win: W({ w: .8, h: .7, sill: 1.15, reveal: .06, mx: 1 }), roof: g ? shingled(.35, .25, 'gable') : r.chance(.5) ? { kind: 'skillion', slope: .15, eave: 0, slot: S.shingle, tint: tone(r, SHINGLE), parapet: 0, rafters: false } : flat(0), corner: 'none', garage: A > 28 }; }
  function apartments() {
    const tower = H > 19, hip = !tower && r.chance(.45); s = { ...s, id: tower ? 'tower' : 'apartments', wall: tower ? S.concrete : r.chance(.75) ? S.stucco : S.siding, wallTint: tone(r, [...CREAM, 0xd6c9b0, 0xc7bfae, 0xd9cfc4], .06), trimTint: rgb(0xe9e4d8), fh: 2.95, bay: 3.6, margin: .9, win: W({ w: 1.7, h: 1.4, sill: .85, reveal: .12, mx: 1, my: 0 }), roof: hip ? r.chance(.5) ? tiled(.36, .7) : shingled(.36, .6, r.chance(.5) ? 'gable' : 'hip') : flat(.7), balcony: tower ? .6 : H > 5.5 ? .35 : 0, equipment: tower ? .7 : .2, course: H > 8 && r.chance(.4), cornice: hip ? 0 : .25, gutters: hip, canopy: H > 8, porch: 'slab' };
  }
  function office() {
    const k = r(); s = { ...s, id: 'office', wall: k < .35 ? S.concrete : k < .6 ? S.stucco : k < .8 ? S.brick : S.panel, wallTint: k < .6 ? tone(r, [0xd8d1c2, 0xc9c2b4, 0xe2dccf]) : k < .8 ? tone(r, BRICK) : tone(r, [0xb7bcc0, 0x9ea5aa, 0xd4d6d5]), trimTint: rgb(0x8b8c8a), metalTint: rgb(0x3d4246), fh: 3.9, bay: k < .5 ? 4.6 : 3.3, margin: 1,
      win: k < .5 ? W({ kind: Win.Ribbon, w: 4.35, h: 1.75, sill: .95, reveal: .36, frame: .05, mx: 2, sillBox: false }) : k < .8 ? W({ w: 1.9, h: 1.95, sill: .85, reveal: .22, mx: 1, my: 1, lintel: k > .6 }) : W({ kind: Win.Curtain, w: 3.1, h: 3.3, sill: .3, reveal: .1, mx: 1, my: 2, sillBox: false }), roof: flat(1.0), course: r.chance(.4), cornice: .3, equipment: .8, canopy: true };
    if (H < 6.5 && A < 900 && r.chance(.4)) s = { ...s, roof: shingled(.33, .8, 'hip'), cornice: 0, equipment: 0, gutters: true };
  }
  function retail() {
    const k = r(), old = A < 900; s = { ...s, id: 'shopfront', wall: k < .4 ? S.stucco : k < .75 ? S.brick : S.stone, wallTint: k < .4 ? tone(r, [...CREAM, 0xc9b79a, 0xd6d2c8, 0xb7c0b4]) : k < .75 ? tone(r, BRICK) : tone(r, SAND), trimTint: tone(r, [0xe9e2d2, 0xdcd3bd, 0x4a4a48, 0x35424a]), metalTint: rgb(0x34383b), fh: 3.6, bay: 3, margin: .8, win: W({ w: 1.25, h: 1.8, sill: .75, arch: old && r.chance(.2), reveal: .2, mx: 1, my: 1, lintel: true }),
      ground: { h: 4.2, bay: 4, loggia: false, streetOnly: true, win: W({ kind: Win.Shop, w: 3.4, h: 2.9, sill: .45, reveal: .3, frame: .08, mx: 1, my: 1, sillBox: false }) }, roof: old && k < .25 ? { ...flat(1.1) } : flat(.95), course: true, cornice: .45, equipment: .7, awning: r.chance(.6) ? 1 : 0 };
    if (k < .12 && H < 9) s = { ...s, id: 'mission-shop', wall: S.stucco, roof: tiled(.36, .7), cornice: .2, equipment: 0 };
  }
  function medical() { s = { ...s, id: 'medical', wall: r.chance(.5) ? S.concrete : S.panel, wallTint: tone(r, [0xe2dac8, 0xd5cfc3, 0xe9e5db]), trimTint: rgb(0x9a9c9b), metalTint: rgb(0x4d565c), fh: 4.2, bay: 4.4, margin: 1, win: W({ kind: Win.Ribbon, w: 4.1, h: 1.95, sill: .9, reveal: .34, mx: 2, sillBox: false }), ground: H > 8 ? { h: 4.8, bay: 4.4, loggia: false, streetOnly: false, win: W({ kind: Win.Curtain, w: 4, h: 3.7, sill: .2, reveal: .35, mx: 2, my: 1, sillBox: false }) } : null, roof: flat(1.1), course: true, cornice: .35, equipment: 1.1, canopy: true }; }
  function school() { const low = H < 6; s = { ...s, id: 'school', wall: r.chance(.6) ? S.stucco : S.brick, wallTint: r.chance(.7) ? tone(r, [...CREAM, 0xc9d0cc]) : tone(r, BRICK), trimTint: tone(r, [0x3f6a7a, 0x8a3b32, 0xe9e4d8, 0x3f5a45]), fh: 3.5, bay: 3, margin: .8, win: W({ kind: Win.Clerestory, w: 2.6, h: 1.7, sill: 1, reveal: .14, mx: 2, my: 1, sillBox: true }), roof: low && r.chance(.5) ? shingled(.25, 1, r.chance(.5) ? 'gable' : 'hip') : flat(.5), cornice: .2, equipment: .4, canopy: true, gutters: low }; if (s.wall === S.brick) s.wallTint = tone(r, BRICK); }

  // mapped facts win over guesses
  const rc = cssColor(b.roofCol), bc = cssColor(b.col); if (rc) s.roof.tint = rc; if (bc && s.form !== 'canopy') { s.wallTint = bc; }
  if (b.mat === 'brick') { s.wall = S.brick; if (!bc) s.wallTint = tone(r, BRICK); } if (b.mat === 'metal' || b.mat === 'glass') { s.wall = S.panel; if (!bc) s.wallTint = rgb(0xaab0b4); } if (b.mat === 'concrete') s.wall = S.concrete;
  if (b.roofShape && s.form !== 'canopy' && s.form !== 'stand' && s.form !== 'deck') { const k = b.roofShape, to = /gabled/.test(k) ? 'gable' : /hipped|pyramid|dome/.test(k) ? 'hip' : /skillion/.test(k) ? 'skillion' : /flat/.test(k) ? 'flat' : null; if (to && to !== s.roof.kind) { const pitched = to === 'hip' || to === 'gable'; s.roof = { ...s.roof, kind: to, slope: pitched ? k === 'dome' ? .9 : .42 : to === 'skillion' ? .2 : 0, eave: pitched ? .7 : 0, slot: pitched && s.roof.slot === S.roofing ? S.tile : s.roof.slot, tint: pitched && s.roof.slot === S.roofing ? rc ?? tone(r, TILE) : s.roof.tint, parapet: to === 'flat' ? .8 : 0 }; } }
  ornament(s, site); s.rhythm = s.form === 'block' || s.form === 'house' ? rhythmOf(s, site) : PLAIN; return s;
}
/** Ornament has its own random stream, so colours and windows do not depend on it. */
function ornament(s: Style, site: Site) {
  const r = rng(site.hash ^ 0x2b71), masonry = s.form === 'block' && s.wall !== S.siding && s.wall !== S.concrete; if (masonry) s.cut = S.concrete; if (s.form !== 'block') return; const pick = r();
  switch (s.id) {
    case 'quad': case 'mission': s.brackets = pick < .55; break;
    case 'academic': if (pick < .45) s.piers = { w: r.range(.4, .75), d: r.range(.22, .42) }; else if (pick < .8) s.shelf = r.range(.55, .95); s.blades = !s.piers && r.chance(.3); break;
    case 'medical': case 'office': if (pick < .34) s.piers = { w: r.range(.3, .6), d: r.range(.2, .45) }; else if (pick < .7) s.shelf = r.range(.45, .9); s.blades = !s.piers && r.chance(.35); break;
    case 'school': if (pick < .5) s.shelf = r.range(.5, .8); break;
    case 'tower': s.piers = pick < .7 ? { w: r.range(.35, .6), d: r.range(.25, .5) } : null; break;
    case 'shopfront': s.piers = pick < .3 ? { w: .5, d: .14 } : null; break;
  }
  s.rail = s.id === 'tower' ? (r.chance(.6) ? 'glass' : 'solid') : s.id === 'apartments' ? r.pick(['iron', 'iron', 'solid', 'glass'] as const) : 'iron';
}
