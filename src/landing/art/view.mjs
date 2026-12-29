/** Everything seen through the arches: sky, foothills, tower, red-tile buildings, oaks, the palm avenue and the lawn. */
import { rng, n, poly, path, rect, circles, gradient, radial, mix, noise1, layer } from './util.mjs';
import { crown, palm } from './palm.mjs';

/** Scene units: arch opening is 1000 wide, 1 m is 162 units at the arch and shrinks to nothing at the horizon. */
export const HORIZON = 360, FLOOR = 620, EYE = 1.6;
const X0 = -1960, X1 = 3700, W = X1 - X0;
const HAZE = '#f1c79c';

function sky() {
  const g = gradient('sky', [[0, '#6f9dba'], [.3, '#94b7c2'], [.55, '#c8cdb9'], [.74, '#eed2a6'], [.88, '#f5c095'], [1, '#efac8b']], `gradientUnits="userSpaceOnUse" x1="0" y1="-640" x2="0" y2="${HORIZON}"`);
  const glow = radial('glow', [[0, '#fff0cc', .9], [.35, '#ffdca6', .5], [1, '#ffdca6', 0]], 'gradientUnits="userSpaceOnUse" cx="-130" cy="330" r="620" gradientTransform="matrix(1 0 0 .62 0 125)"');
  return layer('sky', [X0, -720, W, 1120], `<defs>${g}${glow}</defs>` + rect(X0, -720, W, 1120, 'url(#sky)') + rect(-760, -720, 1500, 1120, 'url(#glow)') + '<path d="M262-282a21 21 0 1 1-19 35a18 18 0 0 0 19-35z" fill="#fff6e2" fill-opacity=".8"/>');
}
/** Long, low evening clouds: stacked lens shapes that fade at both ends. */
function clouds() {
  const r = rng(5), defs = gradient('cl', [[0, '#fff1d6', 0], [.3, '#fff1d6', .75], [.62, '#ffe2bd', .6], [1, '#ffe2bd', 0]], 'x1="0" y1="0" x2="1" y2="0"') + gradient('cl2', [[0, '#e9a78d', 0], [.35, '#e9a78d', .55], [.7, '#e2a08c', .4], [1, '#e2a08c', 0]], 'x1="0" y1="0" x2="1" y2="0"');
  const streak = (x, y, w, h, fill) => { const top = [], bot = [], c = 26; for (let i = 0; i <= c; i++) { const t = i / c, e = Math.sin(Math.PI * t) ** .7; top.push([x + w * t, y - h * e * (.55 + .45 * Math.abs(Math.sin(i * 1.7 + x)))]); bot.push([x + w * t, y + h * .22 * e]); } return path(poly([...top, ...bot.reverse()]), fill); };
  let o = ''; for (const [cx, cy, s] of [[-1700, -110, 1], [-1350, 60, 1.1], [-330, -60, 1], [250, 60, .8], [-60, 190, .7], [480, -170, 1], [-420, -300, .9], [1150, -120, 1.1], [1500, 80, .9], [1900, -260, 1], [2500, 0, 1.1], [2900, -200, 1], [3250, 90, .9]]) for (let i = 0; i < 4; i++) o += streak(cx + r.range(-130, 60) * s, cy + i * 13 * s + r.range(-4, 4), r.range(260, 520) * s, r.range(7, 17) * s, i > 1 ? 'url(#cl2)' : 'url(#cl)');
  return layer('clouds', [X0 - 300, -520, W + 600, 800], `<defs>${defs}</defs>${o}`);
}
function ridge(seed, base, amp, freq, step = 22) { const a = noise1(seed), b = noise1(seed + 1), pts = [[X0, HORIZON + 30]]; for (let x = X0; x <= X1; x += step) pts.push([x, base - amp * (.55 + .45 * a(x * freq + 40)) - amp * .22 * b(x * freq * 4.3 + 9)]); pts.push([X1, HORIZON + 30]); return pts; }
const heightAt = (pts, x) => { for (let i = 2; i < pts.length - 1; i++) if (pts[i][0] >= x) return pts[i][1]; return HORIZON; };
function hills() {
  const r = rng(21), far = ridge(31, HORIZON - 34, 128, .0031), mid = ridge(47, HORIZON - 8, 92, .0044), near = ridge(63, HORIZON + 10, 58, .0058);
  const dots = (pts, count, lo, hi) => { const l = []; for (let i = 0; i < count; i++) { const x = r.range(X0, X1), y = heightAt(pts, x) + r.range(4, 34) ** 1.02, k = r.range(lo, hi), c = r.int(2, 4); for (let j = 0; j < c; j++) l.push([x + j * k * 1.1, y - r.range(0, k * .4), k * r.range(.7, 1.1)]); } return l; };
  return `<defs>${gradient('h1', [[0, '#8d96a4'], [.6, '#c0a9a2'], [1, HAZE]], `gradientUnits="userSpaceOnUse" x1="0" y1="190" x2="0" y2="372"`)}${gradient('h2', [[0, '#d0a15f'], [.6, '#dcb074'], [1, '#edc592']], `gradientUnits="userSpaceOnUse" x1="0" y1="260" x2="0" y2="372"`)}${gradient('h3', [[0, '#a98a4b'], [1, '#c4a562']], `gradientUnits="userSpaceOnUse" x1="0" y1="306" x2="0" y2="380"`)}</defs>`
    + path(poly(far), 'url(#h1)') + path(poly(mid), 'url(#h2)') + circles(dots(mid, 120, 2, 3.6), '#8a7a48') + path(poly(near), 'url(#h3)') + circles(dots(near, 130, 3, 5.4), '#5f6638');
}
/** Hoover Tower, simplified: two visible faces, window bays, belfry, tiled dome and lantern. m = metres to units. */
function tower(cx, base, m) {
  const X = v => cx + v * m, Y = v => base - v * m, L = '#f6dcae', L2 = '#e6c08a', S = '#b98d68', S2 = '#a0755a', T = '#b9563c', T2 = '#8d3d2d', bar = (a, b, lo, hi, f) => rect(X(a), Y(hi), (b - a) * m, (hi - lo) * m, f), e = 3.4;
  const box = (a, b, lo, hi, l = L, s = S) => bar(a, e, lo, hi, l) + bar(e, b, lo, hi, s);
  let o = box(-13, 13, 0, 13, L2, S2) + path(`M${n(X(-14.5), 1)} ${n(Y(13), 1)}L${n(X(-11), 1)} ${n(Y(16.5), 1)}H${n(X(11.5), 1)}L${n(X(14.5), 1)} ${n(Y(13), 1)}z`, T);
  o += box(-8.2, 8.2, 13, 62);
  let bays = ''; for (const x of [-6.6, -4.1, -1.6, .9]) bays += `M${n(X(x), 1)} ${n(Y(18), 1)}V${n(Y(56.5), 1)}a${n(.75 * m, 1)} ${n(.75 * m, 1)} 0 0 1 ${n(1.5 * m, 1)} 0V${n(Y(18), 1)}z`; o += path(bays, '#c99d6e');
  let sb = ''; for (const x of [4.3, 6]) sb += `M${n(X(x), 1)} ${n(Y(18), 1)}V${n(Y(56.5), 1)}h${n(1.05 * m, 1)}V${n(Y(18), 1)}z`; o += path(sb, '#8f654d');
  let floors = ''; for (let h = 21; h < 56; h += 3.4) floors += `M${n(X(-6.6), 1)} ${n(Y(h), 1)}h${n(9 * m, 1)}`; o += `<path d="${floors}" stroke="${L}" stroke-opacity=".5" stroke-width="${n(.5 * m, 1)}"/>`;
  o += box(-9.2, 9.2, 62, 64.2, '#fff0cc', '#c69a74') + box(-7.6, 7.6, 64.2, 72.5);
  let arches = ''; for (const x of [-6.2, -2.9, .4]) arches += `M${n(X(x), 1)} ${n(Y(65.4), 1)}v${n(-4 * m, 1)}a${n(1.15 * m, 1)} ${n(1.15 * m, 1)} 0 0 1 ${n(2.3 * m, 1)} 0v${n(4 * m, 1)}z`; o += path(arches, '#7a5747') + rect(X(4.6), Y(70.2), 1.7 * m, 4.8 * m, '#6b4a3f');
  o += box(-8.3, 8.3, 72.5, 73.8, '#fff0cc', '#c69a74') + path(`M${n(X(-7), 1)} ${n(Y(73.8), 1)}Q${n(X(-6.4), 1)} ${n(Y(80.6), 1)} ${n(X(-1.5), 1)} ${n(Y(82.4), 1)}H${n(X(1.5), 1)}Q${n(X(6.4), 1)} ${n(Y(80.6), 1)} ${n(X(7), 1)} ${n(Y(73.8), 1)}z`, T) + path(`M${n(X(2.4), 1)} ${n(Y(73.8), 1)}Q${n(X(3), 1)} ${n(Y(80), 1)} ${n(X(.8), 1)} ${n(Y(82.4), 1)}H${n(X(1.5), 1)}Q${n(X(6.4), 1)} ${n(Y(80.6), 1)} ${n(X(7), 1)} ${n(Y(73.8), 1)}z`, T2);
  return o + box(-1.5, 1.5, 82.4, 85.6) + path(`M${n(X(-1.9), 1)} ${n(Y(85.6), 1)}L${n(X(0), 1)} ${n(Y(88.4), 1)}L${n(X(1.9), 1)} ${n(Y(85.6), 1)}z`, T);
}
/** Long low building: sandstone wall, shaded arcade, red tile roof. */
function hall(x, base, w, h, bays, o = {}) {
  const wall = o.wall ?? '#f0d2a0', roof = o.roof ?? '#bd5b40', rh = h * .42, bw = w / bays, r = bw * .32; let a = '';
  for (let i = 0; i < bays; i++) { const c = x + bw * (i + .5); a += `M${n(c - r, 1)} ${n(base)}v${n(-h * .34, 1)}a${n(r, 1)} ${n(r, 1)} 0 0 1 ${n(r * 2, 1)} 0V${n(base)}z`; }
  let win = ''; for (let i = 0; i < bays; i++) win += `M${n(x + bw * (i + .36), 1)} ${n(base - h * .86, 1)}h${n(bw * .28, 1)}v${n(h * .14, 1)}h${n(-bw * .28, 1)}z`;
  return rect(x, base - h, w, h, wall) + path(a, '#8d5f48') + path(win, '#9d7156') + path(`M${n(x - 6)} ${n(base - h)}L${n(x + rh * .8, 1)} ${n(base - h - rh, 1)}H${n(x + w - rh * .8, 1)}L${n(x + w + 6)} ${n(base - h)}z`, roof) + rect(x - 6, base - h, w + 12, 2.4, '#7d3527');
}
/** Clump of foliage lit from the upper left. */
function grove(r, x, base, w, h, tones, density = 1) {
  const layers = [[], [], []]; const c = Math.round((w / h) * 7 * density) + 5;
  for (let i = 0; i < c; i++) { const t = r.next(), px = x + w * t, e = Math.sin(Math.PI * Math.min(.96, Math.max(.04, t))) ** .45, py = base - h * e * r.range(.3, .92), k = h * r.range(.17, .3); layers[0].push([px, py, k]); layers[1].push([px - k * .28, py - k * .3, k * .72]); if (r.next() > .35) layers[2].push([px - k * .5, py - k * .52, k * .36]); }
  return path(`M${n(x)} ${n(base)}Q${n(x + w * .04)} ${n(base - h * .7)} ${n(x + w * .3)} ${n(base - h * .62)}T${n(x + w)} ${n(base)}z`, tones[0]) + layers.map((l, i) => circles(l, tones[i])).join('');
}
function farGround() {
  const r = rng(77), oak = ['#4c5a34', '#66743f', '#8f9550'], hz = oak.map(c => mix(c, HAZE, .38)), hz2 = oak.map(c => mix(c, HAZE, .2)); let o = hills();
  for (let x = X0; x < X1; x += r.range(120, 190)) if (x < -210 || x > 300) o += grove(r, x, HORIZON + 6, r.range(120, 200), r.range(40, 74), hz);
  o += tower(112, HORIZON + 4, 5.1);
  o += grove(r, 24, HORIZON + 8, 200, 44, hz2) + hall(-420, HORIZON + 10, 236, 46, 13) + hall(262, HORIZON + 10, 250, 48, 14) + hall(-1290, HORIZON + 14, 420, 66, 15) + hall(-1900, HORIZON + 14, 400, 62, 14) + hall(980, HORIZON + 14, 420, 66, 15) + hall(1560, HORIZON + 14, 380, 60, 14) + hall(2380, HORIZON + 14, 460, 70, 16) + hall(3050, HORIZON + 14, 420, 62, 15);
  for (const [x, w, h] of [[-1960, 160, 100], [-1560, 330, 132], [-1010, 250, 108], [-740, 330, 104], [-430, 120, 52], [-236, 120, 40], [410, 260, 86], [640, 380, 128], [1330, 280, 104], [1880, 420, 138], [2280, 200, 88], [2790, 330, 118], [3420, 300, 120]]) o += grove(r, x, HORIZON + 16, w, h, oak);
  return layer('far', [X0, -140, W, 560], o);
}

