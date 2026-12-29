#!/usr/bin/env node
/** Checks a published copy the way a new player meets it: node tools/live.mjs https://address [visit|party]
 *  visit: nothing cached, from the title page into the game; time, data, failed files, errors, then a second visit.  party: two separate browsers meet over the real network. */
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const [base, what = 'visit'] = process.argv.slice(2), sleep = ms => new Promise(r => setTimeout(r, ms)); if (!base) { console.log('address missing'); process.exit(2); } fs.mkdirSync('shots/live', { recursive: true });
const kill = setTimeout(() => { console.log('BAD time is up'); process.exit(1); }, 110000), open = () => chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const watch = async (ctx, page) => { const w = { bytes: 0, files: 0, bad: new Map(), errs: new Map() }, add = (m, k) => m.set(k, (m.get(k) ?? 0) + 1), cdp = await ctx.newCDPSession(page); await cdp.send('Network.enable'); cdp.on('Network.loadingFinished', e => { w.bytes += e.encodedDataLength; w.files++; });
  page.on('response', r => { if (r.status() >= 400) add(w.bad, r.status() + ' ' + r.url()); }); page.on('requestfailed', r => add(w.bad, 'failed ' + r.url() + ' ' + r.failure()?.errorText)); page.on('pageerror', e => add(w.errs, String(e).slice(0, 200))); page.on('console', m => { if (m.type() === 'error') add(w.errs, m.text().slice(0, 200)); }); return w; };
const tell = (n, w) => { console.log(`${n}: ${(w.bytes / 1e6).toFixed(1)} MB in ${w.files} files, ${w.bad.size} failed, ${w.errs.size} kinds of error`); for (const m of [w.bad, w.errs]) for (const [t, c] of m) console.log(`  BAD x${c} ${t}`); };
if (what === 'visit') {
  const br = await open(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
  for (const n of ['first', 'second']) {
    const page = await ctx.newPage(), w = await watch(ctx, page), t0 = Date.now(); await page.goto(base, { waitUntil: 'domcontentloaded' }); const play = page.getByText(/^Play$/).first(); await play.waitFor({ timeout: 30000 }); console.log(n, 'title after', ((Date.now() - t0) / 1000).toFixed(1), 's'); await sleep(1500); await page.screenshot({ path: `shots/live/${n}_title.png` });
    const t1 = Date.now(); await play.click(); await page.waitForFunction(() => ['playing', 'cutscene'].includes(window.__game?.state), null, { timeout: 60000 }); console.log(n, 'playing', ((Date.now() - t1) / 1000).toFixed(1), 's after the click'); await sleep(7000); await page.screenshot({ path: `shots/live/${n}_play.png` });
    console.log(await page.evaluate(() => JSON.stringify({ state: __game.state, tier: __game.settings.quality ?? null, mission: __game.missions.active?.name ?? null, broken: [...__game.systems.values()].filter(s => s.__err).map(s => s.id) }))); tell(n, w); await page.close();
  } await br.close();
} else {
  const code = Array.from({ length: 5 }, () => 'BCDFGHJKMNPQRTVWXY'[Math.random() * 18 | 0]).join(''), brs = [await open(), await open()], ps = []; for (const [i, b] of brs.entries()) { const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }), page = await ctx.newPage(), w = await watch(ctx, page); ps.push([page, w]); await page.goto(`${base}/?auto=1&q=medium&tod=17&${i ? 'join' : 'host'}=${code}&at=${i ? '30.5,-240' : '28,-238'},1.84`, { waitUntil: 'domcontentloaded' }); await page.waitForFunction('window.__ready', null, { timeout: 45000 }); }
  const t0 = Date.now(), count = () => Promise.all(ps.map(([p]) => p.evaluate(() => __game.net.players.size))); let c = await count(); while (Math.min(...c) < 2 && Date.now() - t0 < 40000) { await sleep(500); c = await count(); } console.log(Math.min(...c) < 2 ? 'BAD' : 'ok', 'players seen by each side:', c.join(', '), 'after', ((Date.now() - t0) / 1000).toFixed(1), 's'); await sleep(2500);
  for (const [i, [p, w]] of ps.entries()) { await p.screenshot({ path: `shots/live/party_${i}.png` }); tell(i ? 'guest' : 'host', w); } for (const b of brs) await b.close();
} clearTimeout(kill);
