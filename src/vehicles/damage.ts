/** Health, parts and what they do to handling. Impacts arrive as a velocity change in m/s, so numbers do not depend on mass. */
import * as THREE from 'three';
import { rng, type Rng } from '../core/rng';
import type { Game } from '../core/types';
import type { GlassId, LampId, PanelId, VehicleParts } from './contract';
import type { VehicleImpl } from './vehicle';

/** Impacts below this (m/s) leave no mark. */ export const SAFE_DV = 2.4;
/** An engine below this health overheats, and stops for good after this many seconds. */ const FIRE_AT = .1, FIRE_SECONDS = 9;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x), loc = new THREE.Vector3(), dirL = new THREE.Vector3(), qi = new THREE.Quaternion();
export const freshParts = (wheels: number): VehicleParts => ({ panels: { front: 0, rear: 0, left: 0, right: 0, top: 0 }, glass: { front: 0, rear: 0, left: 0, right: 0 }, lamps: { fl: false, fr: false, rl: false, rr: false }, wheels: Array.from({ length: wheels }, () => ({ bent: 0, flat: false })), smoke: 0, fire: false, fireTime: 0, flame: false, hood: 0, lost: -1, horn: false, steam: 0, version: 0 });
/** Fraction of health lost by a family car for a velocity change: 8 m/s ≈ 13%, 13 ≈ 28%, 20 ≈ 54%, 30 ≈ 95%. */
export const impactDamage = (dv: number) => (dv <= SAFE_DV ? 0 : Math.pow((dv - SAFE_DV) / 28.5, 1.28));

/** Multipliers the simulations apply. */
export interface Handicap { power: number; brake: number; drag: number; /** steering pull, rad */ pull: number }

export class Damage {
  private r: Rng; private t = 0; private flameT = 0;
  constructor(private g: Game, private v: VehicleImpl) { this.r = rng(v.id * 7919 + 13); }

