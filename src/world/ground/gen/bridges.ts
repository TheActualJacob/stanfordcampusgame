/** Bridge structures: deck, parapets or railings, piers, their colliders, and low walls where a street crosses a creek at grade. */
import { Cls, type MapData } from '../../../core/mapdata';
import { project } from './geom';
import type { Builder, P3 } from './build';
import { deckAt } from './decks';
import { L, TINT, WHITE } from './layers';
import { onAnyWay, onRoad, streetMarks } from './markings';
import { isRoad, type Chain, type Net } from './net';

const ROAD_THICK = 0.9, PATH_THICK = 0.35, PARAPET_H = 0.85, PARAPET_W = 0.3, RAIL_H = 1.1, POST_EVERY = 2, PIER_EVERY = 14, PIER_CLEAR = 1.8;

export function bridgeParts(net: Net, map: MapData, b: Builder): void {
  const seen = new Set<number>();
  for (const id of net.segGrid.query(b.x0 - 4, b.z0 - 4, b.x1 + 4, b.z1 + 4)) {
    const c = net.chains[net.segChain[id]]; if (!c.bridge || c.low || seen.has(c.id)) continue; /* slabs in an underpass: underpass.ts */ seen.add(c.id);
    if (c.lift) deck(net, map, c, b); else if (isRoad(c.cls)) creekWalls(net, map, c, b);
  }
}

function deck(net: Net, map: MapData, c: Chain, b: Builder): void {
  const road = isRoad(c.cls), thick = road ? ROAD_THICK : PATH_THICK, y = c.deck!, h = c.half, side = road ? L.concrete : L.wood, top = road ? c.layer : L.wood;
  const at = (i: number, d: number, dy: number): P3 => [c.pts[i * 2] + c.mit[i * 2] * d, y[i] + dy, c.pts[i * 2 + 1] + c.mit[i * 2 + 1] * d];
  let nextPost = 0, nextPier = Math.min(PIER_EVERY, c.len / 2);
  for (let i = 1; i < c.cum.length; i++) {
    const j = i - 1, mx = (c.pts[j * 2] + c.pts[i * 2]) / 2, mz = (c.pts[j * 2 + 1] + c.pts[i * 2 + 1]) / 2, own = b.owns(mx, mz), dx = c.pts[i * 2] - c.pts[j * 2], dz = c.pts[i * 2 + 1] - c.pts[j * 2 + 1], l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
    if (own) {
      const e = h + (road ? PARAPET_W : 0.1);
      b.quad(top, at(j, -h, 0), at(i, -h, 0), at(i, h, 0), at(j, h, 0), [0, 1, 0], WHITE, true);
      b.quad(side, at(j, -e, -thick), at(i, -e, -thick), at(i, e, -thick), at(j, e, -thick), [0, -1, 0], TINT.dark, true);
      for (const s of [-1, 1]) {
        const out: P3 = [-uz * s, 0, ux * s], inn: P3 = [uz * s, 0, -ux * s];
        if (road) { // solid parapet
          b.quad(side, at(j, s * e, -thick), at(i, s * e, -thick), at(i, s * e, PARAPET_H), at(j, s * e, PARAPET_H), out, WHITE, true);
          b.quad(side, at(j, s * h, 0), at(i, s * h, 0), at(i, s * h, PARAPET_H), at(j, s * h, PARAPET_H), inn, WHITE, true);
          b.quad(side, at(j, s * h, PARAPET_H), at(i, s * h, PARAPET_H), at(i, s * e, PARAPET_H), at(j, s * e, PARAPET_H), [0, 1, 0], WHITE, true);
        } else { // rails on posts; the collider is a plain wall
          b.quad(side, at(j, s * e, -thick), at(i, s * e, -thick), at(i, s * e, 0.08), at(j, s * e, 0.08), out, WHITE, true);
          b.quad(side, at(j, s * h, 0.08), at(i, s * h, 0.08), at(i, s * e, 0.08), at(j, s * e, 0.08), [0, 1, 0]);
          for (const r of [0.55, RAIL_H]) b.beam(L.metal, at(j, s * (h + 0.05), r - 0.05), at(i, s * (h + 0.05), r - 0.05), 0.03, 0.05, TINT.dark);
          b.solid(at(j, s * (h + 0.05), 0), at(i, s * (h + 0.05), 0), at(i, s * (h + 0.05), RAIL_H), at(j, s * (h + 0.05), RAIL_H));
        }
      }
    }
    for (; !road && nextPost <= c.cum[i] + 1e-6; nextPost += POST_EVERY) { if (!own) continue; const f = (nextPost - c.cum[j]) / l, py = y[j] + (y[i] - y[j]) * f; for (const s of [-1, 1]) b.box(L.metal, c.pts[j * 2] + dx * f - uz * s * (h + 0.05), c.pts[j * 2 + 1] + dz * f + ux * s * (h + 0.05), ux, uz, 0.03, 0.03, py, py + RAIL_H, TINT.dark, false, true); }
    for (; nextPier <= c.cum[i] && nextPier < c.len - 3; nextPier += PIER_EVERY) {
      if (!own) continue; const f = (nextPier - c.cum[j]) / l, x = c.pts[j * 2] + dx * f, z = c.pts[j * 2 + 1] + dz * f, py = y[j] + (y[i] - y[j]) * f - thick, g = map.height(x, z); if (py - g < PIER_CLEAR || onRoad(net, x, z, -1.5, c)) continue;
      b.box(L.concrete, x, z, ux, uz, road ? 0.45 : 0.2, Math.max(0.25, h * 0.7), g - 0.6, py, WHITE, true);
    }
  }
  // the end faces close the deck where it meets the bank
  for (const i of [0, c.cum.length - 1]) { const k = i ? i - 1 : 1, tx = c.pts[i * 2] - c.pts[k * 2], tz = c.pts[i * 2 + 1] - c.pts[k * 2 + 1]; if (b.owns(c.pts[i * 2], c.pts[i * 2 + 1])) b.quad(side, at(i, -h, -thick), at(i, h, -thick), at(i, h, 0), at(i, -h, 0), [tx, 0, tz]); }
  if (road && c.cls <= Cls.Residential) for (const m of streetMarks(net, map, c, { x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1 })) {
    let cx = 0, cz = 0; const n = m.p.length / 2; for (let i = 0; i < m.p.length; i += 2) { cx += m.p[i] / n; cz += m.p[i + 1] / n; } if (n !== 4 || !b.owns(cx, cz)) continue;
    const v = (k: number): P3 => [m.p[k * 2], deckAt(c, project(c.pts, c.cum, m.p[k * 2], m.p[k * 2 + 1]).s) + 0.015, m.p[k * 2 + 1]]; b.quad(L.paint, v(0), v(1), v(2), v(3), [0, 1, 0], m.tint);
  }
}

