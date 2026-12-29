/** One close-up per building style, camera in front of the entrance side. node tools/shot.mjs --q "auto=1&nohud=1&cam=62,2,-425,102,2" --script tools/assets/buildings/styles.mjs   (env OUT, TODS = 16.8,21, ONLY = style ids, BACK = metres, NTH = which candidate) */
export default async (page, { shot, sleep, log }) => {
  const out = process.env.OUT || 'shots/buildings/styles', tods = (process.env.TODS || '16.8').split(',').map(Number), only = process.env.ONLY?.split(','), back = +(process.env.BACK || 0), nth = +(process.env.NTH || 0);
  const list = await page.evaluate(async ([only, back, nth]) => {
    const g = __game, { Catalog } = await import('/src/world/buildings/catalog.ts'), { design } = await import('/src/world/buildings/generate.ts'), { Context } = await import('/src/world/buildings/site.ts'), cat = new Catalog(g.map, g.landmarks.replaces), found = {}, boxes = []; cat.chunks.forEach(c => c.forEach(b => boxes.push(b)));
    const hit = (x, z, id) => boxes.some(b => b.id !== id && x > b.bbox[0] - 1 && x < b.bbox[2] + 1 && z > b.bbox[1] - 1 && z < b.bbox[3] + 1);
    for (let k = 0; k < cat.chunks.length; k++) for (const b of cat.chunks[k]) { if (b.area < 60) continue; let d; try { d = design(b, new Context(cat.job(k, [b]))); } catch { continue; } const id = d.style.id, f = d.site.front; if ((only && !only.includes(id)) || (found[id]?.length ?? 0) > nth) continue;
      const nx = -f.dz, nz = f.dx, H = d.site.top - d.site.floor, r = back || Math.max(9, Math.min(24, H * 1.5 + 4)), cx = f.x + f.dx * f.len * .5, cz = f.z + f.dz * f.len * .5, x = cx + nx * r + f.dx * r * .45, z = cz + nz * r + f.dz * r * .45; if (f.len < 7 || [.25, .5, .75, 1].some(t => hit(cx + (x - cx) * t, cz + (z - cz) * t, b.id)) || Math.abs(g.map.height(x, z) - d.site.floor) > 1.5) continue;
      const h = Math.atan2(cz - z, cx - x) * 57.2958, dist = Math.hypot(cx - x, cz - z); (found[id] ??= []).push({ id, name: b.name, x, z, h, p: Math.atan2(H * .42 - 1.7, dist) * 57.2958, at: [Math.round(cx), Math.round(cz)], H: +H.toFixed(1), wall: d.style.wall, roof: d.style.roof.kind }); }
    return Object.values(found).map(l => l[nth]).filter(Boolean);
  }, [only, back, nth]);
  for (const s of list) { await page.evaluate(s => __setCam(s.x, 1.7, s.z, s.h, s.p), s); await sleep(3500); for (const t of tods) { await page.evaluate(t => __game.env.setTod(t), t); await sleep(4000); await shot(`${out}/${s.id}_${t}.png`); } log(JSON.stringify(s)); }
};
