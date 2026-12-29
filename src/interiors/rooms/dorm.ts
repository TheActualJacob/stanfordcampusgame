/** The first home: a double room in the dorm, second floor, corner windows to the west and south. The roommate sleeps in the loft and keeps a spreadsheet about it. */
import { Mesh } from '../kit/mesh';
import { Shell } from '../kit/shell';
import { ART } from '../kit/atlas';
import * as F from '../kit/furniture';
import * as C from '../kit/clutter';
import type { Lamp, Own, Plan, RoomFile, V3 } from '../plan';

const X = 5.4, Z = 4.6, H = 2.72, W = Math.PI / 2;
/** Outfits on the rail: what hangs there as the wardrobe grows. */
const RAIL: [number, Parameters<typeof C.garment>[2], number?, string?][] = [[0x8c2f2b, 'hoodie'], [0xe9e4d6, 'tee', 0x8c2f2b, 'st_acorn'], [0x3f5d7a, 'jacket'], [0x2f4a3f, 'tee', undefined, 'st_tree'], [0xd9a441, 'tee'], [0x6a7f8c, 'hoodie', 0xd8d2c4], [0x33343a, 'trousers'], [0xc46a4a, 'dress'], [0xb9c4b0, 'tee', undefined, 'st_duck'], [0x7a4f6a, 'hoodie'], [0x4a5a3a, 'jacket', 0x4a5a3a], [0xf0ead8, 'dress'], [0x2a4a6a, 'tee', undefined, 'st_bolt'], [0xa8573a, 'jacket', 0xe7ddc6]];

