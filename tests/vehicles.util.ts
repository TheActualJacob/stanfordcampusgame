/** Proving ground for the vehicle tests: real map locations, forced surfaces, and small driving robots. */
import * as THREE from 'three'; import { headless, loadMap, type Headless } from './harness'; import { WORLD } from '../src/core/mapdata'; import vehicles from '../src/vehicles/index'; import type { SystemFactory, Surface, Vehicle, VehicleRole } from '../src/core/types';
export const MPH60 = 26.8224;
/** 1.5 km with grades under 2% and no net climb (north-west edge of the map), heading along it. */ export const STRIP = { x: -2280, z: -2280, h: .3927, len: 1500 };
/** Proving ground: `ground()` levels the terrain here, 1 km along +X and 500 m across, so results do not depend on the map data. */ export const PAD = { x: 700, z: 700 };
function level() { const m = loadMap(), y = m.height(PAD.x, PAD.z), n = WORLD.n, over = (v: number, a: number, b: number) => Math.max(0, a - v, v - b); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const d = Math.hypot(over(WORLD.x0 + i * WORLD.cell, PAD.x - 200, PAD.x + 1000), over(WORLD.z0 + j * WORLD.cell, PAD.z - 250, PAD.z + 250)); if (d < 80) m.heights[j * n + i] += (y - m.heights[j * n + i]) * (1 - d / 80); } }
let levelled = false;
/** A real kerb-side street, and slopes of about 10%, 15%, 21% and 31%. */ export const SLOPES: [number, number][] = [[-2476, -796], [-1732, 1772], [-460, 1580], [548, 2276]];
export interface Ground { t: Headless; surface: Surface | null; spawn(id: string, x: number, z: number, h: number, role?: VehicleRole): Vehicle }
export async function ground(o: { surface?: Surface | null; extra?: SystemFactory[]; at?: [number, number] } = {}): Promise<Ground> {
  if (!levelled) { level(); levelled = true; }
  const t = await headless([vehicles, ...(o.extra ?? [])], { at: o.at ?? [STRIP.x, STRIP.z] }), r: Ground = { t, surface: o.surface === undefined ? 'asphalt' : o.surface, spawn: (id, x, z, h, role = 'traffic') => t.g.vehicles.spawn(id, { x, z }, h, { role }) }; const real = t.g.ground.surfaceAt; t.g.ground.surfaceAt = (x, z) => r.surface ?? real(x, z); return r;
}
/** Put controls at these values, leaving the rest at zero. */ export const press = (v: Vehicle, c: Partial<Vehicle['controls']> = {}) => Object.assign(v.controls, { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false, horn: false }, c);
/** Steer along a line through (x, z) with heading h. */
export function hold(v: Vehicle, x: number, z: number, h: number) { const off = -(v.pos.x - x) * Math.sin(h) + (v.pos.z - z) * Math.cos(h), e = Math.atan2(Math.sin(h - v.heading), Math.cos(h - v.heading)), k = Math.max(4, Math.abs(v.speed)); v.controls.steer = THREE.MathUtils.clamp((e * 1.1 - off * .9 / k) / Math.max(.05, v.steerLimit ?? .5) * .55, -1, 1) * (v.speed < -.3 ? -1 : 1); }
export const roll = (v: Vehicle) => { const r = new THREE.Vector3(0, 0, 1).applyQuaternion(v.quat); return Math.asin(THREE.MathUtils.clamp(-r.y, -1, 1)); };
export const upright = (v: Vehicle) => new THREE.Vector3(0, 1, 0).applyQuaternion(v.quat).y;
/** Standing start on the strip: seconds to a speed, then flat out, then a full stop. */
export function sprint(G: Ground, id: string, to: number, o: { top?: boolean; brakeFrom?: number; back?: boolean } = {}) {
  const { t, spawn } = G, s = o.back ? { x: STRIP.x + Math.cos(STRIP.h) * STRIP.len, z: STRIP.z + Math.sin(STRIP.h) * STRIP.len, h: STRIP.h + Math.PI } : STRIP, v = spawn(id, s.x, s.z, s.h); t.run(.5); press(v, { throttle: 1 }); let at = NaN, top = 0, maxOff = 0; const far = () => Math.hypot(v.pos.x - s.x, v.pos.z - s.z);
  const follow = () => { t.g.focus.copy(v.pos); hold(v, s.x, s.z, s.h); maxOff = Math.max(maxOff, Math.abs(-(v.pos.x - s.x) * Math.sin(s.h) + (v.pos.z - s.z) * Math.cos(s.h))); }; const secs = t.run(60, n => { follow(); top = Math.max(top, v.speed); if (!(at >= 0) && v.speed >= to) at = n; return (at >= 0 && !o.top) || far() > STRIP.len - 200; });
  let stop = NaN; if (o.brakeFrom) { if (v.speed < o.brakeFrom) t.run(40, () => { follow(); return v.speed >= o.brakeFrom!; }); else { press(v); t.run(60, () => { follow(); return v.speed <= o.brakeFrom!; }); } const p = v.pos.clone(); press(v, { brake: 1 }); t.run(15, () => { follow(); return v.speed < .2; }); stop = v.pos.distanceTo(p); } t.g.vehicles.remove(v); return { at, top, stop, secs, maxOff };
}
