import type { AreaKind } from '../../../core/mapdata';
import type { Surface } from '../../../core/types';

/** Material slots. One mesh per slot and chunk; `materials.ts` maps each to one material. */
export const LAYERS = ['terrain', 'lawn', 'turf', 'soil', 'sand', 'gravel', 'asphalt', 'concrete', 'paver', 'court', 'paint', 'water', 'metal', 'wood', 'curb'] as const;
export type Layer = (typeof LAYERS)[number];
export const L = Object.fromEntries(LAYERS.map((n, i) => [n, i])) as Record<Layer, number>;
export const LAYER_COUNT = LAYERS.length;

/** What gameplay sees for each slot. */
export const LAYER_SURFACE: Record<Layer, Surface> = {
  terrain: 'grass', lawn: 'grass', turf: 'turf', soil: 'dirt', sand: 'sand', gravel: 'gravel', asphalt: 'asphalt', concrete: 'concrete', paver: 'brick', court: 'concrete', paint: 'asphalt', water: 'water', metal: 'metal', wood: 'wood', curb: 'concrete',
};

/** OSM surface tag → slot. */
export function layerOfTag(tag: string | undefined): number | undefined {
  if (!tag) return undefined;
  if (/^asphalt|^paved/.test(tag)) return L.asphalt;
  if (/^concrete/.test(tag)) return L.concrete;
  if (/paving_stones|sett|brick|cobble/.test(tag)) return L.paver;
  if (/gravel|pebble|compacted/.test(tag)) return L.gravel;
  if (/dirt|ground|earth|unpaved|woodchips|mud/.test(tag)) return L.soil;
  if (/sand/.test(tag)) return L.sand;
  if (/artificial_turf/.test(tag)) return L.turf;
  if (/grass/.test(tag)) return L.lawn;
  if (/tartan|decoturf|synthetic|rubber|acrylic/.test(tag)) return L.court;
  if (/wood/.test(tag)) return L.wood;
  return undefined;
}

/** Areas that own a crisp surface, highest priority first. Everything else (woods, meadows, zones) only tints the terrain. */
export const AREA_ORDER: AreaKind[] = ['fountain', 'pool', 'playground', 'sand', 'flowerbed', 'pitch', 'track', 'plaza', 'stall', 'parking', 'dirt', 'grass', 'park', 'cemetery', 'golf', 'farm'];
export const AREA_LAYER: Partial<Record<AreaKind, number>> = {
  fountain: L.water, pool: L.water, playground: L.court, sand: L.sand, flowerbed: L.soil, pitch: L.turf, track: L.court, plaza: L.paver, stall: L.asphalt, parking: L.asphalt, dirt: L.soil, grass: L.lawn, park: L.lawn, cemetery: L.lawn, golf: L.lawn, farm: L.soil,
};

/** Vertex tint, sRGB 0..255. White = the material's own colour. */
export type Tint = readonly [number, number, number];
export const WHITE: Tint = [255, 255, 255];
export const TINT = {
  white: WHITE, yellow: [250, 196, 40], courtGreen: [62, 116, 84], courtBlue: [52, 96, 150], courtGrey: [150, 150, 146], tan: [196, 160, 118], track: [168, 74, 52], play: [178, 128, 84], golf: [206, 232, 170], farm: [150, 118, 86], flower: [170, 120, 110], bikeGreen: [70, 160, 90], blue: [60, 110, 200], red: [190, 50, 44], dark: [120, 120, 122],
} as const satisfies Record<string, Tint>;
