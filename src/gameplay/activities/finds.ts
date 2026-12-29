/** Things to find: fifty golden acorns, photo spots and fountains. Progress is stored by id; positions are derived from the map, so they never move. */
import * as THREE from 'three';
import { MASK, pointInRing, type Area } from '../../core/mapdata';
import { hash, rng } from '../../core/rng';
import { money } from '../economy/model';
import type { Kit } from '../engine/scene';
import type { MissionEngine } from '../engine/missions';
import type { Mission } from '../engine/pursuit';
import { stage, type ScriptDef } from '../engine/types';
import { playful } from '../peace';
import { angDiff, dist, headingTo, type PlaceId, type XZ } from '../places';
import type { Sites } from '../sites';

export const ACORNS = 50, ACORN_CASH = 40;
export const ACORN_MILESTONES: Record<number, [number, string]> = { 10: [400, 'Fen says the squirrels have noticed'], 25: [1500, 'Fen says the squirrels have held a meeting'], 50: [8000, 'Every acorn. The squirrels would like to discuss terms'] };
export interface Acorn extends XZ { id: string; hint: string }
/** Next to statues, benches, fountains and odd corners, spread over campus, always a few steps from a path. */
export function acorns(kit: Kit): Acorn[] {
  const m = kit.g.map, P = kit.places, r = rng('acorns-v1'), pool: { x: number; z: number; name: string; w: number }[] = [];
  for (const p of m.pois) if (/^(artwork|memorial|monument|attraction|picnic_site|fountain|public_bookcase|information|library|theatre)$/.test(p.kind)) pool.push({ x: p.x, z: p.z, name: p.name, w: 0.5 });
  for (const p of m.props) if (/^(bench|artwork|memorial|flagpole|telephone|bicycle_repair_station)$/.test(p.kind)) pool.push({ x: p.x, z: p.z, name: '', w: 1 });
  const list = pool.filter(p => m.inWorld(p.x, p.z, 80)).map(p => ({ ...p, k: p.w * r() + (Math.hypot(p.x + 50, p.z - 50) > 1300 ? 0.55 : 0) })).sort((a, b) => a.k - b.k), out: Acorn[] = [];
  for (const gap of [170, 120, 80]) for (const p of list) {
    if (out.length >= ACORNS) return out; if (out.some(q => dist(q, p) < gap) || !playful(m, p)) continue;
    const s = P.nearFoot(p.x, p.z), a = headingTo(s, p), d = Math.min(3.5, dist(s, p)), at = { x: s.x + Math.cos(a) * d, z: s.z + Math.sin(a) * d }; if (dist(s, p) > 45 || !P.open(at.x, at.z, 0.8) || Math.abs(m.height(at.x, at.z) - m.height(s.x, s.z)) > 1.2) continue; const near = p.name || m.nearestEdge(at.x, at.z, MASK.street, 200)?.edge.name || 'a quiet path'; out.push({ ...at, id: 'a' + (hash(`${p.x},${p.z}`) % 1e6), hint: near });
  }
  return out;
}

export interface PhotoSpot { id: string; name: string; at: XZ; r: number }
const PHOTO: [PlaceId, string, number][] = [['hoover', 'Hoover Tower', 130], ['quad', 'Main Quad', 90], ['claw', 'The Claw', 45], ['hell', 'The Gates of Hell', 40], ['stadium', 'The stadium', 150], ['cantor', 'The Cantor', 80], ['arboretum', 'The arboretum', 80], ['redBarn', 'The Red Barn', 70], ['bing', 'Bing Concert Hall', 90], ['memhall', 'Memorial Hall', 80], ['caltrain', 'The train station', 90], ['cactus', 'The cactus garden', 55], ['hanna', 'The house with no right angles', 70], ['knoll', 'The Knoll', 80]];
export const PHOTO_CASH = 60, PHOTO_ALL = 2000, FOUNTAIN_CASH = 50, FOUNTAIN_ALL = 1500;

