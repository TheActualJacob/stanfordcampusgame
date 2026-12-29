/** The sound of the place: beds that follow weather, hour and trees, plus birds, trains, planes, thunder and the people nearby. */
import * as THREE from 'three';
import { clamp01, smoothstep } from '../dsp/core';
import { MASK } from '../../core/mapdata';
import type { Game } from '../../core/types';
import type { Stage } from '../engine/stage';
import type { Handle } from '../engine/voices';

export interface Surroundings { /** hour 0..24 */ tod: number; night: number; weather: string; /** m/s */ wind: number; /** trees within about 50 m */ trees: number; /** metres to the nearest busy road */ road: number; inside: boolean; roof: boolean; /** metres above ground */ height: number; /** listener speed, m/s */ speed: number; /** 0..1, see quiet.ts */ quiet: number; /** a lake, pond or creek nearby */ water: boolean }
export type Bed = 'amb.wind' | 'amb.leaves' | 'amb.city' | 'amb.crickets' | 'amb.rain' | 'amb.rain.roof' | 'amb.room';
const BEDS: readonly Bed[] = ['amb.wind', 'amb.leaves', 'amb.city', 'amb.crickets', 'amb.rain', 'amb.rain.roof', 'amb.room'];
const hill = (x: number, a: number, b: number, c: number, d: number) => smoothstep(a, b, x) * (1 - smoothstep(c, d, x));

/** How loud each bed should be, 0..1. Pure. */
export function bedLevels(s: Surroundings): Record<Bed, number> {
  const rain = s.weather === 'rain' ? 1 : 0, out = s.inside ? .12 : 1, gust = clamp01(s.wind / 9) + rain * .2 + clamp01(s.height / 40) * .5, leafy = clamp01(s.trees / 26);
  return { 'amb.wind': clamp01(.16 + gust * .7) * out, 'amb.leaves': clamp01(leafy * (.18 + gust)) * out * (1 - rain * .6), 'amb.city': (.32 + .4 * Math.exp(-s.road / 120)) * (1 - .45 * s.night) * (1 - .92 * s.quiet) * out, 'amb.crickets': clamp01(s.night * 1.2 - .15) * (.25 + .75 * leafy) * (1 - rain) * (s.speed > 9 ? .3 : 1) * (s.inside ? 0 : 1), 'amb.rain': rain * (s.inside ? .1 : s.roof ? .45 : 1), 'amb.rain.roof': rain * (s.inside ? .7 : s.roof ? .9 : 0), 'amb.room': s.inside ? 1 : 0 };
}
/** Expected bird calls per second: a chorus at dawn, steady by day, a second wind before dusk, owls at night. */
export function birdRate(tod: number, trees: number, weather: string): number { const day = hill(tod, 5, 6, 19, 20.2), dawn = hill(tod, 4.8, 5.8, 7.5, 9), dusk = hill(tod, 17.5, 18.3, 19.2, 20); return (day * .2 + dawn * .55 + dusk * .18 + (1 - day) * .018) * clamp01(.15 + trees / 18) * (weather === 'rain' ? .15 : 1); }
type Weights = [string, number][];
const DAY: Weights = [['bird.finch', 5], ['bird.chickadee', 4], ['bird.junco', 3], ['bird.dove', 2.5], ['bird.jay', 2], ['bird.crow', 1.6], ['bird.quail', .9], ['bird.woodpecker', .8], ['bird.hawk', .7], ['bird.hummingbird', .7]], WATER: Weights = [...DAY, ['bird.mallard', 7], ['bird.heron', 2]], NIGHT: Weights = [['bird.owl', 5], ['owl.screech', 3], ['owl.burrowing', 2], ['owl.barn', 1]];
/** Which bird calls, for a random number u in 0..1. */
export function pickBird(tod: number, u: number, water = false): string { const list = tod < 5 || tod > 20 ? NIGHT : water ? WATER : DAY; let x = u * list.reduce((a, b) => a + b[1], 0); for (const [id, w] of list) if ((x -= w) <= 0) return id; return list[0][0]; }

/** Points along polylines, at most `step` metres apart, as separate x and z lists. */
export function samples(lines: ArrayLike<number>[], step: number): [number[], number[]] { const xs: number[] = [], zs: number[] = []; for (const l of lines) for (let i = 0; i + 3 < l.length; i += 2) { const dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / step)); for (let k = 0; k < n; k++) { xs.push(l[i] + (dx * k) / n); zs.push(l[i + 1] + (dz * k) / n); } } return [xs, zs]; }
/** Fixed points (trees, stream banks) in 32 m cells, built once. */
class Trees {
  private cells = new Map<number, number[]>(); constructor(private x: ArrayLike<number>, private z: ArrayLike<number>) { for (let i = 0; i < x.length; i++) { const k = this.key(x[i] / 32, z[i] / 32), c = this.cells.get(k); if (c) c.push(i); else this.cells.set(k, [i]); } }
  private key(a: number, b: number) { return (Math.floor(a) + 4096) * 8192 + Math.floor(b) + 4096; }
  /** Fills `out` with trees in the 3×3 cells around a point. */
  near(x: number, z: number, out: number[]) { out.length = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const c = this.cells.get(this.key(x / 32 + i, z / 32 + j)); if (c) for (const t of c) out.push(t); } return out; }
  at(i: number, v: THREE.Vector3) { v.x = this.x[i]; v.z = this.z[i]; return v; }
}
const EVERY = { train: [420, 900], plane: [200, 480], dog: [70, 220], squirrel: [30, 100], thunder: [28, 95], blower: [260, 620] } as const; type Rare = keyof typeof EVERY;
const roll = (k: Rare) => EVERY[k][0] + Math.random() * (EVERY[k][1] - EVERY[k][0]);

