/** Picking things up, carrying them, throwing them, tidying them away, and a game of catch with whoever feels like it. */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { G, groups } from '../core/physics';
import { isQuiet } from '../core/quiet';
import type { Character, Game } from '../core/types';
import type { Offer } from '../player/gestures';
import { CARRY } from './defs';
import { type Item, type Loose } from './loose';
import type { React } from './react';
import { Shots } from './shots';

/** Props with loose bodies that a person can lift. The props system owns them; `release` gives them a body. */
const LIFT: Record<string, string> = { cone: 'traffic cone', cafe_chair: 'chair', sandwich_board: 'sign', sign_work: 'road sign', feather_flag: 'flag' }, BIN = /bin|dumpster/;
interface Prop { body: RAPIER.RigidBody | null; dead?: boolean; gone?: boolean; k: { id: string; mass: number } }
declare module '../core/types' { interface PropsApi { /** Rigid bodies of props, as the props system exposes them today. */ phys?: { release(p: any, vel: THREE.Vector3, spin: THREE.Vector3, by?: unknown): void } } }
interface Load { name: string; id: string; big: boolean; mass: number; body: RAPIER.RigidBody; item: Item | null; prop: Prop | null }
interface Flying { l: Load; t: number; from: THREE.Vector3; by: Character; told: Set<Character> }
const NOROT = { x: 0, y: 0, z: 0, w: 1 }, ZERO = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), q = new THREE.Vector3(), d = new THREE.Vector3(), Q = new THREE.Quaternion(), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Carry {
  load: Load | null = null; /** seconds in hand: the press that picked it up must not throw it */ t = 0; private air: Flying[] = []; private ball: RAPIER.Ball | null = null; private rel = new THREE.Vector3(); private mate: { c: Character; it: Item; t: number } | null = null; /** throws in a row without a drop */ rally = 0; private praised = 0;
  constructor(private g: Game, private loose: Loose, private react: React) {}
  get info() { return this.load ? { name: this.load.name, big: this.load.big } : null; }
  private around(at: THREE.Vector3Like, r: number, f: (name: string, ref: any, at: THREE.Vector3Like, c: RAPIER.Collider) => void) { const P = this.g.physics; P.world.intersectionsWithShape(at, NOROT, (this.ball ??= new P.R.Ball(CARRY.reach)).radius === r ? this.ball : new P.R.Ball(r), c => { const t = P.tagOf(c); if (t && (t.kind === 'prop' || t.kind === 'static') && t.ref && t.name) f(t.name, t.ref, c.translation(), c); return true; }, P.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, G.PROP)); }
  /** What to offer the player: tidy up, or pick up. */
  within(c: Character, yaw: number): Offer | null {
    const l = this.load; p.set(c.pos.x + Math.cos(yaw) * .55, c.pos.y + .45, c.pos.z + Math.sin(yaw) * .55); if (l) { if (!l.item?.k.litter) return null; let bin: THREE.Vector3 | null = null; this.around(p, CARRY.bin, (n, _r, at) => { if (BIN.test(n) && !bin) bin = new THREE.Vector3(at.x, at.y, at.z); }); const b = bin as THREE.Vector3 | null; return b ? { label: 'Put it in the bin', pos: b, use: () => this.tidy(l, b, c, 0) } : null; }
    let best: { name: string; ref: any; at: THREE.Vector3 } | null = null, s = 1e9; this.around(p, CARRY.reach, (n, r, at) => { const mine = this.loose.items.has(r); if (!mine && !(LIFT[n] && this.g.props.phys && !r.gone && !r.dead)) return; const dx = at.x - c.pos.x, dz = at.z - c.pos.z, k = Math.hypot(dx, dz) + Math.abs(wrap(Math.atan2(dz, dx) - yaw)) * .5; if (k < s) { s = k; best = { name: mine ? r.k.name : LIFT[n], ref: r, at: new THREE.Vector3(at.x, at.y + .3, at.z) }; } });
    const b = best as { name: string; ref: any; at: THREE.Vector3 } | null; return b ? { label: `Pick up the ${b.name}`, pos: b.at, use: () => this.take(c, b.ref) } : null;
  }
  take(c: Character, ref: any): boolean {
    if (this.load) return false; const g = this.g; let l: Load; if (this.loose.items.has(ref)) { const it = ref as Item; l = { name: it.k.name, id: it.id, big: it.id === 'pizza' || it.id === 'beachball', mass: it.k.mass, body: it.body, item: it, prop: null }; it.held = true; } else { const o = ref as Prop; if (!o.body) g.props.phys?.release(o, ZERO, ZERO); if (!o.body || o.k.mass > CARRY.heavy) return false; l = { name: LIFT[o.k.id] ?? 'thing', id: o.k.id, big: true, mass: o.k.mass, body: o.body, item: null, prop: o }; }
    this.air = this.air.filter(f => f.l.body !== l.body); this.load = l; this.t = 0; l.body.setBodyType(g.physics.R.RigidBodyType.KinematicPositionBased, true); for (let i = 0; i < l.body.numColliders(); i++) l.body.collider(i).setEnabled(false); c.play('pickup', { speed: 1.5 }); g.audio.play('pickup', { pos: c.object, volume: .35 }); this.place(c); return true;
  }
  private get lost() { const l = this.load!; return l.item ? !this.loose.items.has(l.item) : l.prop!.body !== l.body; }
  /** Big things sit in front of the chest, small ones in the right hand. */
  private place(c: Character) {
    const l = this.load!, h = c.heading, fx = Math.cos(h), fz = Math.sin(h); if (l.big) { const tall = l.prop ? .72 : 1.02; p.set(c.pos.x + fx * .5, c.pos.y + tall, c.pos.z + fz * .5); Q.setFromAxisAngle(UP, -h); } else { const b = c.bone('handR'); b.updateWorldMatrix(true, false); b.getWorldPosition(p); b.getWorldQuaternion(Q); p.add(d.set(.085, .01, -.02 - (typeof l.item!.k.shape === 'number' ? l.item!.k.shape : l.item!.k.shape[0])).applyQuaternion(Q)); this.rel.copy(p).sub(c.object.position); p.copy(c.pos).add(this.rel); } l.body.setNextKinematicTranslation(p); l.body.setNextKinematicRotation(Q);
  }
  private free(l: Load, at: THREE.Vector3, vel: THREE.Vector3) { const b = l.body, g = this.g; if (this.load === l) this.load = null; if (l.item) l.item.held = false; b.setBodyType(g.physics.R.RigidBodyType.Dynamic, true); for (let i = 0; i < b.numColliders(); i++) b.collider(i).setEnabled(true); b.setTranslation(at, true); b.setLinvel(vel, true); b.setAngvel({ x: vel.z * .6, y: (Math.random() - .5) * 2, z: -vel.x * .6 }, true); if (l.prop) { b.setLinearDamping(.12); b.setAngularDamping(1.2); } }
  /** A free point ahead of the chest, never beyond a wall. */
  private front(c: Character, dir: THREE.Vector3, r: number, y: number) { p.copy(c.pos).setY(c.pos.y + y); const l = Math.hypot(dir.x, dir.z) || 1; d.set(dir.x / l, 0, dir.z / l); const h = this.g.physics.raycast(p, d, r + .3, G.STATIC | G.VEHICLE | G.PROP), k = h ? Math.max(.05, h.dist - .3) : r; return p.addScaledVector(d, k); }
  down(c: Character) { const l = this.load; if (!l) return; if (this.lost) { this.load = null; return; } const at = this.front(c, d.set(Math.cos(c.heading), 0, Math.sin(c.heading)).clone(), .55, .35).clone(); this.free(l, at, q.set(0, -.4, 0)); c.play('pickup', { speed: 1.6 }); }
  /** `to`: what the player looks at, or null for an easy lob ahead. */
  toss(c: Character, look: THREE.Vector3, to: THREE.Vector3 | null) {
    const l = this.load; if (!l) return; if (this.lost) { this.load = null; return; } const sp = CARRY.speed * Math.min(1, Math.max(.45, CARRY.light + (1 - CARRY.light) * (1 - l.mass / CARRY.heavy))) * (l.id === 'beachball' ? .65 : l.id === 'pizza' ? .7 : 1), from = this.front(c, look, l.big ? .6 : .45, l.prop ? 1 : 1.55).clone(); if (to) Shots.arc(from, to, sp, 9.8, 0, q); else q.set(look.x, Math.max(look.y, -.1) + CARRY.lob, look.z).normalize(); this.free(l, from, q.multiplyScalar(sp).addScaledVector(c.vel, .4)); this.fly(l, from, c); this.g.audio.play('throw', { pos: c.object, volume: .5 });
  }
  private fly(l: Load, from: THREE.Vector3, by: Character) { if (this.air.length > 5) this.air.shift(); this.air.push({ l, t: 0, from: from.clone(), by, told: new Set() }); }
  private tidy(l: Load, at: THREE.Vector3, c: Character, far: number) {
    const g = this.g; if (l === this.load) { this.load = null; c.play('pickup', { speed: 1.5 }); } this.air = this.air.filter(f => f.l !== l); if (l.item) this.loose.remove(l.item, true); q.copy(at); q.y += .5; g.fx.burst('confetti', q, { count: far > 4 ? 26 : 8, scale: .5 }); g.audio.play('hit.plastic', { pos: q.clone(), volume: .5, rate: 1.2 }); const n = g.economy.stat('tidied', 1); g.economy.addGoodwill?.(far > 4 ? 2 : 1, 'Tidied up'); if (far > 4) g.ui.notify(`From ${Math.round(far)} metres. The bin is impressed`, { icon: 'check', ms: 2600 }); else if (n <= 2) g.ui.notify('Campus is a little cleaner', { icon: 'check', ms: 2200 });
  }
  /** After people moved, before physics. */
  fixed(c: Character, dt: number) {
    const g = this.g; this.t += dt; if (this.load) { if (this.lost) this.load = null; else if (c.vehicle || c.down || c.swimming || c.dead || g.player.climbing || isQuiet(c.pos.x, c.pos.z)) this.down(c); else this.place(c); }
    for (let i = this.air.length - 1; i >= 0; i--) {
      const f = this.air[i], l = f.l, b = l.body; f.t += dt; if (f.t > 4 || (l.item ? !this.loose.items.has(l.item) : l.prop!.body !== b)) { this.air.splice(i, 1); this.rally = 0; continue; } const t = b.translation(), v = b.linvel(), sp = Math.hypot(v.x, v.y, v.z);
      if (l.item?.k.litter && sp > .5) { let got: THREE.Vector3 | null = null; const h = g.physics.raycast(t, d.set(v.x / sp, v.y / sp, v.z / sp), sp * dt + .3, G.PROP | G.STATIC, b); if (h?.tag?.name && BIN.test(h.tag.name) && h.tag.ref) got = h.point; if (got) { this.tidy(l, got, f.by, Math.hypot(f.from.x - got.x, f.from.z - got.z)); continue; } }
      for (const o of g.characters.all) { if (f.told.has(o) || o.vehicle || o.down || o.dead || (o === f.by && f.t < .5)) continue; const dx = t.x - o.pos.x, dz = t.z - o.pos.z, dy = t.y - o.pos.y, r = Math.hypot(dx, dz); if (dy < 0 || dy > 2.3) continue; const playful = !!l.item && !l.item.k.litter && !o.remote;
        if (o === c) { if (playful && f.by !== c && !this.load && r < CARRY.catchR && g.gadgets.current === 'fists' && !isQuiet(c.pos.x, c.pos.z)) { this.air.splice(i, 1); this.take(c, l.item); this.rally++; if (this.rally >= this.praised + 3) { this.praised = this.rally; g.ui.notify(`Catch: ${this.rally} in a row`, { icon: 'hand', ms: 1800 }); if (this.rally === 3) g.economy.addGoodwill?.(1, 'A game of catch'); } break; } continue; }
        if (playful && r < 1.35 && f.by === c && !this.mate && this.game(o)) { this.air.splice(i, 1); const it = l.item!; it.held = true; b.setBodyType(g.physics.R.RigidBodyType.KinematicPositionBased, true); b.collider(0).setEnabled(false); this.mate = { c: o, it, t: 0 }; o.play('cheer', { hold: false }); break; }
        if (r < .5 && sp > 3) { f.told.add(o); this.react.bump(o, d.set(v.x, v.y, v.z), f.by); b.setLinvel({ x: v.x * .3, y: v.y * .5, z: v.z * .3 }, true); } }
    }
    const m = this.mate; if (m) { if (!this.loose.items.has(m.it)) { this.mate = null; return; } const gone = !g.characters.all.has(m.c) || m.c.down || !!m.c.vehicle; m.t += dt; const h = m.c.heading, at = p.set(m.c.pos.x + Math.cos(h) * .35, m.c.pos.y + 1.2, m.c.pos.z + Math.sin(h) * .35); m.it.body.setNextKinematicTranslation(at); if (!gone) { m.c.move(0, 0); m.c.face(Math.atan2(c.pos.z - m.c.pos.z, c.pos.x - m.c.pos.x)); }
      if (m.t > .75 && m.t - dt <= .75 && !gone) m.c.play('throw', { speed: 1.2 }); if (m.t > 1 || gone) { const it = m.it, o = m.c; this.mate = null; const l: Load = { name: it.k.name, id: it.id, big: false, mass: it.k.mass, body: it.body, item: it, prop: null }, from = at.clone().setY(at.y + .4); if (!gone) o.face(null); q.copy(c.pos).setY(c.pos.y + 1.3).addScaledVector(c.vel, .5); const far = q.distanceTo(from), s = Math.min(14, 6 + far * .55); Shots.arc(from, q.clone(), s, 9.8, 0, d); this.free(l, from, d.clone().multiplyScalar(gone ? 0 : s)); if (!gone) this.fly(l, from, o); } }
  }
  /** Is this person up for catch? */ private game(o: Character) { const x = Math.sin(o.id * 78.233) * 43758.5453; return (o.kind === 'ped' || o.kind === 'npc') && !/scared|yell|annoyed|phone/.test(o.action ?? '') && x - Math.floor(x) < .6; }
}
