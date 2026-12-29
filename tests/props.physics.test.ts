/** Props in the running game: solid when still, flying when hit, tidy afterwards. */
import { describe, expect, it } from 'vitest'; import * as THREE from 'three'; import { headless } from './harness'; import vehicles from '../src/vehicles/index'; import characters from '../src/characters/index'; import ground from '../src/world/ground/index'; import props from '../src/world/props/index'; import type { Vehicle } from '../src/core/types';
const X = 930, Z = -860; type Api = { stats(): any; phys: any; plan: any; kinds: string[] };
async function world(at: [number, number, number?] = [X, Z], more: any[] = []) { const t = await headless([ground, vehicles, ...more, props], { at }), api = t.g.props as unknown as Api; await t.flush(); t.run(.3); await settle(t, api); return { t, g: t.g, api }; }
/** Run until every wanted chunk has been laid out. */
async function settle(t: any, api: Api) { for (let i = 0; i < 400; i++) { t.run(1 / 60); await t.flush(); if (i > 20 && !api.stats().jobs) break; } t.run(.5); }
/** A car that holds its speed down a line at heading h. */
function drive(g: any, spec: string, x: number, z: number, h: number, speed: number, o: any = {}): Vehicle { const v = g.vehicles.spawn(spec, { x, z }, h, o) as Vehicle; v.body.setLinvel({ x: Math.cos(h) * speed, y: 0, z: Math.sin(h) * speed }, true); v.controls.throttle = 1; return v; }
const first = (g: any, re: RegExp) => Object.keys(g.vehicles.specs).find(k => re.test(k) || re.test(g.vehicles.specs[k].cls))!;

