/**
 * Players cannot harm each other (docs/PLAY.md): whatever another player does, our character keeps their health and
 * their feet, and our car keeps its paint. A person who is bumped takes a step aside; two cars that meet push each other
 * softly instead of crashing. Every client protects its own player, so a rude or modified peer cannot get around it.
 */
import * as THREE from 'three';
import { G } from '../core/physics';
import type { Character, Vehicle } from '../core/types';
import { GENTLE } from './config';
import type { Context } from './context';
import { asCharacter } from './entities';

const dir = new THREE.Vector3(), at = new THREE.Vector3();
const refOf = (x: unknown) => ((x as { ref?: unknown } | null | undefined)?.ref ?? x) as object | null | undefined;
type Method = 'hurt' | 'knock' | 'damage';

export class Gentle {
  private undo = new Map<object, () => void>(); private off: (() => void)[] = []; private ghosts = new Set<Vehicle>(); private touchedAt = -1e9; private bumpAt = -1e9; private slide = { x: 0, z: 0, left: 0 }; private guarded: Character | null = null; private stepped = -1e9;
  /** Our game made another player's character stumble (a balloon, an air horn): tell them. */ onBump: (c: Character, vel: THREE.Vector3) => void = () => {};
  constructor(private c: Context) {}

  start() {
    // A vehicle that touches a person announces it right before it knocks them over.
    this.off = [this.c.g.events.on('impact', e => { const a = refOf(e.a), b = refOf(e.b), me = this.c.me; if (me && ((b === me && this.isPlayer(a)) || (a === me && this.isPlayer(b)))) this.touchedAt = this.c.now(); })];
  }
  stop() { for (const f of this.off) f(); this.off = []; for (const v of [...this.ghosts]) this.solid(v); for (const f of this.undo.values()) f(); this.undo.clear(); this.guarded = null; this.slide.left = 0; }

  /** Another player, or something another player is driving. */
  isPlayer(x: unknown): boolean {
    if (!x || typeof x !== 'object') return false; const e = this.c.entities.of(x); if (!e || e.owner === this.c.selfId) return false;
    return e.kind === 'c' ? e.avatar : (x as Vehicle).occupants.some(o => !!o && !!this.c.entities.of(o)?.avatar);
  }

  // ───────────── wrapped methods ─────────────
  private wrap<T extends object>(o: T, name: Method, make: (original: (...a: any[]) => void) => (...a: any[]) => void) {
    const t = o as Record<string, any>, own = Object.hasOwn(o, name), was = t[name], next = make(was.bind(o)); t[name] = next; const before = this.undo.get(o);
    this.undo.set(o, () => { before?.(); if (t[name] !== next) return; if (own) t[name] = was; else delete t[name]; });
  }
  private release(o: object) { this.undo.get(o)?.(); this.undo.delete(o); }
  private guardSelf(me: Character) {
    this.wrap(me, 'hurt', original => (amount: number, by?: unknown, ...rest: unknown[]) => { if (this.isPlayer(by) || (!by && this.c.now() - this.bumpAt < 500)) return; original(amount, by, ...rest); });
    this.wrap(me, 'knock', original => (vel: THREE.Vector3, ...rest: unknown[]) => { if (this.c.now() - this.touchedAt < 60) this.nudge(vel); else original(vel, ...rest); });
  }
  private guardAvatar(c: Character) { this.wrap(c, 'hurt', () => () => {}); this.wrap(c, 'knock', () => (vel: THREE.Vector3) => this.onBump(c, vel)); }

  /** Step aside. Used for bumps by other players' cars and for whatever else they push us with. */
  nudge(vel: THREE.Vector3) {
    const me = this.c.me, now = this.c.now(); if (!me || me.vehicle || me.down || me.dead || now - this.stepped < 700) return; dir.copy(vel).setY(0); if (dir.lengthSq() < .01) return; this.stepped = now; dir.normalize();
    if (me.dodge?.(dir.clone(), 'step')) return; this.slide = { x: dir.x, z: dir.z, left: GENTLE.stepTime };
  }
  private step(dt: number) {
    const s = this.slide, me = this.c.me; if (s.left <= 0) return; s.left -= dt; if (!me || me.vehicle || me.down) { s.left = 0; return; }
    const d = (GENTLE.step / GENTLE.stepTime) * dt; dir.set(s.x, 0, s.z); at.copy(me.pos).setY(me.pos.y + .9); if (this.c.g.physics.spherecast(at, dir, .28, d + .1, G.STATIC | G.VEHICLE | G.PROP) !== null) { s.left = 0; return; }
    at.copy(me.pos).addScaledVector(dir, d); me.teleport(at, me.heading);
  }

