/** How far sound should step back near the quiet places. */
import { QUIET_PLACES } from '../../core/quiet';
import { smoothstep } from '../dsp/core';

/** Metres outside a quiet place over which things fade. */
export const HUSH = 45;
/** 1 inside a quiet place, 0 from HUSH metres outside it. */
export function quietness(x: number, z: number): number { let q = 0; for (const p of QUIET_PLACES) q = Math.max(q, 1 - smoothstep(p.r, p.r + HUSH, Math.hypot(x - p.x, z - p.z))); return Number.isFinite(q) ? q : 0; }
