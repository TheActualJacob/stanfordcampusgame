import fs from 'node:fs'; import * as THREE from 'three'; import { beforeAll, describe, expect, it } from 'vitest';
import { headless } from './harness'; import { G, groups } from '../src/core/physics'; import characters from '../src/characters/index'; import vehicles from '../src/vehicles/index';
import { Animator, type Drive } from '../src/characters/anim/animator'; import { ClipBank, gunzip } from '../src/characters/rig/pack'; import { B, REST } from '../src/characters/rig/skeleton';
import type { Person } from '../src/characters/person';

const at: [number, number, number] = [-62, -330, 0], V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const world = async (...more: any[]) => { const t = await headless([...more, characters], { at }); t.run(.1); return { t, g: t.g, spawn: (dx = 0, dz = 0, o: any = {}) => t.g.characters.spawn({ kind: 'npc', pos: { x: at[0] + dx, z: at[1] + dz }, heading: 0, look: 'cardinal-tee', ...o }) as Person }; };

describe('moving', () => {
  it('reaches the asked speed and stops again', async () => { const { t, spawn } = await world(), c = spawn(); for (let i = 0; i < 120; i++) { c.move(3, 0); t.run(1 / 60); } expect(Math.hypot(c.vel.x, c.vel.z)).toBeGreaterThan(2.6); for (let i = 0; i < 60; i++) { c.move(0, 0); t.run(1 / 60); } expect(Math.hypot(c.vel.x, c.vel.z)).toBeLessThan(.05); });
  it('climbs kerbs and steps but not walls', async () => { const { t, g, spawn } = await world(), c = spawn(), R = g.physics.R, box = (x: number, h: number) => { const y = g.map.height(at[0] + x, at[1]), b = g.physics.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(at[0] + x, y + h / 2 - .15, at[1])); g.physics.tag(g.physics.world.createCollider(R.ColliderDesc.cuboid(1.5, h / 2 + .15, 3).setCollisionGroups(groups(G.STATIC)), b), { kind: 'building' } as any); }; box(3, .25); box(9, .75); for (let i = 0; i < 110; i++) { c.move(2, 0); t.run(1 / 60); } expect(Math.abs(c.pos.y - g.map.height(at[0] + 3, at[1]) - .25)).toBeLessThan(.05); for (let i = 0; i < 150; i++) { c.move(2, 0); t.run(1 / 60); } expect(c.pos.x - at[0]).toBeGreaterThan(5); for (let i = 0; i < 200; i++) { c.move(2, 0); t.run(1 / 60); } expect(c.pos.x - at[0]).toBeLessThan(7.4); });
  it('never falls through the ground', async () => { const { t, g, spawn } = await world(); const cs = Array.from({ length: 30 }, (_, i) => spawn((i % 6) * 9 - 20, (i / 6 | 0) * 9 - 20)); let worst = 9; for (let s = 0; s < 900; s++) { cs.forEach((c, i) => { if (s % 90 === 0) c.data.h = i + s; c.move(Math.cos(c.data.h) * 5.5, Math.sin(c.data.h) * 5.5); if ((s + i * 7) % 200 === 0) c.jump(); }); t.run(1 / 60); for (const c of cs) worst = Math.min(worst, c.pos.y - g.map.height(c.pos.x, c.pos.z)); } expect(worst).toBeGreaterThan(-.35); }, 60000);

  it('climbs stairs at every pace', async () => { for (const speed of [.8, 1.4, 3.2]) { const { t, g, spawn } = await world(), c = spawn(), R = g.physics.R, y = g.map.height(at[0] + 1.5, at[1]); for (let i = 0; i < 6; i++) { const top = .17 * (i + 1), b = g.physics.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(at[0] + 3 + i * .3, y + top / 2 - .2, at[1])); g.physics.tag(g.physics.world.createCollider(R.ColliderDesc.cuboid(1.5, top / 2 + .2, 3).setCollisionGroups(groups(G.STATIC)), b), { kind: 'building' } as any); } for (let i = 0; i < 60 * 8 && c.pos.x < at[0] + 3.6; i++) { c.move(speed, 0); t.run(1 / 60); } expect(c.pos.y - y).toBeGreaterThan(.95); } });
  it('swims across a pool, whose water the terrain has no hole for, and walks out of it', async () => {
    const { t, g, spawn } = await world(), c = spawn(), y = g.map.height(at[0] + 5, at[1]) + .15; g.ground.waterAt = (x: number) => (x > at[0] + 2 && x < at[0] + 8 ? { y, depth: 1.5 } : null); let swam = 0, low = 9, fast = 0;
    for (let i = 0; i < 60 * 9; i++) { c.move(3, 0); t.run(1 / 60); c.place(1); low = Math.min(low, c.pos.y - g.map.height(c.pos.x, c.pos.z)); if (c.swimming) { swam++; if (swam > 40) { expect(Math.abs(c.drive.y - y)).toBeLessThan(.06); fast = Math.max(fast, Math.hypot(c.vel.x, c.vel.z)); } } }
    expect(swam).toBeGreaterThan(90); expect(fast).toBeLessThan(2.6); expect(low).toBeGreaterThan(-.1); expect(c.pos.x - at[0]).toBeGreaterThan(9); expect(c.swimming).toBe(false); expect(Math.abs(c.drive.y - c.pos.y)).toBeLessThan(.02);
  });
  it('leaves a carried person to whoever carries them, and lets go without stored-up falling speed', async () => {
    const { t, g, spawn } = await world(), c = spawn(0, 0, { kind: 'player' }), lands: number[] = []; g.events.on('land', (e: any) => lands.push(e.speed)); t.run(.3); c.data.carried = true; const y = c.pos.y; let x = c.pos.x;
    for (let i = 0; i < 120; i++) { t.run(1 / 60); c.vel.set(6, .5, 0); c.pos.x = x += .1; c.pos.y = y + 1 + i / 120; expect(c.grounded).toBe(false); } expect(c.pos.x).toBeCloseTo(x, 5); expect(lands.length).toBe(0); c.pos.y = g.map.height(c.pos.x, c.pos.z) + .5; c.data.carried = false; t.run(1.5); expect(c.grounded).toBe(true); expect(Math.max(0, ...lands)).toBeLessThan(4.5);
  });
  it('ends a roll early when dizzy', async () => { const { t, spawn } = await world(), c = spawn(0, 0, { kind: 'player' }); t.run(.3); expect(c.dodge(V(1, 0, 0), 'dive')).toBe(true); t.run(.3); c.data.dizzy = true; t.run(.2); expect(c.action).toBe('dive'); t.run(.25); expect(c.action).toBe(null); expect(c.evade).toBe(null); c.place(1); expect(c.drive.spent).toBe(true); });
});

