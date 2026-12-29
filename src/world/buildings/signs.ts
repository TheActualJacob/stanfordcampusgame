/** Invented shop names and a small stroke font, so signs are real geometry and need no texture. */
import type { Rng } from '../../core/rng';
import type { Wall } from './mesh';

const FIRST = ['Juniper', 'Copper', 'Paper', 'Quail', 'Marigold', 'Tin Roof', 'Foxglove', 'Lantern', 'Thistle', 'Almond', 'Cobalt', 'Saffron', 'Otter', 'Meadow', 'Velvet', 'Acorn', 'Pepper', 'Walnut', 'Comet', 'Bramble', 'Pigeon', 'Larkspur', 'Biscuit', 'Moth', 'Clover', 'Kettle', 'Plum', 'Ziggy', 'Toad Hall', 'Magpie'];
const TRADE = ['Books', 'Cafe', 'Bakery', 'Noodles', 'Tailor', 'Cycles', 'Optics', 'Flowers', 'Records', 'Salon', 'Tea', 'Grill', 'Shoes', 'Toys', 'Gallery', 'Hardware', 'Juice', 'Pizza', 'Yoga', 'Curry', 'Prints', 'Bagels', 'Lamps', 'Antiques', 'Tacos'];
export const shopName = (r: Rng): string => { const a = r.pick(FIRST), b = r.pick(TRADE); return `${a} ${b}`.toUpperCase(); };

/** Room classes (alpha of the vertex colour) that mark a shop sign or a door lamp for the wall shader. */
export const SIGN = { board: 201, letters: 202, /** lantern beside a front door */ porch: 203 } as const;

/** Strokes on a grid 2 wide and 4 high: digit pairs x, y; commas lift the pen. */
const FONT: Record<string, string> = { A: '0003142320,0222', B: '000414231202,12211000', C: '24040020', D: '00041423211000', E: '24040020,0212', F: '240400,0212', G: '240400202212', H: '0004,2024,0222', I: '1014', J: '24201001', K: '0004,240220', L: '040020', M: '0004122420', N: '00042024', O: '0004242000', P: '0004242202', Q: '0004242000,1120', R: '0004242202,1220', S: '240402222000', T: '0424,1410', U: '04002024', V: '041024', W: '0400122024', X: '0420,2400', Y: '041224,1210', Z: '04240020' };
/** Width of a line of text of height h. */
export const textWidth = (t: string, h: number) => [...t].reduce((a, c) => a + (c === ' ' ? .5 : c === 'I' ? .32 : .72), 0) * h - .18 * h;
/** Letters of height h, centred on s, standing at depth d on the wall. About 8 triangles each. */
export function text(w: Wall, slot: number, t: string, s: number, y: number, h: number, d: number) {
  let at = s - textWidth(t, h) / 2; const k = h / 4, b = h * .08;
  for (const c of t) { if (c === ' ') { at += .5 * h; continue; } const x0 = c === 'I' ? at - .22 * h : at; at += (c === 'I' ? .32 : .72) * h;
    for (const line of (FONT[c] ?? '').split(',')) for (let i = 0; i + 3 < line.length; i += 2) { const ax = x0 + +line[i] * k * 1.08, ay = y + +line[i + 1] * k, bx = x0 + +line[i + 2] * k * 1.08, by = y + +line[i + 3] * k, l = Math.hypot(bx - ax, by - ay) || 1, ux = ((bx - ax) / l) * b, uy = ((by - ay) / l) * b; w.quad(slot, [ax - ux + uy, ay - uy - ux, d], [bx + ux + uy, by + uy - ux, d], [bx + ux - uy, by + uy + ux, d], [ax - ux - uy, ay - uy + ux, d], [0, 0, 1]); } }
}
