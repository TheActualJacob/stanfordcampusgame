/**
 * What the arch shows once the 3D world has loaded.
 * 'illustration': the drawn scene stays until play starts (default while the 3D look is unfinished).
 * 'world': the drawing fades and the live campus is seen through the arch with slow camera moves.
 * Try the other one without editing: add ?hero=world or ?hero=illustration to the address.
 */
export type HeroMode = 'illustration' | 'world';
export const HERO_MODE: HeroMode = 'illustration';
export function heroMode(params: URLSearchParams): HeroMode { const p = params.get('hero'); return p === 'world' || p === 'illustration' ? p : HERO_MODE; }
/** Address options that skip the title screen (must match the inline script in index.html). */
export const skipsTitle = (params: URLSearchParams) => params.has('auto') || params.has('cam') || params.has('fly');
/** Length of the walk through the arch into the game, ms. Matches .leaving in landing.css. */
export const LEAVE_MS = 1150;