/** Low walls where a street crosses a creek at grade, left out wherever another way passes. */
function creekWalls(net: Net, map: MapData, c: Chain, b: Builder): void {
  const near: Float32Array[] = []; const mid = Math.floor(c.pts.length / 4) * 2, mx = c.pts[mid], mz = c.pts[mid + 1];
  for (const l of map.lines) if (l.kind === 'stream') for (let i = 0; i < l.pts.length; i += 2) if (Math.abs(l.pts[i] - mx) < 120 && Math.abs(l.pts[i + 1] - mz) < 120) { near.push(l.pts); break; }
  const crossS = near.map(p => { let best = 1e9, s = -1; for (let i = 2; i < p.length; i += 2) for (let t = 0; t <= 1; t += 0.1) { const h = project(c.pts, c.cum, p[i - 2] + (p[i] - p[i - 2]) * t, p[i - 1] + (p[i + 1] - p[i - 1]) * t); if (h.dist < best) { best = h.dist; s = h.s; } } return best < 3 ? s : -1; }).filter(s => s >= 0);
  for (const sc of crossS) for (let i = 1; i < c.cum.length; i++) {
    if (Math.abs((c.cum[i] + c.cum[i - 1]) / 2 - sc) > 9) continue; const j = i - 1;
    for (const s of [-1, 1]) {
      const k = s < 0 ? 0 : 1, d = c.half + (c.curb[k] ? 0.15 : 0) + c.walk[k] + 0.35, p = (q: number): [number, number] => [c.pts[q * 2] + c.mit[q * 2] * d * s, c.pts[q * 2 + 1] + c.mit[q * 2 + 1] * d * s], [ax, az] = p(j), [bx, bz] = p(i), x = (ax + bx) / 2, z = (az + bz) / 2;
      if (!b.owns(x, z) || onAnyWay(net, ax, az, 0.4, c) || onAnyWay(net, bx, bz, 0.4, c) || onAnyWay(net, x, z, 0.4, c)) continue; const l = Math.hypot(bx - ax, bz - az); if (l < 0.2) continue; const g = Math.min(map.height(ax, az), map.height(bx, bz));
      b.box(L.concrete, x, z, (bx - ax) / l, (bz - az) / l, l / 2, 0.15, g - 0.2, g + 0.9, WHITE, true);
    }
  }
}