describe('players falling over', () => {
  it('go limp, land on the ground and stand up again', async () => { const { t, g, spawn } = await world(), c = spawn(0, 0, { kind: 'player' }); c.knock(V(6, 4, 1), 2.5); expect(c.down).toBe(true); expect(c.doll).toBeTruthy(); let low = 9; for (let i = 0; i < 60 * 7 && c.down; i++) { t.run(1 / 60); low = Math.min(low, c.pos.y - g.map.height(c.pos.x, c.pos.z)); } expect(c.down).toBe(false); expect(c.doll).toBeNull(); expect(low).toBeGreaterThan(-.4); expect(Math.abs(c.pos.y - g.map.height(c.pos.x, c.pos.z))).toBeLessThan(.2); });
  it('limits how many bodies are simulated', async () => { const { t, g, spawn } = await world(); for (let i = 0; i < 16; i++) spawn((i % 4) * 2, (i >> 2) * 2, { kind: 'player' }).knock(V(2, 2, 0), 5); t.run(.5); const n = [...g.characters.all].filter(c => (c as Person).doll).length; expect(n).toBeGreaterThan(2); expect(n).toBeLessThanOrEqual(10); });
  it('sit down when out of breath, and get up when told to', async () => { const { t, spawn } = await world(), c = spawn(0, 0, { kind: 'player' }), d = spawn(4, 0, { kind: 'player' }); c.hurt(500, null, V(1, 0, 0)); d.knock(V(3, 3, 0)); d.hurt(500); expect(c.dead && c.down && !c.doll).toBe(true); t.run(6); for (const p of [c, d]) { expect(p.down && p.dead).toBe(true); expect(p.doll).toBeNull(); expect(p.grounded).toBe(true); } c.dead = c.down = false; c.health = 100; c.move(1.5, 0); const x = c.pos.x; t.run(3); expect(c.down).toBe(false); expect(c.pos.x - x).toBeGreaterThan(1); });
});

