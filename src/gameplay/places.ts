/**
 * Turns names on the real map into spots a player can actually stand or stop on: on a path or road in the main connected network,
 * outside every building, off bridges and tunnels. Everything is deterministic, so all clients agree.
 */
import { MASK, pointInRing, type MapData, type RoadEdge } from '../core/mapdata';

export interface XZ { x: number; z: number }
export interface Spot extends XZ { heading: number; name: string }
export const dist = (a: XZ, b: XZ) => Math.hypot(a.x - b.x, a.z - b.z);
export const headingTo = (a: XZ, b: XZ) => Math.atan2(b.z - a.z, b.x - a.x);
/** Signed smallest difference b - a. */ export const angDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

type Def = { re?: RegExp; at?: [number, number]; name: string };
/** Named places used by the story and the town. `re` is matched with map.poi(); `at` is the fallback or the exact point. */
export const PLACES = {
  wilbur: { re: /^Wilbur Dining Hall$/, at: [585, 387], name: 'Wilbur Hall' }, hq: { re: /^Columbae House$/, at: [83, 491], name: 'The co-op' }, synergy: { re: /^Synergy House$/, at: [60, 895], name: 'Synergy' },
  stern: { re: /^Lucie Stern Hall$/, at: [357, 341], name: 'Stern Dining' }, tresidder: { re: /^Tresidder Memorial Union$/, at: [-110, 371], name: 'Tresidder' }, claw: { re: /^The Claw$/, at: [28, 281], name: 'White Plaza' },
  bookstore: { re: /^Stanford Bookstore$/, at: [83, 299], name: 'The bookstore' }, quad: { at: [-50, -62], name: 'Main Quad' }, oval: { at: [-62, -330], name: 'The Oval' }, /** the open lawn itself; `oval` is the roadside under the oaks */ lawn: { at: [34, -307], name: 'The Oval lawn' }, hoover: { re: /^Hoover Tower$/, at: [242, -27], name: 'Hoover Tower' },
  memhall: { re: /^Memorial Hall$/, at: [281, -164], name: 'Memorial Hall' }, gsb: { re: /^Lorenzo H. Zambrano Hall$/, at: [591, -128], name: 'The business school' }, huang: { re: /^Huang Engineering Center$/, at: [-403, -56], name: 'Huang' },
  gates: { re: /^Gates Computer Science$/, at: [-318, -288], name: 'Gates' }, cantor: { re: /^Cantor Arts Center$/, at: [-106, -609], name: 'The Cantor' }, hell: { re: /^The Gates of Hell$/, at: [-97, -554], name: 'The Gates of Hell' },
  arboretum: { at: [250, -880], name: 'The arboretum' }, oaks: { at: [480, -1050], name: 'The oak grove' }, cactus: { at: [-121, -931], name: 'The cactus garden' }, stadium: { re: /^Stanford Stadium$/, at: [738, -759], name: 'The stadium' },
  maples: { re: /^Maples Pavilion$/, at: [813, -225], name: 'Maples' }, evgr: { re: /EVGR Bldg A$/, at: [974, 288], name: 'Escondido Village' }, evPub: { re: /^EVGR Pub/, at: [1071, 84], name: 'The EVGR pub' }, mirrielees: { re: /^Mirrielees$/, at: [874, 445], name: 'Mirrielees' },
  lagunita: { at: [-576, 420], name: 'Lake Lagunita' }, roble: { re: /^Roble Hall$/, at: [-432, 365], name: 'Roble' }, knoll: { re: /^The Knoll$/, at: [-241, 720], name: 'The Knoll' }, windhover: { re: /^Windhover$/, at: [-413, 271], name: 'Windhover' },
  redBarn: { re: /^Red Barn$/, at: [-1306, 311], name: 'The Red Barn' }, golf: { re: /^Arrillaga Golf Shop$/, at: [-1054, 510], name: 'The golf course' }, dish: { at: [814, 1869], name: 'The Dish trailhead' },
  safety: { re: /^Fire Truck House$/, at: [-176, 266], name: 'The safety office' }, yard: { at: [1062, -28], name: 'The impound yard' }, vaden: { re: /^Vaden Health Center$/, at: [531, 611], name: 'Vaden Health Center' }, hospital: { re: /^Stanford Hospital$/, at: [-643, -777], name: 'The hospital' },
  caltrain: { re: /^Palo Alto Transit Center$/, at: [299, -1831], name: 'The train station' }, townCountry: { re: /^Trader Joe/, at: [1060, -1219], name: 'Town and Country' }, mall: { at: [-150, -1650], name: 'The shopping center' }, cali: { at: [2172, 175], name: 'California Avenue' },
  university: { re: /^Lytton Plaza$/, at: [643, -1910], name: 'University Avenue' }, stockFarm: { re: /^Stock Farm Garage$/, at: [-1116, -470], name: 'Stock Farm garage' }, warehouse: { re: /^Automotive Innovation Facility$/, at: [-1264, -292], name: 'The Hastily depot' },
  greenLib: { at: [70, 60], name: 'Green Library' }, frost: { at: [330, -640], name: 'Frost Amphitheater' }, bing: { re: /^Bing Concert Hall$/, at: [311, -515], name: 'Bing Concert Hall' }, rowTop: { re: /^Pi Beta Phi House$/, at: [641, 628], name: 'The Row' },
  hanna: { re: /^Hanna House$/, at: [530, 1278], name: 'The hill' }, facultyClub: { re: /^Faculty Club$/, at: [-183, 399], name: 'The Faculty Club' }, dschool: { at: [-193, 119], name: 'The d.school' }, prl: { re: /^Product Realization Lab$/, at: [-147, 253], name: 'The machine shop' },
  bikeShop: { at: [-93, 392], name: 'The campus bike shop' }, bikeShop2: { re: /^Cardinal Bike Shop$/, at: [1798, -89], name: 'The El Camino bike shop' }, dealer: { re: /^DM Motors$/, at: [1044, -1522], name: 'The car lot' }, mechanic: { re: /^Auto Pride$/, at: [759, -1261], name: 'The garage' }, mechanic2: { at: [1923, 65], name: 'The Cal Ave garage' },
  visitor: { at: [538, -456], name: 'The visitor center' }, lawSchool: { re: /^School of Law$/, at: [153, 383], name: 'The law school' }, flomo: { re: /^Florence Moore Hall$/, at: [-181, 607], name: 'FloMo' }, elliott: { re: /^Elliott Program Center$/, at: [-736, 372], name: 'Elliott Center' },
} as const satisfies Record<string, Def>;
export type PlaceId = keyof typeof PLACES;

