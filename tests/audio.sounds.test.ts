import { describe, expect, it } from 'vitest';
import { SOUNDS, SOUND_IDS, rateOf, resolveSound } from '../src/audio/sfx/catalogue';
import { stats } from '../src/audio/dsp/measure';

describe('sound recipes', () => {
  it('every variant renders: finite, audible, no clipping, no DC, clean edges', () => {
    let samples = 0; const slow: string[] = [];
    for (const id of SOUND_IDS) for (let v = 0; v < (SOUNDS[id].variants ?? 1); v++) {
      const t = performance.now(), b = SOUNDS[id].recipe(rateOf(id), v), SR = rateOf(id), ms = performance.now() - t, s = stats(b, SR); samples += b.length; if (ms > 400 && Math.min(...[0, 1, 2].map(() => { const u = performance.now(); SOUNDS[id].recipe(rateOf(id), v); return performance.now() - u; })) > 400) slow.push(`${id} ${ms | 0}ms`);
      expect(s.nan, id).toBe(0); expect(s.peak, id).toBeLessThanOrEqual(1); expect(s.peak, id).toBeGreaterThan(.15); expect(Math.abs(s.dc), id).toBeLessThan(.02); expect(s.rms, id).toBeGreaterThan(.004);
      if (SOUNDS[id].loop) { let step = 0; for (let i = 1; i < b.length; i++) step = Math.max(step, Math.abs(b[i] - b[i - 1])); expect(Math.abs(b[0] - b[b.length - 1]), `${id} loop seam`).toBeLessThanOrEqual(step * 1.05); } else { expect(Math.abs(b[0]), id).toBeLessThan(.05); expect(Math.abs(b[b.length - 1]), id).toBeLessThan(.02); }
    }
    console.log('baked', (samples * 4 / 1e6).toFixed(1), 'MB', slow.join(', ')); expect(samples * 4).toBeLessThan(60e6);
  });
  it('is deterministic', () => { expect(SOUNDS['crash.big'].recipe(8000, 1)).toEqual(SOUNDS['crash.big'].recipe(8000, 1)); });
});
describe('id lookup', () => {
  it('maps the names other systems are likely to use', () => {
    const want: Record<string, string> = { 'ui.click': 'ui.click', ui_click: 'ui.click', uiClick: 'ui.click', 'ui/confirm': 'ui.select', 'sfx.door_open': 'car.door.open', 'mission-passed': 'sting.passed', buy: 'cash.spend', Honk: 'horn.sedan', 'vehicle.crash': 'crash.medium', splash: 'splash', glass_shatter_big: 'glass.break', 'footstep.grass': 'step.grass', footstep: 'step.concrete' };
    for (const [k, v] of Object.entries(want)) expect(resolveSound(k), k).toBe(v);
  });
  it('knows every id other systems were calling when this was written', () => { for (const id of 'bells camera checkpoint collect countdown deliver door gate go missionFailed missionPassed notify order pickup purchase splash ui_back ui_move ui_notify ui_ok ui_open ui_shutter ui_waypoint'.split(' ')) expect(resolveSound(id), id).not.toBeNull(); expect(resolveSound('bells')).toBe('bell.chime'); });
  it('never throws on nonsense', () => { for (const x of ['', 'zzz', '__proto__', 'constructor', null, undefined, 5, {}]) expect(resolveSound(x)).toBeNull(); });
});
