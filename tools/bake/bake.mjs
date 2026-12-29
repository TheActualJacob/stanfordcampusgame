// Bakes raw geodata (tools/raw) into compact runtime files (public/world).
//   node tools/bake/bake.mjs            (BAKE_OUT=dir writes there instead, to look before everybody gets it)
// Output: map.bin (gzipped JSON, schema = src/core/mapdata.ts), height.bin (gzipped delta u16), ground.webp
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fromFile } from 'geotiff';
import sharp from 'sharp';
import { toX, toZ, toLon, toLat, WORLD, BBOX } from './geo.mjs';
import { dig } from './cuts.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const RAW = path.join(ROOT, 'tools/raw'), OUT = process.env.BAKE_OUT || path.join(ROOT, 'public/world');
fs.mkdirSync(OUT, { recursive: true });
const { x0, z0, size, cell, n } = WORLD, x1 = x0 + size, z1 = z0 + size;
const cm = v => Math.round(v * 100);
const inside = (x, z, m = 0) => x > x0 + m && x < x1 - m && z > z0 + m && z < z1 - m;
const num = s => { const v = parseFloat(s); return Number.isFinite(v) ? v : undefined; };

const osm = JSON.parse(fs.readFileSync(path.join(RAW, 'osm.json')));
const heights = JSON.parse(fs.readFileSync(path.join(RAW, 'heights.json')));
const ways = osm.elements.filter(e => e.type === 'way' && e.geometry);
const rels = osm.elements.filter(e => e.type === 'relation' && e.members);
const nodes = osm.elements.filter(e => e.type === 'node');
const line = g => g.map(p => [toX(p.lon), toZ(p.lat)]);

