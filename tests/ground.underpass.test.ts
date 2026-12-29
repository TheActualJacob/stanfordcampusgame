import { describe, expect, it } from 'vitest';
import { Cls, WORLD, stripAt } from '../src/core/mapdata';
import { chunkAt } from '../src/core/streaming';
import ground from '../src/world/ground';
import { inspectRows, violations } from '../src/world/ground/debug/check';
import { generateChunk, makeSource } from '../src/world/ground/gen/chunk';
import { headless, loadMap } from './harness';

// University Avenue dips under a street, the station's two tracks and Alma Street.
const map = loadMap(), cut = map.cuts[0], subway = map.cuts[1], at = (st: number[], d: number, n: number[]) => [st[0] - n[1] * d, st[1] + n[0] * d] as const;
/** Points along a strip with the direction it runs in. */
function* along(k: number, step = 1): Generator<{ x: number; z: number; y: number; ux: number; uz: number; l: number; r: number; covered: boolean; s: number }> {
  const st = cut.strips[k].st; let s = 0; for (let i = 1; i < st.length; i++) { const a = st[i - 1], b = st[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / step)); for (let q = 0; q < n; q++) { const t = (q + 0.5) / n, m = (j: number) => a[j] + (b[j] - a[j]) * t; yield { x: m(0), z: m(1), y: m(2), ux: (b[0] - a[0]) / L, uz: (b[1] - a[1]) / L, l: m(3), r: m(4), covered: a[5] === 1, s: s + L * t }; } s += L; }
}
const roads = () => cut.strips.map((_, k) => k).filter(k => cut.strips[k].kind === 'road'), paths = () => cut.strips.map((_, k) => k).filter(k => cut.strips[k].kind === 'path'); void at;

