#!/usr/bin/env node
/**
 * Photographs every title-screen state at every size and measures it: console errors, text that overflows or is cut off, notices outside
 * the first screen, small touch targets and text contrast against the real drawn background (WCAG AA). Dev server must be on :5199.
 *   node src/landing/art/states.mjs [outDir=shots/landing] [only=loading,ready,...]
 */
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
const [out = 'shots/landing', only] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const SIZES = [[360, 740], [768, 1024], [1440, 900], [2560, 1080]], SAVE = JSON.stringify({ settings: { name: 'Maya' }, landing: { seconds: 4830, last: 1, cash: 1240, done: 3, total: 14 } });
const STATES = { loading: { hang: true, js: "__landing.codeLoaded();__landing.progress(.75,'Surveying campus')" }, ready: {}, returning: { save: true }, join: { q: '?join=KTRM' }, joinfail: { q: '?join=KTRM', js: "document.getElementById('landing-play').click()" }, error: { abort: true }, unsupported: { noGL: true } };
const exe = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(f => f && fs.existsSync(f)), b = await chromium.launch({ headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], ...(exe ? { executablePath: exe } : {}) });
const lum = c => { const f = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; }, ratio = (a, c) => (Math.max(a, c) + .05) / (Math.min(a, c) + .05);
let bad = 0; const say = (id, t) => { bad++; console.log(`${id}: ${t}`); };
async function one(state, [w, h]) {
  const s = STATES[state], id = `${state}-${w}x${h}`, c = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }), p = await c.newPage(); p.on('pageerror', e => say(id, 'page error ' + e.message)); p.on('console', m => m.type() === 'error' && !s.abort && say(id, 'console ' + m.text().slice(0, 160)));
  if (s.save) await p.addInitScript(v => localStorage.setItem('farmrun.v1', v), SAVE); if (s.noGL) await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : g.call(this, t, ...a); }; }); if (s.hang) await p.route('**/core/engine.ts*', () => {}); if (s.abort) await p.route('**/core/engine.ts*', r => r.abort());
  await p.goto('http://localhost:5199/' + (s.q ?? ''), { waitUntil: 'load' }); const want = s.hang ? 'loading' : s.abort ? 'failed' : s.noGL ? 'unsupported' : 'ready'; await p.waitForFunction(v => window.__landing?.model.phase === v, want, { timeout: 45000 }); await p.evaluate(() => document.fonts.ready); if (s.js) await p.evaluate(s.js); await p.waitForTimeout(700);
  await p.screenshot({ path: path.join(out, id + '.png') });
  const texts = await p.evaluate(() => { const r = [], root = document.getElementById('landing'), seen = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'; if (root.scrollWidth > root.clientWidth) r.push({ wide: true });
    for (const e of root.querySelectorAll('.t-page *')) { if (!seen(e) || e.classList.contains('t-sr') || e.closest('.t-sr')) continue; const own = [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()), q = e.getBoundingClientRect(); if (e.matches('button') && (q.height < 24 || q.width < 24)) r.push({ small: e.textContent }); if (!own) continue; const cs = getComputedStyle(e); r.push({ t: e.textContent.trim().slice(0, 40), x: q.x, y: q.y, w: q.width, h: q.height, color: cs.color.match(/[\d.]+/g).slice(0, 3).map(Number), size: parseFloat(cs.fontSize), bold: +cs.fontWeight >= 600, cut: e.scrollWidth > e.clientWidth + 1 && cs.overflow === 'hidden', legal: !!e.closest('.t-legal') }); } return r; });
  await p.addStyleTag({ content: '#landing .t-page *{color:transparent!important;text-decoration-color:transparent!important}' }); await p.waitForTimeout(250); const { data, info } = await sharp(await p.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let worst = 99, where = ''; for (const t of texts) {
    if (t.wide) { say(id, 'scrolls sideways'); continue; } if (t.small) { say(id, 'small target ' + t.small); continue; } if (t.cut) say(id, 'cut off: ' + t.t); if (t.legal && t.y + t.h > h) say(id, `notice below the first screen: ${t.t} (${Math.round(t.y + t.h - h)} px)`);
    const l = lum(t.color); let min = 99; for (let y = Math.max(0, Math.ceil(t.y)); y < Math.min(h, t.y + t.h); y += 2) for (let x = Math.max(0, Math.ceil(t.x)); x < Math.min(w, t.x + t.w); x += 3) { const i = (y * info.width + x) * 3; min = Math.min(min, ratio(l, lum([data[i], data[i + 1], data[i + 2]]))); }
    const need = t.size >= 24 || (t.size >= 18.66 && t.bold) ? 3 : 4.5; if (min < need) say(id, `contrast ${min.toFixed(2)} < ${need}: ${t.t}`); if (min < worst) { worst = min; where = t.t; }
  }
  console.log(`${id}  worst contrast ${worst.toFixed(2)} (${where})`); await c.close();
}
const jobs = Object.keys(STATES).filter(k => !only || only.split(',').includes(k)).flatMap(k => SIZES.map(z => [k, z])); await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = jobs.shift());) try { await one(...j); } catch (e) { say(j.join(' '), 'failed ' + e.message.split('\n')[0]); } })); await b.close(); console.log(bad ? `${bad} problems` : 'no problems'); process.exitCode = bad ? 1 : 0;
