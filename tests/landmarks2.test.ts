import { describe, expect, it } from 'vitest';
import { headless } from './harness';
import { MASK } from '../src/core/mapdata';
import landmarks2, { NEAR_ONLY, REACH } from '../src/world/landmarks2/index';
import { SITES } from '../src/world/landmarks2/sites/index';
import { Builder } from '../src/world/landmarks2/kit/builder';
import { reseed } from '../src/world/landmarks2/kit/arch';
import { foldPaint, folds } from '../src/world/landmarks2/materials';

/** Landmarks close enough to be drawn in detail together must fit these. */
const NEAR_TRIS = 350_000, NEAR_CALLS = 80;
const NAN = (a: number[]) => a.some(v => !Number.isFinite(v));

describe('landmarks2', () => {
  it('registers its places and the buildings it replaces before anything starts', async () => {
    const { g, errors } = await headless([landmarks2]); const names = new Set(g.landmarks.places.map(p => p.id));
    for (const s of SITES) { for (const id of s.replaces ?? []) expect(g.landmarks.replaces.has(id), id).toBe(true); if (s.replaces) expect(s.replaces.some(id => g.map.buildingById.has(id)), `${s.id} is on the map`).toBe(true); for (const p of s.places ?? []) expect(names.has(p.id), p.id).toBe(true); }
    expect(new Set(SITES.map(s => s.id)).size).toBe(SITES.length); expect(errors).toEqual([]);
  }, 60_000);

  it('has solid walls and floors where people meet them', async () => {
    const t = await headless([landmarks2]), { g } = t; t.run(.1); const down = (x: number, z: number, y = 90) => g.physics.raycast({ x, y, z }, { x: 0, y: -1, z: 0 }, 160)?.point.y ?? -1e9;
    const at = (id: string, x: number, z: number): [number, number] => { const s = SITES.find(q => q.id === id)!, c = Math.cos(s.yaw), k = Math.sin(s.yaw); return [s.x + x * c - z * k, s.z + x * k + z * c]; };
    // roofs stand well above the ground, open floors do not float
    for (const [id, x, z, lo, hi] of [['memorial-hall', 0, 0, 15, 26], ['concert-hall', 11, 11, 12, 19], ['concert-hall', -30, 30, 5, 8], ['alumni-center', 0, 15, 14, 24], ['pavilion', 0, 0, 10, 16], ['engineering-center', .5, -14, 12, 17], ['computer-science', -30, 10, 15, 24], ['station', 10, 0, 6, 9], ['station', 60, -12.5, .2, 1.2], ['museum', 0, 0, 8, 26]] as const) { const [X, Z] = at(id, x, z), h = down(X, Z) - g.map.height(X, Z); expect(h, `${id} ${x},${z}`).toBeGreaterThan(lo); expect(h, `${id} ${x},${z}`).toBeLessThan(hi); }
    // a person walking into the fronts is stopped
    for (const [id, x, z, dx, dz] of [['alumni-center', 40, 40, -1, 0], ['pavilion', -70, 0, 1, 0], ['memorial-hall', 12, 50, 0, -1], ['station', 5, -9, 0, 1]] as const) { const [X, Z] = at(id, x, z), [X1, Z1] = at(id, x + dx, z + dz), hit = g.physics.raycast({ x: X, y: g.map.height(X, Z) + 1.6, z: Z }, { x: X1 - X, y: 0, z: Z1 - Z }, 45); expect(hit, id).not.toBeNull(); }
  }, 60_000);

  it('hands every material of the near models to the loading screen', async () => {
    const { g } = await headless([landmarks2]), near = new Set<string>(), handed = new Set<string>(NEAR_ONLY);
    for (const s of SITES) for (const lod of [0, 1] as const) { const b = new Builder(true, lod, [s.x, 0, s.z], s.yaw); reseed(7919 + s.id.length * 131); const it = s.build(b, g); if (it) for (const _ of it); if (!lod) foldPaint(b); for (const k of b.bufs.keys()) if (!lod) near.add(k); else if (!folds(k)) handed.add(k); }
    expect([...near].filter(k => !handed.has(k))).toEqual([]);
  }, 60_000);

  it('leaves every public road open', async () => {
    const t = await headless([landmarks2]), { g } = t; t.run(.1); const blocked = new Set<string>(); let rays = 0;
    // drive along the middle of each road at bumper height; garage ramps into buildings (service roads in tunnels) are left out
    for (const s of SITES) for (const e of g.map.edges) { if (!(MASK.street & (1 << e.cls)) || e.cls === 6) continue; const P = e.pts; for (let i = 2; i < P.length; i += 2) { const n = Math.max(1, Math.ceil(Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]) / 4)), at = (q: number) => { const x = P[i - 2] + (P[i] - P[i - 2]) * q, z = P[i - 1] + (P[i + 1] - P[i - 1]) * q; return { x, y: g.map.height(x, z) + .6, z }; }; for (let k = 0; k < n; k++) { const a = at(k / n), b = at((k + 1) / n), d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); if (d < .01 || Math.hypot(a.x - s.x, a.z - s.z) > s.r + 40) continue; rays++; if (g.physics.raycast(a, { x: (b.x - a.x) / d, y: (b.y - a.y) / d, z: (b.z - a.z) / d }, d)) blocked.add(`${s.id}: ${e.name} (road ${e.i})`); } } }
    expect(rays).toBeGreaterThan(500); expect([...blocked]).toEqual([]);
  }, 60_000);

  it('stays inside the triangle and draw call budget', async () => {
    const { g } = await headless([]), seen: { id: string; x: number; z: number; r: number; near: number; tris: number; calls: number; far: number }[] = [];
    for (const s of SITES) { const run = (lod: 0 | 1) => { const b = new Builder(true, lod, [s.x, 0, s.z], s.yaw); reseed(7919 + s.id.length * 131); const it = s.build(b, g); if (it) for (const _ of it); return b; }, b = run(0), f = run(1); foldPaint(b); for (const [k, q] of b.bufs) expect(NAN(q.pos) || NAN(q.nor) || NAN(q.uv), `${s.id}:${k}`).toBe(false); const c = Math.cos(s.yaw), k = Math.sin(s.yaw), cx = s.cx ?? 0, cz = s.cz ?? 0; seen.push({ id: s.id, x: s.x + cx * c - cz * k, z: s.z + cx * k + cz * c, r: s.r + (s.near ?? 200), near: s.near ?? 200, tris: b.tris, calls: b.bufs.size, far: f.tris }); }
    console.info(seen.map(s => `${s.id}: near ${Math.round(s.tris)} tris, ${s.calls} calls, far ${Math.round(s.far)}`).join('\n')); 
    // walk a 15 m grid over every site; `s.r` is where the near model takes over at high quality, plus the 12 m it lingers
    for (const quality of ['high', 'ultra']) { const k = REACH[quality];
      const T = { n: 0, at: '' }, C = { n: 0, at: '' }, R = (s: (typeof seen)[0]) => s.r + (k - 1) * s.near + 12;
      for (const p of seen) for (let x = p.x - R(p); x <= p.x + R(p); x += 15) for (let z = p.z - R(p); z <= p.z + R(p); z += 15) { const on = seen.filter(s => Math.hypot(s.x - x, s.z - z) < R(s)), tris = on.reduce((a, s) => a + s.tris, 0), calls = on.reduce((a, s) => a + s.calls, 0), at = on.map(s => s.id).join(' + '); if (tris > T.n) { T.n = tris; T.at = at; } if (calls > C.n) { C.n = calls; C.at = at; } }
      console.info(`${quality}: most triangles ${Math.round(T.n)} (${T.at})\n${quality}: most draw calls ${C.n} (${C.at})`); expect(T.n).toBeLessThan(NEAR_TRIS); expect(C.n).toBeLessThan(NEAR_CALLS);
    }
  }, 120_000);
});
