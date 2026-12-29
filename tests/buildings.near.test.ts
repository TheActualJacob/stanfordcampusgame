import { describe, expect, it } from 'vitest'; import { loadMap } from './harness'; import { forEachBuilding, cast } from './buildings.helpers'; import { edgeDist, inRings } from '../src/world/buildings/poly'; import { S } from '../src/world/buildings/types';
const ROOF = new Set<number>([S.tile, S.shingle, S.roofing, S.metal, S.concrete, S.trim, S.stucco, S.stone, S.brick, S.siding, S.panel]);
describe('near level, every building in the map', () => {
  it('is finite, front-facing, closed, and covers its footprint', () => {
    const bad: string[] = [], map = loadMap(); let n = 0, rays = 0;
    forEachBuilding('near', (b, m, d, job) => {
      n++; const slots = m.finish(), A = d.site.area, form = d.style.form, f = m.flux; if (!m.tris) { bad.push(b.id + ' empty'); return; }
      for (const s of slots) { const p = s.position, q = s.normal; for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) { bad.push(b.id + ' NaN'); return; } for (let i = 0; i < s.uv.length; i++) if (!Number.isFinite(s.uv[i])) { bad.push(b.id + ' NaN uv'); return; }
        for (let i = 0; i < s.index.length; i += 3) { const a = s.index[i], e = s.index[i + 1], c = s.index[i + 2], x = (p[e * 3 + 1] - p[a * 3 + 1]) * (p[c * 3 + 2] - p[a * 3 + 2]) - (p[e * 3 + 2] - p[a * 3 + 2]) * (p[c * 3 + 1] - p[a * 3 + 1]), y = (p[e * 3 + 2] - p[a * 3 + 2]) * (p[c * 3] - p[a * 3]) - (p[e * 3] - p[a * 3]) * (p[c * 3 + 2] - p[a * 3 + 2]), z = (p[e * 3] - p[a * 3]) * (p[c * 3 + 1] - p[a * 3 + 1]) - (p[e * 3 + 1] - p[a * 3 + 1]) * (p[c * 3] - p[a * 3]), l = Math.hypot(x, y, z); if (l > 1e-4 && (x * q[a * 4] + y * q[a * 4 + 1] + z * q[a * 4 + 2]) / l < 90) { bad.push(`${b.id} normal in slot ${s.slot}`); break; } } }
      // the shell is an open-bottomed box: its area vector is (0, footprint, 0)
      if (form !== 'canopy') { if (Math.hypot(f[0], f[2]) > .02 * A + .3) bad.push(`${b.id} open walls ${Math.hypot(f[0], f[2]).toFixed(2)}`); if (Math.abs(f[1] - A) > .02 * A + .05) bad.push(`${b.id} roof area ${(f[1] / A).toFixed(3)}`); }
      // look straight down: first thing seen faces up, sits at a sane height; nothing sticks out past the eaves
      const [x0, z0, x1, z1] = b.bbox, h = b.h; for (let t = 0; t < 2; t++) { const fx = ((n * .618 + t * .37) % 1), fz = ((n * .414 + t * .53) % 1), x = x0 + (x1 - x0) * fx, z = z0 + (z1 - z0) * fz; if (!inRings(d.site.rings, x, -z) || edgeDist(d.site.rings, x, -z) < .02) continue; rays++; const { hit } = cast(slots, x - job.ox, 500, z - job.oz, 0, -1, 0, s => ROOF.has(s)); if (!hit) bad.push(`${b.id} hole in roof`); else { if (hit.facing > 0) bad.push(`${b.id} roof inside out`); const y = 500 - hit.t; if (y > Math.max(d.site.top, d.facade.mass.crown) + 3.5 || y < d.site.base) bad.push(`${b.id} roof at ${(y - d.site.ref).toFixed(1)} of ${h}`); } }
      for (const s of slots) for (let i = 0; i < s.position.length; i += 3) { const x = s.position[i] + job.ox, z = s.position[i + 2] + job.oz, r = s.position[i + 1] < Math.max(d.site.floor + .05, map.height(x, z) + .12) ? 16 /* steps and drives lie on the ground */ : 4.6; if (x < x0 - r || x > x1 + r || z < z0 - r || z > z1 + r) { bad.push(`${b.id} sticks out`); return; } }
    });
    expect(n).toBeGreaterThan(13500); expect(rays).toBeGreaterThan(13000); expect(bad).toEqual([]);
  }, 60000);
});
