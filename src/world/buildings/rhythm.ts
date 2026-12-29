/** How the windows of one building change across a facade: other windows at the ends, over the entrance, on the ground floor and under the eaves. */
import { rng, type Rng } from '../../core/rng';
import type { Site } from './site';
import type { Style, WindowStyle } from './styles';
import { S, Win } from './types';

export interface Rhythm {
  /** Upper storeys, top storey and ground storey where they differ from `Style.win`. */ upper: WindowStyle | null; top: WindowStyle | null; ground: WindowStyle | null;
  /** Special bays: accent window, a stair window over several storeys, bays without any. */ accent: WindowStyle | null; stair: WindowStyle | null; blank: number; /** Doors onto balconies: in stacks, and single ones over the ground floor. */ deck: WindowStyle | null; juliet: WindowStyle | null;
  /** Where the accents go. `every`: one in `module` bays. */ plan: 'even' | 'ends' | 'centre' | 'both' | 'every'; module: number;
}
export const PLAIN: Rhythm = { upper: null, top: null, ground: null, accent: null, stair: null, blank: 0, deck: null, juliet: null, plan: 'even', module: 6 };

export function rhythmOf(st: Style, site: Site): Rhythm {
  const r = rng(site.hash ^ 0x3c1f), w = st.win, v = (o: Partial<WindowStyle>): WindowStyle => ({ ...w, ...o }), one = (...a: (WindowStyle | null)[]) => a[r.int(a.length)], R: Rhythm = { ...PLAIN, module: 5 + r.int(3) };
  switch (st.id) {
    case 'quad': case 'mission': case 'mission-shop': { // sandstone and stucco: singles, pairs with a colonnette, triples; arcaded top storeys
      const dorm = st.fh < 3.5, big = v({ w: 2.2, h: 2.6, sill: .5, arch: true, mx: 1, my: 1, lintel: false }), triple = v({ w: dorm ? 2.1 : 2.75, h: dorm ? 1.5 : 1.95, arch: false, mx: 2, my: 1 }), pair = v({ w: dorm ? .92 : 1.02, pair: true, mx: 0, my: 1 }), attic = v({ w: .85, h: 1.35, sill: 1, arch: true, lintel: false, mx: 1, my: 0, split: dorm ? 1 : 2 });
      R.upper = one(null, pair, pair, triple, dorm ? pair : null); R.top = r.chance(.4) ? attic : r.chance(.3) ? pair : null; R.accent = one(big, big, R.upper === triple ? pair : triple); R.stair = r.chance(.55) ? v({ w: 1.35, h: 9, sill: .9, arch: true, mx: 1, my: 3, lintel: false }) : null; R.blank = .14; R.plan = one2(r, ['ends', 'centre', 'both', 'every', 'every']); break; }
    case 'church': R.plan = 'even'; R.accent = v({ w: 2.1, h: 4, sill: 1.2 }); break;
    case 'academic': {
      const glass = w.kind === Win.Curtain, slot = v({ kind: Win.Punched, w: .8, h: 2.7, sill: .55, mx: 0, my: 2, split: 2, sillBox: false }), wide = v({ kind: Win.Curtain, w: 3.9, h: 3.1, sill: .35, mx: 3, my: 2, sillBox: false });
      R.upper = glass ? one(null, slot, v({ pair: true, kind: Win.Punched, w: 1.2, h: 2.4, sill: .7, mx: 0, my: 1 })) : one(null, v({ w: 1.15, h: 2.3, pair: true, mx: 0, my: 1 }), slot); R.accent = one(wide, slot === R.upper ? wide : slot); R.top = r.chance(.45) ? v({ kind: Win.Ribbon, w: 4, h: 1.5, sill: 1.3, mx: 3, my: 0, sillBox: false }) : null;
      R.stair = r.chance(.6) ? v({ kind: Win.Curtain, w: 2.9, h: 9, sill: .6, mx: 2, my: 3, sillBox: false }) : null; R.blank = .5; R.plan = one2(r, ['ends', 'both', 'every', 'every', 'even']); break; }
    case 'medical': case 'office': {
      const ribbon = w.kind === Win.Ribbon, k = r.int(3); R.accent = ribbon ? v({ kind: Win.Curtain, w: 3.6, h: 2.9, sill: .4, mx: 2, my: 1 }) : v({ kind: Win.Curtain, w: 2.7, h: 2.9, sill: .4, mx: 1, my: 1, sillBox: false, lintel: false }); if (!ribbon && k === 0) R.upper = v({ w: 1.05, pair: true, mx: 0 }); if (ribbon && k === 1) R.top = v({ h: 2.5, sill: .5, my: 1 });
      R.stair = r.chance(.6) ? v({ kind: Win.Curtain, w: 2.2, h: 9, sill: .6, mx: 1, my: 3, sillBox: false, lintel: false }) : null; R.blank = .6; R.plan = one2(r, ['ends', 'both', 'every', 'centre', 'even']); if (st.id === 'office') R.ground = v({ kind: Win.Curtain, w: ribbon ? 3.6 : 2.6, h: 2.9, sill: .3, mx: 2, my: 1, sillBox: false, lintel: false }); break; }
    case 'school': R.accent = v({ kind: Win.Curtain, w: 2.6, h: 2.5, sill: .3, mx: 2, my: 2 }); R.blank = .5; R.plan = one2(r, ['every', 'ends', 'every']); break;
    case 'apartments': case 'tower': {
      const wide = v({ w: 2.3, h: 1.5, mx: 2 }), small = v({ w: .8, h: 1.1, sill: 1.15, mx: 0, my: 1 }); R.accent = one(small, wide, small); R.upper = r.chance(.25) ? v({ w: .95, pair: true, mx: 0 }) : null; R.top = r.chance(.2) ? wide : null; R.stair = r.chance(.4) ? v({ kind: Win.Curtain, w: 1.5, h: 9, sill: 1, mx: 1, my: 3, sillBox: false }) : null; R.blank = .35; R.plan = one2(r, ['every', 'both', 'ends', 'every']); R.module = 3 + r.int(3); break; }
    case 'shopfront': { // one shop bay carries two or three windows above
      const k = r.int(5), sash = v({ w: 1.05, h: 1.9, sill: .7, split: 2 }), three = v({ w: .85, h: 1.8, sill: .75, split: 3 }), chicago = v({ w: 2.9, h: 1.9, sill: .7, arch: false, mx: 2, my: 1 }), pair = v({ w: 1.05, h: 1.9, sill: .7, pair: true, mx: 0, my: 1 });
      R.upper = [sash, three, chicago, pair, sash][k]; R.accent = [chicago, pair, sash, v({ w: 2.2, h: 2.2, sill: .5, arch: true, mx: 1, my: 1, lintel: false }), pair][k]; R.top = r.chance(.35) ? v({ w: .95, h: 1.7, sill: .75, arch: true, lintel: false, split: 2 }) : null; R.plan = one2(r, ['ends', 'centre', 'both', 'even']); break; }
    default: if (st.form === 'house') { // living room, bedrooms, bath
      const wide = v({ w: w.kind === Win.Curtain ? 2.9 : 2.3, h: Math.min(1.75, w.h + .25), sill: Math.max(.25, w.sill - .25), mx: 2, arch: false }), bath = v({ w: .7, h: .75, sill: 1.4, mx: 0, my: 0, shutters: false, arch: false }), pair = v({ w: Math.min(.95, w.w), pair: true, mx: 0, my: 1, shutters: false, arch: false });
      R.accent = one(wide, wide, pair, bath); R.upper = r.chance(.3) ? pair : null; R.blank = .25; R.plan = one2(r, ['ends', 'every', 'every', 'centre']); R.module = 2 + r.int(2); }
  }
  if (st.balcony) R.deck = v({ kind: Win.Curtain, w: 2, h: 2.1, sill: .06, arch: false, reveal: .12, mx: 1, my: 0, sillBox: false, lintel: false, pair: false, split: 1, balcony: st.rail });
  if ((st.id === 'quad' || st.id === 'mission' || st.id === 'mission-shop') && r.chance(.34)) R.juliet = v({ w: 1.5, h: 2.75, sill: .06, arch: true, mx: 1, my: 2, sillBox: false, lintel: false, pair: false, split: 1, balcony: 'iron' });
  if (st.wall === S.brick && R.accent?.arch === false && r.chance(.3)) R.accent = { ...R.accent, lintel: true };
  return R;
}
const one2 = <T>(r: Rng, a: T[]): T => a[r.int(a.length)];

