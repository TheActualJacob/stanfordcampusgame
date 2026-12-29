/**
 * Animals: a few near the player at any time, chosen by the ground they like and the hour they keep. They mind their own business and move away from people.
 * Each one is a subject for the camera. Nothing collides with them and nothing can touch them.
 */
import * as THREE from 'three';
import { isQuiet } from '../core/quiet';
import { MASK } from '../core/mapdata';
import type { Game } from '../core/types';
import { dropThing, makeThing, type ThingKind } from './engine/things';
import { dist, headingTo, type Places, type XZ } from './places';

type Ways = 'hop' | 'graze' | 'stand' | 'circle' | 'glide' | 'hover';
export interface Species { id: string; name: string; kind: ThingKind; tint?: number; scale: number; ways: Ways; /** hours, may run over midnight */ from: number; to: number; /** ground it likes: area kinds */ on?: RegExp; /** or near one of these points, within r */ near?: { at: XZ[]; r: number }; /** height in the air */ up?: number; /** how close people may come */ shy: number; rare: number; group?: number; call?: string }
const GREEN = /grass|park|wood|meadow|scrub|golf/;
export function species(g: Game, P: Places): Species[] {
  const water = g.map.areas.filter(a => a.kind === 'fountain' || a.kind === 'water').map(a => ({ x: (a.bbox[0] + a.bbox[2]) / 2, z: (a.bbox[1] + a.bbox[3]) / 2 })), hills = { at: [P.raw('dish'), P.raw('hanna'), { x: 700, z: 1650 }, { x: 300, z: 1500 }], r: 620 }, palms = { at: [P.raw('oval'), { x: -10, z: -560 }, P.raw('quad')], r: 240 };
  return [
    { id: 'squirrel', name: 'A squirrel', kind: 'squirrel', scale: 1.15, ways: 'hop', from: 6, to: 20, on: GREEN, shy: 5, rare: 0.15, group: 2, call: 'squirrel' }, { id: 'ground-squirrel', name: 'A ground squirrel', kind: 'squirrel', tint: 0xa08d6a, scale: 1, ways: 'hop', from: 8, to: 19, on: /scrub|meadow|dirt|sand/, shy: 7, rare: 0.3, group: 3 },
    { id: 'rabbit', name: 'A rabbit', kind: 'rabbit', scale: 1, ways: 'hop', from: 17.5, to: 7.5, on: GREEN, shy: 9, rare: 0.4, group: 2 }, { id: 'lizard', name: 'A fence lizard', kind: 'lizard', scale: 1.2, ways: 'stand', from: 10, to: 16, on: /plaza|sand|dirt|scrub/, shy: 3, rare: 0.55 },
    { id: 'jay', name: 'A scrub jay', kind: 'bird', tint: 0x3f6fb5, scale: 0.9, ways: 'hop', from: 6, to: 19, on: GREEN, shy: 6, rare: 0.25, call: 'bird.jay' }, { id: 'crow', name: 'A crow', kind: 'bird', tint: 0x15161a, scale: 1.35, ways: 'hop', from: 6, to: 20, on: /grass|plaza|park|parking/, shy: 5, rare: 0.1, group: 3, call: 'bird.crow' },
    { id: 'woodpecker', name: 'An acorn woodpecker', kind: 'bird', tint: 0x1d1f26, scale: 0.8, ways: 'hop', from: 7, to: 19, on: /wood|park/, shy: 8, rare: 0.45, call: 'bird.woodpecker' }, { id: 'hummingbird', name: 'A hummingbird', kind: 'bird', tint: 0x2f9d6b, scale: 0.36, ways: 'hover', from: 8, to: 18.5, on: /flowerbed|park|grass/, up: 1.6, shy: 3, rare: 0.7 },
    { id: 'hawk', name: 'A red-tailed hawk', kind: 'bird', tint: 0x8a5a34, scale: 2.4, ways: 'circle', from: 9, to: 18, near: hills, up: 38, shy: 0, rare: 0.6, call: 'bird.hawk' }, { id: 'vulture', name: 'A turkey vulture', kind: 'bird', tint: 0x2a2420, scale: 3, ways: 'circle', from: 10, to: 17, near: hills, up: 55, shy: 0, rare: 0.45 },
    { id: 'duck', name: 'A duck', kind: 'bird', tint: 0x6f5a3e, scale: 1.4, ways: 'stand', from: 6, to: 19, near: { at: water, r: 14 }, shy: 3, rare: 0.35, group: 3, call: 'bird.mallard' }, { id: 'egret', name: 'An egret', kind: 'egret', scale: 1, ways: 'stand', from: 6, to: 11, near: { at: [P.raw('lagunita'), ...water.slice(0, 6)], r: 90 }, on: /grass|water|meadow|scrub|park|sand/, shy: 13, rare: 0.7, call: 'bird.heron' },
    { id: 'horned-owl', name: 'A great horned owl', kind: 'owl', scale: 1.25, ways: 'glide', from: 20, to: 5, near: palms, up: 8, shy: 0, rare: 0.8, call: 'bird.owl' }, { id: 'barn-owl', name: 'A barn owl', kind: 'owl', tint: 0xf3ead8, scale: 1.05, ways: 'glide', from: 20.5, to: 5, near: { at: [P.raw('redBarn'), P.raw('stockFarm')], r: 320 }, up: 6, shy: 0, rare: 0.9, call: 'owl.barn' },
    { id: 'deer', name: 'A deer', kind: 'deer', scale: 1, ways: 'graze', from: 17, to: 9, near: hills, on: /grass|meadow|scrub|wood|park/, shy: 16, rare: 0.65, group: 3, call: 'deer.snort' },
  ];
}
export const WILD = { /** animals at a time */ most: 7, near: 32, far: 78, gone: 120, /** seconds between looks for a new one */ every: 2.5 };
export const awake = (s: Species, h: number) => (s.from < s.to ? h >= s.from && h < s.to : h >= s.from || h < s.to);
interface Animal { s: Species; o: THREE.Group; home: XZ; goal: XZ; h: number; t: number; wait: number; run: boolean; off: () => void }

