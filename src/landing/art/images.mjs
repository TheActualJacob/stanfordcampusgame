#!/usr/bin/env node
/** Renders the share image and the touch icon from the same drawing. Needs the dev server on :5199 and Chrome. Run: node src/landing/art/images.mjs */
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import sharp from 'sharp';
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../public/assets/landing'), exe = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(f => f && fs.existsSync(f));
const b = await chromium.launch({ headless: true, args: ['--no-sandbox'], ...(exe ? { executablePath: exe } : {}) });
try {
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, reducedMotion: 'reduce' }); await p.route('**/src/main.ts*', r => r.abort()); await p.goto('http://localhost:5199/', { waitUntil: 'load' });
  await p.addStyleTag({ content: '#landing{--strip:46px!important;--fs:21px!important;--col:470px!important;--edge:72px!important}.t-actions,.t-facts{display:none!important}.t-intro{padding-top:128px!important}.t-legal{position:fixed;left:72px;bottom:84px;padding:0!important;font-size:19px!important;flex-direction:column;width:440px}.t-page{height:630px}.t-legal a{text-decoration:none}' }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(1200);
  await sharp(await p.screenshot()).resize(1200, 630).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(out, 'social.jpg'));
  const svg = fs.readFileSync(path.join(out, 'icon.svg'), 'utf8').replace(' rx="14"', ''); await sharp(Buffer.from(svg), { density: 300 }).resize(180, 180).png().toFile(path.join(out, 'icon-180.png'));
} finally { await b.close(); }
for (const f of fs.readdirSync(out)) console.log(f, (fs.statSync(path.join(out, f)).size / 1024).toFixed(1) + ' KB');
