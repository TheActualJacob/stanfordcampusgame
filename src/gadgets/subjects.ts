/** What a camera can recognise. Landmarks, vehicles, people doing something, friends and the sky are known from the start; anybody can add more. */
import * as THREE from 'three';
import { isQuiet } from '../core/quiet';
import type { Character, Game, Vehicle } from '../core/types';

export type SubjectKind = 'landmark' | 'vehicle' | 'person' | 'friend' | 'sky' | 'animal' | 'thing';
/** Something worth a photo. `at` writes the centre into `out`, or returns null while it is not there. */
export interface PhotoSubject { id: string; kind: SubjectKind; name: string; /** half the height and half the width, metres */ h: number; w: number; /** 0 everyday .. 1 once in a term */ rare?: number; hint?: string; at(out: THREE.Vector3): THREE.Vector3 | null }
/** One candidate of the current look. Pooled. */
export interface Seen { id: string; kind: SubjectKind; name: string; x: number; y: number; z: number; h: number; w: number; rare: number; /** endlessly far: direction instead of place */ far: boolean; ref: unknown }

/** Half height, half width, rarity of landmarks by id. Everything else counts as an ordinary building. A place is often the spot in front of a building; `centre()` finds the building itself on the map. */
const OPEN = new Set(['quad', 'memcourt', 'oval', 'white-plaza', 'dish', 'stadium']);
const SIZE: Record<string, [number, number, number?]> = { hoover: [43, 12, .1], quad: [6, 60], memcourt: [4, 25], green: [8, 40], gallery: [6, 25], oval: [1.5, 70], dish: [21, 21, .5], station: [4, 30, .2], stadium: [14, 120, .1], theatre: [9, 12, .3], museum: [8, 45], pavilion: [9, 45], 'white-plaza': [3, 25], 'memorial-hall': [9, 30], 'concert-hall': [8, 40], bookstore: [6, 25] };
const ODD: Record<string, number> = { firetruck: .6, icecream: .7, shuttle: .3, golfcart: .35, utility: .4, skateboard: .4, motorcycle: .3, cruiser: .25, scooter: .1 };
/** People are only a subject while they do something they would show a friend. Nobody is photographed for being scared or falling over. */
const DOING: Record<string, [string, string, number]> = { dance: ['dance', 'Somebody dancing', .55], cheer: ['cheer', 'A happy cheer', .4], highfive: ['highfive', 'A high five', .6], wave: ['wave', 'A friendly wave', .35], clap: ['clap', 'A round of applause', .3], laugh: ['laugh', 'A good laugh', .3], study: ['study', 'Somebody studying', .2], kite: ['kite', 'A kite flyer', .5], throw: ['throw', 'A good throw', .4], glide: ['glide', 'A flying visit', .7] };
const p = new THREE.Vector3();

