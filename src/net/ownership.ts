/**
 * Who simulates what, and how that changes: claims when a player gets in or crashes into something, grants by the current
 * owner, takeover when an owner vanishes. The register itself (epoch, owner) lives in entities.ts.
 *
 * Normal path: Claim → owner answers Own (granted, broadcast to all) or Deny. If the owner does not answer, the claimant
 * writes Own itself. Concurrent writes resolve identically everywhere because Own is last-writer-wins.
 */
import * as THREE from 'three';
import type { Vehicle } from '../core/types';
import { NET_ID } from './codec';
import { OWNERSHIP } from './config';
import type { Context } from './context';
import { asCharacter, asVehicle, wins, type Entity } from './entities';
import { Bucket, Msg, bool, int, list, obj, oneOf, readJson, str } from './wire';
import { PLAYER_ID } from './code';

const OWN = list(obj({ n: str(40, NET_ID), e: int(0, 2e9), o: str(8, PLAYER_ID) }), 200);
const CLAIM = obj({ n: str(40, NET_ID), why: oneOf('drive', 'hit', 'near', 'lost') });
const DENY = obj({ n: str(40, NET_ID), /** the owner does not know the entity at all */ gone: bool });
type Why = 'drive' | 'hit' | 'near' | 'lost';
interface Pending { why: Why; at: number; push: THREE.Vector3 | null }
/** A single message may not raise an epoch by more than this, so nobody can jump to the end of the range. */
const MAX_JUMP = 1000;

/** The `impact` event names things by their physics tags. */
const refOf = (x: unknown) => ((x as { ref?: unknown } | null | undefined)?.ref ?? x) as unknown;

export class Ownership {
  private pending = new Map<string, Pending>(); private denied = new Map<string, number>(); private reasserted = new Map<string, number>(); private budgets = new Map<string, Bucket>(); private enteredAt = 0; private velocity = new THREE.Vector3(); private discards = new Set<Entity>();
  /** Send the full description of one of ours to a peer again. */ again: (id: string, e: Entity) => void = () => {};
  /** Describe one of ours to everybody again: they refused our last announcement as outdated. */ announce: (e: Entity) => void = () => {};
  /** Does this peer currently have a copy of our entity? */ knows: (id: string, e: Entity) => boolean = () => false;
  /** An entity became ours without a player driving it. */ onAdopted: (e: Entity) => void = () => {};
  constructor(private c: Context) {}

  private off: (() => void)[] = [];
  /** Follow what our player does. */
  start() { const ev = this.c.g.events; this.off = [ev.on('vehicleEnter', e => this.onEnter(e.vehicle, e.char, e.seat)), ev.on('impact', e => this.onImpact(refOf(e.a), refOf(e.b), e.strength))]; }
  stop() { for (const f of this.off) f(); this.off = []; }

  private publish(items: Entity[], to?: string) { if (items.length) this.c.json(Msg.Own, items.map(e => ({ n: e.netId, e: e.epoch, o: e.owner })), to); }

  // ───────────── gaining ─────────────
  claim(e: Entity, why: Why, push: THREE.Vector3 | null = null) {
    const now = this.c.now(), p = this.pending.get(e.netId); if (e.owner === this.c.selfId || e.avatar) return;
    if (p && (p.why === 'drive' || why !== 'drive')) return; if (why !== 'drive' && now - (this.denied.get(e.netId) ?? -1e9) < 3000) return;
    this.pending.set(e.netId, { why, at: now, push });
    if (this.c.session.isReady(e.owner)) this.c.json(Msg.Claim, { n: e.netId, why }, e.owner); else this.take(e);
  }
  /** Write ourselves in as the owner without asking. */
  take(e: Entity) { const p = this.pending.get(e.netId); this.pending.delete(e.netId); this.become(e, e.epoch + 1, p ?? null); this.publish([e]); }
  private become(e: Entity, epoch: number, p: Pending | null) {
    this.c.entities.setOwner(e, this.c.selfId, epoch); if (!e.ref || e.owner !== this.c.selfId) return;
    if (e.kind === 'v') {
      const v = asVehicle(e); if (v.driver && v.driver === this.c.me) { v.role = 'player'; e.usedAt = this.c.now(); e.adoptedAt = 0; }
      if (p?.push) { const l = v.body.linvel(); v.body.setLinvel({ x: l.x + p.push.x, y: l.y + p.push.y, z: l.z + p.push.z }, true); }
    }
    if (e.adoptedAt) this.onAdopted(e);
  }

