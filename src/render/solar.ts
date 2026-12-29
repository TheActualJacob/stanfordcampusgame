import * as THREE from 'three';
/** Sun and moon paths for Stanford (37.4 N). World axes: +X east, +Y up, +Z south. */
const LAT = THREE.MathUtils.degToRad(37.43), RAD = Math.PI / 180;
/** Mid September: a high sun at noon and evenings long enough to enjoy. */
export const DECLINATION = 6 * RAD;
export const SOLAR_NOON = 12.5;
/**
 * Hour angle (degrees) by hours from noon. Real is a steady 15 per hour; here the low sun lingers, so golden hour runs from about 16:30
 * to sunset at 18:40 and 19:30 is deep blue hour. Symmetric, so 7:00 is early golden light.
 */
const HOURS = [0, 3.4, 4.5, 5.4, 6.15, 7, 12], ANGLE = [0, 63, 77, 86.5, 94, 103, 180];
const slope = (i: number) => (i === 0 || i === HOURS.length - 1 ? 15.5 : ((ANGLE[i + 1] - ANGLE[i]) / (HOURS[i + 1] - HOURS[i]) + (ANGLE[i] - ANGLE[i - 1]) / (HOURS[i] - HOURS[i - 1])) / 2);
export function hourAngle(tod: number): number {
  let h = ((tod - SOLAR_NOON + 36) % 24) - 12; const s = Math.sign(h) || 1; h = Math.abs(h); let i = 0; while (i < HOURS.length - 2 && h > HOURS[i + 1]) i++;
  const w = HOURS[i + 1] - HOURS[i], t = (h - HOURS[i]) / w, t2 = t * t, t3 = t2 * t; return s * RAD * ((2 * t3 - 3 * t2 + 1) * ANGLE[i] + (t3 - 2 * t2 + t) * w * slope(i) + (3 * t2 - 2 * t3) * ANGLE[i + 1] + (t3 - t2) * w * slope(i + 1));
}
const place = (ha: number, dec: number, out: THREE.Vector3) => { const sd = Math.sin(dec), cd = Math.cos(dec), sl = Math.sin(LAT), cl = Math.cos(LAT), ch = Math.cos(ha), sh = Math.sin(ha); return out.set(-cd * sh, sd * sl + cd * cl * ch, -(sd * cl - cd * sl * ch)).normalize(); };
export const sunDirection = (tod: number, out: THREE.Vector3) => place(hourAngle(tod), DECLINATION, out);
/** A waxing gibbous moon that rises in the east around sunset and is high by 23:00. */
export const moonDirection = (tod: number, out: THREE.Vector3) => place((tod - SOLAR_NOON - 10.6) * 15 * RAD, 12 * RAD, out);
/** Rotation of the star field about the celestial pole. */
export const poleAxis = new THREE.Vector3(0, Math.sin(LAT), -Math.cos(LAT));
export const starAngle = (tod: number) => (tod / 24) * Math.PI * 2;