  // ───────────── 60 Hz ─────────────
  fixed(dt: number) {
    const { me, entities, avatars } = this.c;
    if (me !== this.guarded) { if (this.guarded) this.release(this.guarded); this.guarded = me; if (me) this.guardSelf(me); }
    for (const e of avatars.values()) if (e.ref && !this.undo.has(e.ref)) this.guardAvatar(asCharacter(e));
    const mine = me?.vehicle && !me.vehicle.remote ? me.vehicle : null; if (mine && !this.undo.has(mine)) this.wrap(mine, 'damage', original => (amount: number, where?: unknown, by?: unknown) => { if (!this.isPlayer(by)) original(amount, where, by); });
    this.step(dt);
    for (const v of this.ghosts) if (!v.remote || !entities.of(v) || !this.isPlayer(v)) this.solid(v);
    for (const e of avatars.values()) {
      const v = e.ref ? asCharacter(e).vehicle : null; if (!v || !v.remote || v === mine || asCharacter(e).seat > 0 && v.occupants[0]) continue; // once per vehicle
      const reach = mine ? (Math.hypot(v.spec.size[0], v.spec.size[2]) + Math.hypot(mine.spec.size[0], mine.spec.size[2])) / 2 : 0, closing = mine ? Math.hypot(mine.vel.x - v.vel.x, mine.vel.z - v.vel.z) : 0;
      const unseen = this.c.unseen(e.owner), near = unseen || !!mine && Math.hypot(v.pos.x - mine.pos.x, v.pos.z - mine.pos.z) < reach + 1.5 + closing * .15;
      if (near !== this.ghosts.has(v)) { if (near) this.ghost(v, true); else this.solid(v); } if (near && mine && !unseen) this.push(mine, v, dt); // hidden players do not even bump into us
    }
  }
  /** Our car and theirs do not collide in the physics engine: theirs is moved by the network there, which makes it a wall. */
  private ghost(v: Vehicle, on: boolean) { if (on) this.ghosts.add(v); else this.ghosts.delete(v); if (v.removed || !this.c.g.vehicles.all.has(v)) return; for (let i = 0; i < v.body.numColliders(); i++) v.body.collider(i).setSensor(on); }
  private solid(v: Vehicle) { this.ghost(v, false); }
  /** Push our car out of theirs. Their game does the same with theirs, so both give way. */
  private push(a: Vehicle, b: Vehicle, dt: number) {
    if (Math.abs(a.pos.y - b.pos.y) > Math.max(a.spec.size[1], b.spec.size[1])) return; const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z; let depth = Infinity, nx = 0, nz = 0;
    for (const h of [a.heading, a.heading + Math.PI / 2, b.heading, b.heading + Math.PI / 2]) { // separating axes of two rectangles
      const x = Math.cos(h), z = Math.sin(h), d = dx * x + dz * z, o = extent(a, x, z) + extent(b, x, z) - Math.abs(d); if (o <= 0) return; if (o < depth) { depth = o; const s = d < 0 ? -1 : 1; nx = x * s; nz = z * s; }
    }
    const closing = -((a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz), share = b.spec.mass / (a.spec.mass + b.spec.mass), acc = Math.min(GENTLE.maxPush, depth * GENTLE.spring + Math.max(0, closing) * GENTLE.damping) * (.35 + .65 * share), now = this.c.now(), m = a.body.mass();
    a.body.applyImpulse({ x: nx * acc * dt * m, y: 0, z: nz * acc * dt * m }, true); if (closing > 2 && now - this.bumpAt > 800) this.c.g.audio.play('hit.soft', { pos: a.object, volume: Math.min(1, closing / 12) }); this.bumpAt = now;
  }
}
/** Half length of a vehicle's outline along a direction. */
const extent = (v: Vehicle, x: number, z: number) => { const c = Math.cos(v.heading), s = Math.sin(v.heading); return Math.abs(x * c + z * s) * v.spec.size[0] / 2 + Math.abs(-x * s + z * c) * v.spec.size[2] / 2; };
