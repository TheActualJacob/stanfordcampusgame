import * as THREE from 'three'; import { Atmosphere, luma } from './atmosphere'; import { E, setEnv } from './chunks'; import { moonDirection, sunDirection } from './solar'; import type { Mood } from './weather';
/**
 * Turns the time and weather into light. All values leaving here are already exposed: noon sun is about 3.6, a grey card in it reads .18,
 * and lamps, windows and headlights can use the same numbers at every hour. The real range (100,000 to 1) is squeezed by EXPOSURE_POWER.
 */
const EXPOSURE_POWER = .26, NOON = 3.3, clamp01 = (x: number) => Math.min(1, Math.max(0, x)), smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export class SunAndSky {
  sun = new THREE.Vector3(0, 1, 0); moon = new THREE.Vector3(); /** where the shadow light comes from */ dir = new THREE.Vector3(0, 1, 0);
  color = new THREE.Color(); intensity = 0; night = 0; /** 1 while the sun is low */ golden = 0; /** 1 in the blue hour */ dusk = 0; /** strength of the sunset colours */ mood = 0; /** lamps and windows, on a little before `night` */ lamps = 0; ev = 1; /** lightning, 0 = none */ flash = 0; sky = [0, 0, 0]; grey = [0, 0, 0]; bounce = [0, 0, 0]; /** colour of the sun disc */ disc = [1, 1, 1]; /** light on the cloud decks, which stay lit after the ground has lost the sun */ cloudSun = [0, 0, 0]; highSun = [0, 0, 0]; midSun = [0, 0, 0]; cloudTop = [0, 0, 0]; cloudLow = [0, 0, 0]; cloudDir = new THREE.Vector3(0, 1, 0); private T = [0, 0, 0];
  constructor(readonly atm: Atmosphere) {}
  /** Cheap part, safe without a GPU. */
  place(tod: number) { sunDirection(tod, this.sun); moonDirection(tod, this.moon); this.night = 1 - smooth(-.11, .035, this.sun.y); this.golden = (1 - smooth(.08, .34, this.sun.y)) * smooth(-.1, .02, this.sun.y); this.dusk = (1 - smooth(-.06, .01, this.sun.y)) * smooth(-.24, -.12, this.sun.y);
    this.mood = (1 - smooth(.035, .2, this.sun.y)) * smooth(-.23, -.12, this.sun.y); this.lamps = 1 - smooth(-.085, .09, this.sun.y); }
  solve(m: Mood, base: number, flash = 0, hazy = 1) {
    this.flash = flash; const mood = this.mood * (1 - m.grey), low = (1 - smooth(-.005, .07, this.sun.y)) * mood; // low: the sun shines on clouds from below
    const a = this.atm, mu = this.sun.y, T = a.transmittance(.05, Math.max(mu, -.05), this.T) as number[], set = smooth(-.02, .012, mu), l0 = luma(T);
    // Cameras (and eyes) balance out some of the orange of a very low sun.
    for (let q = 0; q < 3; q++) T[q] = (T[q] * .92 + l0 * .08) * set; const l = luma(T); a.skyIrradiance(this.sky); const sky = luma(this.sky);
    const clear = l * (.3 + .7 * Math.max(0, mu)) + sky * 1.5, em = Math.max(5e-5, clear * (1 - .68 * m.grey)), ev = this.ev = NOON * (1 - .3 * m.grey * m.rain) * Math.pow(em / .86, EXPOSURE_POWER) / em * (1 - .35 * this.mood * (1 - smooth(-.03, .04, mu))), floor = this.night;
    const day = ev * m.sun, g = (l * Math.max(0, mu) + sky) * .34 * ev, moonUp = smooth(.02, .25, this.moon.y) * smooth(-.07, -.15, mu) * (1 - m.grey);
    const greyNight = .07 * floor + flash; this.grey = [g * .95 + greyNight * .9, g + greyNight, g * 1.07 + greyNight * 1.15];
    const isMoon = mu < -.03; this.dir.copy(isMoon ? this.moon : this.sun); if (this.dir.y < .035) { this.dir.y = .035; this.dir.normalize(); }
    if (isMoon) { this.color.setRGB(.66, .8, 1); this.intensity = .46 * moonUp; } else { const mx = Math.max(T[0], T[1], T[2], 1e-6); this.color.setRGB(T[0] / mx, T[1] / mx, T[2] / mx); this.intensity = mx * day; }
    const mx = Math.max(T[0], 1e-4); this.disc = [T[0] / mx, T[1] / mx, T[2] / mx];
    // Sky light on the ground, then what the ground (dry grass, sandstone, paving) sends back up.
    const up = Math.max(0, this.dir.y) * this.intensity, night = [.055, .078, .13].map(v => v * floor), c = [this.color.r, this.color.g, this.color.b], alb = [.2, .165, .115];
    for (let q = 0; q < 3; q++) { this.sky[q] = this.sky[q] * ev * (1 - m.grey) + this.grey[q] * m.grey + night[q]; this.bounce[q] = alb[q] * (up * c[q] * .75 + this.sky[q]) / Math.PI; }
    // Cloud light: transmittance up at 2 and 9 km, sky light from the dome average, moonlight at night.
    const T2 = a.transmittance(2.4, Math.max(-.3, mu + .012), [0, 0, 0]) as number[], T5 = a.transmittance(5, Math.max(-.3, mu + .016), [0, 0, 0]) as number[], T9 = a.transmittance(9, Math.max(-.3, mu + .02), [0, 0, 0]) as number[], ml = .11 * moonUp, dim = 1 - .55 * floor /* the night fill is for the ground: clouds get less of it, and city light from below */, lowSun = mu > -.1; this.cloudDir.copy(lowSun ? this.sun : this.moon); if (lowSun) this.cloudDir.y = Math.max(this.sun.y, .03) * (1 - low) - .055 * low;
    const rose = (T: number[]) => { T[1] -= .85 * this.golden * Math.max(0, T[1] - .5 * (T[0] + T[2])); }; rose(T2); rose(T5); rose(T9);
    const cs = ev * Math.min(1, m.sun * 1.6) * (1 - .75 * m.flat); for (let q = 0; q < 3; q++) { const b2 = luma(T2), b9 = luma(T9), mc = [.66, .8, 1][q] * ml; this.cloudSun[q] = lowSun ? (T2[q] * .95 + b2 * .05) * cs : mc; this.midSun[q] = lowSun ? T5[q] * cs : mc; this.highSun[q] = lowSun ? (T9[q] * .95 + b9 * .05) * cs : mc; const v = 1 + ([.95, .82, 1.2][q] - 1) * mood; this.cloudTop[q] = this.sky[q] / Math.PI * 1.25 * dim * v; this.cloudLow[q] = this.sky[q] / Math.PI * .8 * dim * v + [.019, .0128, .0082][q] * floor; }
    // Pink and gold, and never so bright that film would turn it white.
    if (lowSun) for (const [c, most] of [[this.cloudSun, 4.5], [this.midSun, 4], [this.highSun, 5]] as const) { c[1] = Math.max(c[1], .42 * mood * c[0]); c[2] = Math.max(c[2], .27 * mood * c[0]); const l = luma(c), s = 1 / (1 + mood * l / most), p = [1.04, .86, .8]; for (let q = 0; q < 3; q++) c[q] = Math.max(0, l + (c[q] - l) * (1 + .15 * mood)) * s * (1 + (p[q] - 1) * mood); }
    // Horizon colours for haze: three azimuths of the same tables the dome uses.
    const R = [0, Math.PI / 2, Math.PI].map(z => a.sample(a.ray, .03, z, [0, 0, 0]) as number[]), H = [0, Math.PI].map(z => a.sample(a.haze, .03, z, [0, 0, 0]) as number[]), k = ev * (1 - m.grey), gk = m.grey * .66 / Math.PI, nl = [.012, .015, .023].map(v => v * floor);
    const v3 = (f: (q: number) => number) => [f(0), f(1), f(2)] as const;
    setEnv(E.sun, this.dir.x, this.dir.y, this.dir.z, 1); setEnv(E.sky, this.sun.x, this.sun.y, this.sun.z, .85 * Math.max(this.golden, this.dusk));
    setEnv(E.r0, ...v3(q => R[1][q] * k + this.grey[q] * gk + nl[q]), 0); setEnv(E.r1, ...v3(q => R[0][q] * k + this.grey[q] * gk + nl[q]), 0); setEnv(E.r2, ...v3(q => R[2][q] * k + this.grey[q] * gk + nl[q]), 0);
    setEnv(E.m0, ...v3(q => (H[0][q] + H[1][q]) / 2 * k), 0); setEnv(E.m1, ...v3(q => (H[0][q] - H[1][q]) / 2 * k), 0);
    // Molecular haze is exaggerated about threefold: the map is 5 km across but should read like the whole valley.
    setEnv(E.rayleigh, 2.3e-5 + 2.2e-5 * mood, 5.0e-5 - .5e-5 * mood, 1.2e-4 - 5.6e-5 * mood, 0); // evenly at sunset: orange light through blue-hungry air comes out olive
    setEnv(E.haze, 2.4e-5 * m.haze * hazy * (1 + 2.4 * this.golden + 2.6 * mood), 1 / (420 - 250 * mood), base, .985); // low sun: a layer that lies in the valley and sets buildings apart
    setEnv(E.mood, mood, this.mood, Math.min(1, .05 / Math.max(.02, luma(this.sky))), (1 - smooth(-.05, .012, mu)) * (1 - m.grey) * smooth(-.24, -.14, mu)); // x: colours of the sky, y: the same whatever the weather, w: ground air in shadow, z: what a lamp adds to the ground compared with full night
    setEnv(E.ground, m.fog, 1 / m.fogTop, base, 0); const fl = (q: number) => (this.sky[q] * 1.05 + up * c[q] * .3) / Math.PI; setEnv(E.groundCol, fl(0), fl(1), fl(2), .8 * m.sun);
  }
}
