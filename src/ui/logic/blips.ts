import type { Blip } from '../../core/types';
import { mapIcon } from '../icons';
/** Blip registry, legend categories and palettes. No DOM. */
export type Category = 'target' | 'job' | 'race' | 'delivery' | 'activity' | 'shop' | 'home' | 'vehicle' | 'people' | 'police' | 'place';
export const CATEGORIES: { id: Category; name: string }[] = [
  { id: 'job', name: 'Jobs' }, { id: 'delivery', name: 'Deliveries' }, { id: 'race', name: 'Races' }, { id: 'activity', name: 'Activities' }, { id: 'shop', name: 'Shops' }, { id: 'home', name: 'Homes' }, { id: 'vehicle', name: 'Vehicles' }, { id: 'people', name: 'Players' }, { id: 'place', name: 'Places' },
];
const RULES: [RegExp, Category][] = [
  [/^(enemy|guard)$/, 'police'], [/^(gate|finish|racer)$/, 'race'], [/^(drop|pickup)$/, 'delivery'], [/^venture$/, 'home'], [/target|objective|waypoint|marker|checkpoint|goal|destination/, 'target'], [/police|cop|safety|officer/, 'police'], [/race|trial|lap/, 'race'], [/deliver|box|package|parcel|order|food_order/, 'delivery'],
  [/shop|store|dealer|cloth|shirt|snack|cafe|coffee|food|mechanic|wrench|spray|paint|bag|gadget/, 'shop'], [/home|house|dorm|safehouse|bed/, 'home'], [/^player|friend|people|person/, 'people'],
  [/balloon|hot.?air|view|lookout|vista|glider|kite|disc|photo|camera|fountain|collect|activity|challenge|golf|taxi|trophy|jump|fun|tag/, 'activity'], [/mission|job|story|side|star|contact|giver|phone/, 'job'], [/car|vehicle|garage|bike|bus|truck|cart/, 'vehicle'],
];
export function categoryOf(icon: string): Category { const k = icon.toLowerCase(); for (const [r, c] of RULES) if (r.test(k)) return c; return 'place'; }

export type ColourMode = 'standard' | 'redgreen' | 'blueyellow';
type Pal = Record<Category, string>;
/** The two safe palettes differ in lightness as well as hue; shapes (see `shapeOf`) carry the same information again. */
export const PALETTES: Record<ColourMode, Pal> = {
  standard: { target: '#e8505f', job: '#f0b843', race: '#f08a4b', delivery: '#a3c76d', activity: '#dda0cf', shop: '#8fc3e6', home: '#f7f1e3', vehicle: '#d2c295', people: '#7fd6c2', police: '#a9b8d8', place: '#c9bda6' },
  redgreen: { target: '#ffe45e', job: '#e69f00', race: '#d55e00', delivery: '#7cc8f5', activity: '#d79bc4', shop: '#9ad0f5', home: '#ffffff', vehicle: '#efe6cf', people: '#1e86c4', police: '#2f7fe0', place: '#968d7e' },
  blueyellow: { target: '#ff5a5a', job: '#ff7d6e', race: '#ff8066', delivery: '#5fd6d0', activity: '#ffb3d4', shop: '#6fd9d3', home: '#ffffff', vehicle: '#f2ecec', people: '#17857d', police: '#c0306a', place: '#948b8b' },
};
export type Shape = 'round' | 'diamond' | 'square' | 'tri';
export const shapeOf = (c: Category): Shape => (c === 'target' ? 'diamond' : c === 'shop' || c === 'home' ? 'square' : c === 'race' || c === 'police' ? 'tri' : 'round');
/** A caller's colour wins in standard mode only. */
export const colourOf = (b: { color?: string; cat: Category }, mode: ColourMode) => (mode === 'standard' && b.color ? b.color : PALETTES[mode][b.cat]);

export interface BlipRec extends Blip { cat: Category; n: number }
export class BlipRegistry {
  all = new Map<string, BlipRec>(); version = 0; private n = 1;
  add(b: Blip): { update(p: Partial<Blip>): void; remove(): void } {
    const rec: BlipRec = { ...b, icon: mapIcon(b.icon), cat: categoryOf(b.icon), n: this.n++ }; this.all.set(b.id, rec); this.version++;
    return {
      update: p => { if (this.all.get(rec.id) !== rec) return; const { id: _id, ...rest } = p; Object.assign(rec, rest); if (p.icon) { rec.icon = mapIcon(p.icon); rec.cat = categoryOf(p.icon); } this.version++; },
      remove: () => { if (this.all.get(rec.id) === rec) { this.all.delete(rec.id); this.version++; } },
    };
  }
  private kept = '';
  /**
   * The marker the job wants next: the one with a route, or else the closest of several (three drops in any order).
   * Stays with one until it is gone or another is much closer, so the line does not jump about.
   */
  goal(x: number, z: number): BlipRec | null {
    const r = this.routed(); if (r) { this.kept = r.id; return r; } const far = (b: BlipRec) => Math.hypot(b.pos.x - x, b.pos.z - z); let best: BlipRec | null = null; for (const b of this.all.values()) if (!b.hidden && b.cat === 'target' && (!best || far(b) < far(best))) best = b;
    const k = this.all.get(this.kept); if (k && !k.hidden && k.cat === 'target' && best && far(best) > far(k) * .6) best = k; this.kept = best?.id ?? ''; return best;
  }
  /** The blip that currently wants a route line: the most recently added visible one. */
  routed(): BlipRec | null { let r: BlipRec | null = null; for (const b of this.all.values()) if (b.route && !b.hidden && (!r || b.n > r.n)) r = b; return r; }
}
