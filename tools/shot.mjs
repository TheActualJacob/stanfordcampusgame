#!/usr/bin/env node
/**
 * Headless screenshots / scripted play using the machine's Chrome + GPU.
 *   node tools/shot.mjs --q "auto=1&at=0,100&tod=17" --out shots/me/a.png [--wait 3] [--size 1280x720] [--path /dev/x.html]
 *   --cams "x,y,z,yaw,pitch;x,y,z,yaw,pitch"   several fixed cameras in one page load → a_0.png, a_1.png … (y relative to terrain; yaw 0=east, 90=south)
 *   --eval "js"      run in page after load (may be async; result printed) before the shot
 *   --script f.mjs   export default async (page, {shot, sleep, log}) => {}  for multi-step play (page.keyboard.down('KeyW') …)
 *   --world dir      take map.bin, height.bin and veg.bin from there (a bake with BAKE_OUT=dir) where they exist
 *   --perf           print frame cost after the wait
 * window.__game is the Game; window.__setCam(x,y,z,yawDeg,pitchDeg) moves the dev camera. Max 4 browsers run at once machine-wide (queue).
 */
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) o[a[i].slice(2)] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true;
const L = path.join(os.tmpdir(), 'farmrun-shots'); fs.mkdirSync(L, { recursive: true }); let slot; const sleep = ms => new Promise(r => setTimeout(r, ms));
const alive = p => { try { process.kill(p, 0); return true; } catch { return false; } };
if (process.env.FARMRUN_LEAD) { slot = path.join(L, 'lead'); fs.writeFileSync(slot, String(process.pid)); } // one reserved slot for merging and checking
for (let t = 0; !slot; t++) { for (let i = 0; i < 4 && !slot; i++) { const f = path.join(L, 's' + i); try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); slot = f; } catch { const p = +(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : 0); if (p && !alive(p)) fs.rmSync(f, { force: true }); } } if (!slot) { if (t === 40) console.log('(waiting for a free browser slot)'); await sleep(250); } }
const done = () => fs.rmSync(slot, { force: true }); process.on('exit', done); process.on('SIGINT', () => process.exit(1)); process.on('SIGTERM', () => process.exit(1));
const [W, H] = String(o.size || (process.platform === 'darwin' ? '1280x720' : '640x360')).split('x').map(Number), out = String(o.out || 'shots/shot.png'); fs.mkdirSync(path.dirname(out), { recursive: true });
const mac = process.platform === 'darwin', found = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(f => fs.existsSync(f));
const how = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : mac ? { channel: 'chrome' } : found && !fs.existsSync(chromium.executablePath()) ? { executablePath: found } : {}; // Linux: software GL (slow; use small sizes)
const b = await chromium.launch({ ...how, headless: true, args: [...(mac ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox']), '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const limit = setTimeout(() => { console.log('TIMEOUT'); b.close().finally(() => process.exit(2)); }, (+o.timeout || (process.platform === 'darwin' ? 110 : 280)) * 1000);
try {
  const page = await b.newPage({ viewport: { width: W, height: H } }); const seen = new Map(); page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning' || o.verbose || /^\[/.test(m.text())) { const t = `${m.type()}: ${m.text()}`.slice(0, 600), n = (seen.get(t) || 0) + 1; seen.set(t, n); if (n === 1 && seen.size < 40) console.log(t); } }); page.on('pageerror', e => console.log('PAGEERROR', String(e.stack || e).slice(0, 800)));
  if (o.world) await page.route('**/world/*.bin', r => { const f = path.join(String(o.world), path.basename(new URL(r.request().url()).pathname)); return fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'application/octet-stream' }) : r.continue(); });
  await page.goto(`http://localhost:${o.port || 5199}${o.path || '/'}${o.q ? '?' + o.q : ''}`, { waitUntil: 'domcontentloaded' }); if (!o.path) await page.waitForFunction('window.__ready', null, { timeout: 240000 }); await sleep((+o.wait || 3) * 1000);
  const shot = async f => { fs.mkdirSync(path.dirname(f), { recursive: true }); await page.screenshot({ path: f }); console.log('saved', f); };
  if (o.eval) console.log('eval →', JSON.stringify(await page.evaluate(String(o.eval)), null, 1));
  if (o.script) await (await import(path.resolve(o.script))).default(page, { shot, sleep, log: console.log });
  else if (o.cams) { let i = 0; for (const c of String(o.cams).split(';')) { await page.evaluate(`__setCam(${c})`); await sleep((+o.settle || 2.5) * 1000); await shot(out.replace(/\.png$/, `_${i++}.png`)); } } else await shot(out);
  if (o.perf) console.log('perf', await page.evaluate('JSON.stringify(__game.cost)'));
} catch (e) { console.log('ERROR', e.message); process.exitCode = 1; } finally { clearTimeout(limit); await b.close(); done(); }
