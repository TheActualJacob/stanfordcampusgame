#!/usr/bin/env node
/** Pictures of every party game with two real tabs: node tools/party-shots.mjs [ball,flag,hide,freeze,relay,bingo]  ->  shots/net/<game>_<time>.png */
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const kinds = (process.argv[2] ?? 'ball,flag').split(','), sleep = ms => new Promise(r => setTimeout(r, ms)); fs.mkdirSync('shots/net', { recursive: true });
const br = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] }), ctx = await br.newContext({ viewport: { width: 1280, height: 720 } });
const kill = setTimeout(() => { console.log('time is up'); process.exit(1); }, 105000); const [a, b] = [await ctx.newPage(), await ctx.newPage()], errs = new Map(), url = q => `http://localhost:5199/?auto=1&net=tabs&tod=17&q=medium&${q}`;
for (const p of [a, b]) p.on('console', m => { if (m.type() === 'error') { const t = m.text().slice(0, 200); errs.set(t, (errs.get(t) ?? 0) + 1); } }); const ready = p => p.waitForFunction('window.__ready', null, { timeout: 60000 });
await a.goto(url('host=BRTVW&at=28,-238,1.84'), { waitUntil: 'domcontentloaded' }); await ready(a); await b.goto(url('join=BRTVW&at=30.5,-240,1.84'), { waitUntil: 'domcontentloaded' }); await ready(b);
for (let i = 0; i < 40 && (await a.evaluate(() => __game.net.players.size)) < 2; i++) await sleep(400); console.log('players connected:', await a.evaluate(() => __game.net.players.size));
const latest = p => p.evaluate(() => { const g = [...__game.net.games.all.values()].filter(q => q.state !== 'done').at(-1); return g && { id: g.id, kind: g.kind, state: g.state, phase: g.phase, field: g.field && [g.field.name, g.field.x | 0, g.field.z | 0], left: +(g.phaseEnd - __game.net.now()).toFixed(1), players: Object.values(g.players).map(p => [p.team, p.role, p.state, p.score].join('/')) }; });
for (const k of kinds) {
  await a.evaluate(k => __game.net.games.open(k, { countdown: 6 }), k); let g; for (let i = 0; i < 20 && !(g = await latest(b)); i++) await sleep(250); if (!g) { console.log(k, 'did not open'); continue; } await b.evaluate(id => __game.net.games.join(id), g.id); await sleep(900); await a.screenshot({ path: `shots/net/${k}_0lobby.png` }); await a.evaluate(id => __game.net.games.go(id), g.id);
  for (let i = 0; i < 60; i++) { g = await latest(a); if (!g || g.phase === 'play') break; await sleep(300); } console.log(k, JSON.stringify(g)); await sleep(2500);
  for (const [i, wait] of [[1, 0], [2, 6000]]) { await sleep(wait); for (const [n, p] of [['a', a], ['b', b]]) await p.screenshot({ path: `shots/net/${k}_${i}${n}.png` }); for (const p of [a, b]) { await p.keyboard.down('KeyW'); } } for (const p of [a, b]) await p.keyboard.up('KeyW'); console.log('  later', JSON.stringify(await latest(a)));
  await a.evaluate(id => __game.net.games.cancel(id), g?.id); await sleep(3500);
}
for (const [t, n] of errs) console.log(`error x${n}: ${t}`); clearTimeout(kill); await br.close();
