/** Debug only (tests and scripts): draws generated chunks from above as SVG. Not imported by the game. */
import type { ChunkGeometry } from '../gen/chunk';
import type { Layer } from '../gen/layers';

const FILL: Record<Layer, [number, number, number]> = { terrain: [150, 158, 112], lawn: [104, 160, 82], turf: [70, 140, 72], soil: [140, 104, 72], sand: [226, 208, 156], gravel: [158, 150, 140], asphalt: [74, 76, 82], concrete: [196, 192, 182], paver: [186, 128, 104], court: [225, 225, 225], paint: [255, 255, 255], water: [70, 140, 190], metal: [90, 100, 120], wood: [120, 86, 56], curb: [120, 118, 112] };
const ORDER: Layer[] = ['terrain', 'lawn', 'turf', 'soil', 'sand', 'gravel', 'asphalt', 'concrete', 'paver', 'court', 'water', 'wood', 'metal', 'curb', 'paint'];

export interface PlotOptions { x0: number; z0: number; x1: number; z1: number; px?: number; wire?: boolean }
/** Top view. Triangles facing down are drawn red so winding errors stand out; steep faces are drawn dark. */
export function plotSvg(chunks: ChunkGeometry[], o: PlotOptions): string {
  const px = o.px ?? 1024, k = px / (o.x1 - o.x0), h = (o.z1 - o.z0) * k, body: string[] = [];
  for (const layer of ORDER) for (const c of chunks) for (const m of c.meshes) {
    if (m.layer !== layer) continue; const p = m.position, ix = m.index, groups = new Map<string, string[]>();
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, d = ix[t + 2] * 3, ax = p[a] + c.x0, az = p[a + 2] + c.z0, bx = p[b] + c.x0, bz = p[b + 2] + c.z0, dx = p[d] + c.x0, dz = p[d + 2] + c.z0;
      if (Math.max(ax, bx, dx) < o.x0 || Math.min(ax, bx, dx) > o.x1 || Math.max(az, bz, dz) < o.z0 || Math.min(az, bz, dz) > o.z1) continue;
      const cross = (bx - ax) * (dz - az) - (bz - az) * (dx - ax), i = ix[t] * 4, tint = [0, 1, 2].map(q => m.color[i + q] / 255); let col = FILL[layer].map((v, q) => Math.round(v * tint[q]));
      if (Math.abs(cross) < 1e-4) col = [40, 40, 60]; else if (m.normal[i + 1] < -3000) continue; /* undersides */ else if (cross > 0) col = [255, 0, 0]; else if (layer === 'concrete') { const lift = Math.hypot(m.normal[i], m.normal[i + 2]) / 32767; if (lift > 0.1) col = [120, 116, 110]; }
      const key = col.join(','), l = groups.get(key), d2 = `M${((ax - o.x0) * k).toFixed(1)} ${((az - o.z0) * k).toFixed(1)}L${((bx - o.x0) * k).toFixed(1)} ${((bz - o.z0) * k).toFixed(1)}L${((dx - o.x0) * k).toFixed(1)} ${((dz - o.z0) * k).toFixed(1)}Z`; if (l) l.push(d2); else groups.set(key, [d2]);
    }
    for (const [col, d] of groups) body.push(`<path d="${d.join('')}" fill="rgb(${col})" stroke="${o.wire ? 'rgba(0,0,0,.35)' : `rgb(${col})`}" stroke-width="${o.wire ? 0.4 : 0.6}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${h.toFixed(0)}"><rect width="100%" height="100%" fill="#f0f"/>${body.join('')}</svg>`;
}