  /** Is (epoch, owner) from `from` newer than what we have? Applies nothing except our own objections. */
  accept(from: string, e: Entity, epoch: number, owner: string): boolean {
    if (epoch > e.epoch + MAX_JUMP) { this.c.mesh.punish(from, 3); return false; }
    if (!wins(epoch, owner, e.epoch, e.owner)) { if (e.owner === this.c.selfId && owner !== e.owner) this.publish([e], from); return false; }
    if (e.owner === this.c.selfId && owner !== this.c.selfId && epoch > e.epoch && this.inUse(e)) {
      // They took over while we were cut off (or without asking), but our player is in the driver's seat. Insist, once.
      const now = this.c.now(); if (now - (this.reasserted.get(e.netId) ?? -1e9) > 10_000) { this.reasserted.set(e.netId, now); e.epoch = epoch + 1; this.publish([e]); this.announce(e); return false; }
    }
    this.c.entities.setOwner(e, owner, epoch); return true;
  }
  private inUse(e: Entity) { return e.kind === 'v' && !!e.ref && !!this.c.me && asVehicle(e).occupants[0] === this.c.me; }

  onOwn(from: string, msg: Uint8Array) {
    const items = readJson(msg, OWN, 32_000); if (!items) return this.c.mesh.punish(from, 3);
    for (const { n, e: epoch, o } of items) {
      const e = this.c.entities.all.get(n); if (!e) continue;
      if (e.avatar || (o !== this.c.selfId && !this.c.session.members.has(o))) { if (o !== e.owner) this.c.mesh.punish(from, 1); continue; }
      if (o === this.c.selfId) {
        if (!wins(epoch, o, e.epoch, e.owner) || epoch > e.epoch + MAX_JUMP) continue;
        const p = this.pending.get(n) ?? null; this.pending.delete(n); this.become(e, epoch, p);
      } else if (e.owner === o && e.epoch >= epoch) continue;
      else if (this.accept(from, e, epoch, o)) this.redirect(e);
    }
  }

  /** It went to a third player while we were asking for it: ask them instead, they will say no if they are driving. */
  private redirect(e: Entity) { const p = this.pending.get(e.netId); if (!p) return; this.pending.delete(e.netId); if (p.why === 'drive' && this.inUse(e)) this.claim(e, 'drive'); }

  // ───────────── giving ─────────────
  onClaim(from: string, msg: Uint8Array) {
    const q = readJson(msg, CLAIM); if (!q) return this.c.mesh.punish(from, 3);
    let b = this.budgets.get(from); if (!b) this.budgets.set(from, (b = new Bucket(4, 12, this.c.now()))); if (!b.take(1, this.c.now())) return this.c.mesh.punish(from, .5);
    const e = this.c.entities.all.get(q.n), deny = (gone = false) => this.c.json(Msg.Deny, { n: q.n, gone }, from);
    if (!e) return deny(true);
    if (e.owner !== this.c.selfId) return this.publish([e], from); // it moved on; they will ask the right player
    if (q.why === 'lost') return this.again(from, e);
    if (e.kind !== 'v' || !e.ref || e.avatar) return deny();
    const v = asVehicle(e), me = this.c.me, driver = v.driver, now = this.c.now(), reach = OWNERSHIP.reach + Math.abs(v.speed) * .5;
    if (v.role === 'mission' || v.data.netLock || this.c.distance(from, v.pos.x, v.pos.z) > reach + (q.why === 'drive' ? 0 : 25)) return deny();
    if (driver && driver === me && (q.why !== 'drive' || Math.abs(v.speed) > OWNERSHIP.jackSpeed || now - this.enteredAt < OWNERSHIP.enterGrace)) return deny();
    if (q.why !== 'drive' && me && v.occupants.includes(me)) return deny();
    this.give(e, from, q.why === 'drive');
  }
  /** Tell one player that something of ours no longer exists. */
  deleted(e: Entity, to: string) { this.c.json(Msg.Deny, { n: e.netId, gone: true }, to); }
  /** Hand one of ours to another player. The people inside go along, except that a new driver throws the old one out. */
  give(e: Entity, to: string, evict = false) {
    const items = [e];
    if (e.kind === 'v' && e.ref) {
      const v = asVehicle(e), driver = v.driver;
      if (evict && driver && !driver.remote) { void this.c.g.characters.alight(driver, { instant: true, bail: Math.abs(v.speed) > 6 }); if (driver === this.c.me) this.c.g.ui.notify('Somebody took your ride.'); }
      for (const o of v.occupants) { const p = this.c.entities.of(o); if (p && p.owner === this.c.selfId && !p.avatar && o !== this.c.me) items.push(p); }
    }
    for (const x of items) this.c.entities.setOwner(x, to, x.epoch + 1);
    this.publish(items);
  }
  onDeny(from: string, msg: Uint8Array) {
    const q = readJson(msg, DENY); if (!q) return this.c.mesh.punish(from, 2); const e = this.c.entities.all.get(q.n), p = this.pending.get(q.n); if (!e || e.owner !== from) return;
    this.pending.delete(q.n); this.denied.set(q.n, this.c.now());
    if (q.gone) { if (p?.why === 'drive' || this.inUse(e)) this.take(e); else if (e.asked) this.orphan(e); else this.c.entities.drop(e); } // unasked: they deleted it
    else if (p?.why === 'drive') this.leaveSeat(e);
  }
  private leaveSeat(e: Entity) { if (!this.inUse(e)) return; void this.c.g.characters.alight(this.c.me!, { instant: true }); this.c.g.ui.notify('That one is taken.'); }

