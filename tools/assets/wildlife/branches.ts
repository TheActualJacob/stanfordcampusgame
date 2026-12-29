/**
 * Where a bird can sit and a squirrel can climb in each tree model, read from the same generators that make the trees. Writes
 * tools/raw/wildlife/extra.json, which build.ts packs into wildlife.bin. Run again after the tree models change:
 *   node tools/assets/wildlife/branches.ts && node tools/assets/wildlife/build.ts
 */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..'), RAW = path.join(ROOT, 'tools/raw/wildlife'), entry = path.join(RAW, 'branches.entry.ts'), out = path.join(RAW, 'branches.mjs'); fs.mkdirSync(RAW, { recursive: true });
const veg = path.join(ROOT, 'tools/assets/vegetation/gen'); fs.writeFileSync(entry, `export { KINDS, lods } from '${veg}/trees.ts'; export { rng } from '${veg}/util.ts'; export { SPECIES, UNDER } from '${ROOT}/src/world/vegetation/species.ts';`);
/** Heights and number of directions at which the surface of a trunk is measured; land.ts reads them the same way. */
const HIGH = [.07, .2, .4, .7, 1.1, 1.6, 2.4, 3.4, 4.6, 6], ROUND = 16;
/** Distance from the axis to the bark, in centimetres, taken from the mesh itself: lobes and root ridges make trunks far from round. */
function skin(m: { p: number[] }, tri: number[], main: number, trunk: number[][]): number[] {
  const out: number[] = []; for (const h of HIGH) { let k = 1; while (k < trunk.length - 1 && trunk[k][1] < h) k++; const a = trunk[k - 1], b = trunk[k], t = Math.max(0, Math.min(1, (h - a[1]) / (b[1] - a[1] || 1))), ax = a[0] + (b[0] - a[0]) * t, az = a[2] + (b[2] - a[2]) * t, plain = a[3] + (b[3] - a[3]) * t;
    for (let j = 0; j < ROUND; j++) { const g = j / ROUND * Math.PI * 2, dx = Math.cos(g), dz = Math.sin(g); let best = 0; for (let q = 0; q < tri.length; q += 3) { if (tri[q] >= main || tri[q + 1] >= main || tri[q + 2] >= main) continue; const P = [0, 1, 2].map(e => { const o = tri[q + e] * 3, x = m.p[o] - ax, z = m.p[o + 2] - az; return [x * dx + z * dz, m.p[o + 1] - h, -x * dz + z * dx]; }); // the ray is now the first axis: does the triangle cover (0, 0) of the other two?
      const [A, B, C] = P, D = (B[1] - A[1]) * (C[2] - A[2]) - (C[1] - A[1]) * (B[2] - A[2]); if (Math.abs(D) < 1e-12) continue; const u = (-A[1] * (C[2] - A[2]) + A[2] * (C[1] - A[1])) / D, v = (-(B[1] - A[1]) * A[2] + (B[2] - A[2]) * A[1]) / D; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue; best = Math.max(best, A[0] + (B[0] - A[0]) * u + (C[0] - A[0]) * v); }
      out.push(Math.round((best || plain) * 100)); } } return out; }
