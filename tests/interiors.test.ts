/** Rooms: go in, walk about, use things, come out where the door is; nothing is left behind. */
import * as THREE from 'three'; import { beforeAll, describe, expect, it } from 'vitest'; import { headless, type Headless } from './harness';
import characters from '../src/characters/index'; import player from '../src/player/index'; import interiors from '../src/interiors/index'; import vehicles from '../src/vehicles/index'; import { ENTRIES } from '../src/interiors/doors'; import { ROOMS } from '../src/interiors/rooms/index';

const settle = async (t: Headless, s = .5) => { for (let i = 0; i < 12; i++) { t.run(s / 12); await t.flush(); } };
const go = async (t: Headless, p: Promise<unknown>) => { let done = false; void p.then(() => (done = true)); for (let i = 0; i < 400 && !done; i++) { t.run(1 / 30); await t.flush(); } expect(done).toBe(true); };
describe.each(Object.keys(ENTRIES))('room %s', id => {
  let t: Headless; const d = ENTRIES[id].door; beforeAll(async () => { t = await headless([vehicles, characters, player, interiors], { at: [d.x + Math.cos(d.heading) * 2, d.z + Math.sin(d.heading) * 2, d.heading] }); await settle(t); });
  const local = () => t.g.player.char.pos.clone().sub(t.g.interiors.room!.origin);
  it('lets the player in, holds him, and brings him back to the door', async () => {
    const before = [...t.g.characters.all].length, g = t.g; await go(t, g.interiors.enter(id)); expect(g.interiors.current).toBe(id); await settle(t, 1); const P = g.interiors.room!.plan, p = local(); expect(p.distanceTo(new THREE.Vector3(...P.spawn))).toBeLessThan(.4); expect(Math.abs(p.y - P.spawn[1])).toBeLessThan(.1); expect(g.player.locked).toBe(false);
    // push against every wall: nobody leaves the box, falls or climbs out
    for (let k = 0; k < 8; k++) { g.player.camera.yaw = k * Math.PI / 4; t.input.moveY = 1; t.run(2.2); t.input.moveY = 0; const q = local(), [a, b] = P.box; expect(q.x, `yaw ${k}`).toBeGreaterThan(a[0] - .05); expect(q.x).toBeLessThan(b[0] + .05); expect(q.z).toBeGreaterThan(a[2] - .05); expect(q.z).toBeLessThan(b[2] + .05); expect(q.y).toBeGreaterThan(a[1] - .05); const cam = g.camera.position.clone().sub(g.interiors.room!.origin); for (const [v, lo, hi] of [[cam.x, a[0], b[0]], [cam.y, a[1], b[1]], [cam.z, a[2], b[2]]]) { expect(v, `camera, yaw ${k}`).toBeGreaterThan(lo + .08); expect(v, `camera, yaw ${k}`).toBeLessThan(hi - .08); } }
    await go(t, g.interiors.exit()); expect(g.interiors.current).toBe(null); await settle(t, .5); const o = g.player.char.pos; expect(Math.hypot(o.x - d.x, o.z - d.z)).toBeLessThan(3.5); expect(o.y).toBeGreaterThan(0); expect([...g.characters.all].length).toBe(before); expect(t.errors).toEqual([]);
  }, 60000);
});
describe('room files', () => {
  it.each(ROOMS.map(r => r.id))('%s keeps to its budget and is the same every time', id => {
    const f = ROOMS.find(r => r.id === id)!, a = f.build(), b = f.build(); expect(a.mesh.P.length).toBe(b.mesh.P.length); expect(a.mesh.P.slice(0, 3000)).toEqual(b.mesh.P.slice(0, 3000)); expect(a.mesh.tris).toBeLessThan(150000); expect(a.mesh.P.every(Number.isFinite)).toBe(true); expect(a.mesh.N.every(Number.isFinite)).toBe(true);
    const [lo, hi] = a.box; for (const s of a.spots) { expect(s.at[0], s.id).toBeGreaterThan(lo[0] - .5); expect(s.at[0], s.id).toBeLessThan(hi[0] + .5); expect(s.label.length).toBeLessThan(32); }
  });
});
