/** Flame flipbook: tongues of warped, rising noise, 64 looping frames in an 8x8 atlas. One channel: heat, stored as a square root.  node tools/assets/fx/flames.mjs [preview.png] */
import path from 'node:path'; import { fileURLToPath } from 'node:url'; import sharp from 'sharp'; import { makeNoise, clamp01, mix, smooth } from './noise.mjs';
const TILE = 128, F = 64, OVER = 16, SS = 2, layers = [3, 17, 41].map(s => makeNoise(s).perlin), S = TILE * 8;
/** x -1..1, y 0 (base) .. 1 (tip), t seconds. */
function heat(x, y, t) {
  let sum = 0; for (let l = 0; l < 3; l++) {
    const n = layers[l], off = [-.2, .22, 0][l], tall = [.78, .7, 1][l] * (1 + .22 * n(t * 1.7, l * 9.1, 2)), Y = y / tall; if (Y > 1.15) continue;
    const sway = n(y * 1.3 - t * 2.2, l * 5, t * .7) * .42 * Y + n(y * 3.4 - t * 4.1, l * 7 + 3, t) * .2 * Y, X = x - off * (1 - .5 * Y) - sway, w = [.3, .28, .4][l] * Math.pow(Math.max(0, 1.05 - Y), .62) * (.62 + .75 * smooth(0, .3, Y)) + .015;
    const lick = n(X * 4.2 + 2, y * 1.9 - t * 3.4, t * .9 + l * 4) * .62 + n(X * 9, y * 4.2 - t * 5.2, t * 1.4 + l) * .34 + n(X * 19, y * 9 - t * 7.5, t * 2) * .16; // tall streaks climbing with the gas
    const body = 1 - Math.abs(X) / w, d = body + lick * (.35 + 1.55 * Y) - Y * Y * .55; if (d <= 0) continue; const streak = .5 + .5 * n(X * 13 + 5, y * 3.2 - t * 5.6, t * 1.1 + l * 3), h = smooth(0, .8, d) * mix(.8, .3, Y) * (.45 + .75 * streak); sum = sum + h * (1 - sum * .6);
  }
  return clamp01(sum) * smooth(0, .16, y - .03 + .05 * layers[1](x * 5, t * 3, 1));
}
const img = Buffer.alloc(S * S), at = (f, i, j) => { let s = 0; for (let a = 0; a < SS; a++) for (let b = 0; b < SS; b++) { const x = ((i + (a + .5) / SS) / TILE) * 2 - 1, y = 1.03 - (j + (b + .5) / SS) / TILE * 1.06; s += heat(x * .92, y, f / 30); } return s / SS / SS; };
for (let f = 0; f < F; f++) for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) { let h = at(f, i, j); if (f < OVER) { const k = f / OVER; h = h * k + at(F + f, i, j) * (1 - k); } const e = smooth(0, 7, Math.min(i, j, TILE - 1 - i, TILE - 1 - j)); img[(Math.floor(f / 8) * TILE + j) * S + (f % 8) * TILE + i] = Math.round(Math.sqrt(clamp01(h)) * e * 255); }
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../public/assets/fx'), raw = { raw: { width: S, height: S, channels: 1 } }, r = await sharp(img, raw).webp({ quality: 66, effort: 6 }).toFile(dir + '/flames.webp'); console.log('flames', r.size); if (process.argv[2]) await sharp(img, raw).extract({ left: 0, top: 0, width: S, height: S / 2 }).png().toFile(process.argv[2]);