const { rolldown } = await import('rolldown'), b = await rolldown({ input: entry, platform: 'node', logLevel: 'silent' }); await b.write({ file: out }); const { KINDS, lods, rng, SPECIES, UNDER } = await import(out + '?' + Date.now());
type V = [number, number, number]; const r3 = (x: number) => Math.round(x * 100) / 100, trees: Record<string, { foot: number[]; trunk: number[][]; limb: number[][]; perch: number[][] }[]> = {};
for (const [i, s] of SPECIES.entries()) {
  if (!KINDS[s.id]) { trees[s.id] = Array.from({ length: s.variants }, () => ({ foot: [.4, 0], trunk: [], limb: [], perch: [] })); continue; }
  trees[s.id] = Array.from({ length: s.variants }, (_, v) => {
    const seed = i * 1000 + v * 37 + 11, p = KINDS[s.id](rng(seed), seed, v), main = p.chains[0] as { p: V[]; r: number[] }, trunk: number[][] = []; let last = -1; // the trunk as a line of rings, every 40 cm, until it gets thin
    for (let k = 0; k < main.p.length; k++) { const q = main.p[k], R = main.r[k]; if (q[1] < .05 || (last > 0 && q[1] - last < .38)) continue; if (R < .07 || q[1] > 14) break; last = q[1]; trunk.push([r3(q[0]), r3(q[1]), r3(q[2]), r3(R)]); }
    const mesh = lods(p)[0], tag = mesh.d[3]; let main2 = 1; while (main2 < mesh.verts && mesh.d[main2 * 4 + 3] === tag) main2++;
    // the big limbs that leave the trunk, as far as a squirrel on the bark could bump into them: start, a point about a metre out, radius
    const limb: number[][] = []; for (const c of (p.chains as { p: V[]; r: number[] }[]).slice(1)) { const a = c.p[0], R = Math.max(...c.r.slice(0, 3)); if (R < .04 || a[1] > 7.5 || a[1] < .4) continue; let near = 9; for (const t of trunk) near = Math.min(near, Math.hypot(a[0] - t[0], a[2] - t[2]) - t[3] + Math.max(0, Math.abs(a[1] - t[1]) - .3)); if (near > .2) continue; let k = 1, l = 0; for (; k < c.p.length - 1 && l < 1.1; k++) l += Math.hypot(c.p[k][0] - c.p[k - 1][0], c.p[k][1] - c.p[k - 1][1], c.p[k][2] - c.p[k - 1][2]); const e = c.p[Math.min(k, c.p.length - 1)]; limb.push([...a, ...e, R].map(r3)); }
    // open places: on top of thin branches, near the outside of the crown, not too steep, with few leaves right above
    const leaves = p.clusters as { p: V; s: number }[], all: { q: V; r: number; dx: number; dz: number; score: number }[] = [], top: V = [0, 0, 0]; for (const c of p.chains as { p: V[]; r: number[] }[]) for (let k = 1; k < c.p.length; k++) {
      const a = c.p[k - 1], q = c.p[k], R = c.r[k]; if (q[1] > top[1]) { top[0] = q[0]; top[1] = q[1]; top[2] = q[2]; } if (R < .008 || R > .11 || q[1] < 1.7) continue; const l = Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]) || 1, st = Math.abs(q[1] - a[1]) / l; if (st > .55) continue; let cover = 0; for (const f of leaves) { const dx = f.p[0] - q[0], dy = f.p[1] - q[1], dz = f.p[2] - q[2], d = Math.hypot(dx, dy - .2, dz); if (d < 1.1) cover += (1.1 - d) * (dy > -.1 ? 1.4 : .5); }
      const out2 = Math.hypot(q[0], q[2]) / s.r; all.push({ q: [q[0], q[1] + R * .95, q[2]], r: R, dx: (q[0] - a[0]) / l, dz: (q[2] - a[2]) / l, score: out2 * 1.2 - cover * .55 - st + (q[1] < 5 ? .5 : 0) });
    }
    all.sort((x, y) => y.score - x.score); const pick: typeof all = []; for (const x of all) { if (pick.length >= 9) break; if (pick.every(y => Math.hypot(x.q[0] - y.q[0], x.q[1] - y.q[1], x.q[2] - y.q[2]) > 1.3)) pick.push(x); }
    return { /** how the foot widens: flare of the trunk, reach of the roots */ foot: [r3(p.flare), r3(p.roots ? p.reach ?? 0 : 0)], trunk, bark: trunk.length > 2 ? skin(mesh, mesh.idx, main2, trunk) : [], limb, perch: [[r3(top[0]), r3(top[1] + .05), r3(top[2]), 1, 0, .02], ...pick.map(x => [r3(x.q[0]), r3(x.q[1]), r3(x.q[2]), r3(x.dx), r3(x.dz), r3(x.r)])] };
  });
}
fs.writeFileSync(path.join(RAW, 'extra.json'), JSON.stringify({ /** order of species in veg.bin */ trees: SPECIES.map((s: any) => ({ id: s.id, h: s.h, r: s.r, trunk: s.trunk, v: trees[s.id] })), under: UNDER.map((s: any) => ({ id: s.id, h: s.h, r: s.r })) }));
for (const k in trees) console.log(k.padEnd(11), trees[k].map(v => `${v.trunk.length} rings to ${v.trunk.at(-1)?.[1] ?? 0} m, ${v.limb.length} limbs, ${v.perch.length} perches, top ${v.perch[0]?.[1] ?? 0}`).join(' | ')); console.log((fs.statSync(path.join(RAW, 'extra.json')).size / 1024).toFixed(0) + ' kB');
