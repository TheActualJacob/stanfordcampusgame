/**
 * Placeholder looks for every ground slot. The material pass replaces this file only.
 * Geometry already carries: uv in world metres (x, z; walls use length, height), smooth normals, and an sRGB tint in `color`.
 */
import * as THREE from 'three';
import { WORLD } from '../../core/mapdata';
import type { Game } from '../../core/types';
import { LAYERS, type Layer } from './gen/layers';

export type GroundMaterials = Record<Layer, THREE.Material>;

const BASE: Record<Exclude<Layer, 'terrain'>, [number, number, number?]> = { lawn: [0x5d8a45, 1], turf: [0x3f7f45, 1], soil: [0x7d6248, 1], sand: [0xd8c69a, 1], gravel: [0x8f887c, 1], asphalt: [0x4b4d52, 0.92], concrete: [0xb9b4a8, 0.9], paver: [0xa87c64, 0.9], court: [0xffffff, 0.85], paint: [0xe9e7df, 0.75], water: [0x2f6d80, 0.12, 0.1], metal: [0x7c8288, 0.45, 0.8], wood: [0x6e543c, 0.95] };

export function createMaterials(g: Game): GroundMaterials {
  // aerial photo over the whole world square, addressed through the metre uvs
  const aerial = g.assets.tex('world/ground.webp', { srgb: true, repeat: false, aniso: 8 }); aerial.repeat.set(1 / WORLD.size, -1 / WORLD.size); aerial.offset.set(-WORLD.x0 / WORLD.size, 1 + WORLD.z0 / WORLD.size);
  const out = { terrain: new THREE.MeshStandardMaterial({ map: aerial, roughness: 1 }) } as unknown as GroundMaterials;
  for (const layer of LAYERS) { if (layer === 'terrain') continue; const [color, roughness, metalness = 0] = BASE[layer], m = new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true }); if (layer === 'paint') { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; } out[layer] = m; }
  for (const k of LAYERS) out[k].name = `ground:${k}`;
  return out;
}