export class Wildlife {
  readonly species: Species[]; readonly all: Animal[] = []; private t = 0; private n = 0;
  constructor(private g: Game, private places: Places) { this.species = species(g, places); }
  /** Does this animal like it here? */
  likes(s: Species, p: XZ): boolean { const { map } = this.g; if (isQuiet(p.x, p.z, 20) || (s.near && !s.near.at.some(q => dist(q, p) < s.near!.r))) return false; if (s.on && !map.areasAt(p.x, p.z).some(a => s.on!.test(a.kind))) return false; return !!s.up || (this.places.open(p.x, p.z, 1) && !map.onEdge(p.x, p.z, MASK.drive, 1)); }
  private rnd() { this.n = (this.n * 1103515245 + 12345) & 0x7fffffff; return (this.n / 0x7fffffff + Math.random()) % 1; }
  spawn(s: Species, p: XZ): Animal {
    const o = makeThing(s.kind, { tint: s.tint }); o.scale.setScalar(s.scale); this.g.scene.add(o); const a: Animal = { s, o, home: { ...p }, goal: { ...p }, h: this.rnd() * 6.28, t: this.rnd() * 20, wait: 1, run: false, off: () => {} }, half = (s.kind === 'deer' ? 0.9 : s.kind === 'egret' ? 0.7 : 0.18) * s.scale; this.place(a, p.x, p.z); if (s.kind === 'bird' && !s.up) for (const w of o.children.slice(-2)) w.visible = false; // folded on the ground
    a.off = this.g.gadgets.photo?.add({ id: 'animal:' + s.id, kind: 'animal', name: s.name, h: half, w: half * 1.3, rare: s.rare, at: out => out.copy(o.position).setY(o.position.y + half) }) ?? a.off; this.all.push(a); return a;
  }
  private place(a: Animal, x: number, z: number, y = 0) { a.o.position.set(x, this.g.map.height(x, z) + y, z); a.o.rotation.y = -a.h; }
  private remove(a: Animal) { a.off(); dropThing(a.o); this.all.splice(this.all.indexOf(a), 1); }
  clear() { for (const a of [...this.all]) this.remove(a); }