  // ───────────── what the player does ─────────────
  private onEnter(v: Vehicle, char: unknown, seat: number) {
    if (seat !== 0 || (char as { remote?: boolean }).remote) return; const e = this.c.entities.of(v); if (!e) return;
    if (char === this.c.me) { this.enteredAt = this.c.now(); if (e.owner === this.c.selfId) { e.usedAt = this.enteredAt; e.adoptedAt = 0; } }
    if (e.owner !== this.c.selfId) this.claim(e, 'drive');
  }
  /** Our car hit something remote hard: take it over, so that it reacts to the blow here and now. */
  private onImpact(a: unknown, b: unknown, strength: number) {
    const mine = this.c.me?.vehicle; if (!mine || strength < OWNERSHIP.hitStrength) return;
    const other = a === mine ? b : b === mine ? a : null, e = this.c.entities.of(other as object); if (!e || e.kind !== 'v' || !e.ref || e.owner === this.c.selfId || this.playerInside(asVehicle(e))) return;
    const v = asVehicle(e), dir = new THREE.Vector3().subVectors(v.pos, mine.pos).setY(0).normalize(), closing = Math.max(0, this.velocity.dot(dir) - v.vel.dot(dir));
    this.claim(e, 'hit', dir.multiplyScalar(Math.min(25, closing * (mine.spec.mass / (mine.spec.mass + v.spec.mass)) * 1.2)));
  }
  private playerInside(v: Vehicle) { return v.occupants.some(o => o && (o === this.c.me || this.c.entities.of(o)?.avatar)); }
  /** Empty vehicles straight ahead become ours just before the crash, so they are no immovable object when we get there. */
  private anticipate() {
    const mine = this.c.me?.vehicle; if (!mine || mine.remote || mine.driver !== this.c.me) { this.velocity.set(0, 0, 0); return; }
    this.velocity.copy(mine.vel); if (this.velocity.lengthSq() < 9) return;
    for (const e of this.c.entities.theirs) {
      if (e.kind !== 'v' || !e.ref || this.pending.has(e.netId)) continue; const v = asVehicle(e); if (v.occupants.some(Boolean) || v.role === 'mission') continue;
      const dx = v.pos.x - mine.pos.x, dz = v.pos.z - mine.pos.z, d = Math.hypot(dx, dz); if (d > 60 || Math.abs(v.pos.y - mine.pos.y) > 4) continue;
      const closing = ((mine.vel.x - v.vel.x) * dx + (mine.vel.z - v.vel.z) * dz) / (d || 1), gap = d - (mine.spec.size[0] + v.spec.size[0]) / 2; if (closing < 2) continue;
      const side = Math.abs(dx * mine.vel.z - dz * mine.vel.x) / this.velocity.length(); if (gap / closing < OWNERSHIP.anticipate && side < (mine.spec.size[2] + v.spec.size[0]) / 2 + .5) this.claim(e, 'near');
    }
  }

  // ───────────── losing an owner ─────────────
  /** A player is gone: the nearest of us keeps what is worth keeping. */
  ownerGone(id: string) { const now = this.c.now(); for (const e of [...this.c.entities.theirs]) if (e.owner === id) { if (e.avatar) { this.c.avatars.delete(id); this.c.entities.drop(e); } else { this.orphan(e, now); } } }
  private orphan(e: Entity, now = this.c.now()) { if (e.orphanAt) return; e.orphanAt = now; const at = this.where(e); if (at && this.c.nearest(at.x, at.z, e.owner).id === this.c.selfId) this.adopt(e, at); }
  private where(e: Entity) { const p = e.ref ? e.ref.pos : null; if (p) return { x: p.x, z: p.z }; const s = e.playback?.newest; return s ? { x: s.p[0], z: s.p[2] } : null; }
  private adopt(e: Entity, at: { x: number; z: number }) {
    const { id, d } = this.c.nearest(at.x, at.z, e.owner), near = d < OWNERSHIP.adoptRadius * (e.kind === 'c' ? .5 : 1);
    if (this.inUse(e) || (near && id === this.c.selfId && this.adopted() < OWNERSHIP.maxAdopted)) this.take(e); else if (!near || id === this.c.selfId) this.c.entities.drop(e);
  }
  private adopted() { let n = 0; for (const e of this.c.entities.mine) if (e.adoptedAt) n++; return n; }
  /** Nothing heard about it for a long time from an owner who is there. */
  lost(e: Entity) { if (e.asked++ < 2) { e.heardAt = this.c.now() - OWNERSHIP.staleAfter + 3000; this.c.json(Msg.Claim, { n: e.netId, why: 'lost' }, e.owner); } else this.orphan(e); }

