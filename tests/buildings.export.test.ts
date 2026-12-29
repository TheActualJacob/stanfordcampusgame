/** One building per style as OBJ. `OBJ=1 npx vitest run tests/buildings.export` writes them to shots/buildings/ for a look in Blender. */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catalog } from './buildings.helpers';
import { Context } from '../src/world/buildings/site';
import { design, generateBuilding } from '../src/world/buildings/generate';
import { SLOTS, type SlotMesh } from '../src/world/buildings/types';

/** Wavefront text with one group and material per slot. Chunk-relative metres, y up. */
export function toObj(name: string, slots: SlotMesh[]): string {
  const out = [`o ${name}`]; let base = 1;
  for (const s of slots) {
    const n = s.position.length / 3; out.push(`g ${SLOTS[s.slot]}`, `usemtl ${SLOTS[s.slot]}`);
    for (let i = 0; i < n; i++) out.push(`v ${s.position[i * 3].toFixed(3)} ${s.position[i * 3 + 1].toFixed(3)} ${s.position[i * 3 + 2].toFixed(3)}`);
    for (let i = 0; i < n; i++) out.push(`vt ${s.uv[i * 2].toFixed(3)} ${s.uv[i * 2 + 1].toFixed(3)}`);
    for (let i = 0; i < n; i++) out.push(`vn ${(s.normal[i * 4] / 127).toFixed(3)} ${(s.normal[i * 4 + 1] / 127).toFixed(3)} ${(s.normal[i * 4 + 2] / 127).toFixed(3)}`);
    for (let i = 0; i < s.index.length; i += 3) out.push('f ' + [0, 1, 2].map(k => { const v = s.index[i + k] + base; return `${v}/${v}/${v}`; }).join(' '));
    base += n;
  }
  return out.join('\n') + '\n';
}

describe('buildings: export', () => {
  it('writes one valid OBJ per style', () => {
    const cat = catalog(), done = new Set<string>(), dir = 'shots/buildings';
    if (process.env.OBJ) fs.mkdirSync(dir, { recursive: true });
    for (let k = 0; k < cat.chunks.length; k++) {
      if (!cat.chunks[k].length) continue; const job = cat.job(k), ctx = new Context(job);
      for (const b of job.buildings) {
        if (b.area < 60) continue; const id = design(b, ctx).style.id; if (done.has(id)) continue; done.add(id);
        const obj = toObj(`${id}-${b.id}`, generateBuilding(b, job, 'near').finish()), lines = obj.split('\n'), verts = lines.filter(l => l.startsWith('v ')).length, faces = lines.filter(l => l.startsWith('f '));
        expect(faces.length, b.id).toBeGreaterThan(10); expect(obj).not.toMatch(/NaN|Infinity|undefined/); let top = 0; for (const f of faces) for (const v of f.slice(2).split(' ')) top = Math.max(top, parseInt(v)); expect(top).toBeLessThanOrEqual(verts);
        if (process.env.OBJ) fs.writeFileSync(`${dir}/${id}-${b.id}.obj`, obj);
      }
    }
    expect(done.size).toBeGreaterThanOrEqual(18);
  });
});