  update(dt: number) {
    const { g } = this, me = g.player.pos; if (g.interiors.current) return this.clear(); if ((this.t += dt) > WILD.every) { this.t = 0; for (const a of [...this.all]) if (dist(a.o.position, me) > WILD.gone || !awake(a.s, g.env.tod)) this.remove(a); if (this.all.length < WILD.most) this.look(me); }
    for (const a of this.all) this.move(a, dt, me);
  }
  private look(me: XZ) {
    const list = this.species.filter(s => awake(s, this.g.env.tod) && this.all.filter(a => a.s === s).length < (s.group ?? 1)); for (let i = 0; i < 14 && list.length; i++) { const a = this.rnd() * 6.28, d = WILD.near + (WILD.far - WILD.near) * this.rnd(), p = { x: me.x + Math.cos(a) * d, z: me.z + Math.sin(a) * d }, s = list[Math.floor(this.rnd() * list.length)]; if (!this.likes(s, p)) continue; this.spawn(s, p); for (let k = 1; k < (s.group ?? 1) && this.all.length < WILD.most; k++) { const q = { x: p.x + this.rnd() * 6 - 3, z: p.z + this.rnd() * 6 - 3 }; if (this.likes(s, q)) this.spawn(s, q); } if (s.call) this.g.audio.play(s.call, { pos: this.all[this.all.length - 1].o }); return; }
  }
  private flap(a: Animal, v: number) { const c = a.o.children, n = c.length; c[n - 2].rotation.x = v; c[n - 1].rotation.x = -v; }
  private move(a: Animal, dt: number, me: XZ) {
    const { s, o } = a, up = s.up ?? 0; a.t += dt;
    if (s.ways === 'circle' || s.ways === 'glide') { const R = s.ways === 'circle' ? 24 + up * 0.3 : 26, w = (s.ways === 'circle' ? 8 : 6.5) / R, u = a.t * w; a.h = u + Math.PI / 2; this.place(a, a.home.x + Math.cos(u) * R, a.home.z + Math.sin(u) * R, up + Math.sin(a.t * 0.4) * 2); o.rotation.x = -0.25; this.flap(a, s.ways === 'circle' ? 0.12 : Math.sin(a.t * 5) * (Math.sin(a.t * 0.7) > 0.2 ? 0.5 : 0.1)); return; }
    if (s.ways === 'hover') { this.place(a, a.home.x + Math.sin(a.t * 0.9) * 0.8, a.home.z + Math.sin(a.t * 0.6) * 0.8, up + Math.sin(a.t * 2) * 0.12); this.flap(a, Math.sin(a.t * 60) * 0.7); return; }
    const d = dist(o.position, me); if (d < s.shy && !a.run) { a.run = true; const h = headingTo(me, o.position) + (this.rnd() - 0.5); a.goal = { x: o.position.x + Math.cos(h) * (10 + s.shy), z: o.position.z + Math.sin(h) * (10 + s.shy) }; a.wait = 0; }
    if ((a.wait -= dt) > 0) { if (s.ways === 'graze') o.rotation.z = -0.12 * Math.max(0, Math.sin(a.t * 0.5)); else if (s.kind === 'lizard') o.position.y = this.g.map.height(o.position.x, o.position.z) + Math.max(0, Math.sin(a.t * 4)) * 0.03; return; }
    const left = dist(o.position, a.goal); if (left < 0.3 || (s.ways === 'stand' && !a.run)) { a.run = false; a.wait = (s.ways === 'stand' ? 6 : 1.5) + this.rnd() * 5; const h = this.rnd() * 6.28, r = s.ways === 'graze' ? 5 : 3, q = { x: a.home.x + Math.cos(h) * r, z: a.home.z + Math.sin(h) * r }; a.goal = this.likes(s, q) ? q : { x: o.position.x, z: o.position.z }; return; }
    const sp = a.run ? (s.kind === 'deer' ? 9 : 5.5) : s.ways === 'graze' ? 0.7 : 1.4, step = Math.min(left, sp * dt); a.h = headingTo(o.position, a.goal); this.place(a, o.position.x + Math.cos(a.h) * step, o.position.z + Math.sin(a.h) * step, Math.abs(Math.sin(a.t * (a.run ? 13 : 9))) * (s.ways === 'graze' ? (a.run ? 0.5 : 0) : 0.09)); if (left - step < 0.3 && a.run) a.home = { ...a.goal };
  }
}
