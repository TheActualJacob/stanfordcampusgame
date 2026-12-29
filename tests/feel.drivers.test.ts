/** Drivers with patience: a horn now and then, not for ever; they wait when somebody is at their door; and they find their way back to the car. */
import { describe, expect, it } from 'vitest'; import * as THREE from 'three'; import { headless } from './harness';
import buildings from '../src/world/buildings/index'; import vehicles from '../src/vehicles/index'; import characters from '../src/characters/index'; import player from '../src/player/index'; import fx from '../src/fx/index'; import ai from '../src/ai/index'; import type { Vehicle } from '../src/core/types';
/** Palm Drive with traffic, the climb played for real, and a car on its way to where the player stands. */
async function road() {
  const at: [number, number, number] = [84, -556, -1.3], t = await headless([fx, buildings, vehicles, characters, player, ai], { at, params: `at=${at.join(',')}&bodies=1` }), g = t.g; g.net.now = () => g.time.now; g.env.tod = 14; const traffic = (g.systems.get('ai') as any).traffic, me = g.player.char;
  const wait = async (s: number, f?: () => boolean | void) => { for (let i = 0; i < s * 20; i++) { t.run(.05); await t.flush(); if (f?.()) return true; } return false; }; await wait(12);
  const calm = () => [...traffic.cars.values()].filter((c: any) => c.mode === 'car' && c.mood === 'drive' && c.v.speed > 5 && c.person && c.v.spec.size[0] < 6 && c.v.pos.distanceTo(me.pos) < 220) as any[]; let car: any = null; await wait(40, () => { car = calm()[0]; return !!car; }); return { t, g, me, traffic, wait, car };
}
const ahead = (v: Vehicle, d: number) => new THREE.Vector3(v.pos.x + Math.cos(v.heading) * d, 0, v.pos.z + Math.sin(v.heading) * d);
describe('drivers', () => {
  it('honk a few times at somebody in the way and then leave it', async () => {
    const { g, me, wait, car } = await road(); expect(car).toBeTruthy(); const v = car.v as Vehicle, p = ahead(v, 17); p.y = g.map.height(p.x, p.z); me.teleport(p, v.heading + Math.PI); let was = false, taps = 0, on = 0; g.events.on('vehicleSpawn', () => {}); await wait(100, () => { me.teleport(p, v.heading + Math.PI); const h = v.controls.horn; if (h && !was) taps++; if (h) on += .05; was = h; }); expect(me.down).toBe(false); expect(taps).toBeGreaterThan(0); expect(taps).toBeLessThan(7); expect(on).toBeLessThan(5);
  }, 90000);
  it('wait for somebody at the door, get out on the other side and walk off annoyed, not hurt', async () => {
    const { t, g, me, traffic, wait, car } = await road(); expect(car).toBeTruthy(); const v = car.v as Vehicle, d = car.person, p = ahead(v, 14); p.y = g.map.height(p.x, p.z); me.teleport(p, v.heading + Math.PI); expect(await wait(12, () => v.speed < .3)).toBe(true); const s = v.doorPoint(0); me.teleport(s, v.heading + Math.PI / 2); g.player.camera.yaw = me.heading; await wait(.2); t.input.tap('enter'); expect(await wait(4, () => me.vehicle === v && !(me as any).trip)).toBe(true); expect(await wait(3, () => !d.vehicle)).toBe(true); expect(d.pos.distanceTo(v.pos)).toBeLessThan(4); expect(d.down).toBe(false); expect(traffic.cars.has(v)).toBe(false);
    let said = false; await wait(3, () => { said ||= /annoyed|point|shrug/.test(d.action ?? ''); }); expect(said).toBe(true); expect((t.log.knocked ?? []).some(e => e.char === d)).toBe(false); expect(t.errors).toEqual([]);
  }, 90000);
});
