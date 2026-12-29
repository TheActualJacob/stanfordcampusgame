/**
 * One-off things players do in each other's worlds: gadget shots, bumps, knocked-over passers-by, dents. Whoever owns the
 * target decides what happens to it; we only pass on what our own game saw. Players themselves lose nothing, see gentle.ts.
 */
import * as THREE from 'three';
import type { Events } from '../core/events';
import type { Character, Vehicle } from '../core/types';
import { NET_ID } from './codec';
import { LIMITS } from './config';
import type { Context } from './context';
import { asCharacter, asVehicle } from './entities';
import type { Gentle } from './gentle';
import { Bucket, Msg, num, obj, oneOf, readJson, str, vec } from './wire';

const SHOT = obj({ id: str(32, /^[\w-]+$/), p: vec(4000), d: vec(4) });
const HIT = obj({ n: str(40, NET_ID), k: oneOf('knock', 'hurt', 'dmg'), v: vec(60), a: num(0, 100) });
const round = (v: THREE.Vector3) => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];

export class Actions {
  private off: (() => void)[] = []; private budgets = new Map<string, { shots: Bucket; hurt: Bucket; hits: Bucket }>(); private knockedAt = new Map<Character, number>(); private crashedAt = new Map<Character, number>(); private sent = new Map<string, number>(); private from: string | null = null;
  constructor(private c: Context, private gentle: Gentle) { gentle.onBump = (c, vel) => this.tell(c, 'knock', vel, 0, 700); }

  start() {
    const ev = this.c.g.events;
    this.off = [ev.on('gadgetFired', e => this.fired(e)), ev.on('knocked', e => this.knocked(e)), ev.on('hurt', e => this.hurt(e)), ev.on('vehicleDamage', e => this.damaged(e))];
  }
  stop() { for (const f of this.off) f(); this.off = []; }
  private budget(id: string) { let b = this.budgets.get(id); if (!b) { const t = this.c.now(); this.budgets.set(id, (b = { shots: new Bucket(12, 20, t), hurt: new Bucket(LIMITS.hurtPerSecond, LIMITS.hurtPerSecond * 1.5, t), hits: new Bucket(12, 30, t) })); } return b; }

  // ───────────── what our game saw ─────────────
  private fired(e: Events['gadgetFired']) { if (e.by && e.by === this.c.me) this.c.json(Msg.Shot, { id: e.id, p: round(e.from), d: [+e.dir.x.toFixed(4), +e.dir.y.toFixed(4), +e.dir.z.toFixed(4)] }); }
  /** Pass an effect on a remote entity to its owner, unless it is just the echo of their own state arriving here. */
  private tell(ref: Character | Vehicle, k: 'knock' | 'hurt' | 'dmg', v: THREE.Vector3 | null, a: number, gap: number) {
    const e = this.c.entities.of(ref); if (!e || e.owner === this.c.selfId || this.c.entities.applying === e) return;
    const key = k + e.netId, now = this.c.now(); if (now - (this.sent.get(key) ?? -1e9) < gap) return; this.sent.set(key, now);
    this.c.json(Msg.Hit, { n: e.netId, k, v: v ? round(v.clone().clampLength(0, 40)) : [0, 0, 0], a }, e.owner);
  }
  private knocked(e: Events['knocked']) { if (e.char.remote) this.tell(e.char, 'knock', e.vel, 0, 1200); else this.knockedAt.set(e.char, this.c.now()); }
  private hurt(e: Events['hurt']) {
    if (e.char.remote) { if (this.ours(e.by)) this.tell(e.char, 'hurt', null, Math.min(100, e.amount), 60); }
    else if (e.by && 'spec' in e.by) this.crashedAt.set(e.char, this.c.now());
  }
  /** Only deliberate damage by our player: crashes are felt by the owner's own physics. */
  private damaged(e: Events['vehicleDamage']) { if (e.vehicle.remote && e.by === this.c.me && e.by) this.tell(e.vehicle, 'dmg', null, Math.min(1, e.amount) * 100, 60); }
  private ours(by: Character | Vehicle | null | undefined) { return !!by && !by.remote; }

  // ───────────── what others tell us ─────────────
  onShot(from: string, msg: Uint8Array) {
    const m = readJson(msg, SHOT, 512), by = this.c.avatars.get(from), g = this.c.g; if (!m) return this.c.mesh.punish(from, 3);
    if (!by?.ref || this.c.unseen(from) || !this.budget(from).shots.take(1, this.c.now()) || (g.gadgets.defs.length && !g.gadgets.defs.some(d => d.id === m.id))) return;
    const c = asCharacter(by), p = new THREE.Vector3().fromArray(m.p), d = new THREE.Vector3().fromArray(m.d); if (d.lengthSq() < 1e-6) return;
    const body = c.vehicle ? c.vehicle.pos : c.pos; if (p.distanceTo(body) > 12) p.copy(body).setY(body.y + 1.4); // shots start at the shooter, whatever they claim
    g.gadgets.fireRemote(m.id, p, d.normalize(), c);
  }
  onHit(from: string, msg: Uint8Array) {
    const m = readJson(msg, HIT, 512); if (!m) return this.c.mesh.punish(from, 3); const now = this.c.now(), b = this.budget(from); if (!b.hits.take(1, now)) return;
    const e = this.c.entities.all.get(m.n), by = this.c.avatars.get(from), attacker = by?.ref ? asCharacter(by) : null; if (!e?.ref || e.owner !== this.c.selfId || this.c.distance(from, e.ref.pos.x, e.ref.pos.z) > 160) return;
    // Cars that somebody uses keep their paint; only traffic and parked cars take dents from other players.
    if (e.kind === 'v') { const v = asVehicle(e); if (m.k === 'dmg' && !e.usedAt && !v.occupants.some(o => o && (o === this.c.me || this.c.entities.of(o)?.avatar))) v.damage(m.a / 100, undefined, attacker); return; }
    const c = asCharacter(e); if (c === this.c.me) { if (m.k === 'knock') this.gentle.nudge(new THREE.Vector3().fromArray(m.v)); return; }
    if (c.dead) return;
    if (m.k === 'knock') { if (c.down || c.vehicle || now - (this.knockedAt.get(c) ?? -1e9) < 1500) return; c.knock(new THREE.Vector3().fromArray(m.v).clampLength(0, 25)); }
    // Being run over is noticed on both sides; count it once.
    else if (m.k === 'hurt' && now - (this.crashedAt.get(c) ?? -1e9) > 1200 && b.hurt.take(m.a, now)) c.hurt(m.a, attacker);
  }
  slow() { const now = this.c.now(); for (const m of [this.knockedAt, this.crashedAt]) for (const [k, t] of m) if (now - t > 5000) m.delete(k); for (const [k, t] of this.sent) if (now - t > 5000) this.sent.delete(k); }
  removePeer(id: string) { this.budgets.delete(id); }
}