describe('props in the world', () => {
  it('stands still until touched and carries a collider near the player', async () => { const { t, g, api } = await world(); g.props.place('bin', X + 6, Z); g.props.place('signal_cabinet', X + 6, Z + 5); t.run(1); const s = api.stats(); expect(s.live).toBe(0); expect(s.near).toBeGreaterThanOrEqual(2); const y = g.map.height(X + 6, Z), hit = g.physics.raycast({ x: X, y: y + .5, z: Z } as any, { x: 1, y: 0, z: 0 } as any, 12, 0xffff); expect((hit as any)?.tag?.name ?? 'none').toBe('waste_bin'); expect(t.errors).toEqual([]); });

  it('lets a car plough through light things without stopping, and tells the game', async () => {
    const { t, g, api } = await world(), car = first(g, /sedan/), v = drive(g, car, X - 14, Z, 0, 13); for (let i = 0; i < 6; i++) g.props.place(['cone', 'bin', 'cafe_chair', 'cone', 'sandwich_board', 'cone'][i], X + i * 2.2, Z + (i % 2 ? .4 : -.4)); let top = 0, low = 99; t.run(2.6, () => { for (const l of api.phys.live.values()) top = Math.max(top, l.b.y - g.map.height(l.b.x, l.b.z)); if (v.pos.x > X && v.pos.x < X + 14) low = Math.min(low, Math.hypot(v.vel.x, v.vel.z)); });
    const hits = (t.log.propHit ?? []) as any[]; expect(hits.length).toBeGreaterThanOrEqual(5); expect(hits.every(h => h.by === v && Number.isFinite(h.pos.x))).toBe(true); expect(new Set(hits.map(h => h.kind))).toContain('cone'); expect(top).toBeGreaterThan(.6); expect(top).toBeLessThan(9); expect(low).toBeGreaterThan(8.5); expect(v.health).toBeGreaterThan(.9);
  });

  it('snaps a street light when hit fast, but not when nudged', async () => {
    const { t, g, api } = await world(), car = first(g, /sedan/); g.props.place('lamp_cobra', X + 4, Z); g.props.place('lamp_cobra', X + 4, Z + 20); t.run(.4); const a = drive(g, car, X - 1, Z, 0, 3); a.controls.throttle = 0; t.run(1.5); expect(api.stats().live).toBe(0); expect(a.pos.x).toBeLessThan(X + 3.6); drive(g, car, X - 14, Z + 20, 0, 22); t.run(1.6); expect(api.stats().live).toBe(1); const p = [...api.phys.live.keys()][0]; expect(p.k.id).toBe('lamp_cobra'); expect(p.lamp.on).toBe(false);
  });

  it('stops a car at heavy things', async () => { const { t, g, api } = await world(), v = drive(g, first(g, /sedan/), X - 14, Z, 0, 12); g.props.place('transformer_box', X + 3, Z); t.run(2.5); expect(v.pos.x).toBeLessThan(X + 3); expect(api.stats().live).toBe(0); });

  it('makes a broken hydrant spray for a while, then stops', async () => {
    const { t, g } = await world(); const made: any[] = [], puddles: any[] = []; g.fx = { ...g.fx, emitter: (k: string, p: any, o: any) => { const e = { k, pos: p.clone(), dir: new THREE.Vector3(), rate: o.rate, off: false, stop() { e.off = true; } }; made.push(e); return e; }, decal: (k: string) => { puddles.push(k); } } as any; g.props.place('hydrant', X + 4, Z); t.run(.4); const v = drive(g, first(g, /sedan/), X - 12, Z, 0, 14); t.run(3); v.controls.throttle = 0; v.controls.brake = 1; expect(made.length).toBe(1); expect(made[0].k).toBe('water'); expect(made[0].off).toBe(false); expect((t.log.propHit as any[]).some(h => /hydrant/.test(h.kind))).toBe(true); t.run(45); expect(made[0].off).toBe(true); expect(puddles.length).toBeGreaterThan(3);
  }, 30000);

  it('tidies up once nobody is looking and puts the thing back when far away', async () => {
    const { t, g, api } = await world(); g.camera.position.set(X - 60, 40, Z); g.camera.lookAt(X - 200, 0, Z); g.camera.updateMatrixWorld(); g.props.place('bin', X + 4, Z); t.run(.3); const v = drive(g, first(g, /sedan/), X - 12, Z, 0, 14); t.run(2.4); g.vehicles.remove(v); expect(api.stats().live).toBe(1); const p = [...api.phys.live.keys()][0]; t.run(50); expect(api.stats().live).toBe(0); expect(p.gone).toBe(true); g.focus.set(X - 260, g.map.height(X - 260, Z), Z); t.run(2); g.focus.set(X, g.map.height(X, Z), Z); t.run(2); expect(p.gone).toBe(false); expect(p.cols?.length).toBeGreaterThan(0);
  }, 30000);

  it('lets a vehicle drive up a ramp and leave the ground', async () => { const { t, g } = await world(); g.props.place('ramp', X, Z, 0); t.run(.5); const v = drive(g, first(g, /sedan/), X - 16, Z, 0, 17); let high = 0; t.run(3, () => { high = Math.max(high, v.pos.y - g.map.height(v.pos.x, v.pos.z)); }); expect(v.pos.x).toBeGreaterThan(X + 6); expect(high).toBeGreaterThan(.9); });

  it('is knocked over by someone running into it', async () => { const { t, g, api } = await world([X, Z], [characters]); const c = g.characters.spawn({ kind: 'player', pos: new THREE.Vector3(X, g.map.height(X, Z), Z), heading: 0 } as any); g.props.place('cone', X + 3, Z); t.run(.5); let n = 0; t.run(2, () => { c.move(5, 0); n = Math.max(n, api.stats().live); }); expect(c.pos.x).toBeGreaterThan(X + 1); expect(n).toBe(1); });

  it('place() returns something that really goes away', async () => { const { t, g, api } = await world(); const n0 = api.stats().count, near = api.stats().near, h = ['cone', 'barrier', 'arch', 'ramp', 'crate', 'hay', 'checkpoint'].map((k, i) => g.props.place(k, X + i * 6, Z + 8, .4)); t.run(.6); expect(api.stats().count).toBe(n0 + 7); expect(api.stats().near).toBeGreaterThan(near + 4); for (const q of h) q.remove(); for (const q of h) q.remove(); t.run(.3); expect(api.stats().count).toBe(n0); expect(api.stats().near).toBe(near); expect(() => g.props.place('no such thing', X, Z).remove()).not.toThrow(); });

  it('streams a busy part of campus without leaking or stalling', async () => { const { t, g, api } = await world([20, 120]); const a = api.stats(); expect(a.count).toBeGreaterThan(1500); expect(a.near).toBeGreaterThan(40); expect(a.live).toBe(0); const walk = [[300, 300], [700, -300], [-300, -200], [20, 120]]; let worst = 0; for (const [x, z] of walk) { g.focus.set(x, g.map.height(x, z), z); for (let i = 0; i < 90; i++) { const q = performance.now(); g.systems.get('props')!.update!(1 / 60); g.systems.get('props')!.fixed!(1 / 60); worst = Math.max(worst, performance.now() - q); await t.flush(); } await settle(t, api); } const b = api.stats(); expect(b.count).toBe(a.count); expect(b.chunks).toBe(a.chunks); if (process.env.STATS) console.log('stream', a, b, 'worst ms', worst); expect(t.errors).toEqual([]); }, 60000);
});
