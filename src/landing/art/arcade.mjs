/** The sandstone arcade in front: ashlar wall, three arches with carved columns, sunlit reveals, and the paved court. */
import { rng, n, poly, path, rect, gradient, radial, mix, layer } from './util.mjs';
import { HORIZON, FLOOR } from './view.mjs';
import { shadowCrown } from './palm.mjs';

export const BAY = 1400, R = 500, RING = 600; const X0 = -3400, X1 = 3700, TOP = -2700, DEPTH = .88;
const STONE = '#dcbd8c', JOINT = '#a9824f';
const pt = (r, deg, cx = 0) => [cx + r * Math.cos((deg * Math.PI) / 180), -r * Math.sin((deg * Math.PI) / 180)];
const back = ([x, y], cx) => [cx + (x - cx) * DEPTH, HORIZON + (y - HORIZON) * DEPTH];

/** Coursed ashlar as a repeating pattern: long quiet blocks, tiny tone changes, soft joints. */
function ashlar() {
  const r = rng(8), w = 1400, rows = [64, 52, 70, 58, 64, 50, 72, 56, 66, 48], H = rows.reduce((a, b) => a + b), tones = ['#dfc190', '#dabb89', '#e2c696', '#d7b785', '#ddbf8d']; let y = 0; const by = {}; let hi = '', lo = '';
  for (const h of rows) { let x = -r.range(0, 120); const first = x; while (x < w + first - 60) { let bw = r.range(110, 270); if (x + bw > w + first - 90) bw = w + first - x; const t = r.pick(tones); (by[t] ??= []).push(`M${n(x)} ${y}h${n(bw)}v${h}h${n(-bw)}z`); if (x < 0) by[t].push(`M${n(x + w)} ${y}h${n(bw)}v${h}h${n(-bw)}z`); hi += `M${n(x + 2)} ${y + 1.5}h${n(bw - 3)}`; lo += `M${n(x)} ${y}v${h}`; x += bw; } lo += `M0 ${y}h${w}`; y += h; }
  return `<pattern id="ashlar" width="${w}" height="${H}" patternUnits="userSpaceOnUse">${rect(0, 0, w, H, STONE)}${Object.entries(by).map(([t, d]) => path(d.join(''), t)).join('')}<path d="${hi}" stroke="#f3deb4" stroke-opacity=".5" stroke-width="1.6"/><path d="${lo}" stroke="${JOINT}" stroke-opacity=".3" stroke-width="1.8"/></pattern>`;
}
/** Direction-dependent light on the inside faces of an arch: the right jamb faces the sun. */
function reveal(cx) {
  const r = rng(40 + cx); let o = '';
  const face = (a, b, light) => path(poly([a, b, back(b, cx), back(a, cx)]), mix('#7c5538', '#f6d9a4', light)) ; const jamb = [FLOOR, 500, 384, 262, 138, 0];
  for (let i = 0; i < 5; i++) { o += face([cx - R, jamb[i]], [cx - R, jamb[i + 1]], .16 + r.range(0, .06)); o += face([cx + R, jamb[i]], [cx + R, jamb[i + 1]], .84 + r.range(0, .12)); }
  const c = 23; for (let i = 0; i < c; i++) { const a = (180 * i) / c, b = (180 * (i + 1)) / c, m = ((a + b) / 2) * Math.PI / 180, l = .5 + .42 * Math.cos(m) - .12 * Math.sin(m); o += face(pt(R, a, cx), pt(R, b, cx), l + r.range(-.03, .03)); }
  const edge = [[cx - R, FLOOR], [cx - R, 0], ...Array.from({ length: 41 }, (_, i) => pt(R, 180 - 4.5 * i, cx)), [cx + R, FLOOR]].map(p => back(p, cx));
  return o + `<path d="${poly(edge, { close: false })}" fill="none" stroke="#6b452c" stroke-opacity=".35" stroke-width="3"/>`;
}
function ring(cx) {
  const r = rng(60 + cx), c = 23, tones = ['#e8cb98', '#dcb983', '#e2c190', '#d6b07a']; let o = '', joints = '';
  const arc = (rad, w, col, op = 1, f = 180, t = 0) => { const [x1, y1] = pt(rad, f, cx), [x2, y2] = pt(rad, t, cx); return `<path d="M${n(x1, 1)} ${n(y1, 1)}A${rad} ${rad} 0 0 1 ${n(x2, 1)} ${n(y2, 1)}" fill="none" stroke="${col}" stroke-width="${w}"${op < 1 ? ` stroke-opacity="${op}"` : ''}/>`; };
  o += arc(RING + 30, 14, '#8a5f3a', .2, 128, 0) + arc(RING + 38, 14, '#8a5f3a', .1, 112, 0) + arc(RING + 14, 26, '#ead0a0') + arc(RING + 24, 6, '#f8e6c0', .9) + arc(RING + 3, 5, '#9b7146', .7);
  for (let i = 0; i < c; i++) { const a = (180 * i) / c, b = (180 * (i + 1)) / c, m = Math.cos(((a + b) / 2) * Math.PI / 180); o += path(poly([pt(R, a, cx), pt(RING, a, cx), pt(RING, (a + b) / 2, cx), pt(RING, b, cx), pt(R, b, cx), pt(R, (a + b) / 2, cx)]), mix(r.pick(tones), m < 0 ? '#fbe7bd' : '#c79a66', Math.abs(m) * .22)); const [x1, y1] = pt(R, a, cx), [x2, y2] = pt(RING, a, cx); if (i) joints += `M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`; }
  return o + `<path d="${joints}" stroke="#94693f" stroke-opacity=".6" stroke-width="2.4"/>` + arc(R + 7, 14, '#f3dcae') + arc(R + 17, 5, '#a67a4c', .65) + arc(RING - 16, 4, '#a67a4c', .4);
}
/** Engaged column with a carved leaf capital, centred at x. */
function column(x) {
  const w = 37, top = 112, bot = 548, leaf = (lx, s, h, f) => path(`M${n(lx - s)} ${top}Q${n(lx - s * 1.1)} ${top - h * .6} ${n(lx)} ${top - h}Q${n(lx + s * 1.1)} ${top - h * .6} ${n(lx + s)} ${top}z`, f);
  let o = rect(x - 50, 0, 100, FLOOR, '#a97c50') + path(`M${x - w} ${top}h${w * 2}L${x + w + 3} ${bot}h${-2 * w - 6}z`, 'url(#shaft)');
  o += path(`M${x - w - 2} ${top}Q${x - w - 4} 62 ${x - 50} 34h100Q${x + w + 4} 62 ${x + w + 2} ${top}z`, 'url(#shaft)');
  for (const [lx, s, h, f] of [[x - 32, 13, 66, '#f1d7a5'], [x + 32, 13, 66, '#b98e5d'], [x, 15, 70, '#e2c08b'], [x - 17, 14, 46, '#f6dfb1'], [x + 17, 14, 46, '#cda26d']]) o += leaf(lx, s, h, f);
  o += `<path d="M${x - 40} 38q-9 14 5 17M${x + 40} 38q9 14-5 17" fill="none" stroke="#8a5f3a" stroke-width="4" stroke-linecap="round"/>`;
  o += rect(x - w - 5, top - 3, w * 2 + 10, 9, '#efd3a0') + rect(x - w - 5, top + 5, w * 2 + 10, 3, '#94693f', 'fill-opacity=".6"');
  o += rect(x - 54, 14, 108, 21, '#ecd0a0') + rect(x - 58, 0, 116, 15, '#f5dfb2') + rect(x - 54, 33, 108, 3, '#8a5f3a', 'fill-opacity=".55"');
  return o + rect(x - w - 7, bot, w * 2 + 14, 12, '#ecd0a0') + rect(x - w - 12, bot + 12, w * 2 + 24, 16, '#d9b683') + rect(x - 54, bot + 28, 108, 44, '#e2c08d') + rect(x - 54, bot + 28, 108, 3, '#f8e6c0') + rect(x - w - 7, bot + 11, w * 2 + 14, 2.5, '#8a5f3a', 'fill-opacity=".5"');
}
/** The arch is drawn once and reused. Landscape leaves a blind wall on the left for the words; portrait is symmetrical. */
export function arcade() {
  const defs = `<defs>${ashlar()}${gradient('shaft', [[0, '#c89e69'], [.2, '#f7e0b2'], [.45, '#e3c08a'], [.8, '#b78b5a'], [1, '#96693f']], 'x1="0" y1="0" x2="1" y2="0"')}${gradient('base', [[0, '#8a5f3a', 0], [1, '#8a5f3a', .3]], 'x1="0" y1="0" x2="0" y2="1"')}`
    + radial('sun', [[0, '#fff2d2', .66], [.5, '#ffedc6', .26], [1, '#ffedc6', 0]], 'gradientUnits="userSpaceOnUse" cx="-1500" cy="-560" r="1900"') + gradient('dusk', [[0, '#8a4e26', 0], [1, '#8a4e26', .34]], `gradientUnits="userSpaceOnUse" x1="-100" y1="-300" x2="3400" y2="500"`)
    + `<g id="arch">${reveal(0)}${ring(0)}${column(-RING + 50)}${column(RING - 50)}</g></defs>`;
  const build = (name, arches, lit, body) => {
    const hole = arches.map(c => `M${c - R} ${FLOOR + 4}V0A${R} ${R} 0 0 1 ${c + R} 0V${FLOOR + 4}z`).join(''), face = `M${X0} ${TOP}H${X1}V${FLOOR}H${X0}z${hole}`, r = rng(90), first = arches[0]; let base = `<path fill-rule="evenodd" d="M${X0} 400H${X1}V${FLOOR}H${X0}z${arches.map(c => `M${c - R} 400H${c + R}V${FLOOR}H${c - R}z`).join('')}" fill="url(#base)"/>`;
    for (const [a, b] of [[X0, first - RING + 2], ...arches.map((c, i) => [c + RING - 2, i < arches.length - 1 ? c + BAY - RING + 2 : X1])]) { const e = Math.min(b, X1); base += rect(a, 566, e - a, 54, '#d6b27e') + rect(a, 560, e - a, 9, '#f3dcae') + rect(a, 569, e - a, 3, '#8a5f3a', 'fill-opacity=".45"'); let j = ''; for (let x = a + r.range(120, 200); x < e - 40; x += r.range(180, 300)) j += `M${n(x)} 571v49`; base += `<path d="${j}" stroke="#94693f" stroke-opacity=".5" stroke-width="2"/>`; }
    return layer(`wall ${name}`, [X0, TOP, X1 - X0, FLOOR - TOP + 4], `${body}<path fill-rule="evenodd" d="${face}" fill="url(#ashlar)"/>${base}<path fill-rule="evenodd" d="${face}" fill="url(#${lit})"/>${arches.map(c => `<use href="#arch"${c ? ` x="${c}"` : ''}/>`).join('')}${lit === 'sun' ? `<path fill-rule="evenodd" d="${face}" fill="url(#dusk)"/>` : ''}`);
  };
  return `<svg class="t-defs" width="0" height="0">${defs}</svg>` + build('wide', [0, BAY, BAY * 2], 'sun', '') + build('tall', [-BAY, 0, BAY], 'sun', '');
}
/** Court paving in the same perspective as the view. */
export function court() {
  const bottom = 1700, g = gradient('pave', [[0, '#ecd1a0'], [.25, '#e2c290'], [1, '#d3ae7a']], `gradientUnits="userSpaceOnUse" x1="0" y1="${FLOOR}" x2="0" y2="${bottom}"`) + gradient('contact', [[0, '#7a5030', .5], [1, '#7a5030', 0]], 'x1="0" y1="0" x2="0" y2="1"');
  let rays = '', rows = ''; for (let i = -40; i <= 44; i++) { const x = i * 190, t = (bottom - HORIZON) / (FLOOR - HORIZON); rays += `M${n(x)} ${FLOOR}L${n(x * t)} ${bottom}`; } for (let d = 1; d > .16; d *= .885) { const y = HORIZON + (FLOOR - HORIZON) / d; if (y < bottom && y > FLOOR + 2) rows += `M${X0} ${n(y, 1)}H${X1}`; }
  return layer('court', [X0, FLOOR, X1 - X0, bottom - FLOOR], `<defs>${g}</defs>${rect(X0, FLOOR, X1 - X0, bottom - FLOOR, 'url(#pave)')}<path d="${rays}${rows}" stroke="#a67a4c" stroke-opacity=".24" stroke-width="2.2" fill="none"/>${rect(X0, FLOOR, X1 - X0, 26, 'url(#contact)')}`);
}
/** Soft shadow of an unseen palm behind the viewer, cast on the sunlit wall. */
export function shade() { return `<svg class="t-shade" viewBox="-625 -560 1250 1290"><g fill="#6d3f1c"><path d="M-24 10h48l26 720h-100z"/><path d="${shadowCrown(71, 430)}"/></g></svg>`; }
