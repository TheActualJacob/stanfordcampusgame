#!/usr/bin/env node
/**
 * Frame cost at every quality level, uncapped, with all other test browsers held back so the numbers mean something.
 *   node tools/perf.mjs [--tiers low,medium,high] [--cpu 4]      --cpu N slows the main thread N times (a weak laptop)
 *   node tools/perf.mjs --vary "base;no=vegetation;no=props" [--tiers high] [--place palm]      cost of each system, by leaving it out
 */
import { chromium } from 'playwright-core'; import { takeAll } from './slots.mjs';
const a = process.argv.slice(2), arg = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, sleep = ms => new Promise(r => setTimeout(r, ms));
await takeAll();
const SCREEN = { low: [1366, 768, 1], medium: [1920, 1080, 1], high: [1512, 860, 2], ultra: [1512, 860, 2] }, PLACES = { campus: [620, 560, 2.6], downtown: [470, -1735, -.8], palm: [151, -760, 1.8] }, CAMS = { campus: '620,1.8,560,150,2', downtown: '470,1.8,-1735,-48,2', palm: '151,1.8,-760,104,3' }, cpu = +arg('cpu', 1);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const vary = arg('vary', ''), only = arg('place', ''); for (const q of arg('tiers', 'low,medium,high,ultra').split(',')) for (const v of vary ? vary.split(';') : ['']) { const [w, h, d] = SCREEN[q], p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: d }); let bytes = 0; const c = await p.context().newCDPSession(p); await c.send('Network.enable'); c.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; });
  const s = Date.now(); await p.goto(`http://localhost:5199/?auto=1&tod=17&q=${q}&at=${PLACES[only || 'campus']}${v ? '&nohud=1&cam=' + CAMS[only || 'campus'] + (v !== 'base' ? '&' + v : '') : ''}`, { waitUntil: 'domcontentloaded' }); await p.waitForFunction('window.__ready', null, { timeout: 90000 }); const load = (Date.now() - s) / 1000; await sleep(9000); if (cpu > 1) await c.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  for (const [n, at] of vary || only ? [[only || 'campus', 0]] : Object.entries(PLACES)) { if (at && n !== 'campus') { await p.evaluate(([x, z, r]) => window.__game.player.teleport(x, z, r), at); await sleep(cpu > 1 ? 9000 : 6000); }
    await c.send('HeapProfiler.collectGarbage'); await sleep(500);
    const r = await p.evaluate(() => new Promise(ok => { const g = window.__game, gl = g.renderer.getContext(), px = new Uint8Array(4), t = []; let last = performance.now(); const f = () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const x = performance.now(); t.push(x - last); last = x; if (t.length < 150) return requestAnimationFrame(f); t.splice(0, 10); t.sort((m, n) => m - n); const k = g.cost, i = g.renderer.info; ok({ med: t[70], p95: t[133], cpu: k.fixed + k.update + k.render, calls: k.calls, tris: k.tris, tex: i.memory.textures, geo: i.memory.geometries, heap: performance.memory?.usedJSHeapSize / 1e6 }); }; requestAnimationFrame(f); }));
    console.log(`${v ? v.padEnd(26) : ''}${q.padEnd(6)} ${(w * d + 'x' + h * d).padEnd(9)} cpu/${cpu} ${n.padEnd(8)} frame ${r.med.toFixed(1)} ms (95%: ${r.p95.toFixed(1)}) = ${(1000 / r.med).toFixed(0)} fps | main thread ${r.cpu.toFixed(1)} ms | ${r.calls} calls ${(r.tris / 1e6).toFixed(2)}M tris | heap ${r.heap?.toFixed(0)} MB`); }
  if (!vary) console.log(`       load ${load.toFixed(1)} s, downloaded ${(bytes / 1e6).toFixed(1)} MB`); await p.close(); }
await b.close();