export interface Fountain { id: string; name: string; at: XZ; ring: Float32Array; edge: XZ }
export function fountains(kit: Kit): Fountain[] {
  const seen: Fountain[] = []; for (const a of kit.g.map.areas as Area[]) { if (a.kind !== 'fountain') continue; const at = { x: (a.bbox[0] + a.bbox[2]) / 2, z: (a.bbox[1] + a.bbox[3]) / 2 }, s = kit.places.nearFoot(at.x, at.z); if (dist(s, at) > 60 || seen.some(q => dist(q.at, at) < 6)) continue; seen.push({ id: `f${Math.round(at.x)}_${Math.round(at.z)}`, name: a.name ?? 'An unnamed fountain', at, ring: a.rings[0], edge: s }); }
  return seen.sort((a, b) => Math.hypot(a.at.x, a.at.z) - Math.hypot(b.at.x, b.at.z));
}
/** In the water or within a step of it, so a raised rim never blocks the tradition. */
export function dipped(f: Fountain, p: XZ, reach = 1.4): boolean { if (Math.abs(p.x - f.at.x) > 40 || Math.abs(p.z - f.at.z) > 40) return false; const r = f.ring; if (pointInRing(r, p.x, p.z)) return true; for (let i = 2; i < r.length; i += 2) { const ax = r[i - 2], az = r[i - 1], dx = r[i] - ax, dz = r[i + 1] - az, t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1e-6))); if (Math.hypot(p.x - ax - dx * t, p.z - az - dz * t) < reach) return true; } return false; }

export class Finds {
  readonly acorns: Acorn[]; readonly photos: PhotoSpot[]; readonly fountains: Fountain[]; private t = 0; private dips = new Set<(f: Fountain) => void>(); private inside: Fountain | null = null; private lens = new THREE.Vector3(); private subject: PhotoSpot | null = null; private camOff: (() => void) | null = null;
  constructor(private kit: Kit, private engine: MissionEngine, private sites: Sites) {
    this.acorns = acorns(kit); this.photos = PHOTO.map(([id, name, r]) => ({ id, name, at: kit.places.raw(id), r })); this.fountains = fountains(kit); const found = kit.state.found('acorn');
    for (const a of this.acorns) if (!found.includes(a.id)) sites.add({ id: 'acorn:' + a.id, at: a, r: 0, label: () => null, use() {}, show: p => this.model(p), enabled: () => !kit.state.found('acorn').includes(a.id) });
    for (const p of this.photos) sites.add({ id: 'photo:' + p.id, at: p.at, spot: () => p.at, r: 0, label: () => null, use() {}, blip: { icon: 'camera', label: `Photo: ${p.name}` }, blipWithin: 450, enabled: () => !kit.state.found('photo').includes(p.id) });
  }
  start() { this.camOff ??= this.kit.g.interact.add({ pos: this.lens, r: 6, when: 'any', priority: 0, label: () => (this.subject ? `Photograph ${this.subject.name}` : null), use: () => { if (this.subject) this.snap(this.subject); } }); }
  private model(p: THREE.Vector3) { const o = new THREE.Group(), nut = new THREE.Mesh(GEO.nut, GEO.gold), cap = new THREE.Mesh(GEO.cap, GEO.bark); cap.position.y = 0.13; o.add(nut, cap); o.position.set(p.x, p.y + 0.9, p.z); this.kit.g.scene.add(o); this.spin.add(o); return () => { this.spin.delete(o); o.removeFromParent(); }; }
  private spin = new Set<THREE.Object3D>();
  /** Record a find; pays and announces once. */
  private take(list: 'acorn' | 'photo' | 'fountain', id: string, total: number, cash: number, title: string, text: string): boolean { const { g, state } = this.kit, l = state.found(list); if (l.includes(id)) return false; l.push(id); state.commit(); g.economy.add(cash, title); g.economy.stat(list + 's', 1); g.audio.play('collect'); g.events.emit('collect', { kind: list, id, count: l.length, total }); g.ui.notify(text, { icon: list, title: `${title}, ${l.length} of ${total}` }); return true; }
  snap(p: PhotoSpot) { const { g } = this.kit; g.audio.play('camera'); if (this.take('photo', p.id, this.photos.length, PHOTO_CASH, 'Photo', p.name) && this.kit.state.found('photo').length === this.photos.length) { g.economy.add(PHOTO_ALL, 'Photo set'); g.ui.big('Photo set complete', money(PHOTO_ALL), 'pass'); } this.subject = null; }
  /** Told about every dip, new or not. */ onDip(f: (f: Fountain) => void) { this.dips.add(f); return () => { this.dips.delete(f); }; }