  /** Crash: visible part damage plus health. `dv` = velocity change vector (world), `at` = contact point (world). */
  impact(dv: THREE.Vector3, at: THREE.Vector3, amount: number, by: unknown) {
    const v = this.v, p = v.parts, s = dv.length(); if (v.wrecked || s <= SAFE_DV) return; qi.copy(v.quat).invert(); loc.copy(at).sub(v.pos).applyQuaternion(qi); dirL.copy(dv).multiplyScalar(-1 / s).applyQuaternion(qi); // direction the blow came from
    const [l, , w] = v.spec.size, k = s / v.rig.tune.tough, dent = clamp01((s - SAFE_DV) / 16 / Math.sqrt(v.rig.tune.tough)), side: PanelId = Math.abs(dirL.y) > .75 ? 'top' : Math.abs(dirL.x) / l > Math.abs(dirL.z) / w * .55 ? (dirL.x > 0 ? 'front' : 'rear') : dirL.z < 0 ? 'left' : 'right';
    p.panels[side] = clamp01(p.panels[side] + dent);
    if (side !== 'top') { const near = loc.z < 0 ? 'l' : 'r', end = side === 'front' ? 'f' : side === 'rear' ? 'r' : loc.x > 0 ? 'f' : 'r'; if (k > 4.5 && Math.abs(loc.x) > l * .3) { p.lamps[(end + near) as LampId] = true; if ((side === 'front' || side === 'rear') && (k > 9 || Math.abs(loc.z) < w * .15)) p.lamps[end + (near === 'l' ? 'r' : 'l') as LampId] = true; }
      if (k > 6.5 && !v.isTwo) { const g = side as GlassId, was = p.glass[g]; p.glass[g] = clamp01(was + (k - 5) / 9); if (was < .5 && p.glass[g] >= .5) this.g.fx.burst('glass', at, { count: 14 }); } }
    else if (k > 7) p.glass.front = clamp01(p.glass.front + .5);
    // the wheel nearest the blow
    if (k > 6) { let best = 0, d = 1e9; v.wheels.forEach((q, i) => { const e = Math.hypot(q.x - loc.x, q.z - loc.z); if (e < d) { d = e; best = i; } }); if (d < .9 + v.wheels[best].radius) { const q = p.wheels[best]; q.bent = clamp01(q.bent + (k - 5) / 14); if (k > 11 && this.r() < .45) q.flat = true; } }
    p.version++; this.lose(amount, at, by, true);
  }
  /** `staged`: a crash alone does not stop a healthy vehicle for good; it overheats first and can still be saved. */
  lose(amount: number, at: THREE.Vector3 | undefined, by: unknown, staged: boolean) {
    const v = this.v; if (v.wrecked || v.removed || !(amount > 0)) return; const was = v.health; amount /= v.mods.armour; let next = was - amount; if (staged && was > FIRE_AT * 1.5 && this.burns) next = Math.max(.05, next); v.health = clamp01(next);
    if (was - v.health > .003) this.g.events.emit('vehicleDamage', { vehicle: v, amount: was - v.health, pos: at, by }); this.refresh(); if (by !== undefined) v.lastHitBy = by; if (v.health <= 0) this.wreck(by);
  }
  private get burns() { const e = this.v.rig.tune.engine; return !this.v.isTwo && e !== 'human' || e === 'petrol'; }
  /** Derived state after any health change. */
  refresh() {
    const v = this.v, p = v.parts, h = v.handicap, hp = v.health, worn = clamp01((.6 - hp) / .55), smoke = this.burns ? clamp01((.45 - hp) / .38) * (v.wrecked ? 0 : 1) : 0;
    if (Math.abs(smoke - p.smoke) > .02 || (smoke === 0) !== (p.smoke === 0)) { p.smoke = smoke; p.version++; }
    if (!p.fire && !v.wrecked && this.burns && hp > 0 && hp < FIRE_AT) { p.fire = true; p.fireTime = FIRE_SECONDS; p.version++; }
    let bentL = 0, bentR = 0, bent = 0; for (let i = 0; i < v.wheels.length; i++) { const q = p.wheels[i], b = q.bent + (q.flat ? .8 : 0); bent += b; if (v.wheels[i].z < 0) bentL += b * (v.wheels[i].front ? 1 : .3); else bentR += b * (v.wheels[i].front ? 1 : .3); }
    h.power = v.wrecked ? 0 : 1 - .5 * worn; h.brake = 1 - .22 * worn; h.drag = 1 + .25 * (p.panels.front + p.glass.front * .4) + bent * .1; h.pull = Math.max(-.05, Math.min(.05, (bentR - bentL) * .022));
  }
  step(dt: number) {
    const v = this.v, p = v.parts; this.flames(dt); if (p.fire && !v.wrecked && !v.remote) { p.fireTime -= dt; v.health = Math.max(.001, Math.min(v.health, FIRE_AT * p.fireTime / FIRE_SECONDS)); if (p.fireTime <= 0) { v.health = 0; this.wreck(v.lastHitBy); return; } }
    if (v.rig.tune.kind !== 'car' || v.wrecked) return; // misfires
    if (p.smoke > .55) { this.t -= dt; if (this.t <= 0) { this.t = .5 + this.r() * 2.2; v.misfire = .12 + this.r() * .22; } }
  }
  /** Small flames from an overheating engine, far from everyone: they start with nobody within 18 m and go out before anybody is within 12. Rain puts them out, foam cools the engine. */
  private flames(dt: number) {
    const v = this.v, p = v.parts; if (!p.fire || v.wrecked) { p.flame = false; return; } if ((this.flameT -= dt) > 0) return; this.flameT = .1; if (this.g.env.wet > .35 || this.g.env.weather === 'rain') { p.flame = false; return; }
    const r = p.flame ? 15.5 : 18; for (const c of this.g.characters.all) { const q = c.vehicle ? c.vehicle.pos : c.pos; if (Math.hypot(q.x - v.pos.x, q.z - v.pos.z) < r + (c.vehicle ? Math.abs(c.vehicle.speed) * .5 : 0)) { p.flame = false; return; } } p.flame = true;
  }
  /** Zero health: it breaks down (breakdown.ts). Nobody is hurt and nothing nearby is touched. */
  wreck(by?: unknown) {
    const v = this.v, p = v.parts; if (v.wrecked) return; v.wrecked = true; v.health = 0; v.siren = false; v.alarm = 0; v.controls.horn = false; const hot = p.fire || this.burns; p.fire = p.flame = false; p.smoke = 0; p.version++; // white steam from here on: dark smoke would look like a fire
    this.refresh(); v.breakdown.start(hot);
    this.g.events.emit('vehicleWrecked', { vehicle: v, by });
  }
  repair() { const v = this.v; v.breakdown.stop(); const version = v.parts.version + 1; Object.assign(v.parts, freshParts(v.wheels.length), { version }); v.health = 1; v.wrecked = false; v.misfire = 0; v.lastHitBy = undefined; this.refresh(); }
  /** Health from the network: rebuild plausible part damage once, without counting it as a new crash. */
  fromNet(h: number) {
    const v = this.v; h = clamp01(h); if (Math.abs(h - v.health) < 1e-4) return; if (h > v.health + .2 && (v.wrecked || h > .95)) { this.repair(); v.health = h; this.refresh(); return; }
    const drop = v.health - h; v.health = h; if (drop > .02) { const p = v.parts, ids: PanelId[] = ['front', 'front', 'rear', 'left', 'right']; const s = this.r.pick(ids); p.panels[s] = clamp01(p.panels[s] + drop * 1.6); if (drop > .12 && s !== 'top') p.glass[s as GlassId] = 1; p.version++; } if (h <= 0) this.wreck(undefined); else this.refresh();
  }
}
