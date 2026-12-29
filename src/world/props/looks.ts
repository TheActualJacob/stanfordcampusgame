/** Which picture, colour and lamp state an instance shows. Rectangles come from atlas.json (written with the print atlas). */
import atlas from './atlas.json'; import { KIND } from './kinds';
const A = atlas as unknown as { gfx: Record<string, number[]>; names: Record<string, number[]> };
export const rect = (id: string): number[] => { const r = A.gfx[id]; if (!r) { console.warn('[props] no print', id); return [0, 0, 1, 1]; } return r.slice(1, 5); };
/** Text mask: rectangle (page packed into u) and width / height of the lettering; null when the name was not drawn. */
export const nameRect = (t: string): { r: number[]; aspect: number } | null => { const q = A.names[t]; return q ? { r: [q[1] + q[0] * 2, q[2], q[3], q[4]], aspect: q[5] } : null; };
/** Prints to choose from when the layout does not say. */
const PRINTS: Record<string, string[]> = {
  sign_rect: ['speed25', 'speed15', 'speed30'], sign_tall: ['nopark', 'park2h', 'permit', 'loading'], sign_wide: ['onewayR', 'onewayL'], sign_square: ['noentry', 'keepright'], sign_diamond: ['pedx', 'bikex', 'hump', 'duckx'], sign_work: ['roadwork', 'sideclosed'], lamp_town: ['ban_film', 'ban_jazz', 'ban_mkt', 'ban_art'], vending_machine: ['vend1', 'vend2'], food_truck: ['truck_taco', 'truck_dump', 'truck_waffle'], tent: ['val_club', 'val_mkt', 'val_info'], crate: ['crate'], feather_flag: ['feather1', 'feather2'], sandwich_board: ['sandwich1', 'sandwich2'], bus_shelter: ['ad_kombu', 'ad_spot'], news_rack: ['news1', 'news2', 'news3'],
};
const cache = new Map<string, number[]>(); const get = (id: string) => { let r = cache.get(id); if (!r) cache.set(id, (r = rect(id))); return r; };
export const lookOf = (kind: string, seed: number, o: { print?: string; tint?: number; state?: number } = {}) => { const p = o.print ?? (PRINTS[kind] ? PRINTS[kind][Math.floor(seed * 97) % PRINTS[kind].length] : null), t = KIND.get(kind)?.tints; return { tint: o.tint ?? (t ? t[Math.floor(seed * 7919) % t.length] : 0xffffff), seed, state: o.state ?? 0, rect: p ? get(p) : [0, 0, 0, 0] }; };