// ---------- terrain ----------
const tif = await fromFile(path.join(RAW, 'dem.tif'));
const img = await tif.getImage(); const dw = img.getWidth(), dh = img.getHeight();
const dem = (await img.readRasters())[0], DB = img.getBoundingBox(); // the server widens requests to square pixels: always use the file's own bounds
function demAt(x, z) {
  const u = (toLon(x) - DB[0]) / (DB[2] - DB[0]) * dw - .5, v = (DB[3] - toLat(z)) / (DB[3] - DB[1]) * dh - .5;
  const i = Math.max(0, Math.min(dw - 2, Math.floor(u))), j = Math.max(0, Math.min(dh - 2, Math.floor(v))), a = Math.min(1, Math.max(0, u - i)), b = Math.min(1, Math.max(0, v - j));
  const k = j * dw + i; return (dem[k] * (1 - a) + dem[k + 1] * a) * (1 - b) + (dem[k + dw] * (1 - a) + dem[k + dw + 1] * a) * b;
}
let H = new Float32Array(n * n);
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = demAt(x0 + i * cell, z0 + j * cell);
{ const S = new Float32Array(H); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; S[k] = H[k] * .4 + (H[k - 1] + H[k + 1] + H[k - n] + H[k + n]) * .1 + (H[k - n - 1] + H[k - n + 1] + H[k + n - 1] + H[k + n + 1]) * .05; } H = S; }
// Matches the runtime + physics triangulation (diagonal from (i,j+1) to (i+1,j)).
function hAt(x, z, F = H) {
  const u = Math.max(0, Math.min(n - 1.0001, (x - x0) / cell)), v = Math.max(0, Math.min(n - 1.0001, (z - z0) / cell)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * n + i;
  return a + b <= 1 ? F[k] + (F[k + 1] - F[k]) * a + (F[k + n] - F[k]) * b : F[k + n + 1] + (F[k + n] - F[k + n + 1]) * (1 - a) + (F[k + 1] - F[k + n + 1]) * (1 - b);
}

// ---------- roads → graph ----------
const CLS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'service', 'driveway', 'parking_aisle', 'track', 'cycleway', 'footway', 'sidewalk', 'crossing', 'path', 'steps', 'pedestrian'];
const DEFW = [11, 11, 10.5, 9, 8.5, 9, 5.5, 3.2, 6, 3.5, 3.2, 2.2, 1.9, 3, 1.6, 2.6, 5];
const DEFSPD = [29, 20, 18, 16, 13, 11, 7, 4, 4, 5, 6, 0, 0, 0, 0, 0, 0]; // m/s
function classify(t) {
  const h = t.highway;
  if (/^motorway/.test(h)) return 0; if (/^trunk/.test(h)) return 1; if (/^primary/.test(h)) return 2; if (/^secondary/.test(h)) return 3; if (/^tertiary/.test(h)) return 4;
  if (/^(residential|unclassified|living_street)$/.test(h)) return 5;
  if (h === 'service') return t.service === 'driveway' ? 7 : t.service === 'parking_aisle' ? 8 : 6;
  if (h === 'track') return 9; if (h === 'cycleway') return 10;
  if (h === 'footway') return t.footway === 'sidewalk' ? 12 : t.footway === 'crossing' || t.crossing ? 13 : 11;
  if (h === 'path') return 14; if (h === 'steps') return 15; if (h === 'pedestrian') return 16;
  return -1;
}
const roadWays = []; const areas = [];
for (const w of ways) {
  if (!w.tags?.highway || w.tags.highway === 'construction') continue;
  const cls = classify(w.tags); if (cls < 0) continue;
  const closed = w.nodes[0] === w.nodes.at(-1);
  if (closed && (w.tags.area === 'yes' || (cls === 16 && w.tags.area !== 'no'))) { areas.push({ kind: 'plaza', rings: [line(w.geometry)], name: w.tags.name }); continue; }
  roadWays.push({ w, cls, t: w.tags });
}
const use = new Map(), pos = new Map();
for (const { w } of roadWays) w.nodes.forEach((id, i) => {
  use.set(id, (use.get(id) || 0) + (i === 0 || i === w.nodes.length - 1 ? 2 : 1));
  if (!pos.has(id)) pos.set(id, [toX(w.geometry[i].lon), toZ(w.geometry[i].lat)]);
});
const nodeTag = new Map(nodes.map(q => [q.id, q.tags || {}]));
const rn = new Map(), N = [], E = [];
const nodeIx = id => { if (!rn.has(id)) { rn.set(id, N.length); const p = pos.get(id); N.push({ id, x: p[0], z: p[1], c: 0, e: [] }); } return rn.get(id); };
for (const { w, cls, t } of roadWays) {
  const oneway = t.oneway === 'yes' || t.oneway === '1' || t.junction === 'roundabout' || cls === 0 ? 1 : t.oneway === '-1' ? -1 : 0;
  const lanes = num(t.lanes); let width = num(t.width);
  if (!width || width > 30) { width = DEFW[cls]; if (cls <= 6 && lanes) width = Math.max(oneway && lanes === 1 ? 4.5 : 5.5, lanes * 3.4 + (cls === 5 ? 2.2 : cls <= 2 ? 1.6 : .6)); else if (oneway && cls <= 5) width = cls <= 3 ? 7.4 : 5; }
  let speed = DEFSPD[cls]; const ms = num(t.maxspeed); if (ms && cls <= 6) speed = ms * .447;
  const base = { cls, w: +width.toFixed(1), one: oneway, l: lanes || (oneway ? (cls <= 3 ? 2 : 1) : cls <= 5 ? 2 : 1), v: +speed.toFixed(1), name: t.name || t.ref, br: t.bridge && t.bridge !== 'no' ? 1 : 0, tu: t.tunnel && t.tunnel !== 'no' ? 1 : 0, ly: num(t.layer) || 0, surf: t.surface, sw: t.sidewalk || t['sidewalk:both'], cy: t['cycleway'] || t['cycleway:both'] || t['cycleway:right'], xing: t['crossing:markings'] || t.crossing, link: /_link$/.test(t.highway) ? 1 : 0, rb: t.junction === 'roundabout' ? 1 : 0, priv: /private|no/.test(t.access || '') ? 1 : 0 };
  let seg = [0];
  const flush = (a, b) => { const pts = w.geometry.slice(a, b + 1).map(p => [toX(p.lon), toZ(p.lat)]); if (!pts.some(p => inside(...p, 4))) return; const A = nodeIx(w.nodes[a]), B = nodeIx(w.nodes[b]); if (A === B && pts.length < 3) return; const e = { ...base, a: A, b: B, pts }; N[A].e.push(E.length); N[B].e.push(E.length); E.push(e); };
  for (let i = 1; i < w.nodes.length; i++) if (i === w.nodes.length - 1 || use.get(w.nodes[i]) > 1) { flush(seg[0], i); seg = [i]; }
}
// intersection control: 1 = signal, 2 = stop (this node is an all-way/minor stop), 3 = yield
const drivable = e => e.cls <= 6 || e.cls === 8;
const deg = k => N[k].e.filter(i => drivable(E[i])).length;
const sig = nodes.filter(q => q.tags?.highway === 'traffic_signals').map(q => [toX(q.lon), toZ(q.lat)]);
const stops = nodes.filter(q => q.tags?.highway === 'stop').map(q => [toX(q.lon), toZ(q.lat), q.id]);
const buckets = new Map(); const bk = (x, z) => ((x / 50) | 0) + ',' + ((z / 50) | 0);
N.forEach((q, i) => { if (deg(i) >= 3) { const k = bk(q.x, q.z); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(i); } });
const near = (x, z, r) => { let best = -1, bd = r; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const i of buckets.get(bk(x + a * 50, z + b * 50)) || []) { const d = Math.hypot(N[i].x - x, N[i].z - z); if (d < bd) { bd = d; best = i; } } return best; };
for (const [x, z] of sig) { let any = false; N.forEach((q, i) => { if (Math.abs(q.x - x) < 26 && Math.abs(q.z - z) < 26 && deg(i) >= 3 && q.e.some(k => E[k].cls <= 5)) { q.c = 1; any = true; } }); if (!any) { const i = near(x, z, 45); if (i >= 0) N[i].c = 1; } }
for (const [x, z] of stops) { const i = near(x, z, 22); if (i >= 0 && !N[i].c) N[i].c = 2; }

