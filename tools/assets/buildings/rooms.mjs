/** Bakes rooms.html into public/assets/buildings/rooms.webp and people.webp (4 × 4 tiles each).
 *  node tools/shot.mjs --path /tools/assets/buildings/rooms.html --script tools/assets/buildings/rooms.mjs --timeout 900    (env SPP = samples per pixel, ONLY = room|sprite) */
import path from 'node:path'; import fs from 'node:fs';
export default async (page, { log }) => {
  const { default: sharp } = await import('sharp'); await page.waitForFunction('window.__ready'); const OUT = path.resolve('public/assets/buildings'), spp = +(process.env.SPP || 600), n = 512, only = process.env.ONLY;
  for (const [kind, file] of [['room', 'rooms'], ['sprite', 'people']]) {
    if (only && only !== kind) continue; const tiles = []; for (let i = 0; i < 16; i++) { const t = Date.now(), url = await page.evaluate(([k, i, s]) => bake(k, i, s), [kind, i, spp]); tiles.push({ input: Buffer.from(url.split(',')[1], 'base64'), left: (i % 4) * n, top: (i >> 2) * n }); log(kind, i, Date.now() - t, 'ms'); }
    const png = await sharp({ create: { width: n * 4, height: n * 4, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(tiles).png().toBuffer(); fs.mkdirSync('tools/raw/buildings/rooms', { recursive: true }); fs.writeFileSync(`tools/raw/buildings/rooms/${file}.png`, png);
    let im = sharp(png).median(3); if (kind === 'room') im = im.flatten({ background: '#000' }); await im.webp({ quality: 78, alphaQuality: 70, smartSubsample: true, effort: 6 }).toFile(path.join(OUT, file + '.webp')); log(file, (fs.statSync(path.join(OUT, file + '.webp')).size / 1024).toFixed(0), 'KB');
  }
};
