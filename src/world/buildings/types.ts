/** Data shared by the generator, the worker and the runtime. No three.js here. */
import type { Building } from '../../core/mapdata';

/** Material slots of the near level. Order = index into the per-slot arrays. */
export const SLOTS = ['stucco', 'stone', 'brick', 'siding', 'concrete', 'panel', 'trim', 'glass', 'door', 'tile', 'shingle', 'roofing', 'metal', 'fabric'] as const;
export type SlotName = (typeof SLOTS)[number];
export const S = { stucco: 0, stone: 1, brick: 2, siding: 3, concrete: 4, panel: 5, trim: 6, glass: 7, door: 8, tile: 9, shingle: 10, roofing: 11, metal: 12, fabric: 13 } as const;

/** What the glass of an opening belongs to; lets the night shader light shops, stairs and homes differently. */
export const enum Win { None = 0, Punched = 1, Ribbon = 2, Shop = 3, Arcade = 4, Deck = 5, Curtain = 6, Clerestory = 7 }

/** A map building after parts, heights and flags have been sorted out (see catalog.ts). */
export interface Bld extends Building {
  /** Shrink the footprint by this much: parents drawn together with parts that share their walls. */ inset: number;
  /** Height as baked, before clean-up. */ rawH: number;
}

/** Everything one chunk needs, copied out of MapData so it can be posted to a worker. */
export interface ChunkJob {
  key: number; /** Chunk origin: vertices are relative to it. */ ox: number; oz: number; buildings: Bld[];
  /** Outer rings of other buildings nearby (map x,z, closed) with their id. */ around: { id: string; bbox: [number, number, number, number]; rings: Float32Array[]; top: number }[];
  /** x0, z0, x1, z1, half width, class per road segment. */ roads: Float32Array;
  /** Pitches and tracks: stands face them. */ fields?: { x: number; z: number; r: number }[];
  /** Patch of the terrain grid. */ ground: { i0: number; j0: number; w: number; h: number; data: Float32Array };
}
export type Lod = 'near' | 'mid' | 'far' | 'solid';

/** Vertex arrays of one draw call. */
export interface SlotMesh {
  slot: number; position: Float32Array; /** normalised int8, 4 per vertex */ normal: Int8Array; /** metres */ uv: Float32Array; /** rgb tint + spare */ color: Uint8Array;
  /** Raw 0..255. Near: [window random, window kind, building hash, original slot]. Mid: [kind | band << 4, side number, building hash, original slot]. */ aId: Uint8Array;
  /** Mid only: bay width, floor height, bays, floors (0 = blank wall). uv is measured from the first bay and floor. */ aGrid?: Float32Array;
  /** Mid only, 0..255: window width / bay, sill / floor, head / floor, arched. */ aWin?: Uint8Array;
  index: Uint32Array;
}
export interface Door { building: string; x: number; y: number; z: number; /** Outward facing heading (contract convention). */ heading: number; width: number; kind: 'main' | 'side' | 'garage' | 'shop' }
export interface ChunkMesh { key: number; lod: Lod; slots: SlotMesh[]; solid?: { verts: Float32Array; indices: Uint32Array }; doors: Door[]; /** x, y, z, heading, width, height, kind per window (world space). */ windows?: Float32Array; tris: number; ms: number }
