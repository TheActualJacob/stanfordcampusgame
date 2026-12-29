/** Long random drives. Split over several files so that the shards run in parallel. */
import { expect } from 'vitest'; import { ground, press } from './vehicles.util'; import buildings from '../src/world/buildings/index'; import { MASK } from '../src/core/mapdata'; import { rng } from '../src/core/rng';
/** Drives `ids` for some minutes of simulated time with random inputs; returns what went wrong. */
export async function soak(seed: number, ids: string[], minutes: number) {
  const G = await ground({ surface: null, extra: [buildings], at: [-62, -330] }), { t } = G, { g } = t, r = rng(seed), m = g.map; t.run(.5); const bad: string[] = [], spots = [[-62, -330], [242, -1732], [-900, 700], [1300, -600], [-1700, -1200], [600, 1500]];
  const vs = ids.map((id, i) => { const e = m.nearestEdge(spots[i % 6][0], spots[i % 6][1], MASK.drive, 900)!; return g.vehicles.spawn(id, { x: e.x, z: e.z }, e.heading, { role: 'traffic' }); }), next = vs.map(() => 0), far = vs.map(() => 0), from = vs.map(v => v.pos.clone());
  t.run(minutes * 60, s => { const f = vs[Math.floor(s / 20) % vs.length]; g.focus.copy(f.pos); vs.forEach((v, i) => {
    if (s >= next[i]) { next[i] = s + .3 + r() * 3; const k = r(); press(v, { throttle: k < .78 ? .4 + r() * .6 : 0, brake: k > .78 ? r() : 0, steer: r() < .45 ? 0 : r() * 2 - 1, handbrake: r() < .08, boost: r() < .15 }); if (v.wrecked || v.health < .15) v.repair(); if (v.fallen || (v as any).upY < .3 && v.vel.length() < 1) v.flip(); }
    const p = v.pos; far[i] = Math.max(far[i], p.distanceTo(from[i])); if (bad.length > 5) return; if (!Number.isFinite(p.x + p.y + p.z + v.vel.x + v.quat.w)) bad.push(`${v.spec.id} NaN at ${s.toFixed(1)}`); else if (!m.inWorld(p.x, p.z)) bad.push(`${v.spec.id} outside at ${s.toFixed(1)}: ${p.x.toFixed(0)},${p.z.toFixed(0)}`); else if (p.y < m.height(p.x, p.z) - 1.5) bad.push(`${v.spec.id} under ground at ${s.toFixed(1)}: ${p.x.toFixed(0)},${p.z.toFixed(0)}`); else if (v.vel.length() > v.spec.topSpeed * 1.35 + 25) bad.push(`${v.spec.id} at ${v.vel.length().toFixed(0)} m/s`);
  }); return bad.length > 5; });
  expect(bad).toEqual([]); expect(t.errors).toEqual([]); for (let i = 0; i < vs.length; i++) expect(far[i], `${ids[i]} went somewhere`).toBeGreaterThan(60);
}
