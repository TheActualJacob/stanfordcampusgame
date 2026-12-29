/** Forms that are not rooms behind walls: open canopies, grandstands. Parking decks are blocks with open bays (see openings.ts). */
import earcut from 'earcut';
import { Wall, type MeshBuilder, type SolidBuilder } from './mesh';
import { clipStrip, orientedBox, ringArea } from './poly';
import type { Context, Site } from './site';
import type { Style } from './styles';
import { S, type ChunkJob } from './types';
import { pointInRings } from '../../core/mapdata';

/** Slab on posts. Posts stand on whatever is underneath (solar roofs on top of a parking structure). */
export function canopy(m: MeshBuilder | null, solid: SolidBuilder | null, site: Site, st: Style, ctx: Context, job: ChunkJob, posts: boolean) {
  const rs = site.rings, top = site.top, t = Math.min(.35, site.b.h * .1), v: number[] = [], holes: number[] = []; rs.forEach((r, i) => { if (i) holes.push(v.length / 2); v.push(...r); }); const tris = earcut(v, holes), a: number[] = [], b: number[] = [], uv: number[] = []; for (let i = 0; i < v.length; i += 2) { a.push(v[i], top, -v[i + 1]); b.push(v[i], top - t, -v[i + 1]); uv.push(v[i], -v[i + 1]); }
  if (m) { m.tint[st.roof.slot] = st.roof.tint; m.tint[S.metal] = st.metalTint; m.tint[S.trim] = st.trimTint; m.poly(st.roof.slot, a, uv, tris, 0, 1, 0); m.poly(S.trim, b, uv, tris, 0, -1, 0); for (const l of site.sides) for (const s of l) new Wall(m, s.x, s.z, s.dx, s.dz).face(S.trim, 0, s.len, top - t, top); }
  solid?.tri(a, tris); if (!posts) return; const box = orientedBox(rs[0]), under = (x: number, z: number) => { let y = ctx.height(x, z); for (const o of job.around) if (o.id !== site.b.id && o.top < top - 1 && x > o.bbox[0] && x < o.bbox[2] && z > o.bbox[1] && z < o.bbox[3] && pointInRings(o.rings, x, z)) y = Math.max(y, o.top - 1); return y; };
  const nx = Math.min(12, Math.max(1, Math.round((box.w - .8) / 6.5))), ny = box.d < 3 ? 0 : Math.min(8, Math.max(1, Math.round((box.d - .8) / 8))), r = box.w * box.d > 60 ? .13 : .07, inset = Math.min(.5, box.w * .15, box.d * .2), shape = [Float32Array.from([...rs[0], rs[0][0], rs[0][1]])]; if (m) m.shell = false;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { const u = -box.w / 2 + inset + ((box.w - inset * 2) * i) / nx, q = ny ? -box.d / 2 + inset + ((box.d - inset * 2) * j) / ny : 0, x = box.cx + box.ux * u - box.uy * q, y = box.cy + box.uy * u + box.ux * q; if (!pointInRings(shape, x, y)) continue; const w = new Wall(m!, x, -y, box.ux, -box.uy), g = under(x, -y); if (top - t - g < .5) continue; if (m) w.box(S.metal, -r, r, g - .3, top - t, -r, r, 15); solid?.box(w, -r, r, g - .3, top - t, -r, r); }
  if (m) m.shell = true;
}

/** Stepped seating that climbs away from the middle of the field (or from the front side). */
export function stand(m: MeshBuilder | null, solid: SolidBuilder | null, site: Site, st: Style, rows: number, toward: { x: number; z: number } | null) {
  const r = site.rings[0], box = orientedBox(r); let dx = -box.uy, dy = box.ux; const field = toward ?? { x: site.b.cx - site.front.dz * 50, z: site.b.cz + site.front.dx * 50 }; if (toward) { const vx = site.b.cx - toward.x, vy = -(site.b.cz - toward.z); if (Math.abs(vx * box.ux + vy * box.uy) > Math.abs(vx * dx + vy * dy) && box.w < box.d * 2.5) { dx = box.ux; dy = box.uy; } }
  if ((site.b.cx - field.x) * dx + -(site.b.cz - field.z) * dy < 0) { dx = -dx; dy = -dy; } let lo = 1e9, hi = -1e9; for (let i = 0; i < r.length; i += 2) { const d = r[i] * dx + r[i + 1] * dy; lo = Math.min(lo, d); hi = Math.max(hi, d); }
  const n = Math.max(2, Math.min(rows, Math.round((hi - lo) / .8))), y0 = Math.min(site.ref + .5, site.top - .4), at = (i: number) => y0 + ((site.top - y0) * i) / (n - 1); if (m) { m.tint[S.concrete] = st.wallTint; }
  const tri = earcut(r), corners = (k: number) => [r[tri[k] * 2], r[tri[k] * 2 + 1], r[tri[k + 1] * 2], r[tri[k + 1] * 2 + 1], r[tri[k + 2] * 2], r[tri[k + 2] * 2 + 1]];
  for (let i = 0; i < n; i++) {
    const a = lo + ((hi - lo) * i) / n, b = lo + ((hi - lo) * (i + 1)) / n, y = at(i), under = i ? at(i - 1) : site.base, on = (px: number, py: number) => Math.abs(px * dx + py * dy - a) < 1e-6;
    for (let k = 0; k < tri.length; k += 3) { // treads and risers, triangle by triangle so concave outlines are safe
      const q = clipStrip(corners(k), dx, dy, i ? a : a - 1, i === n - 1 ? b + 1 : b), c = q.length / 2; if (c < 3 || Math.abs(ringArea(q)) < 1e-6) continue; const t: number[] = [], p: number[] = []; for (let e = 0; e < c; e++) { p.push(q[e * 2], y, -q[e * 2 + 1]); if (e > 1) t.push(0, e - 1, e); }
      m?.poly(S.concrete, p, p.filter((_, e) => e % 3 !== 1), t, 0, 1, 0); solid?.tri(p, t); if (i) for (let e = 0; e < c; e++) { const f = (e + 1) % c; if (on(q[e * 2], q[e * 2 + 1]) && on(q[f * 2], q[f * 2 + 1])) wall(q[e * 2], q[e * 2 + 1], q[f * 2], q[f * 2 + 1], under, y); }
    }
    for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2) { // outer walls, cut where the steps are
      const da = r[j] * dx + r[j + 1] * dy, db = r[k] * dx + r[k + 1] * dy, d = db - da; let t0 = 0, t1 = 1; if (Math.abs(d) < 1e-6) { if (da < a - (i ? 0 : 1) || da >= b + (i === n - 1 ? 1 : 0)) continue; } else { const u = ((i ? a : a - 1) - da) / d, v = ((i === n - 1 ? b + 1 : b) - da) / d; t0 = Math.max(0, Math.min(u, v)); t1 = Math.min(1, Math.max(u, v)); } if (t1 - t0 < 1e-9) continue;
      wall(r[j] + (r[k] - r[j]) * t0, r[j + 1] + (r[k + 1] - r[j + 1]) * t0, r[j] + (r[k] - r[j]) * t1, r[j + 1] + (r[k + 1] - r[j + 1]) * t1, site.base, y);
    }
  }
  function wall(ax: number, ay: number, bx: number, by: number, from: number, y: number) { const l = Math.hypot(bx - ax, by - ay); if (l < 1e-5) return; const w = new Wall(m!, ax, -ay, (bx - ax) / l, -(by - ay) / l); if (m) w.face(S.concrete, 0, l, from, y); solid?.quad(w, [0, from, 0], [l, from, 0], [l, y, 0], [0, y, 0]); }
}
