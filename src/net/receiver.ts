/** Incoming replication: entity operations, snapshots, playback into the game, and who sits in which vehicle. */
import * as THREE from 'three';
import { BitReader } from './bits';
import { readEntityOps, readSnapshotHeader, readState, type EntityOp } from './codec';
import { LIMITS, OWNERSHIP } from './config';
import type { Vehicle } from '../core/types';
import type { Context } from './context';
import { asCharacter, asVehicle, remoteRole, type Entity } from './entities';
import type { Ownership } from './ownership';
import type { CharacterPlayback, VehiclePlayback } from './playback';
import { cleanName } from './wire';

const tmp = new THREE.Vector3();

export class Receiver {
  private lastSeq = new Map<string, number>();
  constructor(private c: Context, private ownership: Ownership) {}
  reset(id: string) { this.lastSeq.delete(id); this.c.entities.forgetHandles(id); }

  // ───────────── reliable operations ─────────────
  onEntities(from: string, msg: Uint8Array) {
    const ops = readEntityOps(msg); if (!ops) return this.c.mesh.punish(from, 3);
    for (const op of ops) {
      if (op.op === 'spawn') this.onSpawn(from, op);
      else { const e = this.c.entities.byHandle(from, op.handle); if (!e || e.owner !== from) continue; if (op.op === 'meta') this.onMeta(from, e, op.meta); else this.onRemove(e); }
    }
  }
  private onSpawn(from: string, op: Extract<EntityOp, { op: 'spawn' }>) {
    const { entities, mesh, avatars } = this.c; let e = entities.all.get(op.netId); const now = this.c.now(), avatar = op.meta.kind === 'c' && op.meta.avatar;
    if (e && e.kind !== op.meta.kind) return mesh.punish(from, 2);
    if (e && e.owner !== from) {
      // Player characters belong to their player, always.
      if (e.avatar || avatar) return mesh.punish(from, 2);
      if (!this.ownership.accept(from, e, op.epoch, from)) return;
    } else if (e) e.epoch = Math.max(e.epoch, op.epoch);
    if (!e) {
      if (entities.countOf(from) >= LIMITS.entitiesPerPeer || op.epoch > 1e9 || entities.buried(op.netId, op.epoch, from)) return;
      if (avatar && avatars.get(from)) entities.drop(avatars.get(from)!); // the player got a new character
      e = entities.create(op.netId, from, op.epoch, op.meta) ?? undefined; if (!e) return;
    }
    if (!e.playback) return;
    entities.setHandle(e, op.handle); e.heardAt = now; e.orphanAt = 0; if (avatar) { e.avatar = true; avatars.set(from, e); }
    const s = op.state.s; (e.playback as { push(t: number, s: unknown): void }).push(now - 1, s);
    if (e.ref) this.onMeta(from, e, op.meta); else { e.meta = op.meta; this.place(e); }
  }
  private onMeta(from: string, e: Entity, m: Entity['meta']) {
    if (m.kind !== e.kind || (m.kind === 'c' && m.avatar !== e.avatar)) return this.c.mesh.punish(from, 2);
    const old = e.meta; e.meta = m; if (!e.ref) return;
    if (m.kind === 'v' && old.kind === 'v') {
      if (m.spec !== old.spec) return this.c.entities.dematerialise(e); // rebuilt as the new model by the next place()
      const v = asVehicle(e); if (v.color !== m.color) v.setColor(m.color); v.role = remoteRole(m.role); v.locked = m.locked; v.headlights = m.lights;
    } else if (m.kind === 'c') {
      const c = asCharacter(e); if (c.look !== m.look && this.c.g.characters.looks.some(l => l.id === m.look)) c.setLook(m.look); c.name = cleanName(m.name, e.avatar ? 'Player' : ''); this.seat(e);
    }
  }
  private onRemove(e: Entity) {
    // Never delete a vehicle from under one of our own characters: keep it as ours.
    if (e.kind === 'v' && e.ref && asVehicle(e).occupants.some(o => o && !o.remote)) return this.ownership.take(e);
    if (e.avatar) this.c.avatars.delete(e.owner); this.c.entities.drop(e);
  }

  // ───────────── snapshots ─────────────
  onSnapshot(from: string, msg: Uint8Array) {
    const r = new BitReader(msg, 1), h = readSnapshotHeader(r); if (!r.ok) return this.c.mesh.punish(from, 2);
    const now = this.c.now(), t = this.c.mesh.links.get(from)!.timeline.receive(h.time, now), last = this.lastSeq.get(from);
    if (last === undefined || ((h.seq - last) & 0xffff) < 0x8000) { this.lastSeq.set(from, h.seq); const f = this.c.focus.get(from); if (f) { f.x = h.x; f.z = h.z; f.at = now; } else this.c.focus.set(from, { x: h.x, z: h.z, at: now }); }
    while (r.more) {
      const handle = r.uint(16), st = readState(r); if (!r.ok) return this.c.mesh.punish(from, 2);
      const e = this.c.entities.byHandle(from, handle); if (!e || e.owner !== from || e.kind !== st.kind || !e.playback) continue; // not announced yet, or it changed hands
      e.heardAt = now; e.asked = 0; e.stepsAtRest = 0; (e.playback as { push(t: number, s: unknown): void }).push(t, st.s);
    }
  }

