/** Painted curbs as in California: red beside hydrants, at bus stops and at some corners, yellow for loading in front of shops and offices. Circles in world space, so every chunk agrees on them. */
import type { MapData, PropPoint } from '../../../core/mapdata';
import { hash2 } from '../../../core/rng';
import { Buckets } from './geom';
import { isMall } from './fixes';
import { isStreet, type Net } from './net';

export const ZONE = { none: 0, red: 1, yellow: 2 } as const;
const HYDRANT = 4.6, BUS = 9, CORNER = 4.5, LOADING = 5.5;
interface Zones { list: [x: number, z: number, r: number, zone: number][]; grid: Buckets }
const cache = new WeakMap<Net, Zones>(), chance = (x: number, z: number) => hash2(x, z) / 4294967296;

/** Props that paint the curb red. */
export const spotsOf = (p: PropPoint) => p.kind === 'hydrant' || p.kind === 'bus_stop';
/** Where goods are unloaded, as x, z pairs on the edge of the street. Needs the buildings; workers get the finished list, see slim.ts. */
export function loadingSpots(map: MapData): Float32Array {
  const known = loadingSpots.known.get(map); if (known) return known; const o: number[] = [];
  for (const b of map.buildings) { if (b.part || (b.use !== 'retail' && b.use !== 'office') || chance(b.cx, b.cz) > 0.3) continue; const e = map.nearestEdge(b.cx, b.cz, undefined, 60, v => isStreet(v.cls)); if (!e) continue; const dx = b.cx - e.x, dz = b.cz - e.z, l = Math.hypot(dx, dz) || 1, h = e.edge.w / 2; o.push(e.x + (dx / l) * h, e.z + (dz / l) * h); }
  const out = Float32Array.from(o); loadingSpots.known.set(map, out); return out;
}
loadingSpots.known = new WeakMap<MapData, Float32Array>();

function build(map: MapData, net: Net): Zones {
  const list: Zones['list'] = [], grid = new Buckets(16);
  for (const p of map.props) if (spotsOf(p)) list.push([p.x, p.z, p.kind === 'hydrant' ? HYDRANT : BUS, ZONE.red]);
  for (const q of net.corners) { if (q.rim.length < 6 || !isStreet(q.minCls) || !isStreet(q.maxCls) || chance(q.px, q.pz) > 0.3) continue; const k = Math.floor(q.rim.length / 4) * 2; list.push([q.rim[k], q.rim[k + 1], CORNER + q.r * 0.6, ZONE.red]); }
  const load = loadingSpots(map); for (let i = 0; i < load.length; i += 2) list.push([load[i], load[i + 1], LOADING, ZONE.yellow]);
  const onMall = (x: number, z: number) => { const e = map.nearestEdge(x, z, undefined, 9, v => isStreet(v.cls)); return !!e && isMall(e.edge.name); }; for (let i = list.length - 1; i >= 0; i--) if (onMall(list[i][0], list[i][1])) list.splice(i, 1);
  list.forEach(([x, z, r], i) => grid.add(i, x - r, z - r, x + r, z + r)); return { list, grid };
}

export function zoneAt(map: MapData, net: Net, x: number, z: number): number {
  let s = cache.get(net); if (!s) cache.set(net, (s = build(map, net))); let zone = 0;
  for (const i of s.grid.at(x, z)) { const c = s.list[i]; if (Math.hypot(c[0] - x, c[1] - z) < c[2]) { if (c[3] === ZONE.red) return ZONE.red; zone = c[3]; } } return zone;
}