function build(): Plan {
  const m = new Mesh(11), sh = new Shell(m), lamps: Lamp[] = [], wall = () => m.use('paint', 0xe6dfce, .9), north = () => m.use('paint', 0xa9b7a6, .9);
  // ── the room itself
  m.use('planks', 0xb98d60, .45); sh.floor(0, 0, X, Z, 0, .13); m.use('paint', 0xf0ede4, .92); sh.ceiling(0, 0, X, Z, H, .26);
  north(); sh.wall([0, 0], [X, 0], H, [], { paint: north }); wall(); sh.wall([X, 0], [X, Z], H, [{ s0: 1.3, s1: 2.22, y0: 0, y1: 2.08, kind: 'door', t: .06 }], { paint: wall }); sh.wall([X, Z], [0, Z], H, [{ s0: 1.7, s1: 3.25, y0: 1.08, y1: 2.28, panes: [2, 1], open: .8 }], { paint: wall }); sh.wall([0, Z], [0, 0], H, [{ s0: 1.55, s1: 3.6, y0: .84, y1: 2.3, panes: [3, 1], open: .85 }], { paint: wall });
  m.at(X, 0, 2.22, -W, () => {}); m.push(X, 0, 1.3, -W); sh.door(.92, 2.08, { leaf: 0xc49a69 }); m.use('metal', 0xb9b6ae, .3, 1); m.pop();
  m.push(X - .001, 0, 1.76, -W); m.at(0, 1.62, .0, 0, () => {}); m.pop();
  m.at(X - .001, 1.12, 1.1, -W, () => sh.switch_()); m.at(X - .001, .3, .6, -W, () => sh.socket()); m.at(.55, .3, .001, 0, () => sh.socket()); m.at(3.95, .3, .001, 0, () => sh.socket()); m.at(1.2, .3, Z - .001, Math.PI, () => sh.socket());
  // heating under the west window, half hidden by the desk
  m.push(.02, .1, 2.02, W); m.use('metal', 0xe9e7df, .5, 0); m.box(-.95, 0, 0, .95, .52, .02, { r: .004 }); for (let i = 0; i < 30; i++) m.box(-.93 + i * .0635, .02, .02, -.93 + i * .0635 + .03, .5, .05, { r: .006, no: 'n', cell: .3 }); m.pop();

  // ── my desk below the west window
  m.at(.37, 0, 2.05, W, () => {
    F.table(m, 1.55, .66, .745, { top: 0xc99b66, legs: 0xc99b66 }); m.at(.56, 0, .0, 0, () => F.chest(m, .38, .58, .52, [[1, 1], [1, 1], [1.6, 1]], { c: 0xc99b66, foot: .03, solid: false, ajar: [0] }));
    m.push(0, .746, 0); m.at(-.06, 0, .03, .06, () => C.laptop(m, 'screen_map')); m.at(-.6, 0, -.16, .55, () => F.deskLamp(m, 0xc65a3a)); m.at(.3, 0, -.2, 0, () => C.pens(m)); m.at(-.33, 0, .16, .3, () => C.mug(m, 0x2f6b6b)); m.at(.56, 0, .02, .12, () => { const h = C.stack(m, 5); m.at(0, h, 0, .5, () => C.headphones(m)); }); m.at(.3, 0, .12, -.2, () => C.paper(m, 3, .2, .26, { art: 'notes' })); m.at(.22, 0, .18, .2, () => C.mouse(m)); m.at(-.42, 0, .2, 0, () => C.paper(m, 1, .06, .127, { art: 'receipt' })); m.at(.1, .001, -.24, 0, () => C.note(m, 0xf3dc6c)); m.pop();
  });
  lamps.push({ p: [.42, 1.2, 2.72], c: [1, .72, .42], w: .55, r: .03, dir: [.1, -1, -.18], cone: 62 });
  m.at(1.12, 0, 2.1, -W - .35, () => F.chair(m, F.BEECH, { pad: 0x9a4b3c })); // pushed back a little
  // windowsill: plants arrive as people warm to you
  const SILL: [number, C.PlantKind, number, number, number][] = [[1.28, 'succulent', 1.5, .05, 0xd9cdb8], [1.62, 'snake', .62, .055, 0x5f8f8a], [2.4, 'bush', .8, .055, 0xc06f4a], [2.72, 'vine', .8, .055, 0xe9e2d2], [2.92, 'succulent', 1.3, .045, 0x3e4a52]];
  SILL.forEach(([z, k, s, r, c], i) => m.part('plant' + i, { ghost: true }, () => m.at(.035, .842, z, 0, () => { C.pot(m, r, r * 1.9, c, i & 1 ? 'tile' : 'plain'); m.at(0, r * 1.7, 0, i, () => C.plant(m, k, s, { drop: .35 })); })));

  // ── my bed under the south window
  m.at(2.86, 0, Z - .57, 0, () => { F.bed(m, 2.05, 1, { duvet: 0x3f6470, back: 0xe2d7bf, sheet: 0xefe9dc, pillows: 2 }); m.at(-.52, .7, .1, .4, () => F.cushion(m, 0xd08a3e, .36, { knit: true })); m.use('knit', 0xb5533c); m.surf(14, 16, (u, v): V3 => { const s = (v - .5) * 1.5, a = Math.abs(s), top = .655; return [.55 + u * .42 + .03 * Math.sin(v * 9), a < .55 ? top + .045 + .01 * Math.sin(u * 8 + v * 11) : top + .04 - (a - .55), Math.sign(s) * Math.min(a, .55 + .025) + .012 * Math.sin(u * 14) * (a > .55 ? 1 : 0)]; }, { size: [.42, 1.5], both: true });
    for (const [x, c] of [[-.3, 0x8f9a92], [.42, 0xb7a58a]] as const) { m.use('cloth', c); m.box(x - .3, .02, .18, x + .3, .24, .5, { r: .03, seg: 2 }); m.use('leather', 0x6b4a30, .5); m.box(x - .05, .12, .5, x + .05, .15, .512, { r: .004 }); } });
  m.at(1.42, 0, Z - .3, Math.PI, () => { F.chest(m, .46, .52, .4, [[1, 1], [1.5, 1]], { c: 0xb8875a, knob: 'knob' }); m.at(.08, .52, .02, 0, () => { m.use('tile', 0xd8c9a8, .3); m.use('plain', 0x8fa79a, .25); m.lathe(0, 0, 0, [[.05, 0], [.068, .02], [.06, .1], [.02, .16], [.012, .2]], 22); m.use('lamp', 0xf3dcb2, .8, .55); m.lathe(0, .17, 0, [[.115, 0], [.085, .16]], 24).lathe(0, .17, 0, [[.113, .002], [.083, .158]], 24, { inside: true }); m.use('lamp', 0xffe2b4, .5, 1); m.ball(0, .24, 0, .025, 10); }); m.at(-.13, .52, .06, .3, () => { const h = C.stack(m, 2); m.at(0, h, 0, .4, () => C.book(m, .02, .001, .001, 0x2f4a5c)); }); m.at(-.14, .52, -.12, 0, () => C.bottle(m, 0xd8d3c6, .2)); });
  lamps.push({ p: [1.34, .77, Z - .32], c: [1, .66, .36], w: .3, r: .07 });
  // ── fig tree in the corner
  m.at(.42, 0, Z - .42, 0, () => { C.pot(m, .17, .3, 0xd9cfba, 'tile'); m.at(0, .27, 0, 0, () => C.plant(m, 'fig', 1.15)); m.solid(-.16, 0, -.16, .16, 1.2, .16); });

  // ── roommate: loft bed with a desk below
  m.push(1.22, 0, .56); const L = 2.1, D = 1.02, hy = 1.62; m.use('wood', F.PINE, .5); for (const x of [-1, 1]) for (const z of [-1, 1]) m.box(x * L / 2 - .035, 0, z * D / 2 - .035, x * L / 2 + .035, hy + .42, z * D / 2 + .035, { r: .006, no: 'd', cell: .22 }); for (const z of [-1, 1]) { m.vary().box(-L / 2, hy - .12, z * D / 2 - .016, L / 2, hy + .02, z * D / 2 + .016, { r: .004, cell: .2 }); m.vary().box(-L / 2, hy + .3, z * D / 2 - .014, L / 2, hy + .4, z * D / 2 + .014, { r: .004, cell: .2 }); } for (const x of [-1, 1]) { m.box(x * L / 2 - .016, hy - .12, -D / 2, x * L / 2 + .016, hy + .02, D / 2, { r: .004, cell: .2 }); m.box(x * L / 2 - .014, hy + .3, -D / 2, x * L / 2 + .014, hy + .4, D / 2, { r: .004, cell: .2 }); }
  for (let i = 0; i < 9; i++) m.vary().box(-L / 2 + .05 + i * .235, hy - .05, -D / 2 + .02, -L / 2 + .15 + i * .235, hy - .032, D / 2 - .02, { cell: .3 }); for (let i = 0; i < 5; i++) m.bar([L / 2 + .02, .3 + i * .29, -.18], [L / 2 + .02, .3 + i * .29, .3], .016); for (const z of [-.2, .32]) m.box(L / 2 + .004, 0, z - .02, L / 2 + .04, hy, z + .02, { r: .004, cell: .3 });
  m.use('cloth', 0xe4e0d6); m.box(-L / 2 + .03, hy - .03, -D / 2 + .03, L / 2 - .03, hy + .14, D / 2 - .03, { r: .04, seg: 2, cell: .14 }); m.use('cloth', 0x6b7486); m.surf(22, 14, (u, v): V3 => [-L / 2 + .55 + u * 1.5, hy + .165 + .03 * Math.sin(u * 7 + v * 4) * Math.sin(v * 9) + .012 * Math.sin(u * 23), (v - .5) * .93], { size: [1.5, .93], flip: true }); m.use('cloth', 0xd6d9dd); m.at(-L / 2 + .28, hy + .2, 0, W, () => m.pillow(.62, .15, .4, { dent: .2 })); m.solid(-L / 2, hy - .1, -D / 2, L / 2, hy + .5, D / 2); for (const x of [-1, 1]) for (const z of [-1, 1]) m.solid(x * L / 2 - .05, 0, z * D / 2 - .05, x * L / 2 + .05, hy, z * D / 2 + .05);
  // his desk: everything square to the edges
  m.at(-.12, 0, -.2, 0, () => { F.table(m, 1.7, .58, .735, { top: 0xe5e1d6, metal: true, surf: 'plain' }); m.push(0, .736, 0); m.at(-.28, 0, -.1, 0, () => C.monitor(m, 'screen_sheet')); m.at(.34, 0, -.1, -.28, () => C.monitor(m, 'screen_code', .5, .3)); m.at(-.2, 0, .14, 0, () => C.keyboard(m)); m.at(.1, 0, .15, 0, () => C.mouse(m, 0xe9e6de)); m.at(.66, 0, .1, 0, () => C.mug(m, 0xf1efe8)); m.at(-.72, 0, .02, 0, () => C.paper(m, 1)); m.at(-.72, .001, .02, 0, () => C.pens(m, 0x3a3d42)); m.at(.72, 0, -.16, 0, () => { C.pot(m, .045, .08, 0x2f3338, 'concrete'); m.at(0, .075, 0, 0, () => C.plant(m, 'succulent', 1.1)); }); m.pop(); });
  m.at(-.15, 0, .42, Math.PI - .25, () => F.taskChair(m, 0x44525e)); m.use('lamp', 0xffd9a8, .4, .9); m.box(-.95, hy - .14, -D / 2 + .06, .75, hy - .128, -D / 2 + .075, { cell: .3 }); lamps.push({ p: [1.12, hy - .16, .12], c: [1, .72, .45], w: .32, r: .02, l: [.8, 0, 0], g: 1 }, { p: [.95, 1, .52], c: [1, 1, 1], w: .07, r: .15, dir: [0, 0, 1], g: 1 });
  m.at(-.3, 1.22, -D / 2 - .035, 0, () => { for (let i = 0; i < 8; i++) m.at(-.5 + i * .11 + m.rnd(-.01, .01), m.rnd(-.03, .1), 0, 0, () => { m.push(0, 0, 0, 0, 0, m.rnd(-.1, .1)); C.note(m, m.pick([0xf3dc6c, 0xf3dc6c, 0xf0a6a0, 0xa8d3c0])); m.pop(); }); }); m.pop();

  // ── the shelf of finds
  const SX = 3.02; m.at(SX, 0, .17, 0, () => {
    F.shelves(m, 1.16, 1.9, .31, [.1, .5, .86, 1.2, 1.54], { c: 0xc79a66, back: 0xb98a58 }); m.push(0, 0, .02); m.at(0, .1, 0, 0, () => { C.books(m, -.54, .1, { h: .33, d: .23, lean: true, full: .8 }); m.at(.34, 0, 0, 0, () => { m.use('card', 0x55707a, .8); m.box(-.17, 0, -.12, .17, .24, .12, { r: .006 }); m.use('metal', 0xc9b27a, .4, 1); m.box(-.03, .14, .12, .03, .17, .126); }); }); m.at(0, .5, 0, 0, () => { C.books(m, -.2, .54, { h: .27, d: .19, lean: true, full: .9 }); m.at(-.38, 0, .02, 0, () => C.globe(m, .1)); }); m.pop();
    m.use('wood', 0x3a2c22, .5); m.box(-.53, .861, -.1, .53, .875, .13, { r: .003 }); // plinth for the trophies
  });
  const at = (x: number, y: number, z: number, f: () => void, ry = 0) => m.at(SX + x, y, .17 + z, ry, f);
  for (let i = 0; i < 6; i++) m.part('trophy' + i, { ghost: true }, () => at(-.44 + i * .175, .876, .02 + (i & 1) * -.05, () => C.trophy(m, .2 + (i % 3) * .035, [0xe0b04a, 0xc9ccd0, 0xb87842][i % 3])));
  for (let i = 0; i < 10; i++) m.part('acorn' + i, { ghost: true }, () => at(-.47 + i * .104, 1.2, .06 - (i & 1) * .09, () => { m.use('cork', 0xc79c6a); m.cyl(0, 0, 0, .026, .014, 12); m.at(0, .014, 0, i, () => C.acorn(m, .042)); }));
  // things people gave me along the way
  const KEEP: (() => void)[] = [() => { m.use('metal', 0xb9bcbe, .25, 1); m.lathe(0, 0, 0, [[.075, 0], [.085, .01], [.085, .1], [.09, .104]], 22); m.lathe(0, .104, 0, [[.088, 0], [.05, .02], [.012, .024], [.014, .04], [0, .044]], 22); for (const s of [-1, 1]) m.tube([[s * .084, .08, -.02], [s * .11, .08, -.015], [s * .11, .08, .015], [s * .084, .08, .02]], .005, 6); },
    () => { m.use('plain', 0x9cc3cc, .08); m.lathe(0, 0, 0, [[.05, 0], [.085, .03], [.09, .07], [.066, .12]], 24); m.use('plain', 0xf08a2c, .3); m.push(.06, .07, .055, .6).ball(0, 0, 0, .017, 10, .8).pop(); m.use('plain', 0x5d8f4a, .5); m.lathe(0, .121, 0, [[.068, -.002], [.062, .003]], 20); },
    () => { m.use('plain', 0x2f4f7a, .6); m.lathe(0, 0, 0, [[.035, 0], [.04, .05], [.03, .085]], 16); m.use('plain', 0xf2c9a5, .6); m.ball(0, .1, 0, .026, 12); m.use('plain', 0xf4f0e6, .8); m.push(0, .085, .016).ball(0, 0, 0, .024, 10, 1.3).pop(); m.use('plain', 0xd1402f, .6); m.lathe(0, .108, 0, [[.03, 0], [.012, .05], [0, .085]], 16); },
    () => { m.use('plain', 0xffd23f, .35); m.push(0, .035, 0).ball(0, 0, 0, .042, 14, .8).pop(); m.ball(.03, .082, 0, .025, 12); m.use('plain', 0xf08a24, .4); m.push(.055, .08, 0).ball(0, 0, 0, .01, 8, .5).pop(); },
    () => { m.use('paper', 0xf6f2e8, .7); for (const [r, y, h] of [[.075, 0, .05], [.055, .05, .045], [.035, .095, .04]]) m.lathe(0, y, 0, [[r, 0], [r, h], [0, h]], 24); m.use('plain', 0xb8322a, .3); m.ball(0, .142, 0, .01, 8); }];
  KEEP.forEach((f, i) => m.part('keep' + i, { ghost: true }, () => at(-.42 + i * .21, 1.541, .03, f, i)));
  at(-.3, 1.9, 0, () => { C.parcel(m, .34, .22, .26, { label: 'label_ship' }); }); at(.22, 1.9, .02, () => { m.use('cloth', 0x9a5a3a); C.basket(m, .13, .2, 0xb9986a); });
  // ── fridge and the kettle that is not allowed
  m.at(4.0, 0, .27, 0, () => {
    m.use('metal', 0xe8e4d8, .35, 0); m.box(-.24, .02, -.24, .24, .84, .2, { r: .018, seg: 2 }); m.box(-.238, .035, .205, .238, .83, .25, { r: .018, seg: 2 }); m.use('metal', 0xb9bbbd, .3, 1); m.box(.17, .5, .25, .19, .74, .272, { r: .006 }); m.solid(-.24, 0, -.25, .24, .85, .26); m.push(0, .842, 0); m.at(-.1, 0, 0, 2.4, () => C.kettle(m)); m.at(.13, 0, .07, .5, () => C.mug(m, 0xd9764a)); m.at(.13, 0, -.1, 1.9, () => C.mug(m, 0xe8e2d4, false)); m.at(.03, 0, .15, .2, () => { m.use('card', 0xc23f2c, .6); m.cyl(0, 0, 0, .045, .09, 18, { r1: .055 }); m.use('paper', 0xf2e8cf, .6); m.cyl(0, .09, 0, .056, .003, 18); }); m.pop(); });
  const ST = ['acorn', 'bike', 'duck', 'bolt', 'soup', 'tree', 'gnome', 'star']; ST.forEach((s, i) => m.part('sticker' + i, { ghost: true }, () => m.at(3.86 + (i % 3) * .1 + (i & 1) * .012, .72 - Math.floor(i / 3) * .115, .5215, 0, () => { m.push(0, 0, 0, 0, 0, [-.2, .1, .3, .15, -.12, .22, -.3, .08][i]); m.use('art', 0xffffff, .35); m.rect([-.04, -.04, 0], [.08, 0, 0], [0, .08, 0], { uv: ART['st_' + s], cell: 1 }); m.pop(); })));
  m.part('sticker_first', {}, () => m.at(4.06, .3, .521, 0, () => { m.push(0, 0, 0, 0, 0, .12); m.use('art', 0xffffff, .5); m.rect([-.064, -.044, 0], [.128, 0, 0], [0, .088, 0], { uv: ART.label_fragile, cell: 1 }); m.pop(); }));
  // cork board
  m.at(4.02, 1.5, .001, 0, () => { m.use('cork', 0xc39a6a); m.box(-.42, -.28, 0, .42, .28, .012, { cell: .1 }); m.use('wood', 0xa87a4a, .5); for (const y of [-1, 1]) m.box(-.44, y * .28 - .016, 0, .44, y * .28 + .016, .022, { r: .004 }); for (const x of [-1, 1]) m.box(x * .42 - .016, -.28, 0, x * .42 + .016, .28, .022, { r: .004 }); const pin = (x: number, y: number, c: number) => { m.use('plain', c, .3); m.push(x, y, .018).ball(0, 0, 0, .007, 7).pop(); }; for (const [a, x, y, w, h, r] of [['calendar', -.28, .04, .2, .25, .02], ['notes', .02, .12, .22, .165, -.05], ['receipt', .2, -.1, .07, .148, .08], ['st_star', -.06, -.14, .07, .07, -.2]] as const) { m.push(x, y, .013, 0, 0, r); C.picture(m, a, w, h, { depth: .001 }); m.pop(); pin(x, y + h * .46, m.pick([0xc23b2c, 0x2f6f9a, 0xe2b23c])); } m.at(.3, .13, .013, 0, () => C.note(m)); m.at(.31, .02, .013, 0, () => C.note(m, 0xa8d3c0)); });
  // hooks by the door: bag, towel, helmet
  m.at(4.9, 1.62, 0, 0, () => { m.use('wood', 0xb98a58, .5); m.box(-.42, -.045, 0, .42, .045, .02, { r: .005 }); for (const x of [-.32, -.11, .11, .32]) { m.use('metal', 0x35332f, .4, .8); m.tube([[x, 0, .02], [x, -.005, .055], [x, .025, .07]], .006, 6); } m.at(.3, -.5, .1, 0, () => C.backpack(m)); m.at(-.32, -.02, .055, 0, () => C.towel(m, 0xe0b25a, .3, .62)); m.at(-.03, -.12, .13, 0, () => { m.use('plain', 0x3f7f86, .3); m.surf(18, 8, (u, v): V3 => { const a = u * Math.PI * 2, b = v * 1.45; return [Math.cos(a) * Math.cos(b) * .1, Math.sin(b) * .11 - .04, Math.sin(a) * Math.cos(b) * .13]; }, { size: [.5, .2], flip: true }); m.use('plain', 0x1f2326, .6); for (const x of [-.04, 0, .04]) m.box(x - .006, .02, -.07, x + .006, .075, .07, { r: .004 }); m.tube([[-.09, -.04, .02], [-.05, -.17, .03], [.05, -.17, .03], [.09, -.04, .02]], .003, 4); }); });
  m.at(4.45, 0, .22, .3, () => C.bin(m)); m.at(5.12, 0, .32, .4, () => C.shoes(m)); m.at(4.8, 0, .3, -.1, () => C.shoes(m, 0x3a4650, 0xd9cdb0));

  // ── clothes: open wardrobe in the south-east corner
  m.at(4.72, 0, Z - .3, Math.PI, () => { const w = 1.22, h = 2.0, d = .56; m.use('wood', 0xb8875a, .45); for (const x of [-1, 1]) m.box(x * (w / 2 - .012) - .012, 0, -d / 2, x * (w / 2 - .012) + .012, h, d / 2, { r: .003, no: 'd', cell: .2 }); for (const y of [.24, 1.86, h - .02]) m.box(-w / 2 + .02, y, -d / 2, w / 2 - .02, y + .02, d / 2, { r: .002, no: 'we', cell: .16 }); m.rect([-w / 2 + .02, 0, -d / 2 + .008], [w - .04, 0, 0], [0, h, 0], { cell: .2 }); m.box(-w / 2 + .024, .02, d / 2 - .02, 0, .235, d / 2, { r: .004 }).box(.004, .02, d / 2 - .02, w / 2 - .024, .235, d / 2, { r: .004 }); m.use('metal', 0x4a4640, .4, .8); for (const x of [-.3, .3]) m.push(x, .13, d / 2, 0, W).lathe(0, 0, 0, [[.006, 0], [.014, .018], [0, .03]], 10).pop(); m.use('metal', 0xb9bbbd, .3, 1); m.bar([-w / 2, 1.74, 0], [w / 2, 1.74, 0], .012); m.solid(-w / 2, 0, -d / 2, w / 2, h, d / 2);
    m.at(-.26, 1.88, .02, .1, () => C.parcel(m, .42, .1, .34)); m.push(.28, 1.88, 0); m.use('cloth', 0x8a9a8c); m.pillow(.44, .1, .36, { n: 6 }); m.use('knit', 0xc9b48e); m.at(0, .07, 0, .1, () => m.pillow(.42, .09, .34, { n: 6 })); m.pop(); });
  RAIL.forEach(([c, k, trim, art], i) => m.part('look' + i, { ghost: true }, () => m.at(4.22 + i * .076, 1.728, Z - .3, W + (i % 3 - 1) * .1, () => C.garment(m, c, k, { trim, art }))));
  // chest of drawers and a mirror on the east wall
  m.at(X - .24, 0, 3.12, -W, () => { F.chest(m, .88, .8, .44, [[1, 2], [1.2, 1], [1.2, 1]], { c: 0xd6b487, knob: 'knob' }); m.push(0, .8, 0); m.at(-.27, 0, 0, .3, () => { m.use('wood', 0x7a5236, .5); m.box(-.11, 0, -.08, .11, .09, .08, { r: .008 }); m.use('metal', 0xc9a24b, .3, 1); m.box(-.012, .05, .08, .012, .07, .086); }); m.at(.1, 0, .04, 0, () => C.bottle(m, 0x7fa3a0, .16)); m.at(.17, 0, -.02, 0, () => C.bottle(m, 0xd9b9a0, .12)); m.at(.3, 0, -.04, .2, () => { C.pot(m, .055, .1, 0xe5dccb, 'tile'); m.at(0, .095, 0, 0, () => C.plant(m, 'vine', .7, { drop: .3 })); }); m.at(-.02, 0, .1, .2, () => C.headphones(m, 0x8c4a3a)); m.pop();
    m.at(0, 1.46, -.215, 0, () => { m.use('plain', 0x9aa3a2, .2); m.rect([-.3, -.4, .012], [.6, 0, 0], [0, .8, 0], { cell: .3 }); m.use('wood', 0x8a5f3c, .4); for (const y of [-1, 1]) m.box(-.325, y * .4 - .02, 0, .325, y * .4 + .02, .026, { r: .005 }); for (const x of [-1, 1]) m.box(x * .3 - .022, -.4, 0, x * .3 + .022, .4, .026, { r: .005 }); }); m.at(-.36, 1.68, -.216, 0, () => C.picture(m, 'photo_friend', .1, .084, { tape: true })); });

  // ── walls
  m.at(.86, 1.72, Z - .002, Math.PI, () => C.picture(m, 'poster_dish', .46, .644, { tape: true, curl: .02 })); m.at(.009, 1.62, .72, W, () => {}); m.at(X - .002, 1.72, .62, -W, () => C.picture(m, 'poster_gig', .42, .6, { tape: true })); m.at(3.02, 2.3, .002, 0, () => C.picture(m, 'poster_map', .7, .51, { frame: 0x5a3d2a })); m.at(2.36, 1.5, .002, 0, () => C.picture(m, 'poster_bike', .0001, .0001));
  m.at(X - .002, 1.62, 4.05, -W, () => {}); m.at(.002, 1.55, 3.66, W, () => C.picture(m, 'poster_leaf', .34, .458, { frame: 0xd9b98c, mat: .03 })); m.at(.002, 1.66, .78, W, () => C.picture(m, 'poster_owl', .34, .443, { tape: true }));
  // photographs on a line above the pillow
  { const P: V3[] = [[2.02, 2.42, Z - .02], [.2, 2.38, Z - .02]]; m.use('cloth', 0x6b5a48); m.tube(Array.from({ length: 9 }, (_, i): V3 => { const t = i / 8; return [P[0][0] + (P[1][0] - P[0][0]) * t, P[0][1] - .1 * 4 * t * (1 - t) * .5, P[0][2]]; }), .0015, 4, { cap: false }); }
  const SHOTS = ['quad', 'bike', 'tower', 'pool', 'oval', 'roll', 'hills', 'moto', 'palms', 'hills2', 'air', 'friend']; SHOTS.forEach((s, i) => m.part('photo' + i, { ghost: true }, () => { const row = i < 6 ? 0 : 1, k = i % 6, x = row ? 4.02 + .0 : 1.93 - k * .15 + .02; const y = row ? 0 : 2.4 - .1 * 4 * ((2.02 - x) / 1.82) * (1 - (2.02 - x) / 1.82) * .5 - .055; if (!row) { m.at(x, y, Z - .022, Math.PI, () => { m.push(0, 0, 0, 0, 0, m.rnd(-.06, .06)); C.picture(m, 'photo_' + s, .125, .105, { depth: .001 }); m.use('wood', 0xd9b98c, .6); m.box(-.004, .038, 0, .004, .072, .008); m.pop(); }); } else m.at(3.86 - (k % 3) * .16 + (k > 2 ? .03 : 0), 1.86 - Math.floor(k / 3) * .15, Z - .002, Math.PI, () => { m.push(0, 0, 0, 0, 0, m.rnd(-.09, .09)); C.picture(m, 'photo_' + s, .125, .105, { tape: true }); m.pop(); }); }));

  // ── floor: rug, bag, board
  m.at(2.72, 0, 2.35, 0, () => { m.use('carpet', 0x6b2f24); m.box(-1.13, 0, -.76, 1.13, .011, .76, { r: .005, no: 'd', cell: .15 }); m.use('art', 0xffffff, .97, 1); m.rect([-1.12, .0116, -.75], [0, 0, 1.5], [2.24, 0, 0], { uv: ART.kilim, cell: .12 }); m.use('cloth', 0xe4cfa2); for (const s of [-1, 1]) for (let i = 0; i < 58; i++) m.rect([s * 1.13 - (s < 0 ? .05 : 0), .004, -.744 + i * .0257 + .008], [.05, 0, m.rnd(-.008, .008)], [0, 0, -.015], { cell: 1 }); });
  m.at(2.32, 0, .1, 0, () => { m.push(0, .42, .1, 0, -.12); C.skateboard(m, 0xd9764a); m.pop(); m.solid(-.1, 0, 0, .1, .8, .14); });
  m.at(1.95, 0, 3.15, .8, () => { C.stack(m, 3, { w: .26, d: .2 }); }); m.at(1.62, .012, 1.72, .5, () => { m.use('knit', 0xd8d2c2); m.pillow(.2, .05, .09, { n: 3, dent: .3, seg: 8 }); });
  m.at(4.02, 0, 3.62, .2, () => C.basket(m, .19, .4, 0xc7a878, 0x3f5d7a)); m.solid(3.84, 0, 3.44, 4.2, .4, 3.8);
  // ── overhead
  m.at(2.9, H, 2.25, 0, () => { m.use('metal', 0xd8d4c8, .4, .6); m.cyl(0, -.03, 0, .17, .03, 28); m.use('lamp', 0xffe9c8, .4, .55); m.lathe(0, -.12, 0, [[0, 0], [.09, .012], [.145, .05], [.155, .09]], 28); }); lamps.push({ p: [2.9, H - .17, 2.25], c: [1, .8, .56], w: 1.5, r: .12 });
  const line = F.string(m, [[.03, 2.5, .15], [.03, 2.52, 1.4], [.03, 2.5, 2.9], [.05, 2.52, 4.52], [1.7, 2.6, Z - .03], [3.5, 2.6, Z - .03], [5.3, 2.55, Z - .03]], { sag: .06, gap: .17, r: .012, colors: [0xffcf8f, 0xffd9a8] }); for (let i = 4; i < line.length; i += 8) lamps.push({ p: [Math.max(.08, line[i][0]), line[i][1], Math.min(Z - .08, line[i][2])], c: [1, .7, .4], w: .05, r: .05, g: 1 });
  // curtains and a blind
  m.at(0, 0, 2.02, W, () => { F.rail(m, -1.28, 1.28, 2.42, .09); F.curtain(m, -1.24, -.98, .1, 2.41, 0xc9b896, 4, .09); F.curtain(m, .98, 1.24, .1, 2.41, 0xc9b896, 4, .09); }); m.at(2.925, 1.08, Z + .06, Math.PI, () => F.blind(m, 1.5, 1.18, .3, 0xe6dcc6, .7));
  m.at(1.2, H - .001, .3, 0, () => { m.use('plain', 0xf4f2ec, .5); m.cyl(3, -.035, .9, .055, .035, 20, { base: true }); });

  return {
    mesh: m, box: [[0, 0, 0], [X, H, Z]], portals: sh.portals, lamps, people: [], spawn: [4.75, 0, 1.76], heading: Math.PI, exit: [X - .35, 0, 1.76], gain: 1.5, lampGain: 1, day: 0, warm: [1, .84, .64], view: { x: 600, y: 5.2, z: 345 }, views: { s: { x: 596, y: 5.2, z: 349, h: 2.35 } }, mirrors: [{ c: [X - .0395, 1.46, 3.12], u: [0, 0, .28], v: [0, .38, 0], n: [-1, 0, 0] }],
    spots: [
      { id: 'bed', deed: 'sleep', label: 'Sleep', at: [2.6, .8, 3.75], r: 1.15, stand: [2.6, 0, 3.3], heading: W },
      { id: 'desk', deed: 'sit', label: 'Sit at the desk', at: [1.12, .6, 2.1], r: .95, stand: [1.12, 0, 2.1], heading: Math.PI, seat: .47 },
      { id: 'window', deed: 'window', label: 'Look out of the window', at: [.4, 1.4, 3.1], r: .85, shot: { pos: [.62, 1.62, 2.35], look: [-6, 1.0, 1.5], fov: 55 } },
      { id: 'clothes', deed: 'wear', label: 'Change clothes', at: [4.72, 1, Z - .6], r: 1.05 },
      { id: 'shelf', deed: 'look', label: 'Look at the shelf', at: [SX, 1.2, .35], r: .95, shot: { pos: [SX, 1.42, 1.55], look: [SX, 1.12, 0], fov: 52 } },
      { id: 'photos', deed: 'photos', label: 'Look at the photos', at: [1.3, 1.6, Z - .5], r: .8, shot: { pos: [1.12, 2.02, 3.55], look: [1.2, 2.18, Z], fov: 58 } },
      { id: 'light', deed: 'lamp', label: 'Lights', at: [X - .1, 1.15, 1.05], r: .55 },
    ],
    state: (o: Own) => ({ ...Object.fromEntries([...SILL.keys()].map(i => ['plant' + i, o.goodwill >= [0, 30, 45, 60, 75][i]])), ...Object.fromEntries(RAIL.map((_, i) => ['look' + i, i < 3 + o.looks.length])), ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['acorn' + i, o.acorns > i * 5])), ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => ['trophy' + i, o.medals > i])), ...Object.fromEntries(KEEP.map((_, i) => ['keep' + i, o.missions.length > i * 2])), ...Object.fromEntries(ST.map((_, i) => ['sticker' + i, o.fountains + o.medals > i])), ...Object.fromEntries(SHOTS.map((_, i) => ['photo' + i, i < 2 || o.photos > i - 2])) }),
  };
}
export const dorm: RoomFile = { id: 'dorm', name: 'Dorm room', build };