// ---------- burn roads into terrain ----------
function resample(p, step) { const out = [p[0]]; let acc = 0; for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], [bx, bz] = p[i], L = Math.hypot(bx - ax, bz - az); let d = step - acc; while (d < L) { out.push([ax + (bx - ax) * d / L, az + (bz - az) * d / L]); d += step; } acc = (acc + L) % step; } out.push(p.at(-1)); return out; }
{ const W = new Float32Array(n * n), A = new Float32Array(n * n), F = new Float32Array(n * n);
  for (const e of E) { if (!drivable(e) || e.br || e.tu) continue;
    const s = resample(e.pts, 3), raw = s.map(p => hAt(...p)), R = 6;
    const prof = raw.map((_, i) => { let a = 0, w = 0; const r = Math.min(R, i, raw.length - 1 - i); for (let k = i - r; k <= i + r; k++) { a += raw[k]; w++; } return a / w; });
    const half = e.w / 2 + 1.5, fall = 5, rad = half + fall, wt = e.cls <= 5 ? 4 : 1;
    s.forEach(([x, z], q) => { const i0 = Math.max(0, Math.floor((x - rad - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((x + rad - x0) / cell)), j0 = Math.max(0, Math.floor((z - rad - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((z + rad - z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(x0 + i * cell - x, z0 + j * cell - z); if (d > rad) continue; const f = d < half ? 1 : 1 - (d - half) / fall, g = wt / (1 + d * d), k = j * n + i; W[k] += g; A[k] += g * prof[q]; F[k] = Math.max(F[k], f * f * (3 - 2 * f)); } }); }
  for (let k = 0; k < H.length; k++) if (W[k] > 0) H[k] += (A[k] / W[k] - H[k]) * F[k]; }
// hand-made earthworks the elevation data flattens away (tools/bake/carves.json): inside `ring` the ground is set to `y`, blending back over `fall` metres outside it
{ const f = path.join(import.meta.dirname, 'carves.json'); if (fs.existsSync(f)) for (const { ring, y, fall = 6 } of JSON.parse(fs.readFileSync(f))) { const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]), i0 = Math.max(0, Math.floor((Math.min(...xs) - fall - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((Math.max(...xs) + fall - x0) / cell)), j0 = Math.max(0, Math.floor((Math.min(...zs) - fall - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((Math.max(...zs) + fall - z0) / cell));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = x0 + i * cell, z = z0 + j * cell; let d = 1e9, ins = false; for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) { const [ax, az] = ring[b], [bx, bz] = ring[a], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); if ((az > z) !== (bz > z) && x < dx * (z - az) / dz + ax) ins = !ins; }
    const w = ins ? 1 : Math.max(0, 1 - d / fall); if (w > 0) H[j * n + i] += (y - H[j * n + i]) * w * w * (3 - 2 * w); } } }
// roads that dip under others, see cuts.mjs: lowers H, adds nodes and edges. UP is the level above the cuts, the ground itself everywhere else.
const { cuts, UP } = dig({ E, N, H, demAt, world: WORLD, log: console.log, walks: JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'cuts.json'))), rails: ways.filter(w => w.tags?.railway === 'rail' && !w.tags.tunnel).map(w => line(w.geometry)) });
// bridge deck heights: ends pinned to terrain, interior nodes relaxed along the bridge
{ const isB = e => e.br && !e.tu && !e.over && !e.low; const y = N.map(q => hAt(q.x, q.z)); const free = N.map(q => q.e.length > 0 && q.e.every(i => isB(E[i])));
  const len = E.map(e => { let l = 0; for (let i = 1; i < e.pts.length; i++) l += Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][1] - e.pts[i - 1][1]); return Math.max(.1, l); });
  for (let it = 0; it < 400; it++) N.forEach((q, i) => { if (!free[i]) return; let a = 0, w = 0; for (const k of q.e) { const o = E[k].a === i ? E[k].b : E[k].a; a += y[o] / len[k]; w += 1 / len[k]; } if (w) y[i] = a / w; });
  E.forEach((e, k) => { if (!isB(e)) return; let l = 0; e.y = e.pts.map((p, i) => { if (i) l += Math.hypot(p[0] - e.pts[i - 1][0], p[1] - e.pts[i - 1][1]); return y[e.a] + (y[e.b] - y[e.a]) * l / len[k]; }); }); }

