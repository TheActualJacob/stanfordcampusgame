/**
 * Driver keys nobody else reads yet: lights, siren and recover. Switches act one frame late and only if nothing else changed them meanwhile,
 * so a player system that takes these keys over does not toggle twice. Then this file and its call in index.ts can go.
 */
import type { Game, Vehicle } from '../core/types';
const siren = (v: Vehicle) => v.siren, lights = (v: Vehicle) => v.headlights;
let waiting: { v: Vehicle; read: (v: Vehicle) => unknown; was: unknown; act: () => void }[] = [];

export function driverKeys(g: Game) {
  for (const w of waiting) if (!w.v.removed && w.read(w.v) === w.was) w.act(); if (waiting.length) waiting = [];
  const c = g.player.char, v = c?.vehicle, i = g.input; if (!v || v.driver !== c || g.player.locked || g.state !== 'playing' || v.removed) return;
  const later = (read: (v: Vehicle) => unknown, act: () => void) => waiting.push({ v, read, was: read(v), act });
  if (i.pressed('lights')) later(lights, () => { v.headlights = v.lights?.head ? 'off' : 'on'; });
  if (i.pressed('siren') && v.spec.tags.includes('siren')) later(siren, () => { v.siren = !v.siren; });
  if (i.pressed('reset') && Math.abs(v.speed) < 4) v.flip();
}