export class Ambience {
  private beds = new Map<Bed, { h: Handle; v: number }>(); private trees: Trees; private banks: Trees; private ponds: [number, number, number, number][]; private stream: { h: Handle; pos: THREE.Vector3 } | null = null; private around: number[] = []; private spare: number[] = []; private p = new THREE.Vector3(); private tick = 0; private next: Record<Rare, number>; private rail: Float32Array[]; private crowd: { h: Handle; pos: THREE.Vector3; v: number } | null = null; private blower: { h: Handle; left: number } | null = null; private sprinkler: { h: Handle; pos: THREE.Vector3 } | null = null; private s: Surroundings = { tod: 12, night: 0, weather: 'clear', wind: 2, trees: 0, road: 200, inside: false, roof: false, height: 0, speed: 0, quiet: 0, water: false };
  constructor(private g: Game, private st: Stage) {
    const { map } = g, t = map.trees as unknown as { x: ArrayLike<number>; z: ArrayLike<number> } | undefined; this.trees = new Trees(t?.x ?? [], t?.z ?? []); this.rail = map.lines.filter(l => l.kind === 'rail').map(l => l.pts);
    this.next = { train: 60 + Math.random() * 400, plane: 40 + Math.random() * 200, dog: roll('dog'), squirrel: roll('squirrel'), thunder: 20, blower: 60 + Math.random() * 200 };
    for (const a of map.areas) if (a.kind === 'fountain') st.play('amb.fountain', { pos: this.ground((a.bbox[0] + a.bbox[2]) / 2, (a.bbox[1] + a.bbox[3]) / 2, .6), volume: Math.min(1, .55 + (a.bbox[2] - a.bbox[0]) / 30) });
    this.ponds = map.areas.filter(a => a.kind === 'water').map(a => a.bbox); this.banks = new Trees(...samples(map.lines.filter(l => l.kind === 'stream' && !l.tunnel).map(l => l.pts), 6));
  }
  private ground(x: number, z: number, up: number) { let y = 0; try { y = this.g.ground.height(x, z); } catch { /* not ready */ } return new THREE.Vector3(x, (Number.isFinite(y) ? y : 0) + up, z); }
  /** Looks at the world a few times a second and steers the beds. */
  update(dt: number) {
    const { g, st, s } = this, L = st.listener; if (g.state !== 'playing' && g.state !== 'menu') return; if (this.tick++ % 15 === 0) this.look(L.x, L.y, L.z);
    if (this.tick % 5 === 0) { const want = bedLevels(s); for (const b of BEDS) { const e = this.beds.get(b), v = want[b]; if (!e) { if (v > .02) this.beds.set(b, { h: st.play(b, { volume: 0 }), v: 0 }); continue; } const n = e.v + (v - e.v) * Math.min(1, dt * 5 * 1.4); if (Math.abs(n - e.v) > .002) e.h.set({ volume: (e.v = n) }); if (v < .01 && e.v < .02) { e.h.stop(.6); this.beds.delete(b); } } }
    if (s.inside) return; if (Math.random() < birdRate(s.tod, s.trees, s.weather) * dt) this.bird(L.x, L.z);
    if (s.quiet < .4) for (const k of Object.keys(this.next) as Rare[]) { if ((this.next[k] -= dt) > 0) continue; this.next[k] = roll(k); this.rare(k, L.x, L.z); }
    if (this.blower && ((this.blower.left -= dt) <= 0 || s.quiet > .4)) { this.blower.h.stop(1.5); this.blower = null; }
    if (this.crowd) { const w = this.gather(L.x, L.z); this.crowd.v += (w - this.crowd.v) * Math.min(1, dt); this.crowd.h.set({ volume: this.crowd.v }); if (this.crowd.v < .02 && w === 0) { this.crowd.h.stop(.5); this.crowd = null; } } else if (this.tick % 30 === 0 && this.gather(L.x, L.z) > .05) { const pos = new THREE.Vector3().copy(this.p); this.crowd = { h: st.play('crowd.murmur', { pos, volume: 0 }), pos, v: 0 }; }
  }
  private look(x: number, y: number, z: number) {
    const { g, s } = this, w = g.env.uniforms.uWind.value, v = g.player.vehicle; s.tod = g.env.tod; s.night = g.env.night; s.weather = g.env.weather; s.wind = Number.isFinite(w?.x) ? Math.hypot(w.x, w.z) : 2; s.inside = !!g.interiors.current; s.roof = this.st.probe.kind === 'tunnel' || this.st.probe.kind === 'room'; s.trees = this.trees.near(x, z, this.around).length; s.speed = v ? Math.abs(v.speed) : 0; s.quiet = this.st.quiet;
    let h = 0; try { h = y - g.ground.height(x, z); } catch { /* not ready */ } s.height = Number.isFinite(h) ? Math.max(0, h) : 0; const e = g.map.nearestEdge(x, z, MASK.drive, 150); s.road = e ? Math.hypot(e.x - x, e.z - z) : 200;
    // One stream loop that slides along to the nearest water.
    let bd = 1e9, bi = -1; for (const i of this.banks.near(x, z, this.spare)) { this.banks.at(i, this.p); const d = (this.p.x - x) ** 2 + (this.p.z - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    s.water = bi >= 0 || this.ponds.some(b => x > b[0] - 45 && x < b[2] + 45 && z > b[1] - 45 && z < b[3] + 45); if (bi >= 0 && !s.inside) { this.banks.at(bi, this.p); const q = this.ground(this.p.x, this.p.z, .3); if (this.stream) this.stream.pos.lerp(q, this.stream.pos.distanceToSquared(q) > 1600 ? 1 : .35); else this.stream = { h: this.st.play('amb.stream', { pos: q }), pos: q }; } else if (this.stream) { this.stream.h.stop(1); this.stream = null; }
    // Sprinklers on lawns before breakfast.
    const early = s.quiet < .4 && s.tod > 4.6 && s.tod < 6.6 && s.weather !== 'rain' && !s.inside; if (early && !this.sprinkler) { const a = Math.random() * 6.28, px = x + Math.cos(a) * 18, pz = z + Math.sin(a) * 18; let ok = false; try { ok = g.ground.surfaceAt(px, pz) === 'grass'; } catch { /* not ready */ } if (ok) { const pos = this.ground(px, pz, .2); this.sprinkler = { h: this.st.play('amb.sprinkler', { pos }), pos }; } } else if (this.sprinkler && (!early || Math.hypot(this.sprinkler.pos.x - x, this.sprinkler.pos.z - z) > 60)) { this.sprinkler.h.stop(1); this.sprinkler = null; }
  }
  /** Volume of talking from people nearby; leaves their middle in this.p. */
  private gather(x: number, z: number): number { const { s } = this; let n = 0, sx = 0, sz = 0, sy = 0; for (const c of this.g.characters.all) { if (c.kind !== 'ped' || c.down || c.vehicle) continue; const dx = c.pos.x - x, dz = c.pos.z - z; if (dx * dx + dz * dz > 900) continue; n++; sx += c.pos.x; sy += c.pos.y; sz += c.pos.z; } if (n < 4) return 0; this.p.set(sx / n, sy / n + 1.5, sz / n); if (this.crowd) this.crowd.pos.lerp(this.p, .05); return clamp01((n - 3) / 14) * (1 - s.quiet); }
  private bird(x: number, z: number) { const n = this.around.length; if (n) { this.trees.at(this.around[Math.floor(Math.random() * n)], this.p); const q = this.ground(this.p.x, this.p.z, 6 + Math.random() * 6); this.st.play(pickBird(this.s.tod, Math.random(), this.s.water), { pos: q, volume: .5 + Math.random() * .5 }); } else { const a = Math.random() * 6.28; this.st.play('bird.crow', { pos: this.ground(x + Math.cos(a) * 60, z + Math.sin(a) * 60, 25), volume: .6 }); } }
  private rare(k: Rare, x: number, z: number) {
    const { s, st } = this, a = Math.random() * 6.28, off = (r: number, up: number) => this.ground(x + Math.cos(a) * r, z + Math.sin(a) * r, up);
    if (k === 'thunder') { if (s.weather === 'rain') st.play('thunder', { volume: .3 + Math.random() * .5, rate: .8 + Math.random() * .35 }); } else if (k === 'plane') { if (s.weather !== 'rain') st.play('plane', { volume: .5 }); } else if (k === 'dog') st.play('dog.bark', { pos: off(70, 1), volume: .6 }); else if (k === 'squirrel') { if (s.trees > 6 && s.night < .4) st.play('squirrel', { pos: off(14, 4) }); }
    else if (k === 'blower') { if (s.tod > 8 && s.tod < 15.5 && !this.blower && s.weather !== 'rain') this.blower = { h: st.play('amb.leafblower', { pos: off(75, 1), volume: .7 }), left: 35 + Math.random() * 40 }; }
    else { let bd = 2200 ** 2, bx = 0, bz = 0; for (const r of this.rail) for (let i = 0; i < r.length; i += 2) { const d = (r[i] - x) ** 2 + (r[i + 1] - z) ** 2; if (d < bd) { bd = d; bx = r[i]; bz = r[i + 1]; } } if (bx || bz) { const pos = this.ground(bx, bz, 2); st.play('train.pass', { pos }); st.play('horn.train', { pos, volume: .8 }); } }
  }
  dispose() { for (const b of this.beds.values()) b.h.stop(.05); this.beds.clear(); }
}