// ---------- areas ----------
function areaKind(t) {
  if (t.natural === 'water' || t.landuse === 'reservoir') return 'water'; if (t.leisure === 'swimming_pool') return 'pool'; if (t.amenity === 'fountain') return 'fountain';
  if (t.leisure === 'pitch') return 'pitch'; if (t.leisure === 'track') return 'track'; if (t.leisure === 'playground') return 'playground'; if (t.leisure === 'golf_course') return 'golf';
  if (t.leisure === 'stadium') return 'stadium'; if (t.amenity === 'parking') return !t.parking || t.parking === 'surface' ? 'parking' : null; if (t.amenity === 'parking_space') return 'stall';
  if (t.natural === 'wood' || t.landuse === 'forest') return 'wood'; if (t.natural === 'scrub') return 'scrub'; if (t.natural === 'sand' || t.landuse === 'sand') return 'sand'; if (t.natural === 'grassland' || t.landuse === 'meadow') return 'meadow';
  if (t.landuse === 'grass' || t.landuse === 'recreation_ground' || t.natural === 'grass' || t.leisure === 'common') return 'grass'; if (t.landuse === 'flowerbed') return 'flowerbed'; if (/garden|park|dog_park/.test(t.leisure || '')) return 'park';
  if (/construction|brownfield/.test(t.landuse || '')) return 'dirt'; if (/farmland|orchard/.test(t.landuse || '')) return 'farm'; if (t.landuse === 'cemetery') return 'cemetery'; if (t.leisure === 'outdoor_seating' || t.leisure === 'schoolyard') return 'plaza';
  if (/^(residential|commercial|retail|industrial)$/.test(t.landuse || '')) return 'zone_' + t.landuse; if (/university|college/.test(t.amenity || '')) return 'zone_university'; if (t.amenity === 'school') return 'zone_school'; if (t.amenity === 'hospital') return 'zone_hospital';
  return null;
}
function ringsOf(r) { // stitch multipolygon members
  const out = { outer: [], inner: [] };
  for (const role of ['outer', 'inner']) { const segs = r.members.filter(m => m.type === 'way' && m.geometry && (m.role || 'outer') === role).map(m => line(m.geometry));
    while (segs.length) { let c = segs.shift(), go = true; const eq = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < .05; while (go && !eq(c[0], c.at(-1))) { go = false; for (let i = 0; i < segs.length; i++) { const s = segs[i]; if (eq(c.at(-1), s[0])) { c = c.concat(s.slice(1)); segs.splice(i, 1); go = true; break; } if (eq(c.at(-1), s.at(-1))) { c = c.concat(s.reverse().slice(1)); segs.splice(i, 1); go = true; break; } } } if (c.length > 3) out[role].push(c); } }
  return out;
}
const area2 = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
const pip = (r, x, z) => { let h = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) h = !h; return h; };
const extra = t => ({ name: t.name, sport: t.sport, surf: t.surface });
for (const w of ways) { const t = w.tags; if (!t || t.building || t.highway || w.nodes[0] !== w.nodes.at(-1)) continue; const k = areaKind(t); if (k) areas.push({ kind: k, rings: [line(w.geometry)], ...extra(t) }); }
for (const r of rels) { const t = r.tags; if (!t || t.building) continue; const k = areaKind(t); if (!k) continue; const g = ringsOf(r); for (const o of g.outer) areas.push({ kind: k, rings: [o, ...g.inner.filter(i => pip(o, ...i[0]))], ...extra(t) }); }
const zones = areas.filter(a => a.kind.startsWith('zone_')).map(a => ({ k: a.kind.slice(5), r: a.rings[0], s: Math.abs(area2(a.rings[0])) })).sort((a, b) => a.s - b.s);
const campus = zones.filter(z => z.k === 'university').at(-1);
const zoneAt = (x, z) => zones.find(q => q.k !== 'university' && pip(q.r, x, z))?.k;