export class Places {
  private cache = new Map<string, Spot>(); private all: { of: Int32Array; main: number }; private drive: { of: Int32Array; main: number };
  constructor(readonly map: MapData) { this.all = map.components(MASK.all); this.drive = map.components(MASK.drive); }

  /** Raw map position of a named place (often inside its building). */
  raw(id: PlaceId): XZ { const d: Def = PLACES[id], p = d.re ? this.map.poi(d.re) : undefined; return p ? { x: p.x, z: p.z } : { x: d.at![0], z: d.at![1] }; }
  /** Standing spot at a named place, facing it. */
  foot(id: PlaceId): Spot { return this.memo('f:' + id, () => { const r = this.raw(id), s = this.nearFoot(r.x, r.z); return { ...s, heading: headingTo(s, r), name: PLACES[id].name }; }); }
  /** Kerbside spot at a named place, pointing along the road. */
  /** Just inside the rim of the fountain nearest to a place, on the side people come from. */
  fountain(id: PlaceId): XZ {
    const f = this.foot(id); let best: { x: number; z: number; ring: Float32Array } | null = null, bd = 60; for (const a of this.map.areas) { if (a.kind !== 'fountain') continue; const x = (a.bbox[0] + a.bbox[2]) / 2, z = (a.bbox[1] + a.bbox[3]) / 2, d = dist({ x, z }, f); if (d < bd) { bd = d; best = { x, z, ring: a.rings[0] }; } }
    if (!best) return f; const h = headingTo(f, best); for (let d = 0; d < bd; d += 0.25) { const x = f.x + Math.cos(h) * d, z = f.z + Math.sin(h) * d; if (pointInRing(best.ring, x, z)) { const k = Math.min(bd, d + 0.9); return { x: f.x + Math.cos(h) * k, z: f.z + Math.sin(h) * k }; } } return best;
  }
  road(id: PlaceId): Spot { return this.memo('r:' + id, () => { const r = this.raw(id); return { ...this.nearRoad(r.x, r.z), name: PLACES[id].name }; }); }
  private memo(k: string, f: () => Spot) { let s = this.cache.get(k); if (!s) this.cache.set(k, (s = f())); return s; }