export class Subjects {
  private extra = new Set<PhotoSubject>(); private pool: Seen[] = []; n = 0;
  constructor(private g: Game) {}
  add(s: PhotoSubject) { this.extra.add(s); return () => { this.extra.delete(s); }; }
  /** Every subject with a fixed identity, for albums and goals. */
  list(): { id: string; name: string; kind: SubjectKind; hint?: string }[] {
    const g = this.g, o: { id: string; name: string; kind: SubjectKind; hint?: string }[] = []; for (const q of g.landmarks.places) if (!isQuiet(q.x, q.z)) o.push({ id: 'place:' + q.id, name: q.name, kind: 'landmark' }); for (const s of Object.values(g.vehicles.specs)) o.push({ id: 'vehicle:' + s.id, name: s.name, kind: 'vehicle' });
    o.push({ id: 'vehicle:air', name: 'Something with wheels in mid-air', kind: 'vehicle' }, { id: 'friend', name: 'A friend', kind: 'friend' }, { id: 'friend:air', name: 'A friend in mid-air', kind: 'friend' }, { id: 'sky:sunrise', name: 'Sunrise', kind: 'sky' }, { id: 'sky:sunset', name: 'Sunset', kind: 'sky' }, { id: 'sky:stars', name: 'A sky full of stars', kind: 'sky' }); for (const [id, name] of Object.values(DOING)) o.push({ id: 'person:' + id, name, kind: 'person' }); for (const s of this.extra) o.push({ id: s.id, name: s.name, kind: s.kind, hint: s.hint }); return o;
  }
  private centres = new Map<string, { x: number; z: number }>();
  private centre(q: { id: string; x: number; z: number }) { let c = this.centres.get(q.id); if (c) return c; c = { x: q.x, z: q.z }; if (!OPEN.has(q.id)) { let best = 60; for (const id of this.g.landmarks.replaces) { const b = this.g.map.buildingById.get(id); if (!b) continue; const [x0, z0, x1, z1] = b.bbox, d = Math.hypot(Math.max(x0 - q.x, 0, q.x - x1), Math.max(z0 - q.z, 0, q.z - z1)); if (d < best) { best = d; c = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 }; } } } this.centres.set(q.id, c); return c; }
  private put(id: string, kind: SubjectKind, name: string, x: number, y: number, z: number, h: number, w: number, rare: number, ref: unknown = null, far = false) { const s = (this.pool[this.n] ??= {} as Seen); this.n++; s.id = id; s.kind = kind; s.name = name; s.x = x; s.y = y; s.z = z; s.h = h; s.w = w; s.rare = rare; s.ref = ref; s.far = far; }
  /** Fills `seen(i)` for i < n with everything that could be in a picture from here, in or out of frame. */
  gather(eye: THREE.Vector3) {
    const g = this.g; this.n = 0; for (const q of g.landmarks.places) { if (isQuiet(q.x, q.z)) continue; const [h, w, rare = 0] = SIZE[q.id] ?? [7, 25], c = this.centre(q); this.put('place:' + q.id, 'landmark', q.name, c.x, g.map.height(c.x, c.z) + h, c.z, h, w, rare); }
    for (const v of g.vehicles.all) { if (v === g.player.vehicle || Math.abs(v.pos.x - eye.x) > 260 || Math.abs(v.pos.z - eye.z) > 260) continue; this.vehicle(v); }
    for (const c of g.characters.all) { if (c === g.player.char || c.vehicle || c.down || /** in disguise */ !c.object.visible || Math.abs(c.pos.x - eye.x) > 120 || Math.abs(c.pos.z - eye.z) > 120) continue; this.person(c); }
    const sun = g.env.sunDir, calm = g.env.weather === 'clear' || g.env.weather === 'cloudy'; if (!g.interiors.current) { if (sun.y > -.02 && sun.y < .24 && calm) { const eve = g.env.tod > 12; this.put(eve ? 'sky:sunset' : 'sky:sunrise', 'sky', eve ? 'Sunset' : 'Sunrise', sun.x, sun.y, sun.z, .05, .05, .55, null, true); } if (g.env.night > .8 && g.env.weather === 'clear') this.put('sky:stars', 'sky', 'A sky full of stars', NaN, 0, 0, .3, .3, .5, null, true); }
    for (const s of this.extra) { const q = s.at(p); if (q && !isQuiet(q.x, q.z)) this.put(s.id, s.kind, s.name, q.x, q.y, q.z, s.h, s.w, s.rare ?? .3, s); }
  }
  seen(i: number) { return this.pool[i]; }
  private vehicle(v: Vehicle) { const [L, H] = v.spec.size, up = !v.grounded && Math.abs(v.speed) > 4 && v.pos.y - this.g.map.height(v.pos.x, v.pos.z) > 1; if (up) this.put('vehicle:air', 'vehicle', `${v.spec.name} in mid-air`, v.pos.x, v.pos.y + H / 2, v.pos.z, H / 2, L / 2, .95, v); else this.put('vehicle:' + v.spec.id, 'vehicle', v.spec.name, v.pos.x, v.pos.y + H / 2, v.pos.z, H / 2, L / 2, ODD[v.spec.id] ?? .04, v); }
  private person(c: Character) {
    if (c.kind === 'remote') { const up = !c.grounded && !c.swimming && c.pos.y - this.g.map.height(c.pos.x, c.pos.z) > .7; this.put(up ? 'friend:air' : 'friend', 'friend', up ? `${c.name || 'A friend'} in mid-air` : c.name || 'A friend', c.pos.x, c.pos.y + .95, c.pos.z, .95, .4, up ? .9 : .45, c); return; }
    const d = c.action && DOING[c.action]; if (d) this.put('person:' + d[0], 'person', d[1], c.pos.x, c.pos.y + .95, c.pos.z, .95, .45, d[2], c);
  }
}