// ---------- buildings ----------
const B = [];
/** Mapped as buildings, but only roofs or walls round the ramps down to an underpass, which now exist themselves. */
const overRamp = (x, z) => cuts.some(c => c.strips.some(s => s.kind === 'road') && c.strips.some(s => s.ramp && s.st.some((b, i) => { if (!i) return false; const a = s.st[i - 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, t = ((x - a[0]) * dx + (z - a[1]) * dz) / (L * L); return t >= 0 && t <= 1 && Math.abs(dx * (z - a[1]) - dz * (x - a[0])) / L < 1.5; })));
function building(id, t, rings, part) {
  let r = rings[0]; if (r.length < 4) return; const c = r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length], [0, 0]); if (!inside(...c, 6)) return;
  const A = Math.abs(area2(r)); if (A < 6) return; if (overRamp(...c)) { console.log('  roof over a ramp left out:', id, t.building || t['building:part'], c.map(v => v.toFixed(0)).join(',')); return; } const hh = heights[id] || {}; const b = t.building || t['building:part'];
  const levels = num(t['building:levels']) ?? hh.f; let h = num(t.height) ?? hh.h ?? (levels ? levels * 3.6 + 1.5 : undefined);
  const onCampus = campus && pip(campus.r, ...c), zone = zoneAt(...c);
  let use = 'house';
  if (/^(roof|carport)$/.test(b)) use = 'canopy'; else if (/garage$|garages|shed|hut|container|outbuilding/.test(b)) use = 'shed'; else if (b === 'parking' || t.amenity === 'parking' || /Parking (Structure|Garage)|Garage/.test(t.name || '')) use = 'garage';
  else if (/stadium|grandstand/.test(b) || t.leisure === 'stadium') use = 'stadium'; else if (/church|chapel/.test(b) || t.amenity === 'place_of_worship') use = 'church'; else if (/hospital|clinic/.test(b + (t.amenity || '')) || zone === 'hospital') use = 'medical';
  else if (/dormitory/.test(b) || t.amenity === 'dormitory') use = 'dorm'; else if (/retail|supermarket|kiosk/.test(b) || t.shop) use = 'retail'; else if (/office|commercial|hotel/.test(b)) use = 'office'; else if (/apartments|terrace/.test(b)) use = 'apartments'; else if (/detached|house|residential/.test(b)) use = 'house';
  else if (onCampus && A > 260) use = 'campus'; else if (zone === 'retail' && A > 150) use = 'retail'; else if ((zone === 'commercial' || zone === 'industrial') && A > 180) use = A > 700 ? 'office' : 'retail'; else if (zone === 'school' && A > 150) use = 'school'; else if (A > 900) use = 'office'; else if (A > 420) use = 'apartments'; else if (A < 38) use = 'shed';
  if (/university|school|college/.test(b) && use === 'house') use = onCampus ? 'campus' : 'school';
  if (h === undefined) h = { house: 5.8, shed: 3, canopy: 3.6, retail: 6, office: 9, apartments: 9, dorm: 11, campus: 10, garage: 10, church: 11, school: 6, stadium: 12, medical: 13 }[use];
  let lo = 1e9, hi = -1e9; for (const p of r) { const y = hAt(...p, UP); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  B.push({ id, r: rings, h: +Math.max(2.4, h).toFixed(1), mh: num(t.min_height) || (num(t['building:min_level']) || 0) * 3.6, l: levels || Math.max(1, Math.round((h - 1) / (use === 'house' ? 3.1 : 3.9))), u: use, n: t.name, lo, hi, a: A, rs: t['roof:shape'] || hh.r, rm: t['roof:material'], rc: t['roof:colour'], bc: t['building:colour'], bm: t['building:material'], cp: onCampus ? 1 : 0, p: part ? 1 : 0, st: t.start_date });
}
for (const w of ways) { const t = w.tags; if (!t) continue; if (t.building && t.building !== 'no') building('w' + w.id, t, [line(w.geometry)], false); else if (t['building:part'] && t['building:part'] !== 'no') building('w' + w.id, t, [line(w.geometry)], true); }
for (const r of rels) { const t = r.tags; if (!t?.building) continue; const g = ringsOf(r); for (const o of g.outer) building('r' + r.id, t, [o, ...g.inner.filter(i => pip(o, ...i[0]))], false); }
B.sort((a, b) => a.p - b.p); const parts = B.filter(b => b.p); for (const b of B) if (!b.p) { const k = parts.filter(p => pip(b.r[0], (p.r[0][0][0] + p.r[0][2][0]) / 2, (p.r[0][0][1] + p.r[0][2][1]) / 2)).length; if (k) b.hp = 1; }

