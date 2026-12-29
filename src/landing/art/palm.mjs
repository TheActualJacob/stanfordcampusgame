import { rng, poly, path, n } from './util.mjs';

/** One feathery frond as a closed outline: a spine bent by gravity with swept leaflets on both sides. */
function frond(r, angle, length, bend) {
  const steps = 11, seg = length / steps, spine = [[0, 0]], dir = []; let a = angle, x = 0, y = 0;
  for (let i = 0; i < steps; i++) { dir.push(a); x += Math.cos(a) * seg; y -= Math.sin(a) * seg; spine.push([x, y]); a -= bend * Math.max(.15, Math.cos(a) >= 0 ? Math.cos(a) : -Math.cos(a)) * (Math.cos(a) >= 0 ? 1 : -1) * (.5 + i / steps); }
  dir.push(a);
  const side = s => { const o = []; for (let i = 1; i <= steps; i++) { const t = i / steps, w = length * (.1 + .15 * Math.sin(Math.PI * Math.min(1, t * .95))) * r.range(.82, 1.12) * (t > .9 ? .6 : 1), q = dir[i] + s * (1.02 - t * .5), [px, py] = spine[i], [bx, by] = spine[i - 1]; o.push([bx + (px - bx) * .5 - Math.sin(dir[i]) * s * 1.1, by + (py - by) * .5 - Math.cos(dir[i]) * s * 1.1], [px + Math.cos(q) * w, py - Math.sin(q) * w + w * .18]); } return o; };
  return poly([[0, 0], ...side(1), spine[steps], ...side(-1).reverse()]);
}

/** Canary Island date palm crown, radius about 100, centred on the top of the trunk. Tones come from --p0 (deep shade) to --p4 (sunlit). */
export function crown(id, seed) {
  const r = rng(seed), rad = Math.PI / 180, set = (list, len, bend) => list.map(d => frond(r, (d + r.range(-5, 5)) * rad, len * r.range(.9, 1.08), bend * r.range(.85, 1.15))).join('');
  const tone = (i, d) => `<path d="${d}" style="fill:var(--p${i})"/>`;
  return `<g id="${id}">${tone(0, set([-62, -40, -18, 0, 180, 198, 220, 242, 262, -84], 84, .1))}${tone(1, set([14, 34, 58, 90, 122, 146, 166], 100, .19))}${tone(0, `M-13 2q13-13 26 0l-4 24q-9 7-18 0z`)}${tone(2, set([-28, 6, 26, 48, 74, 106, 132, 154, 174, 208], 92, .2))}${tone(3, set([100, 124, 143, 160, 178, 62], 88, .21))}${tone(4, set([112, 136, 153, 82], 74, .22))}</g>`;
}

/** Palm in scene units: base point, trunk height, crown scale. */
export function palm({ x, base, height, k, kind = 0, flip = false, lean = 0, trunk = ['#7d5c40', '#c79d69'] }) {
  const w = k * .52, top = base - height, tx = x + lean;
  const d = `M${n(x - w * .62)} ${n(base)}Q${n(x - w * .42)} ${n(base - height * .3)} ${n(tx - w * .46)} ${n(top)}H${n(tx + w * .46)}Q${n(x + w * .42)} ${n(base - height * .3)} ${n(x + w * .62)} ${n(base)}z`;
  const lit = `M${n(x - w * .62)} ${n(base)}Q${n(x - w * .42)} ${n(base - height * .3)} ${n(tx - w * .46)} ${n(top)}H${n(tx - w * .02)}Q${n(x - w * .06)} ${n(base - height * .3)} ${n(x - w * .1)} ${n(base)}z`;
  let rings = ''; if (k > 14) { const c = Math.round(height / (k * .42)); for (let i = 1; i < c; i++) { const y = top + (height * i) / c, bx = tx + (x - tx) * (i / c); rings += `M${n(bx - w * .45)} ${n(y)}q${n(w * .45)} ${n(k * .1)} ${n(w * .9)} ${n(-k * .03)}`; } rings = `<path d="${rings}" fill="none" stroke="#5a3f2b" stroke-opacity=".34" stroke-width="${n(k * .05, 1)}"/>`; }
  const s = k * .046;
  return { trunk: path(d, trunk[0]) + path(lit, trunk[1]) + rings, crown: `<use href="#crown${kind}" transform="translate(${n(tx)} ${n(top)})scale(${n(flip ? -s : s, 2)} ${n(s, 2)})"/>`, top: [tx, top] };
}
/** Loose single-tone crown used for the shadow that falls on the wall. */
export function shadowCrown(seed, length) { const r = rng(seed), rad = Math.PI / 180; return [200, 222, 246, 268, -70, -48, -26, -6, 14, 36, 60, 88, 116, 142, 162, 182].map(d => frond(r, (d + r.range(-6, 6)) * rad, length * r.range(.85, 1.1), .13)).join(''); }
