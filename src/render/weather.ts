import type { Weather } from '../core/types';
/** What each kind of weather does to the light. Every field is blended during a transition. */
export interface Mood { /** cloud cover 0..1 */ cover: number; /** share of direct sun that gets through */ sun: number; /** 0 blue sky, 1 flat grey */ grey: number; /** haze multiplier */ haze: number; /** ground fog per metre */ fog: number; /** fog layer height, m */ fogTop: number; wind: number; rain: number; /** strength of drifting cloud shadows */ dapple: number; /** 0 separate heaps, 1 one flat sheet */ flat: number }
export const MOODS: Record<Weather, Mood> = {
  clear: { cover: .3, sun: 1, grey: 0, haze: 1, fog: 0, fogTop: 40, wind: 1, rain: 0, dapple: .35, flat: 0 },
  cloudy: { cover: .72, sun: .62, grey: .45, haze: 1.7, fog: 0, fogTop: 40, wind: 1.7, rain: 0, dapple: .75, flat: .25 },
  fog: { cover: .55, sun: .3, grey: .55, haze: 2, fog: .0072, fogTop: 70, wind: .5, rain: 0, dapple: 0, flat: .6 },
  rain: { cover: 1, sun: .03, grey: .96, haze: 3, fog: .0006, fogTop: 160, wind: 2.4, rain: 1, dapple: 0, flat: .82 },
};
const KEYS = Object.keys(MOODS.clear) as (keyof Mood)[];
export class WeatherBlend {
  now: Mood = { ...MOODS.clear }; private from: Mood = { ...MOODS.clear }; private to: Mood = MOODS.clear; private t = 1; private len = 0; wet = 0;
  set(w: Weather, seconds: number) { this.from = { ...this.now }; this.to = MOODS[w]; this.len = seconds; this.t = seconds > 0 ? 0 : 1; if (seconds <= 0) { this.now = { ...this.to }; this.wet = this.to.rain; } }
  get moving() { return this.t < 1; }
  update(dt: number) {
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / this.len); const e = this.t * this.t * (3 - 2 * this.t); for (const k of KEYS) this.now[k] = this.from[k] + (this.to[k] - this.from[k]) * e; }
    // Ground soaks in about 40 s of rain and takes a few minutes to dry.
    const r = this.now.rain; if (r > this.wet) this.wet = Math.min(r, this.wet + dt * r / 40); else this.wet = Math.max(r, this.wet - dt / (this.now.fog > .003 ? 400 : 200));
  }
}
