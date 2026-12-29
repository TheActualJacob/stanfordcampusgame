/** The rest of the map's residents: water birds, birds of prey, hummingbirds, butterflies, lizards, and everybody who lives in the hills. */
import { hash, rng } from '../core/rng';
import { Bird } from './birds'; import type { Critter, Ctx, Group } from './critter'; import { Grazer, Hare, moved, Roamer } from './grazers'; import type { Population, Resident } from './population'; import { Lizard } from './lizard'; import { Butterfly, Hummer, Soarer } from './sky'; import { SPECIES, type Species } from './species'; import { Duck } from './waterfowl';
type Make = NonNullable<Resident['make']>; const T = { x: 0, y: 0, z: 0, r: 0, top: 0 };
const as = (K: new (c: Ctx, sp: Species, g: Group, seed: number) => Critter & { begin(): void }, pick?: (i: number, seed: number) => string): Make => (c, sp, g, seed) => new K(c, pick ? SPECIES[pick(g.members.length, seed)] : sp, g, seed);
/** Every second duck is a hen; a herd of deer has a buck now and then. */
const ducks = as(Duck, i => (i & 1 ? 'hen' : 'mallard')), herd = as(Grazer, (i, s) => (i === 0 && s % 5 < 2 ? 'buck' : 'deer'));
const KIND: Record<string, Make> = { mallard: ducks, deer: herd, cow: as(Grazer), hare: as(Hare), coyote: as(Roamer), hawk: as(Soarer), vulture: as(Soarer), barnowl: as(Soarer), hummer: as(Hummer), monarch: as(Butterfly), lizard: as(Lizard) };
export function settle(pop: Population, c: Ctx) {
  const { g } = c, m = g.map, far: Resident[] = pop.far; far.length = 0; const wild = (x: number, z: number) => m.inWorld(x, z, 60) && m.areasAt(x, z).some(a => a.kind === 'meadow' && /Foothills|Coyote/.test(a.name ?? ''));
  const put = (id: string, x: number, z: number, r: number, n: number, seed: number, nest: any = { perches: [], spots: [] }): Resident => { const q: Resident = { sp: SPECIES[id], x, z, r, n, seed, nest, group: null, after: 0, make: KIND[id] }; return q; };
  // ── by the cell
  pop.extra = (H, cx, cz, x, z, r, list, _add, green, town) => {
    const some = (p: number) => r() < p, seed = () => r.int(1 << 30); if (H.wet > .28 && g.ground.waterAt(x, z)) { if (some(.5)) list.push(put('mallard', x, z, 16, 2 + r.int(5), seed())); } else seed();
    if (H.wet > .02 && H.wet < .55 && some(.34)) { let ex = 0, ez = 0, ok = false; for (let i = 0; i < 40 && !ok; i++) { ex = x + (r() - .5) * 62; ez = z + (r() - .5) * 62; const w = g.ground.waterAt(ex, ez); ok = !!w && w.depth > .04 && w.depth < .35; } if (ok) list.push(put('egret', ex, ez, 13, 1, seed(), { perches: [], spots: [[ex, ez]] })); }
    if (H.flowers.length > 2 && some(Math.min(.75, H.flowers.length * .05))) { const f = r.pick(H.flowers); list.push(put('hummer', f[0], f[1], 9, 1, seed(), { perches: [], spots: [], flowers: H.flowers })); }
    if ((H.flowers.length > 3 || H.wild && H.lawn.length > 8) && some(.4)) { const f = H.flowers.length ? r.pick(H.flowers) : r.pick(H.lawn); list.push(put('monarch', f[0], f[1], 8, 1 + r.int(3), seed(), { perches: [], spots: [], flowers: H.flowers })); }
    if ((H.hard.length > 4 || H.wild) && some(.3)) { const p = r.pick(H.hard.length ? H.hard : H.lawn); if (p) list.push(put('lizard', p[0], p[1], 6, 1 + r.int(2), seed(), town)); }
    if (H.wild && H.lawn.length > 8) { if (some(.26)) { const p = r.pick(H.lawn); list.push(put('hare', p[0], p[1], 16, 1 + r.int(2), seed())); } if (some(.05)) { const p = r.pick(H.lawn); list.push({ ...put('burrowowl', p[0], p[1], 6, 1 + r.int(2), seed(), { perches: [], spots: [p] }), make: as(Bird) }); } } void [green, cx, cz];
  };
  // ── by the whole map
  const r = rng(hash('wildlife hills')), dish = g.landmarks.places.find(p => p.id === 'dish') ?? { x: -700, z: 1500 }, spots: { x: number; z: number; d: number; oaks: number }[] = [];
  for (let z = 560; z < 2460; z += 210) for (let x = -2460; x < 2400; x += 210) { const X = x + (r() - .5) * 110, Z = z + (r() - .5) * 110; if (!wild(X, Z) || !c.land.free(X, Z, 6)) continue; let oaks = 0; c.land.treesNear(X, Z, 45, i => { if (c.land.trunk(i, 1, T)) oaks++; }); spots.push({ x: X, z: Z, d: Math.hypot(X - dish.x, Z - dish.z), oaks }); }
  for (const s of spots) { const n = r.int(1 << 30); if (s.oaks > 1 && s.oaks < 40 && r() < .42) far.push(put('deer', s.x, s.z, 22, 3 + r.int(4), n)); else if (s.oaks > 3 && r() < .28) far.push({ ...put('turkey', s.x, s.z, 11, 4 + r.int(5), n, { perches: [], spots: [[s.x, s.z]] }), make: as(Bird) }); if (r() < .3) far.push(put('vulture', s.x, s.z, 190, 1 + r.int(3), n + 1)); if (r() < .26) far.push(put('hawk', s.x, s.z, 170, 1 + r.int(2), n + 2)); if (s.oaks < 3 && r() < .16) far.push(put('barnowl', s.x, s.z, 60, 1, n + 3)); }
  // two herds of cattle on the open slopes nearest the Dish, two coyotes
  const open = spots.filter(s => s.oaks < 6).sort((a, b) => a.d - b.d); for (const [i, n] of [[1, 7], [6, 5]]) if (open[i]) far.push(put('cow', open[i].x, open[i].z, 34, n, 900 + i)); for (const i of [.2, .7]) { const s = spots[Math.floor(i * spots.length)]; if (s) far.push(put('coyote', s.x, s.z, 230, 1, 700 + Math.round(i * 100))); }
  // over the campus itself, and over the fields by the stables
  for (const [x, z] of [[-60, -640], [820, 120], [-1050, -1020]]) far.push(put('hawk', x, z, 180, 1, hash(`hawk${x}`))); far.push(put('vulture', 260, 480, 200, 2, 4242)); far.push(put('barnowl', -1040, -1010, 80, 1, 4243), put('barnowl', 190, -640, 60, 1, 4244));
  for (const a of m.areas) if (a.kind === 'fountain' || a.kind === 'water') { const w = Math.min(a.bbox[2] - a.bbox[0], a.bbox[3] - a.bbox[1]), x = (a.bbox[0] + a.bbox[2]) / 2, z = (a.bbox[1] + a.bbox[3]) / 2, h = hash(`pond${Math.round(x)}`); if (w > 8 && w < 200 && h % 3) far.push(put('mallard', x, z, w * .38, 2 + (h >> 3) % (w > 20 ? 4 : 2), h % (1 << 30))); }
  // herds that were startled: tell the others where they went
  moved.tell = q => { if (g.net.active) g.net.send('wildlife.home', { s: q.seed, x: Math.round(q.x), z: Math.round(q.z) }); };
  g.net.on('wildlife.home', (e: { s: number; x: number; z: number }) => { if (!e || !Number.isFinite(e.x) || !Number.isFinite(e.z) || !m.inWorld(e.x, e.z, 40)) return; for (const q of far) if (q.seed === e.s) { q.x = e.x; q.z = e.z; const b = q.group; if (!b || Math.hypot(b.x - e.x, b.z - e.z) < 3) continue; b.x = e.x; b.z = e.z; for (const k of b.members) if (k instanceof Grazer && k.state !== 'flee') { const d = Math.hypot(e.x - k.S.x, e.z - k.S.z) || 1; k.bolt((e.x - k.S.x) / d, (e.z - k.S.z) / d, Math.min(d, 90)); } } });
}
