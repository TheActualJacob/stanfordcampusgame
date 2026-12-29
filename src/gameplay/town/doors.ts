/** Which of gameplay's places have a room behind the door. Rooms, doors and what stands in them belong to src/interiors; here is only who leads where. */
import type { Game } from '../../core/types';

/** Site id to room id. A home or shop that is not in here has no room, and nothing may promise one. */
export const ROOM_OF: Record<string, string> = { 'prop:wilbur': 'dorm', 'prop:evgr': 'flat', 'shop:gadgets': 'gear', 'shop:clothes': 'outfit', 'food:corner': 'cafe' };
export interface Door { id: string; name: string; /** where to stand in front of it */ x: number; z: number; /** outwards */ heading: number }
/** The real door of a site, once the rooms are loaded. `out` is how far in front of it. */
export function doorOf(g: Game, site: string, out = 0.7): Door | null { const id = ROOM_OF[site], e = id ? g.interiors.list?.().find(q => q.id === id) : undefined; return e ? { id: e.id, name: e.name, x: e.door.x + Math.cos(e.door.heading) * out, z: e.door.z + Math.sin(e.door.heading) * out, heading: e.door.heading } : null; }
/** Go through the door, or open the menu: at the counter inside, and wherever there is no room. */
export function through(g: Game, site: string, menu: () => void) { const d = g.interiors.current ? null : doorOf(g, site); if (d) void g.interiors.enter(d.id); else menu(); }
/** The label at a door that leads inside; nobody opens to somebody who is being chased. Undefined where there is no room. */
export function doorLabel(g: Game, site: string): string | null | undefined { const d = doorOf(g, site); return d ? (g.wanted.state === 'pursuit' ? null : `Go in: ${d.name}`) : undefined; }