const ROW = 11.4, TRUNK = 13.5, K = [44, 31, 23.5, 18.4, 14.6, 11.8, 9.6, 7.9, 6.5, 5.4, 4.5, 3.8, 3.2];
const px = (side, k) => side * ROW * k, py = k => HORIZON + EYE * k;
const haze = (tones, t) => tones.map((c, i) => `--p${i}:${mix(c, HAZE, t)}`).join(';');
const PALM = ['#3a4a2a', '#566a34', '#74863d', '#a0a04b', '#d2bf6a'];
/** The avenue in perspective, far trees first. Trees with k at or above `near` are left for their own swaying layers. */
function avenue(near) {
  const r = rng(9); let shadows = '', trees = '';
  for (let i = K.length - 1; i >= 0; i--) for (const side of [-1, 1]) {
    const k = K[i], x = px(side, k), base = py(k), h = TRUNK * k * r.range(.94, 1.06), t = Math.max(0, .5 - k / 48);
    if (side < 0) { const ex = x + (1500 - x) * .52, ey = base + (HORIZON - base) * .5, w = k * .3; shadows += `M${n(x)} ${n(base - w * .2, 1)}L${n(ex)} ${n(ey, 1)}l0 ${n(w * .5, 1)}L${n(x)} ${n(base + w * .3, 1)}z`; }
    if (k >= near) continue; const p = palm({ x, base, height: h, k, kind: i % 2, flip: r.next() > .5, lean: r.range(-.6, .6) * k, trunk: [mix('#7d5c40', HAZE, t), mix('#d2a870', HAZE, t)] });
    trees += `<g style="${haze(PALM, t)}">${p.trunk}${p.crown}</g>`;
  }
  return { shadows: path(shadows, '#4a4a2c', 'fill-opacity=".34"'), trees };
}
function nearPalm(i, side, name, kind, flip, lean) {
  const k = K[i], x = px(side, k), base = py(k), p = palm({ x, base, height: TRUNK * k * (side < 0 ? .98 : 1.04), k, kind, flip, lean }), [tx, ty] = p.top, s = k * 5.6;
  return { trunk: p.trunk, crown: layer(`sway ${name}`, [Math.round(tx - s), Math.round(ty - s), Math.round(s * 2), Math.round(s * 2)], `<g style="${haze(PALM, 0)}">${p.crown}</g>`) };
}
function person(x, y, m, shirt, bag, step = 1) { // y = ground, m = units per metre
  const X = v => n(x + v * m, 1), Y = v => n(y - v * m, 1), s = step;
  return `<path d="M${X(.1)} ${Y(0)}l${n(2.6 * m, 1)} ${n(-.34 * m, 1)}l${n(-2.5 * m, 1)} ${n(.5 * m, 1)}z" fill="#4a4a2c" fill-opacity=".3"/><path d="M${X(-.02)} ${Y(.9)}L${X(-.24 * s)} ${Y(0)}M${X(.02)} ${Y(.9)}L${X(.26 * s)} ${Y(0)}" stroke="#3d3a45" stroke-width="${n(.17 * m, 1)}" stroke-linecap="round"/><path d="M${X(-.2)} ${Y(1.42)}Q${X(0)} ${Y(1.56)} ${X(.2)} ${Y(1.42)}L${X(.17)} ${Y(.84)}H${X(-.17)}z" fill="${shirt}"/><path d="M${X(-.2)} ${Y(1.38)}L${X(-.3)} ${Y(.95)}" stroke="${shirt}" stroke-width="${n(.1 * m, 1)}" stroke-linecap="round"/>${bag ? rect(x + .08 * m, y - 1.42 * m, .22 * m, .46 * m, bag) : ''}<circle cx="${X(0)}" cy="${Y(1.67)}" r="${n(.13 * m, 1)}" fill="#8a5a41"/><path d="M${X(-.13)} ${Y(1.68)}a${n(.13 * m, 1)} ${n(.13 * m, 1)} 0 0 1 ${n(.27 * m, 1)} 0z" fill="#2f2320"/>`;
}
/** Side-on golf cart with delivery boxes, facing left. Local units are metres. */
function cart(x, y, m) {
  return `<g transform="translate(${x} ${y})scale(${m})"><path d="M-1.3 .02L4.2-.6L1.3 .16z" fill="#4a4a2c" fill-opacity=".34"/><path d="M.24-.7h1v-.58h-1z" fill="#c79a62"/><path d="M1-.7h.24v-.58H1z" fill="#ad7f4c"/><path d="M.36-1.28H1v-.38H.36z" fill="#dcb47c"/><path d="M.86-1.28H1v-.38H.86z" fill="#bd915b"/><path d="M.56-.7h.11v-.58H.56zM.58-1.28h.1v-.38h-.1z" fill="#a0703f"/><path d="M-.98-.9L-.74-1.86M.02-.9V-1.86" stroke="#efe3c8" stroke-width=".055"/><path d="M-1.08-1.84Q-.4-2.02.2-1.86l.02.08H-1.1z" fill="#fff6e2"/><path d="M-1.1-1.78H.22v.05H-1.1z" fill="#c9ab84"/><path d="M-1.36-.36Q-1.42-.86-1.05-.94L-.72-.98L-.62-.5H-.3V-.72H1.3V-.3H-1.3z" fill="#9b1c1c"/><path d="M-1.36-.36Q-1.42-.86-1.05-.94L-.9-.96Q-1.1-.7-1.08-.3H-1.3z" fill="#c23a34"/><path d="M-.34-.72h.5v-.1h-.5zM.08-1.24h.12v.5H.08z" fill="#3a2a25"/><path d="M-.72-.98L-.52-1.12" stroke="#2f2320" stroke-width=".05" stroke-linecap="round"/><circle cx="-1.28" cy="-.64" r=".075" fill="#fff3c4"/><g fill="#2a211f"><circle cx="-.92" cy="-.24" r=".25"/><circle cx=".88" cy="-.24" r=".25"/></g><g fill="#d9c7a4"><circle cx="-.92" cy="-.24" r=".11"/><circle cx=".88" cy="-.24" r=".11"/></g></g>`;
}
function ground() {
  const r = rng(3), H = HORIZON, wideL = X0, defs = gradient('lawn', [[0, '#b7ad62'], [.3, '#94994d'], [1, '#6d7e3d']], `gradientUnits="userSpaceOnUse" x1="0" y1="${H}" x2="0" y2="${FLOOR + 40}"`) + gradient('road', [[0, '#f3d5a4'], [1, '#dbb986']], `gradientUnits="userSpaceOnUse" x1="0" y1="${H}" x2="0" y2="${FLOOR + 40}"`) + crown('crown0', 4) + crown('crown1', 18);
  let o = rect(wideL, H, W, 300, 'url(#lawn)');
  // mown bands and grass light
  for (let i = 0, y = H + 9, h = 5; y < FLOOR + 30; i++, y += h, h *= 1.42) if (i % 2) o += rect(wideL, y, W, h, '#c5bd6b', 'fill-opacity=".16"');
  // oval drive crossing, then the straight avenue
  o += `<ellipse cx="0" cy="${H + 60}" rx="1050" ry="42" fill="none" stroke="#dcbd8b" stroke-width="13"/><path d="M${X0} ${H + 14}H${X1}" stroke="#dcbd8b" stroke-width="5"/>`;
  const roadW = 6.2; o += path(`M-3 ${H}L${n(-roadW * 175)} ${H + 280}H${n(roadW * 175)}L3 ${H}z`, 'url(#road)') + path(`M-3 ${H}L${n(-roadW * 175)} ${H + 280}h-46L-4 ${H}zM3 ${H}L${n(roadW * 175)} ${H + 280}h46L4 ${H}z`, '#f7e2b8');
  const a = avenue(30); o += a.shadows + a.trees; const nl = nearPalm(0, -1, 'sway-l', 0, false, -8), nr = nearPalm(0, 1, 'sway-r', 1, true, 6), nl2 = nearPalm(1, -1, 'sway-l2', 1, false, 6), nr2 = nearPalm(1, 1, 'sway-r2', 0, false, -5);
  o += nl2.trunk + nr2.trunk + nl.trunk + nr.trunk;
  // the side lawns seen through the outer arches
  for (const [x, k] of [[-1840, 30], [-1500, 36], [-1130, 28], [1010, 26], [1330, 34], [1760, 28], [2390, 30], [2720, 37], [3140, 27]]) { const p = palm({ x, base: py(k) + 14, height: TRUNK * k, k, kind: x % 3 ? 0 : 1, flip: x % 4 > 0, lean: r.range(-8, 8) }); o += `<g style="${haze(PALM, .04)}">${p.trunk}${p.crown}</g>`; }
  o += person(-96, H + 58, 33, '#efe0c4', '#8c1515') + person(-70, H + 59, 33, '#5e7f8c', null, -1) + person(128, H + 34, 20, '#a83a32', null) + cart(206, H + 116, 62);
  return { base: layer('ground', [X0, H - 720, W, 1040], `<defs>${defs}</defs>${o}`), sway: nl2.crown + nr2.crown + nl.crown + nr.crown };
}
export function view() { const g = ground(); return sky() + clouds() + farGround() + g.base + g.sway; }
