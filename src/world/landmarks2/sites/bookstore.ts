/** Campus bookstore on the plaza's axis: low tiled roof with a white fascia over a row of concrete umbrella vaults, glazed shopfront, steps. */
import type { Site } from '../index';
import { ridge, roof, steps, tileEnds, type Opening } from '../kit/arch';
import { on, wallPlane, type Builder, type P2, type V3 } from '../kit/builder';
import { bikeRacks, bins, cafeTable } from '../kit/furniture';
import { hAt } from '../kit/ground';
import { block, grid, lettering, wall, wallOn, type Rect } from '../kit/mass';
import { PLAZA } from './claw';
const F = 31.92, U0 = 81.9, V0 = -15.4, V1 = 18.6, SHOP = 87.6, SPRING = F + 2.75, RISE = 1.15, EAVE = F + 4.55;

/** One groin vault between four columns, seen from below. */
function vault(b: Builder, x0: number, x1: number, z0: number, z1: number) {
  const N = b.fine ? 10 : 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2, arc = (t: number) => Math.sqrt(Math.max(0, 1 - t * t)), y = (i: number, k: number) => { const a = arc(1 - 2 * i / N), c = arc(1 - 2 * k / N); return SPRING + RISE * Math.max(a, c); }, rows: V3[][] = [];
  for (let i = 0; i <= N; i++) { const row: V3[] = []; for (let k = 0; k <= N; k++) row.push([x0 + 2 * hx * i / N, y(i, k), z0 + 2 * hz * k / N]); rows.push(row); }
  for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) b.face('plaster', [rows[i][k], rows[i + 1][k], rows[i + 1][k + 1], rows[i][k + 1]]);
}
export const bookstore: Site = {
  id: 'bookstore', ...PLAZA, cx: 112, cz: 1, r: 42, near: 120, replaces: ['w232805686'], places: [{ id: 'bookstore', name: 'Campus Bookstore', x: 57, z: 291, heading: Math.PI + PLAZA.yaw }],
  *build(b, g) {
    const n = 6, p = (V1 - V0) / n, foot = 29.8, front: Rect = { x0: SHOP, z0: -24, x1: 109.8, z1: 27.1 }, rear: Rect = { x0: 105, z0: -15.2, x1: 147, z1: 18.4 }; b.withSolid(() => {
      const pl = wallPlane([SHOP, V0], [SHOP, V1]), bays: Opening[] = []; for (let i = 0; i < n; i++) { const door = i === 2 || i === 3; bays.push({ x: p * (i + .5), w: p - .75, y0: door ? F : F + .35, y1: F + 3.55, rise: .7, d: .22, nx: 4, ny: door ? 1 : 2, fill: door ? 'glassdoor' : 'window', lit: 1, room: .9, fw: .07 }); } wallOn(b, 'buff', pl, V1 - V0, foot, EAVE + .4, bays);
      // solid ends of the front with small windows and a poster case
      wall(b, 'stuccopale', [SHOP - 3.4, V1], [SHOP - 3.4, 27.1], foot, EAVE + .4, [{ x: 2.6, w: 1.5, y0: F + 1.0, y1: F + 2.4, nx: 2, ny: 1 }, { x: 5.4, w: 1.5, y0: F + 1.0, y1: F + 2.4, nx: 2, ny: 1 }]); wall(b, 'stuccopale', [SHOP, V1], [SHOP - 3.4, V1], foot, EAVE + .4); wall(b, 'stuccopale', [SHOP - 3.4, -24], [SHOP - 3.4, V0], foot, EAVE + .4); wall(b, 'stuccopale', [SHOP - 3.4, V0], [SHOP, V0], foot, EAVE + .4);
      block(b, 'stuccopale', { ...front, x0: SHOP - 3.4 }, foot, EAVE + .4, { W: null, N: grid(25.6, 4.2, [{ w: 1.8, y0: F + 1.6, y1: F + 3.2, nx: 2, ny: 1 }]), S: grid(25.6, 4.2, [{ w: 1.8, y0: F + 1.6, y1: F + 3.2, nx: 2, ny: 1 }]) }); block(b, 'stuccopale', rear, foot, EAVE + .4, { W: null, E: grid(33.6, 4.6, [{ w: 2, y0: F + 1.6, y1: F + 3.2, nx: 2, ny: 1 }]), S: grid(42, 4.6, [{ w: 2, y0: F + 1.6, y1: F + 3.2, nx: 2, ny: 1 }]), N: grid(42, 4.6, [{ w: 2, y0: F + 1.6, y1: F + 3.2, nx: 2, ny: 1 }]) });
      b.box('concretefine', U0, F - 1.6, V0 - .3, SHOP, F, V1 + .3, 'yX');
      for (let i = 0; i <= n; i++) for (const u of [U0 + .95, SHOP - .25]) { const z = V0 + p * i; b.at(u, 0, z, 0, () => { b.box('buff', -.27, F, -.27, .27, SPRING - .1, .27, 'yY'); b.box('buff', -.34, SPRING - .1, -.34, .34, SPRING + .02, .34); b.box('buff', -.33, F, -.33, .33, F + .22, .33, 'y'); }); }
    }); b.withSolid(() => steps(b, 'concretefine', U0 - 1.3, V0 - .3, Math.min(F - .5, hAt(b, g, U0 - 1.3, 0) + .01), F, 0, V1 - V0 + .6, .34)); yield;
    if (b.visual) { const x0 = U0 + .7, x1 = SHOP + .05; for (let i = 0; i < n; i++) { const z0 = V0 + p * i, z1 = z0 + p; vault(b, x0, x1, z0, z1); if (b.fine) b.lathe('lamp', (x0 + x1) / 2, (z0 + z1) / 2, [[0, SPRING + RISE - .1], [.14, SPRING + RISE - .06], [.16, SPRING + RISE]], 10);
      // white spandrel above the arch, front and back
      const K = b.fine ? 14 : 4, pts: P2[] = [[0, EAVE - .02 - SPRING], [0, 0]]; for (let k = 1; k < K; k++) { const t = 1 - 2 * k / K; pts.push([p * k / K, RISE * Math.sqrt(1 - t * t)]); } pts.push([p, 0], [p, EAVE - .02 - SPRING]); b.shape('plaster', { o: [x0 - .02, SPRING, z1], X: [0, 0, -1], Y: [0, 1, 0], N: [-1, 0, 0] }, pts.map(q => [p - q[0], q[1]] as P2)); }
      for (let i = 0; i <= n; i += 2) b.lamp((x0 + x1) / 2, SPRING + .8, V0 + p * Math.min(n - .5, i + .5), 1.3); }
    // overhanging roof: white soffit and fascia, tiles above, flat middle strips
    const o = { mat: 'tile', flat: 'concretefine', soffit: 'plaster', fascia: 'plaster', rafters: 0, thick: .34 } as const; roof(b, { x0: 82.3, x1: 109.8, z0: -24, z1: 27.1, y: EAVE + .34, slope: .34, axis: 'z', hip: 'ab', over: 1.3, cut: 3.4, ...o }); yield; roof(b, { x0: 98, x1: 147, z0: -15.2, z1: 18.4, y: EAVE + .34, slope: .34, axis: 'x', hip: 'b', over: 1.2, cut: 3.4, ...o });
    if (b.visual) { b.band('metalwhite', [[80.95, 28.45], [111.15, 28.45], [111.15, -25.35], [80.95, -25.35]], EAVE - .16, [[0, 0], [.03, 0], [.03, .3], [0, .3]]); if (b.fine) { b.withSolid(() => { for (const [x, z, w] of [[96, 6, 2.4], [96, -4, 1.7], [120, 2, 2.6], [130, 3, 1.8]] as const) { b.box('metalgrey', x - w / 2, EAVE + 3.7, z - .8, x + w / 2, EAVE + 4.9, z + .8, 'y'); b.box('metalgrey', x - w / 2 - .06, EAVE + 4.9, z - .86, x + w / 2 + .06, EAVE + 4.97, z + .86); } }, false); } }
    lettering(b, wallPlane([SHOP - 3.4, V1], [SHOP - 3.4, 27.1]), 4.2, F + 3.0, .42, 'BOOKSTORE', [.05, .045, .04], { font: '600 44px "Inter Variable", Helvetica, Arial, sans-serif', spacing: 6 });
    for (const [z, a] of [[-11, .3], [-5.4, 1.2], [9.6, .5], [14.6, .9]] as const) cafeTable(b, 85.4, F, z, a, { umbrella: false }); bins(b, 83.4, F, 6.8, -Math.PI / 2, 3); for (const z of [-20, 22.5]) bikeRacks(b, 78.6, hAt(b, g, 78.6, z), z - 2.6, Math.PI / 2, 7, .85);
    void ridge; void tileEnds; void on;
  },
};