// ---------- trees, props, barriers, POIs, rail ----------
const T = [], P = [], POI = [];
const treeType = t => { const s = [t.genus, t.species, t['species:en'], t.taxon].join(' '); if (/Phoenix|Washingtonia|palm|Trachycarpus|Syagrus/i.test(s) || t.leaf_type === 'palm') return 1; if (/Quercus|oak/i.test(s)) return 2; if (/Eucalyptus/i.test(s)) return 3; if (/Sequoia|redwood/i.test(s)) return 4; if (t.leaf_type === 'needleleaved') return 5; return 0; };
for (const q of nodes) { const t = q.tags || {}, x = toX(q.lon), z = toZ(q.lat); if (!inside(x, z, 3)) continue;
  if (t.natural === 'tree') { T.push([cm(x), cm(z), treeType(t)]); continue; }
  const k = t.highway === 'street_lamp' ? 'lamp' : t.highway === 'bus_stop' ? 'bus_stop' : t.highway === 'stop' ? 'stop_sign' : t.highway === 'give_way' ? 'yield_sign' : t.highway === 'traffic_signals' ? 'signal' : t.emergency === 'phone' ? 'blue_phone' : t.emergency === 'fire_hydrant' ? 'hydrant' : ['bench', 'bicycle_parking', 'waste_basket', 'fountain', 'drinking_water', 'recycling', 'post_box', 'vending_machine', 'telephone', 'charging_station', 'waste_disposal', 'bbq', 'bicycle_repair_station'].includes(t.amenity) ? t.amenity : ['bollard', 'gate', 'lift_gate', 'cattle_grid'].includes(t.barrier) ? t.barrier : ['utility_pole', 'mast', 'flagpole', 'planter', 'manhole', 'satellite_dish'].includes(t.man_made) ? t.man_made : t.tourism === 'artwork' ? 'artwork' : t.historic === 'memorial' || t.historic === 'monument' ? 'memorial' : null;
  if (k) P.push({ k, x: cm(x), z: cm(z), d: num(t.direction), n: t.name });
  if (t.name && (t.amenity || t.shop || t.tourism || t.historic || t.leisure || t.office)) POI.push({ n: t.name, k: t.amenity || t.shop && 'shop' || t.tourism || t.historic || t.leisure || 'office', x: cm(x), z: cm(z) }); }