  // ───────────── into the world ─────────────
  /** Create the object unless something of ours is parked in the same spot. */
  private place(e: Entity) {
    const now = this.c.now(); if (e.ref || now < e.retryAt) return; const s = e.playback?.newest; if (!s) return;
    e.retryAt = now + 1000; let heading = 0;
    if (e.kind === 'v') { const q = (s as VehiclePlayback['out']).q; heading = Math.atan2(2 * (q[0] * q[2] - q[3] * q[1]), 1 - 2 * (q[1] * q[1] + q[2] * q[2])); if (this.overlaps(e, s.p)) return; } else heading = (s as CharacterPlayback['out']).h;
    if (this.c.entities.materialise(e, s.p, heading) && e.kind === 'c') this.seat(e);
  }
  /** Two worlds that merge both have cars in the same parking spaces. The player who joined earlier keeps theirs. */
  private overlaps(e: Entity, p: readonly number[]): boolean {
    if (e.meta.kind !== 'v' || (e.meta.role !== 'parked' && e.meta.role !== 'traffic')) return false;
    const { specs } = this.c.g.vehicles, size = Object.hasOwn(specs, e.meta.spec) ? specs[e.meta.spec].size[2] : 2; // the name comes from a peer
    for (const o of this.c.entities.mine) {
      if (o.kind !== 'v' || !o.ref || o.usedAt) continue; const v = asVehicle(o);
      if ((v.role !== 'parked' && v.role !== 'traffic') || Math.hypot(v.pos.x - p[0], v.pos.z - p[2]) > (size + v.spec.size[2]) * .55 || Math.abs(v.pos.y - p[1]) > 2 || v.occupants.some(q => q && (q === this.c.me || q.remote))) continue;
      if (this.c.session.order(this.c.selfId) < this.c.session.order(e.owner)) return true;
      this.ownership.discard(o); return false;
    }
    return false;
  }

  /** 60 Hz, before the physics step. */
  fixed(dt: number) {
    const now = this.c.now(), ent = this.c.entities;
    for (const e of ent.theirs) {
      if (!e.ref || !e.playback) continue; const jitter = this.c.mesh.links.get(e.owner)?.timeline.jitter ?? 20;
      // Something at rest needs no work beyond an occasional reminder.
      if (e.playback.settled) { if (e.stepsAtRest++ > 30 && e.stepsAtRest % 30) continue; } else e.stepsAtRest = 0;
      ent.applying = e;
      try {
        if (e.kind === 'v') { const p = e.playback as VehiclePlayback, s = p.sample(now, dt, jitter); asVehicle(e).applyNet(s, p.snap); p.snap = false; }
        else {
          const p = e.playback as CharacterPlayback, s = p.sample(now, dt, jitter), c = asCharacter(e), v = c.vehicle;
          if (v) { s.p[0] = v.pos.x; s.p[1] = v.pos.y; s.p[2] = v.pos.z; s.v[0] = v.vel.x; s.v[1] = v.vel.y; s.v[2] = v.vel.z; s.h = v.heading; } else if (s.seated) continue; // the vehicle is not here yet
          c.applyNet(s, p.snap && !v); p.snap = false;
        }
      } finally { ent.applying = null; }
    }
  }

  /** A few times per second: retry what could not be placed, put people into the right seats. */
  tidy() { for (const e of [...this.c.entities.theirs]) if (!e.ref) this.place(e); else if (e.kind === 'c') this.seat(e); }
  /** Vehicles in which somebody is changing seats right now (until time). Getting in and out is asynchronous, and two at once could end in the same seat. */
  private moving = new Map<Vehicle, number>();
  private change(e: Entity, v: Vehicle, act: () => Promise<unknown>) {
    const now = this.c.now(); if ((this.moving.get(v) ?? 0) > now) return; this.moving.set(v, now + 1500); e.seating = now + 1500;
    const done = () => { e.seating = 0; this.moving.delete(v); if (e.playback) e.playback.snap = true; }; act().then(done, done);
  }
  private seat(e: Entity) {
    if (e.meta.kind !== 'c' || !e.ref || e.seating > this.c.now()) return;
    const c = asCharacter(e), chars = this.c.g.characters, wanted = e.meta.veh ? this.c.entities.all.get(e.meta.veh) : undefined, v = wanted?.kind === 'v' && wanted.ref ? asVehicle(wanted) : null, seat = e.meta.seat, from = c.vehicle;
    if (!e.meta.veh) { if (from) this.change(e, from, async () => {
      const at = c.seat, other = from.occupants[at]; await chars.alight(c, { instant: true });
      if (other && other !== c && other.vehicle === from && !from.occupants[at]) from.occupants[at] = other; // the seat was already somebody else's
      const s = e.playback?.newest as CharacterPlayback['out'] | undefined; if (s && !s.seated && e.ref === c) c.teleport(tmp.fromArray(s.p), s.h);
    }); return; }
    if (!v || !wanted || seat >= v.spec.seats.length) return;
    const there = v.occupants[seat]; if (there === c && from === v && c.seat === seat) return;
    if (there && !there.remote) return; // one of ours sits there; the ownership of the vehicle settles who stays
    if (there && there !== c && this.c.entities.of(there)?.owner === wanted.owner && wanted.owner !== e.owner) return; // two claim the seat: the vehicle's owner is right
    this.change(e, v, () => chars.board(c, v, seat, { instant: true, force: true }));
  }

  /** Something remote went silent although its owner is online: ask, and give up on it if there is no answer. */
  checkStale() {
    const now = this.c.now();
    for (const e of this.c.entities.theirs) if (!e.orphanAt && now - e.heardAt > OWNERSHIP.staleAfter && this.c.awake(e.owner) && this.c.session.isReady(e.owner)) this.ownership.lost(e);
  }
}