  /** The game deleted one of ours. If somebody else is looking at it, they can have it. */
  handOver(e: Entity, ref: Vehicle | null): boolean {
    if (!ref || e.kind !== 'v' || this.discards.has(e) || ref.wrecked || ref.role === 'mission' || ref.occupants.some(Boolean)) return false;
    const { id, d } = this.c.nearest(ref.pos.x, ref.pos.z, this.c.selfId); if (!id || d > 160 || !this.knows(id, e) || this.c.distance(this.c.selfId, ref.pos.x, ref.pos.z) < 120) return false;
    e.epoch++; this.c.json(Msg.Own, [{ n: e.netId, e: e.epoch, o: id }]); return true;
  }
  /** Delete one of ours for everybody, no hand-over. */
  discard(e: Entity) { this.discards.add(e); }

  /** We are about to stop simulating (tab hidden): everything somebody else can see goes to them. */
  handOffAll() {
    for (const e of [...this.c.entities.mine]) {
      if (!e.ref || e.avatar || (e.kind === 'c' && asCharacter(e).vehicle) || (e.kind === 'v' && this.c.me && asVehicle(e).occupants.includes(this.c.me)) || (e.kind === 'v' && asVehicle(e).role === 'mission')) continue;
      const { id, d } = this.c.nearest(e.ref.pos.x, e.ref.pos.z, this.c.selfId); if (id && d < 250 && this.knows(id, e)) this.give(e, id);
    }
  }
  /** Vehicles we left behind far away go to whoever is next to them. */
  private handOffDistant() {
    for (const e of [...this.c.entities.mine]) {
      if (e.kind !== 'v' || !e.ref || !(e.usedAt || e.adoptedAt)) continue; const v = asVehicle(e); if (v.occupants.some(Boolean) || v.role === 'mission') continue;
      if (this.c.distance(this.c.selfId, v.pos.x, v.pos.z) < 280) continue; const { id, d } = this.c.nearest(v.pos.x, v.pos.z, this.c.selfId); if (id && d < 140 && this.knows(id, e)) this.give(e, id);
    }
  }

  // ───────────── time ─────────────
  /** Every network tick. */
  tick() {
    const now = this.c.now(); for (const e of this.discards) this.c.entities.removeOwn(e); this.discards.clear(); this.anticipate();
    for (const [n, p] of this.pending) { const e = this.c.entities.all.get(n); if (!e || e.owner === this.c.selfId) { this.pending.delete(n); continue; } if (now - p.at > OWNERSHIP.claimTimeout) { if (p.why === 'drive' && this.inUse(e)) this.take(e); else this.pending.delete(n); } }
    // Our player sits at the wheel of something that is not ours, for whatever reason: sort it out.
    const v = this.c.me?.vehicle, e = v && this.c.entities.of(v); if (e && e.owner !== this.c.selfId && this.inUse(e) && !this.pending.has(e.netId)) { if (now - (this.denied.get(e.netId) ?? -1e9) < 2000) this.leaveSeat(e); else this.claim(e, 'drive'); }
    for (const o of [...this.c.entities.theirs]) if (o.orphanAt && now - o.orphanAt > OWNERSHIP.orphanGrace) { const at = this.where(o); if (at) this.settle(o, at); else this.c.entities.drop(o); }
  }
  /** Grace is over and nobody took it: whoever has it close by does, everybody else forgets it. */
  private settle(e: Entity, at: { x: number; z: number }) { if (this.c.distance(this.c.selfId, at.x, at.z) < 120 && this.adopted() < OWNERSHIP.maxAdopted) this.take(e); else this.c.entities.drop(e); }
  /** About once per second. */
  slow() { this.handOffDistant(); const now = this.c.now(); for (const m of [this.denied, this.reasserted]) for (const [k, t] of m) if (now - t > 30_000) m.delete(k); }
}
