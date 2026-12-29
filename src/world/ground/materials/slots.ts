/** Texture slots of the shared detail arrays. The order must match tools/assets/ground/sources.mjs. Textures hold albedo divided by its mean, so the look is set here. */
export interface Slot {
  id: string;
  /** metres one repeat covers */ tile: number;
  /** mean albedo, linear */ tint: [number, number, number];
  /** strength of the normal map */ bump: number;
  /** roughness at mean height, and how much it drops on raised parts */ rough: number; polish: number;
}
export const SLOTS: Slot[] = [
  { id: 'dry', tile: 2.1, tint: [0.335, 0.242, 0.118], bump: 0.9, rough: 0.97, polish: 0.05 },
  { id: 'lawn', tile: 1.5, tint: [0.082, 0.118, 0.032], bump: 0.8, rough: 0.92, polish: 0.12 },
  { id: 'dirt', tile: 3.2, tint: [0.245, 0.182, 0.118], bump: 1.0, rough: 0.97, polish: 0.06 },
  { id: 'litter', tile: 2.2, tint: [0.158, 0.108, 0.064], bump: 1.0, rough: 0.9, polish: 0.12 },
  { id: 'mulch', tile: 1.5, tint: [0.106, 0.077, 0.054], bump: 1.1, rough: 0.94, polish: 0.08 },
  { id: 'gravel', tile: 2.0, tint: [0.335, 0.27, 0.19], bump: 1.0, rough: 0.96, polish: 0.08 },
  { id: 'sand', tile: 2.4, tint: [0.46, 0.38, 0.265], bump: 0.6, rough: 0.98, polish: 0.03 },
  { id: 'asphalt', tile: 1.35, tint: [0.107, 0.109, 0.107], bump: 0.75, rough: 0.9, polish: 0.16 },
  { id: 'concrete', tile: 2.6, tint: [0.41, 0.385, 0.335], bump: 0.6, rough: 0.9, polish: 0.1 },
  { id: 'paver', tile: 2.4, tint: [0.33, 0.245, 0.185], bump: 0.9, rough: 0.88, polish: 0.12 },
  { id: 'brick', tile: 1.9, tint: [0.235, 0.142, 0.1], bump: 1.0, rough: 0.9, polish: 0.12 },
  { id: 'rubber', tile: 1.6, tint: [0.2, 0.2, 0.2], bump: 0.7, rough: 0.88, polish: 0.1 },
];
/** Angle of the Main Quad's grid; plazas and slab joints without a path of their own follow it. */
export const CAMPUS_AXIS = (15 * Math.PI) / 180;
