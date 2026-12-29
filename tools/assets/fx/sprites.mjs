/**
 * Small sprite atlases, all drawn here from code.
 *   cards.webp  4x4 x 128 px, sRGB colour + alpha: leaves, twigs, paper, banknote, star, petals
 *   water.webp  4x4 x 128 px, linear: normal x, normal y, thickness, coverage. Rows: drops, strands, torn sheets, spray
 *   marks.webp  4x2 x 256 px, linear: coverage, height, detail. Paint 0-2, puddle 3, scorch 4-5, cracks 6-7
 *   node tools/assets/fx/sprites.mjs [preview prefix]
 */
import path from 'node:path'; import { fileURLToPath } from 'node:url'; import sharp from 'sharp'; import { makeNoise, clamp01, mix, smooth } from './noise.mjs';
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../public/assets/fx'), prev = process.argv[2], { perlin, r } = makeNoise(77);

// ── cards ──
const vein = (len, w, n, col, op = .5) => `<path d="M0 ${-len}V${len}" stroke="${col}" stroke-width="2" opacity="${op}"/>` + Array.from({ length: n }, (_, i) => { const y = -len * .75 + i * (len * 1.5 / n), k = w * (1 - Math.abs(y) / len * .7); return `<path d="M0 ${y + 8}L${k} ${y - 6}M0 ${y + 8}L${-k} ${y - 6}" stroke="${col}" stroke-width="1" opacity="${op * .8}"/>`; }).join('');
const grad = (id, a, b, c) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
const lobed = (n, R, k) => { let d = ''; const N = 72; for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, y = -Math.cos(a), side = Math.sin(a), w = Math.pow(Math.abs(side), .7) * Math.sign(side) * R * (1 - k * (.5 + .5 * Math.cos((y + 1) * n * Math.PI))) * (.72 + .28 * y); d += `${i ? 'L' : 'M'}${(w).toFixed(1)} ${(y * 54).toFixed(1)}`; } return d + 'Z'; };
const cards = [
  [grad('a', '#8a6a35', '#6d4c22', '#523716'), `<path d="M0-52C26-38 30-6 22 24C16 44 6 52 0 56C-6 52-18 44-23 22C-30-8-24-38 0-52Z" fill="url(#a)"/>${vein(48, 20, 7, '#3b2710')}`], // coast live oak, dry
  [grad('b', '#a9813f', '#8a5f2a', '#6b431c'), `<path d="${lobed(4, 40, .55)}" fill="url(#b)"/>${vein(50, 24, 5, '#4a2f12')}`], // valley oak
  [grad('c', '#7d8a52', '#67703a', '#8a5a35'), `<path d="M10-58C24-20 22 18-14 58C-10 26-22-10 10-58Z" fill="url(#c)"/><path d="M10-58C8-14 4 22-14 58" stroke="#c9c08a" stroke-width="1.6" fill="none" opacity=".7"/>`], // eucalyptus sickle
  [grad('d', '#a3583a', '#7d3a24', '#5f2d20'), `<path d="M-8-58C-26-16-20 20 12 58C10 24 20-14-8-58Z" fill="url(#d)"/><path d="M-8-58C-8-10-2 22 12 58" stroke="#dba67c" stroke-width="1.6" fill="none" opacity=".6"/>`],
  [grad('e', '#c79a3c', '#a97324', '#8b5420'), `<path d="M0 58L-3 34L-34 40L-26 20L-52 6L-30-4L-34-30L-14-20L0-56L14-20L34-30L30-4L52 6L26 20L34 40L3 34Z" fill="url(#e)" stroke-linejoin="round" stroke="#a97324" stroke-width="4"/><path d="M0 56V-46M0 30L-38 6M0 30L38 6M0 14L-26-22M0 14L26-22" stroke="#6b4316" stroke-width="1.6" opacity=".6"/>`], // sycamore
  ['', [-14, -6, 0, 7, 15].map((x, i) => `<path d="M${x * .4} 58Q${x} 0 ${x * 2.6 + (i % 2 ? 6 : -4)} ${-56 + i * 5}" stroke="${['#c9b274', '#b59a58', '#d8c68c', '#a88d4c', '#c4ab68'][i]}" stroke-width="${3.2 - i % 2}" fill="none" stroke-linecap="round"/>`).join('')], // dry grass
  ['', `<path d="M-40 44Q-6 10 44-46M-6 12L-26-18M10-8L38 4M22-22L18-50" stroke="#5a4630" stroke-width="4.5" fill="none" stroke-linecap="round"/><path d="M-40 43Q-6 9 44-47" stroke="#8a7252" stroke-width="1.4" fill="none"/>`], // twig
  [grad('f', '#b7a184', '#93795c', '#6f5840'), `<path d="M-14-58L12-54L16-10L10 20L15 56L-10 58L-16 18L-9-14Z" fill="url(#f)"/><path d="M-6-50L-4 50M4-50L6 52" stroke="#5a4632" stroke-width="1.5" opacity=".6"/>`], // bark
  [grad('g', '#dfe7d2', '#c6d3b3', '#d3dcc2'), `<rect x="-58" y="-27" width="116" height="54" rx="2" fill="url(#g)"/><rect x="-53" y="-22" width="106" height="44" fill="none" stroke="#5f7d57" stroke-width="2.5"/><ellipse rx="17" ry="19" fill="#a9bb98" stroke="#5f7d57" stroke-width="2"/><path d="M-6-8L0-12L6-8V8H-6Z" fill="#6f8a63"/><text x="-46" y="-8" font-size="13" font-family="Georgia" fill="#4f6d48">20</text><text x="33" y="18" font-size="13" font-family="Georgia" fill="#4f6d48">20</text>`], // campus cash
  ['', `<path d="M0-54L15.500-17.500L55-14L25 12L34 51L0 30.500L-34 51L-25 12L-55-14L-15.500-17.500Z" fill="#fff" stroke="#fff" stroke-width="7" stroke-linejoin="round"/>`], // star
  [grad('h', '#fff', '#e9e9e9', '#fff'), `<rect x="-34" y="-54" width="68" height="108" fill="url(#h)"/>`], // confetti strip
  [grad('i', '#fff', '#dcdcdc', '#fff'), `<circle r="50" fill="url(#i)"/>`],
  [grad('j', '#fbfaf6', '#e8e5dc', '#f6f3ea'), `<path d="M-50-38L18-52L52-30L46 44L-20 52L-54 24Z" fill="url(#j)"/><path d="M-36-20L32-30M-38-6L36-16M-38 8L30-2M-36 22L10 16" stroke="#9a978e" stroke-width="2.4"/>`], // torn notes
  [grad('k', '#e08bbd', '#c0478f', '#a6337b'), `<path d="M0 54C-44 28-46-26-12-50C-4-54 4-54 12-50C46-26 44 28 0 54Z" fill="url(#k)"/>${vein(44, 26, 5, '#7e2260', .35)}`], // bougainvillea
  ['', `<path d="M0-56L48-28V28L0 56L-48 28V-28Z" fill="#fff"/>`], // glitter flake
  [grad('l', '#b9c98a', '#8ea65a', '#6f8c43'), `<path d="M0-54C28-34 30 4 0 56C-30 4-28-34 0-54Z" fill="url(#l)"/>${vein(48, 20, 7, '#52692f')}`], // green leaf
];
const T = 128, svg = (defs, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${T}" height="${T}" viewBox="-64 -64 128 128"><defs>${defs}</defs>${body}</svg>`);
{
  const tiles = await Promise.all(cards.map(c => sharp(svg(...c)).raw().toBuffer())), S = T * 4, o = Buffer.alloc(S * S * 4); tiles.forEach((t, id) => {
    let R = 0, G = 0, B = 0, w = 0; for (let i = 0; i < T * T; i++) { const a = t[i * 4 + 3]; R += t[i * 4] * a; G += t[i * 4 + 1] * a; B += t[i * 4 + 2] * a; w += a; } R /= w; G /= w; B /= w; const organic = id < 8 || id === 13 || id === 15; // average colour outside, so mips keep their edges clean
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const s = (j * T + i) * 4, k = ((((id >> 2) * T + j) * S) + (id & 3) * T + i) * 4, a = t[s + 3] / 255, m = organic ? 1 + .22 * perlin(i * .06 + id * 9, j * .06, 2) + .14 * perlin(i * .2, j * .2 + id * 5, 8) : 1; o[k] = Math.min(255, mix(R, t[s] * m, Math.min(1, a * 2))); o[k + 1] = Math.min(255, mix(G, t[s + 1] * m, Math.min(1, a * 2))); o[k + 2] = Math.min(255, mix(B, t[s + 2] * m, Math.min(1, a * 2))); o[k + 3] = t[s + 3]; }
  }); const raw = { raw: { width: S, height: S, channels: 4 } }, q = await sharp(o, raw).webp({ quality: 80, alphaQuality: 80, effort: 6, exact: true }).toFile(dir + '/cards.webp'); console.log('cards', q.size); if (prev) await sharp(o, raw).flatten({ background: '#445' }).png().toFile(prev + '_cards.png');
}
// ── water: height fields from blended balls ──
{
  const S = T * 4, o = Buffer.alloc(S * S * 4); for (let id = 0; id < 16; id++) {
    const row = id >> 2, balls = [], b = (x, y, s, sx = 1, sy = 1) => balls.push([x, y, s, sx, sy]);
    if (row === 0) { b((r() - .5) * .2, (r() - .5) * .2, .3 + r() * .1, 1 + r() * .3, 1 + r() * .4); for (let i = 0; i < 5; i++) { const a = r() * 6.28, d = .3 + r() * .4; b(Math.cos(a) * d, Math.sin(a) * d, .05 + r() * .13); } }
    else if (row === 1) { let x = (r() - .5) * .2, w = .15 + r() * .05; for (let y = -.85; y < .8; y += .07) { x += (r() - .5) * .09; b(x, y, w * (1.15 - .75 * (y + .85) / 1.7) * (.75 + .5 * r()), 1, 1.5); } for (let i = 0; i < 6; i++) b(x + (r() - .5) * .5, r() * 1.4 - .6, .03 + r() * .06, 1, 1.4); }
    else if (row === 3) for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = Math.pow(r(), .6) * .85; b(Math.cos(a) * d, Math.sin(a) * d, .018 + r() * r() * .085); }
    const h = new Float32Array(T * T); for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const x = (i + .5) / T * 2 - 1, y = (j + .5) / T * 2 - 1; let v = 0; if (row === 2) { const wx = x + perlin(x * 2, y * 2, id) * .3, wy = y + perlin(x * 2 + 9, y * 2, id) * .3, d = Math.hypot(wx, wy), web = 1 - Math.abs(perlin(wx * 3.2, wy * 2.4, id * 3 + 1)) * 2.2, fine = 1 - Math.abs(perlin(wx * 7, wy * 6, id * 3 + 2)) * 2; v = clamp01((web * .72 + fine * .4) * smooth(.95, .35, d) - .22) * .55; const drops = perlin(x * 13, y * 13, id * 7); if (d > .4 && d < .9 && drops > .55) v = Math.max(v, (drops - .55) * .9); }
      else { let f = 0; for (const [bx, by, s, sx, sy] of balls) { const dx = (x - bx) / sx, dy = (y - by) / sy, q = (dx * dx + dy * dy) / (s * s * 2.4); if (q < 1) f += Math.pow(1 - q, 3); } v = f > .32 ? Math.sqrt(Math.min(3.4, f - .32)) * .3 : 0; }
      h[j * T + i] = v * smooth(1, .9, Math.max(Math.abs(x), Math.abs(y)));
    }
    const H = (i, j) => h[Math.max(0, Math.min(T - 1, j)) * T + Math.max(0, Math.min(T - 1, i))]; for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const k = ((((row * T) + j) * S) + (id & 3) * T + i) * 4, nx = (H(i - 1, j) - H(i + 1, j)) * T * .26, ny = (H(i, j + 1) - H(i, j - 1)) * T * .26, l = Math.hypot(nx, ny, 1), v = H(i, j); o[k] = Math.round((nx / l * .5 + .5) * 255); o[k + 1] = Math.round((ny / l * .5 + .5) * 255); o[k + 2] = Math.round(clamp01(v * 2) * 255); o[k + 3] = Math.round(smooth(0, .09, v) * 255); }
  } const raw = { raw: { width: S, height: S, channels: 4 } }, q = await sharp(o, raw).webp({ quality: 82, alphaQuality: 80, effort: 6, exact: true, smartSubsample: true }).toFile(dir + '/water.webp'); console.log('water', q.size); if (prev) await sharp(o, raw).flatten({ background: '#000' }).png().toFile(prev + '_water.png');
}
// ── marks on the ground ──
{
  const M = 256, W = M * 4, H = M * 2, o = Buffer.alloc(W * H * 3); for (let id = 0; id < 8; id++) {
    const blobs = [], lines = [], q = makeNoise(200 + id), rr = q.r, ns = q.perlin; if (id < 4) { blobs.push([0, 0, id === 3 ? .56 : .36]); for (let i = 0; i < (id === 3 ? 7 : 16); i++) { const a = rr() * 6.28, d = (id === 3 ? .35 : .34) + rr() * .42, s = (id === 3 ? .16 : .085) * (1 - (d - .3) * .9) * (.5 + rr()); blobs.push([Math.cos(a) * d, Math.sin(a) * d, s]); if (id < 3) for (let k = .3; k < 1; k += .14) blobs.push([Math.cos(a) * d * k, Math.sin(a) * d * k, s * .55]); } if (id < 3) for (let i = 0; i < 34; i++) { const a = rr() * 6.28, d = .5 + rr() * .42; blobs.push([Math.cos(a) * d, Math.sin(a) * d, .01 + rr() * .025]); } }
    if (id > 5) { const grow = (x, y, a, w, n) => { for (let i = 0; i < n; i++) { const X = x + Math.cos(a) * .055, Y = y + Math.sin(a) * .055; if (Math.hypot(X, Y) > .93) return; lines.push([x, y, X, Y, w]); x = X; y = Y; a += (rr() - .5) * 1.1; w *= .94; if (rr() < .2 && w > .004) grow(x, y, a + (rr() < .5 ? 1 : -1) * (.5 + rr() * .6), w * .7, n - i - 2); } }; for (let i = 0; i < 7; i++) grow(0, 0, i / 7 * 6.28 + rr() * .6, .017, 15); }
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const x = (i + .5) / M * 2 - 1, y = (j + .5) / M * 2 - 1, d = Math.hypot(x, y), edge = smooth(1, .92, Math.max(Math.abs(x), Math.abs(y))); let cov = 0, h = 0, det = .5 + .5 * ns(x * 9, y * 9, 4);
      if (id < 4) { const wx = x + ns(x * 3, y * 3, 1) * .06, wy = y + ns(x * 3 + 5, y * 3, 1) * .06; let f = 0; for (const [bx, by, s] of blobs) { const e = ((wx - bx) ** 2 + (wy - by) ** 2) / (s * s * 2.2); if (e < 1) f += (1 - e) ** 3; } cov = smooth(.2, .27, f); h = clamp01(Math.sqrt(Math.max(0, f - .2)) * .9 + ns(x * 6, y * 6, 2) * .12); if (id === 3) h = smooth(.2, .7, f) * .6; }
      else if (id < 6) { const a = Math.atan2(y, x), ray = ns(Math.cos(a) * 5, Math.sin(a) * 5, id) * .5 + ns(Math.cos(a) * 14, Math.sin(a) * 14, id + d * 1.2) * .5, body = smooth(.98 + ray * .3, .1, d + ray * .16); let f = 0, k = .5; for (let c = 0, z = 4; c < 4; c++) { f += k * ns(x * z, y * z, c + id); z *= 2.1; k *= .5; } cov = clamp01(body * (1.05 + f * .9)); h = clamp01(.5 + f); det = smooth(.35, 0, d + f * .3); }
      else { let m = 9; for (const [a, b, c, e, w] of lines) { const dx = c - a, dy = e - b, t = clamp01(((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy)), q = Math.hypot(x - a - dx * t, y - b - dy * t) - w * .5; if (q < m) m = q; } cov = smooth(.011, 0, m); h = 1 - smooth(.05, 0, m); cov = Math.max(cov, smooth(.17, .02, d + ns(x * 11, y * 11, 3) * .06) * .85); }
      const k = (((id >> 2) * M + j) * W + (id & 3) * M + i) * 3; o[k] = clamp01(cov * edge) * 255; o[k + 1] = clamp01(h) * 255; o[k + 2] = clamp01(det) * 255;
    }
  } const raw = { raw: { width: W, height: H, channels: 3 } }, q = await sharp(o, raw).webp({ quality: 80, effort: 6, smartSubsample: true }).toFile(dir + '/marks.webp'); console.log('marks', q.size); if (prev) await sharp(o, raw).png().toFile(prev + '_marks.png');
}
