/** Driver keys nobody else reads yet: lights (H), siren (B) and recover (R). Delete this file's call in index.ts if the player system takes them over. */
import type { Game } from '../core/types';
export function driverKeys(g: Game) {
  const c = g.player.char, v = c?.vehicle, i = g.input; if (!v || v.driver !== c || g.player.locked || g.state !== 'playing' || v.removed) return;
  if (i.pressed('lights')) v.headlights = v.lights?.head ? 'off' : 'on';
  if (i.pressed('siren') && v.spec.tags.includes('siren')) v.siren = !v.siren;
  if (i.pressed('reset') && Math.abs(v.speed) < 4) v.flip();
}