describe('everybody else', () => {
  /** Drives a car along +X through (0, 0) at `v` m/s, starting `lead` metres short of it. Returns how long `c` spent inside its outline. */
  const drive = async (v: number, lead: number, side: number, act: (c: Person, eta: number) => void) => {
    const { t, g, spawn } = await world(vehicles), c = spawn(), car = g.vehicles.spawn('sedan', { x: at[0] - lead, z: at[1] - side }, 0) as any; t.run(.1); let under = 0, off = 0; const [l, , w] = car.spec.size;
    for (let i = 0; i < 60 * 3.5; i++) { car.body.setLinvel({ x: v, y: car.vel.y, z: 0 }, true); act(c, (c.pos.x - car.pos.x - l / 2) / v); t.run(1 / 60); const dx = c.pos.x - car.pos.x, dz = c.pos.z - car.pos.z; if (Math.abs(dx) < l / 2 - .1 && Math.abs(dz) < w / 2 - .1) under += 1 / 60; if (c.down) off += 1 / 60; } return { c, under, off };
  };
  it('jump clear within 0.6 s, and say no when they cannot', async () => {
    const { t, spawn } = await world(), c = spawn(), z = c.pos.z; expect(c.dodge(V(0, 0, 1), 'dive')).toBe(true); expect(c.dodge(V(0, 0, 1), 'dive')).toBe(false); t.run(.6); expect(c.pos.z - z).toBeGreaterThan(2.2); expect(c.down).toBe(false); t.run(1); expect(c.evade).toBeNull(); const y = c.pos.z; c.move(1.4, 0); t.run(1); expect(Math.abs(c.pos.z - y)).toBeLessThan(.3);
    const s = spawn(6), q = s.pos.z; expect(s.dodge(V(0, 0, -1), 'step')).toBe(true); t.run(.6); expect(q - s.pos.z).toBeGreaterThan(1); s.jump(); t.run(.1); expect(s.dodge(V(0, 0, 1), 'dive')).toBe(false);
  });
  it('are never limp or left lying: over, up within 2 s, brush it off and complain', async () => { const { t, spawn } = await world(); for (const v of [V(6, 4, 1), V(-5, 2, 0), V(0, 3, 9)]) { const c = spawn(); const p = c.pos.clone(); c.knock(v, 5); expect(c.down).toBe(true); expect(c.doll).toBeNull(); let s = 0; for (; c.down && s < 5; s += 1 / 60) t.run(1 / 60); expect(s).toBeLessThan(2); expect(c.action).toBe('annoyed'); expect(c.pos.distanceTo(p)).toBeGreaterThan(1.4); c.hurt(500); expect(c.dead || c.down).toBe(false); expect(c.health).toBeGreaterThan(0); } });
  it('never end up under a car', async () => {
    for (const v of [6, 14, 28]) for (const side of [0, .5, -.7]) { const { under, off } = await drive(v, v * .5 + 4, side, () => {}); expect(under, `hit at ${v} m/s, ${side} m off centre`).toBeLessThan(.09); expect(off).toBeLessThan(2.2); }
    for (const v of [10, 22]) { let went = false; const { under, off } = await drive(v, v * 1.5 + 4, .3, (c, eta) => { if (!went && eta < .9) went = c.dodge(V(0, 0, 1), 'dive'); }); expect(under, `dive at ${v} m/s`).toBe(0); expect(off).toBe(0); }
  }, 60000);
});

