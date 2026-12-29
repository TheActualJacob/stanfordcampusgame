/** Outdoor stairs. Drawn as treads where the terrain actually falls; the collider is a smooth ramp through the treads so feet and wheels do not catch. */
import { Cls, type MapData } from '../../../core/mapdata';
import type { Builder, P3 } from './build';
import { at } from './geom';
import { L, WHITE } from './layers';
import type { Chain, Net } from './net';

const RISER = 0.16, MIN_RISE = 0.35, CHEEK = 0.12;

export function stepParts(net: Net, map: MapData, b: Builder): void {
  const seen = new Set<number>();
  for (const id of net.segGrid.query(b.x0 - 4, b.z0 - 4, b.x1 + 4, b.z1 + 4)) { const c = net.chains[net.segChain[id]]; if (c.cls !== Cls.Steps || seen.has(c.id)) continue; seen.add(c.id); flight(map, c, b); }
}

function flight(map: MapData, c: Chain, b: Builder): void {
  const first = map.height(c.pts[0], c.pts[1]), end = c.pts.length - 2, last = map.height(c.pts[end], c.pts[end + 1]), rise = Math.abs(last - first); if (rise < MIN_RISE || c.len < 1) return;
  const n = Math.min(Math.floor(c.len / 0.28), Math.max(2, Math.round(rise / RISER))), up = last > first, h = c.half, run = c.len / n, place = (s: number, d: number, y: number): P3 => { const q = at(c.pts, c.cum, s); return [q.x - q.dz * d, y, q.z + q.dx * d]; };
  // climb from the low end so that every tread clears the ground and none is lower than the one before
  const tread: number[] = []; let top = Math.min(first, last);
  for (let k = 0; k < n; k++) {
    let g = -1e9; for (const u of [0, 0.5, 1]) for (const d of [-h, 0, h]) { const s = (k + u) * run, p = place(up ? s : c.len - s, d, 0); g = Math.max(g, map.height(p[0], p[2])); }
    top = Math.max(top, g + 0.02, Math.min(first, last) + (rise * (k + 0.5)) / n); tread.push(top);
  }
  for (let k = 0; k < n; k++) {
    const s0 = up ? k * run : c.len - k * run, s1 = up ? s0 + run : s0 - run, y = tread[k], below = k ? tread[k - 1] : Math.min(first, last) - 0.1, m = at(c.pts, c.cum, (s0 + s1) / 2); if (!b.owns(m.x, m.z)) continue; const f = up ? 1 : -1, ux = m.dx * f, uz = m.dz * f;
    b.quad(L.concrete, place(s0, -h, y), place(s1, -h, y), place(s1, h, y), place(s0, h, y), [0, 1, 0]);
    b.quad(L.concrete, place(s0, -h, below), place(s0, h, below), place(s0, h, y), place(s0, -h, y), [-ux, 0, -uz]);
    const ya = k ? (tread[k - 1] + y) / 2 : Math.min(first, last), yb = k < n - 1 ? (y + tread[k + 1]) / 2 : Math.max(y, Math.max(first, last)); b.solid(place(s0, -h, ya), place(s1, -h, yb), place(s1, h, yb), place(s0, h, ya));
    const low = Math.min(map.height(...xz(place(s0, -h, 0))), map.height(...xz(place(s1, h, 0))), map.height(...xz(place(s0, h, 0))), map.height(...xz(place(s1, -h, 0)))) - 0.2;
    for (const s of [-1, 1]) { const q = at(c.pts, c.cum, (s0 + s1) / 2), d = s * (h + CHEEK / 2); b.box(L.concrete, q.x - q.dz * d, q.z + q.dx * d, q.dx, q.dz, run / 2, CHEEK / 2, low, y + 0.12, WHITE, false, false); }
  }
}
const xz = (p: P3): [number, number] => [p[0], p[2]];