  update(dt: number) {
    const { g, state } = this.kit, me = g.player.pos; for (const o of this.spin) o.rotation.y += dt * 1.8; if ((this.t += dt) < 0.1) return; this.t = 0; const v = g.player.vehicle, found = state.found('acorn');
    for (const a of this.acorns) if (Math.abs(a.x - me.x) < 4 && Math.abs(a.z - me.z) < 4 && dist(a, me) < (v ? 3 : 1.7) && Math.abs(g.map.height(a.x, a.z) - me.y) < 4 && !found.includes(a.id)) { this.take('acorn', a.id, this.acorns.length, ACORN_CASH, 'Golden acorn', a.hint); g.fx.burst('stars', new THREE.Vector3(a.x, me.y + 1, a.z)); this.sites.refresh(); const ms = ACORN_MILESTONES[found.length]; if (ms) { g.economy.add(ms[0], 'Acorn hoard'); g.ui.big(`${found.length} acorns`, `${ms[1]} · ${money(ms[0])}`, 'pass'); } }
    if (!v) { const f = this.fountains.find(q => dipped(q, me)) ?? null; if (f && f !== this.inside) { g.fx.burst('splash', new THREE.Vector3(me.x, me.y + 0.3, me.z)); g.audio.play('splash'); g.economy.stat('dips', 1); for (const cb of this.dips) cb(f); if (this.take('fountain', f.id, this.fountains.length, FOUNTAIN_CASH, 'Fountain hopped', f.name) && state.found('fountain').length === this.fountains.length) { g.economy.add(FOUNTAIN_ALL, 'Every fountain'); g.ui.big('Every fountain', `Permanently damp · ${money(FOUNTAIN_ALL)}`, 'pass'); } } this.inside = f; } else this.inside = null;
    this.lens.copy(me); this.lens.y += 5.8; // just inside its radius, so anything else to press nearby wins
    const shots = state.found('photo'), yaw = g.player.camera.yaw; this.subject = this.engine.run?.def.kind === 'story' ? null : this.photos.find(p => { if (shots.includes(p.id)) return false; const d = dist(p.at, me); return d < p.r && Math.abs(angDiff(yaw, headingTo(me, p.at))) < 0.5; }) ?? null;
  }
  /** Timed fountain hop: six in the middle of campus, any order. */
  hop(): ScriptDef {
    const run = async (m: Mission) => {
      const list = this.fountains.slice(0, 6), left = new Set(list), offs = new Map(list.map(f => [f, m.blip(f.at, { icon: 'fountain', label: f.name, color: '#8fb8d4' })])), c = m.clock(420, 'You have dried off. That is not allowed'); m.own(this.onDip(f => { if (left.delete(f)) { offs.get(f)?.(); m.sound('checkpoint'); } })); m.hint = { kind: 'goto', get target() { let b: Fountain | undefined, bd = 1e9; for (const f of left) { const d = dist(m.me, f.at); if (d < bd) { bd = d; b = f; } } return b?.at; }, r: 1, by: 'foot' };
      this.inside = null; await m.until(() => { m.nudge(`Hop into the fountains on foot (${left.size} left)`); return !left.size; }); const t = c.total - c.left; m.data.result = { title: 'Properly soaked', sub: `6 fountains in ${Math.round(t)} s`, reward: t < 210 ? 450 : t < 300 ? 280 : 150, medal: t < 210 ? 3 : t < 300 ? 2 : 1, best: Math.round(t), better: 'low' };
    };
    return { id: 'fountains', name: 'Fountain hopping', giver: 'Tradition', kind: 'activity', needs: ['s01'], blurb: 'Six fountains before you dry off. Nobody remembers why, which is what makes it a tradition', at: () => { const p = this.kit.places.foot('claw'); return this.kit.places.nearFoot(p.x + 14, p.z + 10); }, stages: [stage('Hop', run)] };
  }
  dispose() { this.camOff?.(); this.camOff = null; }
}
const GEO = { nut: new THREE.SphereGeometry(0.14, 12, 10).scale(1, 1.25, 1), cap: new THREE.SphereGeometry(0.155, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), gold: new THREE.MeshStandardMaterial({ color: 0xe0a83a, metalness: 0.9, roughness: 0.3, emissive: 0x3a2400 }), bark: new THREE.MeshStandardMaterial({ color: 0x5a3a1c, roughness: 0.9 }) };