describe('vehicles', () => {
  it('walks to the door, climbs in and gets out beside the car', async () => { const { t, g, spawn } = await world(vehicles); const car = g.vehicles.spawn('sedan', { x: at[0] + 3, z: at[1] }, 0), c = spawn(); t.run(.5); expect(await g.characters.board(c, car, 0)).toBe(true); t.run(.1); expect(c.vehicle).toBe(car); expect(car.occupants[0]).toBe(c); expect(await g.characters.alight(c)).toBe(true); t.run(.3); expect(c.vehicle).toBeNull(); expect(c.pos.distanceTo(car.pos)).toBeLessThan(3); expect(Math.abs(c.pos.y - g.map.height(c.pos.x, c.pos.z))).toBeLessThan(.3); });
});

describe('network', () => {
  it('round trips a state', async () => { const { t, spawn } = await world(), a = spawn(), b = spawn(6, 0, { remote: true, netId: 'x:1' }); a.crouch(true); a.play('wave'); for (let i = 0; i < 40; i++) { a.move(1, .5); t.run(1 / 60); b.applyNet(a.getNet(), i === 0); } expect(b.pos.distanceTo(a.pos)).toBeLessThan(.05); expect(b.crouching).toBe(true); expect(b.action).toBe('wave'); expect(a.getNet().f).toBeLessThan(256); a.stopAction(); b.applyNet(a.getNet()); expect(b.action).toBeNull(); });
});

describe('animation', () => {
  let bank: ClipBank; beforeAll(async () => { const b = fs.readFileSync('public/assets/characters/anims.bin'); bank = new ClipBank(await gunzip(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)); });
  const drive = (vf: number): Drive => ({ x: 0, y: 0, z: 0, h: 0, vf, vr: 0, vy: 0, yawRate: 0, grounded: true, crouch: false, swimming: false, air: 0, aimPitch: 0, look: null, scale: 1, vehicle: null, seat: 0, enter: 1, fit: 1, door: V(0, 0, 0), loose: false });
  for (const [name, speed, limit] of [['walk', 1.4, .12], ['jog', 3, .3], ['sprint', 6.5, .8]] as const) it(`feet do not slide: ${name}`, () => {
    // a planted foot has to travel backwards in model space exactly as fast as the body goes forward
    for (const sex of ['m', 'f'] as const) { const an = new Animator(REST[sex], bank, .3), d = drive(speed), w = { floor: () => 0, step() {} }, last = [0, 0], slip: number[] = []; for (let i = 0; i < 300; i++) { d.x += speed / 60; an.update(1 / 60, d, 0, w); if (i > 120) [B.toeL, B.toeR].forEach((b, k) => { const x = d.x + an.body.p[b * 3], y = an.body.p[b * 3 + 1]; if (y < REST[sex].p[b * 3 + 1] + .012) slip.push(Math.abs(x - last[k]) * 60); last[k] = x; }); [B.toeL, B.toeR].forEach((b, k) => { last[k] = d.x + an.body.p[b * 3]; }); } slip.sort((a, b) => a - b); const mid = slip[slip.length >> 1]; process.stderr.write(`${name} ${sex} slip m/s median ${mid.toFixed(3)} p90 ${slip[slip.length * .9 | 0].toFixed(3)} contacts ${slip.length}\n`); expect(slip.length).toBeGreaterThan(10); expect(mid).toBeLessThan(limit); }
  });
  it('animates 70 people in well under 2 ms', () => { const as = Array.from({ length: 70 }, (_, i) => new Animator(REST[i & 1 ? 'm' : 'f'], bank, i / 70)), ds = as.map((_, i) => drive(1 + (i % 4))), w = { floor: () => 0, step() {} }, out = new Float32Array(64 * 3 * 4 * 70), every = as.map((_, i) => (i < 4 ? 1 : i < 20 ? 2 : i < 40 ? 4 : 6)); const run = (n: number) => { const t0 = performance.now(); for (let f = 0; f < n; f++) as.forEach((a, i) => { if ((f + i) % every[i]) return; const tier = i < 6 ? 0 : i < 24 ? 1 : 2; a.update(every[i] / 60, ds[i], tier, w); a.write(out, i * 768, tier); }); return (performance.now() - t0) / n; }; run(200); let ms = 99; for (let i = 0; i < 12; i++) ms = Math.min(ms, run(30)); process.stderr.write(`animation of 70 people ${ms.toFixed(3)} ms\n`); expect(ms).toBeLessThan(2); });
});
