/** People around the player: no twins side by side, benches, circles, pairs, horns, staring, and back to what they did. */
import { describe, expect, it } from 'vitest'; import * as THREE from 'three'; import { headless } from './harness';
import buildings from '../src/world/buildings/index'; import props from '../src/world/props/index'; import vehicles from '../src/vehicles/index'; import characters from '../src/characters/index'; import player from '../src/player/index'; import ai from '../src/ai/index'; import type { Character } from '../src/core/types'; import type { Ped } from '../src/ai/peds/ped';
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), X = 933, Z = -860;
async function town(at: [number, number, number], tod = 12.9) { const t = await headless([buildings, props, vehicles, characters, player, ai], { at }), g = t.g; g.net.now = () => g.time.now; g.env.tod = tod; const people = (g.systems.get('ai') as any).people; return { t, g, people, peds: people.peds as Map<Character, Ped>, wait: async (s: number, f?: () => boolean | void) => { for (let i = 0; i < s * 10; i++) { t.run(.1); await t.flush(); if (f?.()) return true; } return false; } }; }
/** An empty car park with only the people a test puts there. */
async function empty() { const w = await town([X, Z, 0]); w.g.ai.enabled = false; await w.wait(1); for (const c of [...w.peds.keys()]) w.people.remove(c); for (const v of [...w.g.vehicles.all]) w.g.vehicles.remove(v); await w.wait(.2); return w; }
const base = (c: Character) => (c as any).model.base as string, sits = (c: Character) => c.data.sits as { x: number; z: number; h: number; t: number; to: number } | undefined;

