// Source textures for the ground, all CC0. One array slot each, in this order (src/world/ground/materials/slots.ts must match).
// tile: metres one repeat covers in game. size: stored resolution. lift: how much of the source's large blotches to keep (0 = flattened, tiles invisibly).
export const SLOTS = [
  { id: 'dry', src: 'ph', asset: 'withered_grass', keep: 0.35, sat: 0.9 },
  { id: 'lawn', src: 'acg', asset: 'Grass004', keep: 0.3, sat: 0.8 },
  { id: 'dirt', src: 'ph', asset: 'dry_ground_rocks', keep: 0.45, sat: 0.6 },
  { id: 'litter', src: 'ph', asset: 'forest_leaves_03', keep: 0.4, sat: 0.55 },
  { id: 'mulch', src: 'acg', asset: 'WoodChips003', keep: 0.4, sat: 0.8 },
  { id: 'gravel', src: 'ph', asset: 'gravel_floor', keep: 0.3, sat: 0.8 },
  { id: 'sand', src: 'acg', asset: 'Ground080', keep: 0.5, sat: 0.8, size: 512 },
  { id: 'asphalt', src: 'acg', asset: 'Asphalt015', keep: 0.4, sat: 0.6 },
  { id: 'concrete', src: 'ph', asset: 'asphalt_04', keep: 0.6, sat: 0.5, heightFromColor: true },
  { id: 'paver', src: 'ph', asset: 'concrete_pavement_02', keep: 0.9, sat: 0.9 },
  { id: 'brick', src: 'ph', asset: 'herringbone_brick', keep: 0.7, sat: 0.7 },
  { id: 'rubber', src: 'ph', asset: 'rubberized_track', keep: 0.3, sat: 0.3, size: 512 },
];
export const EXTRA = ['LeafSet016', 'LeafSet024', 'Foliage002', 'Foliage003'];
export const CREDIT = s => s.src === 'ph' ? { name: s.asset, author: 'Poly Haven', license: 'CC0-1.0', url: `https://polyhaven.com/a/${s.asset}` } : { name: s.asset, author: 'ambientCG (Lennart Demes)', license: 'CC0-1.0', url: `https://ambientcg.com/view?id=${s.asset}` };