for (const w of ways) { const t = w.tags; if (!t) continue; if (t.amenity === 'bicycle_parking' || t.amenity === 'fountain' || t.amenity === 'bench') { const p = line(w.geometry), c = p.reduce((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length], [0, 0]); if (inside(...c, 3) && t.amenity !== 'fountain') P.push({ k: t.amenity, x: cm(c[0]), z: cm(c[1]), n: t.name, d: num(t.direction) }); } if (t.natural === 'tree_row') resample(line(w.geometry), 9).forEach(p => inside(...p, 3) && T.push([cm(p[0]), cm(p[1]), treeType(t)])); }
for (const b of B) if (b.n && !b.p) { const r = b.r[0]; POI.push({ n: b.n, k: 'building', x: cm(r.reduce((a, p) => a + p[0], 0) / r.length), z: cm(r.reduce((a, p) => a + p[1], 0) / r.length), b: b.id }); }
const flat = r => r.flatMap(p => [cm(p[0]), cm(p[1])]);
const lines = []; for (const w of ways) { const t = w.tags; if (!t) continue; const k = t.barrier && /hedge|fence|wall|retaining_wall|guard_rail/.test(t.barrier) ? t.barrier : t.railway === 'rail' ? 'rail' : /stream|ditch|drain|river|canal/.test(t.waterway || '') ? 'stream' : null; if (k) { const p = line(w.geometry); if (p.some(q => inside(...q, 3))) lines.push({ k, p: flat(p), h: num(t.height), tu: t.tunnel ? 1 : undefined }); } }

// ---------- write ----------
const strip = o => { for (const k in o) if (o[k] === undefined || o[k] === 0 && !['a', 'b', 'x', 'z', 'cls', 'c', 'h', 'lo', 'hi'].includes(k)) delete o[k]; return o; };
const map = { v: 1, world: WORLD, classes: CLS,
  nodes: N.map(q => [cm(q.x), cm(q.z), q.c]),
  edges: E.map(e => strip({ ...e, pts: flat(e.pts), y: e.y?.map(cm) })),
  areas: areas.filter(a => a.rings[0].some(p => inside(...p, 0))).map(a => strip({ k: a.kind, r: a.rings.map(flat), n: a.name, sp: a.sport, s: a.surf })),
  buildings: B.map(b => strip({ ...b, r: b.r.map(flat), lo: +b.lo.toFixed(2), hi: +b.hi.toFixed(2), a: Math.round(b.a) })), trees: T.flat(), props: P.map(strip), pois: POI.map(strip), lines: lines.map(strip),
  cuts: cuts.map(c => ({ ...c, up: c.up.map(v => Math.round(v * 1000)), /* mm */ strips: c.strips.map(s => strip({ ...s, st: s.st.map(q => q.map((v, i) => i < 5 ? cm(v) : v)) })) })) };