describe('University Avenue underpass', { timeout: 60000 }, () => {
  it('is dug, with the station foot tunnel, and nothing else', () => { expect(map.cuts.map(c => c.name)).toEqual(['University Avenue', 'Station foot tunnel']); expect(cut.name).toBe('University Avenue'); expect(roads().length).toBe(2); expect(paths().length).toBe(6); });

  it('leaves room for a bus and a fire engine, and runs down and up without a hump', () => {
    for (const k of roads()) { let clear = 9, steep = 0, prev: { s: number; y: number } | null = null, low = 99; for (const p of along(k)) { const y = map.height(p.x, p.z); low = Math.min(low, y); if (p.covered) for (const d of [-p.l, 0, p.r]) clear = Math.min(clear, map.over(p.x - p.uz * d, p.z + p.ux * d) - 0.65 - map.height(p.x - p.uz * d, p.z + p.ux * d)); if (prev && p.s - prev.s > 3) { steep = Math.max(steep, Math.abs(y - prev.y) / (p.s - prev.s)); prev = null; } prev ??= { s: p.s, y }; }
      expect(clear).toBeGreaterThan(3.7); expect(steep).toBeLessThan(0.1); expect(low).toBeGreaterThan(15.5); expect(low).toBeLessThan(16); }
    for (const k of paths()) for (const p of along(k)) { if (p.covered) expect(map.over(p.x, p.z) - 0.4 - p.y).toBeGreaterThan(2.3); expect(p.y - map.height(p.x, p.z)).toBeGreaterThan(0.05); }
  });

  it('keeps the edge heights on the level they belong to', () => {
    const src = makeSource(map); let over = 0, low = 0; expect(src.net.chains.length).toBeGreaterThan(1000);
    for (const e of map.edges) { if (e.over) { over++; expect(e.bridge && !!e.y).toBe(true); for (let i = 0; i < e.pts.length; i += 2) expect(Math.abs(e.y![i / 2] - map.over(e.pts[i], e.pts[i + 1]))).toBeLessThan(0.12); } if (e.low) { low++; if (e.cls >= Cls.Cycleway) for (let i = 0; i < e.pts.length; i += 2) expect(e.y![i / 2]).toBeLessThan(map.over(e.pts[i], e.pts[i + 1]) + 0.15); } }
    expect(over).toBeGreaterThan(30); expect(low).toBeGreaterThan(15);
  });

  it('passes the ground checks in the chunks it touches', () => {
    const src = makeSource(map), row = Math.floor((-1740 - WORLD.z0) / WORLD.chunk); expect(violations(inspectRows(src, row, row + 1))).toEqual([]);
    for (const x of [430, 480]) { const g = generateChunk(src, chunkAt(Math.floor((x - WORLD.x0) / WORLD.chunk), row)); console.log('chunk', x, g.triangles, 'collider', (g.collider?.indices.length ?? 0) / 3, 'shade', (g.shade?.length ?? 0) / 9); expect(g.triangles).toBeLessThan(75000); for (const m of g.meshes) for (const v of m.position) if (!Number.isFinite(v)) throw new Error('NaN in ' + m.layer); }
  }, 60000);

  it('carries things on both levels, with no gap in the lid', async () => {
    const t = await headless([ground], { at: [476, -1740, 0] }), P = t.g.physics; for (let i = 0; i < 6; i++) { t.run(0.1); await t.flush(); } expect(t.g.ground.ready(476, -1740, 60)).toBe(true); P.step();
    // from above: the lid, or the floor of an open ramp; walls and railings stand up to 1.4 m above those
    const bad: string[] = []; for (let x = 420; x < 530; x += 0.9) for (let z = -1790; z < -1690; z += 0.9) { if (!map.cutAt(x, z) || [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].some(([a, b]) => !stripAt(cut, x + a, z + b, true) !== !stripAt(cut, x, z, true))) continue; const y = P.groundY(x, z)!, s = stripAt(cut, x, z, true), want = !s ? map.over(x, z) : s.road ? map.height(x, z) : s.y; const d = y - want; if (d < -0.1 || d > (s?.road ? 2.9 : 1.6)) bad.push(`${x.toFixed(1)},${z.toFixed(1)} is ${y.toFixed(2)}, wanted ${want.toFixed(2)}${s ? s.road ? ' road' : ' path' : ''}`); }
    expect(bad.slice(0, 12)).toEqual([]);
    // from below: standing on the road or path one finds its floor and has the ceiling overhead
    for (let k = 0; k < cut.strips.length; k++) for (const p of along(k, 2)) { const road = cut.strips[k].kind === 'road', y = road ? map.height(p.x, p.z) : p.y, f = P.groundY(p.x, p.z, y + 0.3, 0.6)!; expect(Math.abs(f - y)).toBeLessThan(0.08); if (p.covered) { const up = P.raycast({ x: p.x, y: y + 0.5, z: p.z }, { x: 0, y: 1, z: 0 }, 9, 3); expect(up).not.toBeNull(); expect(up!.dist + 0.5).toBeGreaterThan(road ? 3.8 : 2.3); } }
    // the foot tunnel at the station, from the top of its ramp to the top of its stairs
    const st = subway.strips[0].st, sub = await headless([ground], { at: [385, -1805, 0] }), Q = sub.g.physics; for (let i = 0; i < 6; i++) { sub.run(0.1); await sub.flush(); } Q.step(); for (let i = 1; i < st.length; i++) for (const f of [0.25, 0.75]) { const m = (j: number) => st[i - 1][j] + (st[i][j] - st[i - 1][j]) * f, x = m(0), z = m(1), y = m(2); expect(Math.abs(Q.groundY(x, z, y + 0.3, 0.6)! - y), `floor at ${x.toFixed(1)},${z.toFixed(1)}`).toBeLessThan(0.1); if (st[i - 1][5]) expect(Q.raycast({ x, y: y + 0.5, z }, { x: 0, y: 1, z: 0 }, 6, 3)!.dist + 0.5).toBeGreaterThan(2.2); else expect(Q.raycast({ x, y: y + 0.5, z }, { x: 0, y: 1, z: 0 }, 6, 3)).toBeNull(); }
    // surfaces
    const S = t.g.ground, r = [...along(roads()[0])].filter(p => p.covered); expect(S.surfaceAt(r[20].x, r[20].z, 16)).toBe('concrete'); expect(S.surfaceAt(r[20].x, r[20].z, 21)).not.toBe('water'); for (const e of map.edges) if (e.over && e.name === 'Alma Street') { const q = map.along(e, e.len / 2); expect(S.surfaceAt(q.x, q.z)).toBe('asphalt'); expect(S.surfaceAt(q.x, q.z, 21)).toBe('asphalt'); }
  }, 60000);
});
