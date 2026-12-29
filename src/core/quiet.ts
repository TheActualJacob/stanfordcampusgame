/** Places that are left in peace: no missions, gadgets, collectables, jokes or loose props (docs/PLAY.md, rule 7). */
export const QUIET_PLACES: { name: string; x: number; z: number; r: number }[] = [{ name: 'Memorial Church', x: -67, z: 65, r: 48 }, { name: 'Stanford Mausoleum', x: -22, z: -999, r: 75 }, { name: 'Angel of Grief', x: 80, z: -1095, r: 60 }];
/** Is this point in a quiet place? `margin` widens it, e.g. for things that fly or roll. */
export function isQuiet(x: number, z: number, margin = 0): boolean { for (const p of QUIET_PLACES) if ((x - p.x) ** 2 + (z - p.z) ** 2 < (p.r + margin) ** 2) return true; return false; }