const js = JSON.stringify(map); fs.writeFileSync(path.join(OUT, 'map.bin'), zlib.gzipSync(js, { level: 9 }));
let mn = Infinity, mx = -Infinity; for (const v of H) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
const q = new Uint16Array(n * n); for (let k = 0; k < q.length; k++) q[k] = Math.round((H[k] - mn) / (mx - mn) * 65535);
const buf = Buffer.alloc(16 + q.length * 2); buf.writeUInt32LE(n, 0); buf.writeFloatLE(mn, 4); buf.writeFloatLE(mx, 8);
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, d = (q[k] - (i ? q[k - 1] : j ? q[k - n] : 0)) & 0xffff; buf[16 + k] = d & 255; buf[16 + q.length + k] = d >> 8; } // delta, split planes
fs.writeFileSync(path.join(OUT, 'height.bin'), zlib.gzipSync(buf, { level: 9 }));
// aerial → cropped to exact world square (north up, x east)
// Each square export covers more latitude than asked (square pixels), so keep only the middle band of every tile. 1_2 was fetched as 2x2 sub-tiles.
const band = (BBOX.N - BBOX.S) / (BBOX.E - BBOX.W), tiles = [];
const crop = (file, left, top, size, L, T) => sharp(file).extract({ left, top: top + Math.round(size * (1 - band) / 2), width: size, height: Math.round(size * band) }).resize(size, size, { fit: 'fill' }).toBuffer().then(input => tiles.push({ input, left: L, top: T }));
for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const f = path.join(RAW, `naip/${r}_${c}.jpg`), X = c * 1024, Y = r * 1024; if (r === 1 && c === 2) for (const [i, j] of [[0, 0], [0, 1], [1, 0], [1, 1]]) await crop(f, j * 512, i * 512, 512, X + j * 512, Y + i * 512); else await crop(f, 0, 0, 1024, X, Y); }
const mos = await sharp({ create: { width: 4096, height: 4096, channels: 3, background: '#777' } }).composite(tiles).png({ compressionLevel: 1 }).toBuffer();
const L = Math.round((toLon(x0) - BBOX.W) / (BBOX.E - BBOX.W) * 4096), Rr = Math.round((toLon(x1) - BBOX.W) / (BBOX.E - BBOX.W) * 4096), To = Math.round((BBOX.N - toLat(z0)) / (BBOX.N - BBOX.S) * 4096), Bo = Math.round((BBOX.N - toLat(z1)) / (BBOX.N - BBOX.S) * 4096);
await sharp(mos).extract({ left: L, top: To, width: Rr - L, height: Bo - To }).resize(4096, 4096, { fit: 'fill' }).webp({ quality: 72 }).toFile(path.join(OUT, 'ground.webp'));
const cnt = {}; for (const b of B) cnt[b.u] = (cnt[b.u] || 0) + 1;
console.log({ nodes: N.length, edges: E.length, signals: N.filter(q => q.c === 1).length, stops: N.filter(q => q.c === 2).length, bridges: E.filter(e => e.br).length, areas: map.areas.length, buildings: B.length, use: cnt, trees: T.length, props: P.length, pois: POI.length, lines: lines.length, elev: [mn, mx], json: js.length });
for (const f of fs.readdirSync(OUT)) console.log(f, (fs.statSync(path.join(OUT, f)).size / 1e6).toFixed(2) + ' MB');
