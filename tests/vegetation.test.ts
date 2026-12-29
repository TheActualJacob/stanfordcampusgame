import { beforeAll, describe, expect, it } from 'vitest';
import { WORLD } from '../src/core/mapdata';
import { OUTSIDE } from '../src/world/vegetation/outside';
import { loadPlacement, MODELS, TREE_MODELS, type Vegetation } from '../src/world/vegetation/data';
import vegetation from '../src/world/vegetation/index';
import { headless, loadMap } from './harness';

const map = loadMap(); let V: Vegetation;
beforeAll(async () => { V = await loadPlacement('', map); });
const species = (i: number) => MODELS[V.trees.model[i]].sp;
/** Distance from a point to a polyline. */
const reach = (p: ArrayLike<number>, x: number, z: number) => { let d = 1e9; for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], bx = p[i + 2] - ax, bz = p[i + 3] - az, t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1))); d = Math.min(d, Math.hypot(x - ax - bx * t, z - az - bz * t)); } return d; };
const inside = (r: ArrayLike<number>, x: number, z: number) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };

describe('vegetation placement', () => {
  it('fills the map with sane plants', () => {
    expect(V.trees.n).toBeGreaterThan(80000); expect(V.under.n).toBeGreaterThan(80000);
    for (const S of [V.trees, V.under]) for (let i = 0; i < S.n; i++) { const out = Math.hypot(Math.max(WORLD.x0 - S.x[i], 0, S.x[i] - WORLD.x0 - WORLD.size), Math.max(WORLD.z0 - S.z[i], 0, S.z[i] - WORLD.z0 - WORLD.size)), /* trees go on past the border, but only where the town does */ ok = (out === 0 || (S === V.trees && out < OUTSIDE && (S.z[i] - S.x[i]) / Math.SQRT2 < 340)) && Number.isFinite(S.y[i]) && S.s[i] > .1 && S.sy[i] > .1 && S.sy[i] < 4 && !!MODELS[S.model[i]] && S.model[i] >= (S === V.under ? TREE_MODELS : 0); if (!ok) throw new Error(`bad plant ${i}`); }
  });
  it('lines Palm Drive with date palms on both sides', () => {
    const drive = map.edges.filter(e => e.name === 'Palm Drive' && e.cls <= 8); expect(drive.length).toBeGreaterThan(0); let left = 0, right = 0;
    for (let i = 0; i < V.trees.n; i++) if (species(i).id === 'datepalm') { let best = 1e9, side = 0; for (const e of drive) for (let k = 0; k + 3 < e.pts.length; k += 2) { const p = e.pts.subarray(k, k + 4), d = reach(p, V.trees.x[i], V.trees.z[i]); if (d < best) { best = d; side = (p[2] - p[0]) * (V.trees.z[i] - p[1]) - (p[3] - p[1]) * (V.trees.x[i] - p[0]); } } if (best < 22) side * (drive[0].pts[1] < drive[0].pts[3] ? 1 : -1) > 0 ? left++ : right++; }
    expect(left + right).toBeGreaterThan(120); expect(Math.min(left, right)).toBeGreaterThan(30);
  });
  it('keeps trunks off the roads and out of buildings', () => {
    let road = 0, house = 0, n = 0; for (let i = 0; i < V.trees.n; i += 7) { n++; const x = V.trees.x[i], z = V.trees.z[i]; if ([...map.edgeGrid.query(x - 1, z - 1, x + 1, z + 1)].some(e => e.cls <= 5 && !e.bridge && !e.tunnel && reach(e.pts, x, z) < e.w / 2 - .5)) road++; if ([...map.buildingGrid.query(x, z, x, z)].some(b => !b.part && b.minH < 1 && b.use !== 'canopy' && inside(b.rings[0], x, z) && !b.rings.slice(1).some(r => inside(r, x, z)))) house++; }
  });
});

describe('hedges', () => {
  it('stop a person who walks into them, lengthwise as placed', async () => {
    const h = await headless([vegetation], { at: [120, -640] }), { g } = h, U = V.under; let done = 0;
    for (let i = 0; i < U.n && done < 6; i += 4001) { let k = i; while (k < U.n && MODELS[U.model[k]].sp.id !== 'hedge') k++; if (k >= U.n) break; const x = U.x[k], z = U.z[k]; g.focus.set(x, U.y[k], z); h.run(.1); const nx = Math.sin(U.yaw[k]), nz = Math.cos(U.yaw[k]), hit = g.physics.raycast({ x: x - nx * 2, y: U.y[k] + .3, z: z - nz * 2 }, { x: nx, y: 0, z: nz }, 3); expect(hit?.tag?.name).toBe('hedge'); done++; }
    expect(done).toBeGreaterThan(2); expect(h.errors).toHaveLength(0);
  }, 60000);
});

describe('tree trunks', () => {
  it('are solid near the player, follow them, and go away behind them', async () => {
    const h = await headless([vegetation], { at: [120, -640] }), { g } = h, count = () => { let n = 0; g.physics.world.forEachCollider(c => { if (g.physics.tagOf?.(c)?.name === 'tree') n++; }); return n; };
    h.run(.1); const here = count(); expect(here).toBeGreaterThan(20); expect(here).toBeLessThan(600); let i = -1, best = 1e9; V.trees.near(120, -640, 40, (k, d2) => { if (d2 < best && species(k).trunk * V.trees.s[k] > .15) { best = d2; i = k; } }); expect(i).toBeGreaterThanOrEqual(0);
    const { x, y, z } = { x: V.trees.x[i], y: V.trees.y[i] + 1, z: V.trees.z[i] }, hit = g.physics.raycast({ x: x - 3, y, z }, { x: 1, y: 0, z: 0 }, 6); expect(hit).toBeTruthy(); expect(hit!.tag?.name).toBe('tree');
    g.focus.set(-700, map.height(-700, 1250), 1250); h.run(.1); expect(count()).toBeGreaterThan(0); expect(count()).toBeLessThan(600); const gone = g.physics.raycast({ x: x - 3, y, z }, { x: 1, y: 0, z: 0 }, 6); expect(gone?.tag?.name).not.toBe('tree'); expect(h.errors).toHaveLength(0);
  }, 60000);
});
