import type { Game } from '../../core/types';
import { bindings } from './bindings';
import type { ColourMode } from './blips';
/** Settings owned by the UI. They live in g.settings next to the core ones and are saved together. */
export interface UiSettings { textSize: number; hudSize: number; touchSize: number; blipColours: ColourMode; motion: 'auto' | 'full' | 'reduced'; subtitles: boolean; subtitleBox: boolean; radarNorth: boolean; /** Jobs without being followed (src/gameplay/engine/steps.ts reads g.settings.calm). */ calm: boolean; /** First-time tips. */ hints: boolean }
export const UI_DEFAULTS: UiSettings = { textSize: 1, hudSize: 1, touchSize: 1, blipColours: 'standard', motion: 'auto', subtitles: true, subtitleBox: true, radarNorth: false, calm: false, hints: true };
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const one = <T extends string>(v: unknown, o: readonly T[], d: T) => (o.includes(v as T) ? (v as T) : d);
/** Reads UI settings, tolerating anything an old or edited save may contain. */
export function readUi(s: Record<string, unknown>): UiSettings {
  const d = UI_DEFAULTS;
  return {
    textSize: num(s.textSize, .85, 1.6, d.textSize), hudSize: num(s.hudSize, .7, 1.5, d.hudSize), touchSize: num(s.touchSize, .7, 1.5, d.touchSize),
    blipColours: one(s.blipColours, ['standard', 'redgreen', 'blueyellow'] as const, d.blipColours), motion: one(s.motion, ['auto', 'full', 'reduced'] as const, d.motion),
    subtitles: s.subtitles !== false, subtitleBox: s.subtitleBox !== false, radarNorth: s.radarNorth === true, calm: s.calm === true, hints: s.hints !== false,
  };
}
/** Change one setting ("volume.music" for nested ones), apply it to the engine, save, and tell the other systems. */
export function setSetting(g: Game, key: string, value: unknown) {
  const [a, b] = key.split('.'), s = g.settings as Record<string, any>;
  if (b) s[a] = { ...s[a], [b]: value }; else s[a] = value;
  applySetting(g, a); g.save.set('settings', g.settings); g.events.emit('settings', { key: a });
}
/** Core settings no other system is guaranteed to apply. */
export function applySetting(g: Game, key?: string) {
  const s = g.settings, all = !key;
  if (all || key === 'mouseSensitivity') g.input.sensitivity = num(s.mouseSensitivity, .1, 4, 1);
  if (all || key === 'keys') bindings.load(s.keys);
  if (all || key === 'invertY') g.input.invertY = !!s.invertY;
  if ((all || key === 'fov') && g.camera) { g.camera.fov = num(s.fov, 45, 100, 62); g.camera.updateProjectionMatrix(); }
}