describe('people', () => {
  it('fill the campus without twins next to each other, and sit, chat and walk together', async () => {
    const w = await town([160, 330, 0]); await w.wait(25); let twins = 0, n = 0; const list = [...w.peds.keys()]; for (const a of list) { n++; if (list.some(b => b !== a && base(a) === base(b) && a.pos.distanceTo(b.pos) < 5)) twins++; } expect(n).toBeGreaterThan(30); expect(twins / n).toBeLessThan(.08);
    expect(list.some(c => c.action === 'talk')).toBe(true); for (const c of list) { expect(c.pos.y - w.g.map.height(c.pos.x, c.pos.z), `${c.action} at ${c.pos.x.toFixed(0)},${c.pos.z.toFixed(0)}`).toBeLessThan(2); expect(base(c)).not.toBe(base(w.g.player.char)); } // nobody on a roof expect(w.t.errors).toEqual([]);
  }, 60000);
  it('sit on the bench that is really there: on the seat, facing away from its back, and get up to the front of it', async () => {
    const w = await empty(), { g } = w; g.props.place('bench', X + 6, Z, 2.1); await w.wait(.6); expect(w.people.social.spawnSitting({ x: X + 6, z: Z, kind: 'bench' }, () => true)).toBe(true); expect(w.people.social.spawnSitting({ x: X + 6, z: Z, kind: 'bench' }, () => true)).toBe(true); expect(w.people.social.spawnSitting({ x: X + 6, z: Z, kind: 'bench' }, () => true)).toBe(false); // two seats
    await w.wait(3); for (const c of w.peds.keys()) { const dx = c.pos.x - X - 6, dz = c.pos.z - Z, f = dx * Math.cos(2.1) + dz * Math.sin(2.1), r = -dx * Math.sin(2.1) + dz * Math.cos(2.1); expect(Math.abs(f)).toBeLessThan(.12); expect(Math.abs(Math.abs(r) - .44)).toBeLessThan(.05); expect(Math.abs(wrap(c.heading - 2.1))).toBeLessThan(.05); expect(c.action).toBe('sit'); expect(Math.abs(c.pos.y - g.map.height(c.pos.x, c.pos.z))).toBeLessThan(.08); }
    const [c, p] = [...w.peds][0]; p.complain(X, Z, 1); expect(await w.wait(1.2, () => !sits(c))).toBe(true); const f = (c.pos.x - X - 6) * Math.cos(2.1) + (c.pos.z - Z) * Math.sin(2.1); expect(f).toBeGreaterThan(.4); // and afterwards back to the bench
    expect(await w.wait(12, () => c.action === 'sit' && sits(c)?.t === 1)).toBe(true);
  }, 60000);
  it('talk in a circle, everybody facing the middle and looking at whoever speaks', async () => {
    const w = await empty(); let tries = 0; while (w.peds.size < 3 && tries++ < 20) { for (const c of [...w.peds.keys()]) w.people.remove(c); w.people.social.gather(X + 8, Z, () => true); } await w.wait(4); const list = [...w.peds.keys()]; expect(list.length).toBeGreaterThanOrEqual(3); for (const c of list) { expect(Math.abs(wrap(Math.atan2(Z - c.pos.z, X + 8 - c.pos.x) - c.heading))).toBeLessThan(.25); for (const o of list) if (o !== c) expect(o.pos.distanceTo(c.pos)).toBeGreaterThan(.55); } expect(list.filter(c => c.action === 'talk').length).toBe(1);
    const speakers = new Set<Character>(); await w.wait(25, () => { for (const c of list) if (c.action === 'talk') speakers.add(c); }); expect(speakers.size).toBeGreaterThan(1);
  }, 60000);
  it('walk side by side and stay together', async () => {
    const w = await town([160, 330, 0]); w.g.ai.enabled = false; await w.wait(1); for (const c of [...w.peds.keys()]) w.people.remove(c); const e = w.g.map.nearestEdge(160, 330, 1 << 7 | 1 << 8 | 1 << 11 | 1 << 13, 60)!, a = w.people.make(e.x, e.z, e.heading) as Ped; a.rejoin(); w.people.social.together(a); const b = [...w.peds.values()].find(p => p !== a)!; let far = 0, n = 0, crab = 0; await w.wait(25, () => { if (a.state !== 'walk') return; n++; const d = a.c.pos.distanceTo(b.c.pos); far += +(d > 1.9); const v = b.c.vel, s = Math.hypot(v.x, v.z); if (s > .5 && Math.abs(wrap(Math.atan2(v.z, v.x) - b.c.heading)) > .8) crab++; }); expect(n).toBeGreaterThan(50); expect(far / n).toBeLessThan(.12); expect(crab / n).toBeLessThan(.05);
  }, 60000);
  it('make room for a horn, and the others only look', async () => {
    const w = await empty(), { g } = w, me = g.player.char, v = g.vehicles.spawn('sedan', { x: X, z: Z }, 0, { role: 'player' }); await g.characters.board(me, v, 0, { instant: true }); const front = w.people.make(X + 7, Z + .3, 0) as Ped, side = w.people.make(X + 4, Z + 6, 0) as Ped; for (const p of [front, side]) p.settle('idleLook', 60, 0); await w.wait(.5); const z0 = front.c.pos.z, s0 = side.c.pos.clone(); w.t.input.hold('horn'); await w.wait(.3); w.t.input.hold('horn', false); await w.wait(1.2); expect(front.c.pos.z - z0).toBeGreaterThan(.6); expect(side.c.pos.distanceTo(s0)).toBeLessThan(.2); expect(w.t.log.knocked ?? []).toEqual([]);
  }, 60000);
  it('turn to a player who stands in front of them, and back when he goes', async () => {
    const w = await empty(), me = w.g.player.char, p = w.people.make(X + 5, Z, 1.57) as Ped; p.settle('idleLook', 60, 1.57); await w.wait(.4); me.teleport(new THREE.Vector3(X + 3.4, w.g.map.height(X + 3.4, Z), Z), 0); await w.wait(2.2); expect(Math.abs(wrap(p.c.heading - Math.PI))).toBeLessThan(.35); me.teleport(new THREE.Vector3(X - 6, w.g.map.height(X - 6, Z), Z), Math.PI); await w.wait(2); expect(Math.abs(wrap(p.c.heading - 1.57))).toBeLessThan(.2);
  }, 60000);
});