/** Role of every bay of a stretch of wall: 0 field, 1 accent, 2 stair window, 3 blank. */
export function bayRoles(n: number, R: Rhythm, r: Rng, wing: boolean): Uint8Array {
  const k = new Uint8Array(n); if (n < 3 || !R.accent) { if (n === 2 && R.accent && wing && r.chance(.4)) k[r.int(2)] = 1; return k; }
  if (R.plan === 'ends' || R.plan === 'both') k[0] = k[n - 1] = 1; if (R.plan === 'centre' || R.plan === 'both') { const c = (n - 1) >> 1; k[c] = 1; if (!(n & 1)) k[c + 1] = 1; if (n > 10) { k[c - 1] = 1; if (n & 1) k[c + 1] = 1; } }
  if (R.plan === 'every' || (n > 14 && R.plan !== 'even')) { const off = (n >> 1) % R.module; for (let i = off; i < n; i += R.module) k[i] = 1; }
  if (n >= 5) { const a = 1 + r.int(n - 2); if (R.stair && r.chance(.6)) k[a] = 2; const b = 1 + r.int(n - 2); if (b !== a && k[b] === 0 && r.chance(R.blank)) k[b] = 3; if (n > 16 && r.chance(R.blank)) { const c = 1 + r.int(n - 2); if (k[c] !== 2) k[c] = 3; } }
  return k;
}
