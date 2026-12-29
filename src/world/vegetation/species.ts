/**
 * Species table shared by the model generator (tools/assets/vegetation), the placement bake (tools/bake/veg.mjs)
 * and the runtime. Plain erasable TypeScript: Node imports this file directly. Order = ids stored in veg.bin.
 */
export interface Species {
  id: string; /** nominal height and crown radius of the models at scale 1, metres */ h: number; r: number; variants: number;
  /** trunk collider radius at scale 1 */ trunk: number; /** clear trunk height used for the collider */ clear: number;
  /** scale limits applied when a mapped crown is fitted */ lo: number; hi: number;
  /** wind response: whole-tree lean, branch sway */ lean: number; sway: number;
}
export const SPECIES: Species[] = [
  { id: 'datepalm', h: 15, r: 5.2, variants: 4, trunk: .48, clear: 10, lo: .7, hi: 1.12, lean: .35, sway: 1 },
  { id: 'fanpalm', h: 20, r: 2.3, variants: 3, trunk: .2, clear: 16, lo: .5, hi: 1.25, lean: 1.3, sway: .9 },
  { id: 'oak', h: 10.5, r: 7.2, variants: 5, trunk: .42, clear: 2.6, lo: .35, hi: 1.5, lean: .2, sway: .6 },
  { id: 'eucalyptus', h: 27, r: 7, variants: 4, trunk: .5, clear: 9, lo: .45, hi: 1.35, lean: .9, sway: 1.3 },
  { id: 'redwood', h: 27, r: 4.3, variants: 3, trunk: .5, clear: 6, lo: .4, hi: 1.35, lean: .5, sway: .7 },
  { id: 'plane', h: 13.5, r: 5.6, variants: 4, trunk: .24, clear: 4, lo: .45, hi: 1.45, lean: .5, sway: 1 },
  { id: 'elm', h: 10.5, r: 5, variants: 4, trunk: .2, clear: 3, lo: .4, hi: 1.6, lean: .6, sway: 1 },
  { id: 'camphor', h: 9.5, r: 4.8, variants: 3, trunk: .24, clear: 2.6, lo: .4, hi: 1.6, lean: .3, sway: .6 },
  { id: 'olive', h: 6.2, r: 3.3, variants: 3, trunk: .22, clear: 1.6, lo: .55, hi: 1.4, lean: .4, sway: .9 },
  { id: 'blossom', h: 5, r: 2.5, variants: 3, trunk: .1, clear: 1.6, lo: .55, hi: 1.5, lean: .6, sway: 1 },
  { id: 'pine', h: 19, r: 5.4, variants: 3, trunk: .32, clear: 7, lo: .4, hi: 1.4, lean: .7, sway: .8 },
  { id: 'cypress', h: 11.5, r: 1.05, variants: 2, trunk: .2, clear: 9, lo: .45, hi: 1.3, lean: .9, sway: .4 },
];
export const SP = Object.fromEntries(SPECIES.map((s, i) => [s.id, i])) as Record<string, number>;
/** Understory models (instanced, no impostor). h/r at scale 1. */
export const UNDER: Species[] = [
  { id: 'shrub', h: 1.25, r: .75, variants: 3, trunk: 0, clear: 0, lo: .5, hi: 1.8, lean: .2, sway: .5 },
  { id: 'hedge', h: 1.3, r: .55, variants: 2, trunk: 0, clear: 0, lo: .5, hi: 2, lean: 0, sway: .25 },
  { id: 'scrub', h: 1.3, r: .95, variants: 2, trunk: 0, clear: 0, lo: .5, hi: 1.7, lean: .2, sway: .5 },
  { id: 'agave', h: 1.05, r: .85, variants: 2, trunk: 0, clear: 0, lo: .5, hi: 1.4, lean: 0, sway: .05 },
  { id: 'flowers', h: .45, r: .5, variants: 2, trunk: 0, clear: 0, lo: .7, hi: 1.4, lean: .1, sway: .6 },
  { id: 'reeds', h: 2, r: .6, variants: 2, trunk: 0, clear: 0, lo: .6, hi: 1.3, lean: .5, sway: 1.4 },
  { id: 'ivy', h: .28, r: .9, variants: 2, trunk: 0, clear: 0, lo: .7, hi: 1.4, lean: 0, sway: .25 },
  { id: 'lavender', h: .75, r: .5, variants: 2, trunk: 0, clear: 0, lo: .7, hi: 1.4, lean: .2, sway: .8 },
];
export const UN = Object.fromEntries(UNDER.map((s, i) => [s.id, i])) as Record<string, number>;
/** Texture array layers. */
export const LEAF_LAYERS = ['oak', 'eucalyptus', 'redwood', 'plane', 'elm', 'camphor', 'olive', 'blossom', 'pine', 'cypress', 'datepalm', 'fanpalm', 'shrub', 'garden', 'litter'] as const;
export const BARK_LAYERS = ['oak', 'eucalyptus', 'redwood', 'plane', 'smooth', 'pine', 'datepalm', 'fanpalm'] as const;
/** aData.x holds the layer; bark layers start here. */
export const BARK0 = 32;
export const LODS = 3;
/** Leaf layer that is really ground: needles, dead leaves and soil around a trunk. Shaded like bark. */
export const LITTER = LEAF_LAYERS.indexOf('litter');
/** Share of leaf cards left at the end of level 0 and in level 1; the rest shrink into their twigs with distance. */
export const KEEP = .42;