  /** Outside every building with about a body's clearance. */
  open(x: number, z: number, r = 1): boolean { const m = this.map; if (!m.inWorld(x, z, 40)) return false; for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (m.buildingAt(x + a, z + b)) return false; return true; }
  /** Nearest open point on any path or road connected to the rest of campus. */
  nearFoot(x: number, z: number): Spot { return this.memo(`nf:${x.toFixed(1)},${z.toFixed(1)}`, () => this.search(x, z, MASK.all, this.all, 1, () => 0)); }
  /** Nearest open lane position; heading follows traffic, on the right-hand side. */
  nearRoad(x: number, z: number): Spot { return this.memo(`nr:${x.toFixed(1)},${z.toFixed(1)}`, () => this.search(x, z, MASK.drive, this.drive, 2.4, e => (e.oneway ? 0 : Math.max(1.2, e.w / 4)))); }
  /** Every named standing spot. The story uses these, so nothing else may put a prompt on them. */
  get feet(): Spot[] { return (Object.keys(PLACES) as PlaceId[]).map(id => this.foot(id)); }
  /** A spot at or near `p` that is at least `gap` from everything in `taken`. Needed because the closest prompt wins the button. */
  apart(p: XZ, taken: readonly XZ[], gap: number, road = false): Spot {
    const near = (x: number, z: number) => (road ? this.nearRoad(x, z) : this.nearFoot(x, z)), ok = (q: XZ) => taken.every(t => dist(t, q) >= gap), first = near(p.x, p.z); if (ok(first)) return first;
    for (let r = gap; r < gap * 9; r += gap * 0.6) for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + r, q = near(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r); if (ok(q)) return q; }
    return first;
  }
  /** True if a point is on the network everyone can reach. */
  onNetwork(p: XZ, mask: number = MASK.all, r = 12): boolean { const c = mask === MASK.drive ? this.drive : this.all; return !!this.map.nearestEdge(p.x, p.z, mask, r, e => c.of[e.a] === c.main); }

  private search(x: number, z: number, mask: number, comp: { of: Int32Array; main: number }, clear: number, off: (e: RoadEdge) => number): Spot {
    const m = this.map, tmp = { x: 0, z: 0, heading: 0 };
    for (const q of [40, 90, 200, 450, 900]) {
      let best: Spot | null = null, bd = q; const seen = m.edgeGrid.query(x - q, z - q, x + q, z + q);
      for (const e of seen) {
        if (!(mask & (1 << e.cls)) || e.bridge || e.tunnel || e.layer !== 0 || e.private && mask === MASK.drive || comp.of[e.a] !== comp.main) continue;
        const hit = m.project(e, x, z); if (hit.dist - 6 > bd) continue; const o = off(e), rev = e.oneway === -1;
        for (const s of [hit.s, hit.s - 4, hit.s + 4, hit.s - 10, hit.s + 10, hit.s - 20, hit.s + 20, hit.s - 36, hit.s + 36]) {
          if (s < 0 || s > e.len) continue; m.along(e, s, tmp); const h = rev ? tmp.heading + Math.PI : tmp.heading, px = tmp.x - Math.sin(h) * o, pz = tmp.z + Math.cos(h) * o, d = Math.hypot(px - x, pz - z);
          if (d < bd && this.open(px, pz, clear)) { bd = d; best = { x: px, z: pz, heading: Math.atan2(Math.sin(h), Math.cos(h)), name: e.name ?? '' }; }
        }
      }
      if (best) return best;
    }
    return { x, z, heading: 0, name: '' };
  }
}
