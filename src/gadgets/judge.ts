/** How good a photo is: subject, framing, light and luck, times how sharp it came out. Pure functions, so the rules can be tested. */
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)), bell = (x: number, w: number) => Math.exp(-((x / w) ** 2)), ramp = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** A subject in the frame. x, y in -1..1; hx, hy its half size in the same units. `open`: how much of it nothing is in front of. */
export interface Framed { x: number; y: number; hx: number; hy: number; open: number; rare: number; sky: boolean }
export interface Light { /** sine of the sun's height, below 0 at night */ sun: number; /** 1 = sun behind the camera, -1 = straight into it */ front: number; night: number; weather: 'clear' | 'cloudy' | 'fog' | 'rain'; inside: boolean }
export interface Parts { subject: number; framing: number; light: number; luck: number; sharp: number }
/** Points out of a hundred that each part can bring. */ export const WORTH = { subject: 38, framing: 24, light: 22, luck: 16 };

/** Big enough to matter, small enough to fit, and not hidden. */
export function subject(f: Framed): number { if (f.sky) return .85 * f.open; const c = Math.max(f.hx, f.hy); return clamp(ramp(c, .03, .34) * (1 - .6 * ramp(c, 1, 2.6))) * f.open; }
/** In the middle or on a third, with nothing cut off that would have fitted. */
export function framing(f: Framed): number {
  const mid = bell(Math.hypot(f.x, f.y * .9), .3), third = .97 * bell(Math.abs(f.x) - .34, .17) * bell(Math.max(0, Math.abs(f.y) - .38), .25), cut = (c: number, h: number) => (h > 1.1 ? 0 : clamp((Math.abs(c) + h - 1) / Math.max(.05, h * 2))); return clamp(Math.max(mid, third) * (1 - .8 * Math.max(cut(f.x, f.hx), cut(f.y, f.hy))));
}
export function light(l: Light, sky = false): number {
  if (l.inside) return .55; if (l.night > .6) return sky ? .9 : .45; if (l.weather === 'rain') return .4; if (l.weather === 'fog') return .6; const gold = golden(l.sun), day = l.weather === 'cloudy' ? .6 : .5 + .22 * l.front - .12 * ramp(l.sun, .75, .95); if (sky) return clamp(.7 + .3 * gold); return clamp(day + gold * (l.front < -.6 ? .3 : .42));
}
/** The hour before sunset and after sunrise, 0..1. */ export const golden = (sun: number) => (sun < -.05 ? 0 : bell(sun - .12, .16));
export const luck = (rare: number, others: number, gold: number) => clamp(rare * .85 + Math.min(.2, others * .08) + gold * .12);
export const total = (p: Parts) => Math.round(clamp((p.subject * WORTH.subject + p.framing * WORTH.framing + p.light * WORTH.light + p.luck * WORTH.luck) * p.sharp, 0, 100));
/** `focus` 0..1; `blur` is how far the picture moved during the exposure, in frame heights. */
export const sharp = (focus: number, blur: number) => clamp(.45 + .55 * focus) * (1 - .5 * ramp(blur, .008, .06));
