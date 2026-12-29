/**
 * Pictures for the savings app: every vehicle that can be bought, in the morning sun at the Oval, and every home from outside.
 *   OUT=/tmp/goals node tools/shot.mjs --port 5199 --q "auto=1&q=high" --size 960x540 --script tools/assets/gameplay/goals.mjs --timeout 900
 *   python3 tools/assets/gameplay/webp.py /tmp/goals public/assets/gameplay/goals
 * ONLY=ebike,home-coop takes just those.
 */
export default async (page, { shot, sleep, log }) => {
  const out = process.env.OUT || '/tmp/goals', only = process.env.ONLY?.split(','), ev = (f, a) => page.evaluate(f, a);
  const list = await ev(async () => { const g = window.__game, G = g.systems.get('gameplay').gp; G.kit.state.d.seenIntro = true; g.ui.hud(false); g.env.setTod(9.1); g.env.setWeather('clear', 0); g.ai.density.peds = 0; await g.player.teleport(20, -286); while (!G.kit.sight.ready) await new Promise(r => setTimeout(r, 100)); return Object.values(g.vehicles.specs).filter(s => s.price > 0 && s.cls !== 'police').map(s => s.id); });
  await sleep(6000);
  for (const id of list.filter(i => !only || only.includes(i))) {
    await ev(id => { const g = window.__game, V = g.player.pos.constructor; if (window.__v) g.vehicles.remove(window.__v); const x = 34, z = -300, h = 0.55, s = g.vehicles.specs[id], y = g.physics.groundY(x, z, g.map.height(x, z) + 1, 1) ?? g.map.height(x, z); g.ai.clearArea(new V(x, y, z), 30); const v = (window.__v = g.vehicles.spawn(id, { x, y, z }, h, { color: s.colors[0] })); g.player.char.teleport(new V(x - 40, y, z + 30)); const L = Math.max(1.7, s.size[0]), a = h - 0.72, d = 1.6 + L * 1.32; g.player.camera.shot({ pos: new V(x + Math.cos(a) * d, y + 0.75 + s.size[1] * 0.42, z + Math.sin(a) * d), look: new V(x, y + s.size[1] * 0.46, z), fov: 40, blend: 0 }); void v; }, id);
    await sleep(2600); await shot(`${out}/${id}.png`); log(id);
  }
  await ev(() => { if (window.__v) window.__game.vehicles.remove(window.__v); });
  for (const id of ['coop', 'evgr', 'row', 'hill', 'cart', 'laundry', 'kitchen'].filter(i => !only || only.includes('home-' + i))) {
    const r = await ev(async id => { const g = window.__game, G = g.systems.get('gameplay').gp, V = g.player.pos.constructor, S = G.kit.sight, p = G.kit.front(id); await g.player.teleport(p.x, p.z, p.heading); await new Promise(r => setTimeout(r, 5000)); const b = g.map.buildings.filter(q => !q.part).map(q => [Math.hypot(q.cx - p.x, q.cz - p.z), q]).sort((a, c) => a[0] - c[0])[0][1], top = Math.min(14, b.height ?? 8), y0 = g.map.height(b.cx, b.cz), look = new V(b.cx, y0 + top * 0.45, b.cz); let best = null; for (let a = 0; a < 6.28; a += 0.2) for (const d of [26, 34, 44]) { const x = b.cx + Math.cos(a) * d, z = b.cz + Math.sin(a) * d; if (g.map.buildingAt(x, z)) continue; const q = new V(x, g.map.height(x, z) + 2.4, z); let free = 0; for (const [i, j] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.35]]) { const t = new V(b.cx - Math.sin(a) * i * d * 0.4, y0 + top * (0.4 + j), b.cz + Math.cos(a) * i * d * 0.4), k = q.clone().lerp(t, 0.55); free += 1 - S.leaves(q, k); const dir = k.clone().sub(q).normalize(); if (S.solid(q, dir, q.distanceTo(k)) < q.distanceTo(k) - 1) free -= 1; } const sun = g.env.sunDir, lit = (Math.cos(a) * sun.x + Math.sin(a) * sun.z) / Math.hypot(sun.x, sun.z), s = free + lit * 0.9 - d * 0.01; if (!best || s > best.s) best = { s, q }; } g.player.char.teleport(new V(p.x + 60, g.map.height(p.x + 60, p.z), p.z)); g.player.camera.shot({ pos: best.q, look, fov: 46, blend: 0 }); return [b.name, best.s.toFixed(2)]; }, id);
    await sleep(6000); await shot(`${out}/home-${id}.png`); log('home-' + id + ' ' + r);
  }
};
