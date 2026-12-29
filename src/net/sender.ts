/**
 * Outgoing replication. Per peer: which of our entities they need (interest by distance), what they already know, and
 * a byte budget filled by priority every network tick.
 */
import type { Vehicle } from '../core/types';
import { BitWriter } from './bits';
import { SNAPSHOT_HEADER, writeCharacter, writeMetaOp, writeRemove, writeSnapshotHeader, writeSpawn, writeVehicle, type CharState } from './codec';
import { INTEREST, SEND, updateRate } from './config';
import type { Context } from './context';
import { asCharacter, asVehicle, characterMeta, sameMeta, vehicleMeta, type Entity } from './entities';
import { Msg } from './wire';

/** What we compute once per tick for each of our entities. */
interface Source { e: Entity; x: number; z: number; important: boolean; meta: number; blob: Uint8Array | null; blobTick: number; version: number; rest: { p: number[]; q: number[] } | null }
/** What one peer knows about one of our entities. */
interface View { handle: number; meta: number; version: number; repeats: number; sentAt: number; due: number }
interface Peer { views: Map<Entity, View>; tokens: number; seq: number; packetAt: number; asleep: boolean }

const REST = { speed: .08, move: .03, turn: .9999 };

export class Sender {
  private sources = new Map<Entity, Source>(); private peers = new Map<string, Peer>(); private tickCount = 0; private w = new BitWriter(); private ops = new BitWriter(); private state = new BitWriter();
  /** An entity is gone that this peer may know from its previous owner only. */ unannounced: (id: string, e: Entity) => void = () => {};
  constructor(private c: Context) {}

  /** Start from nothing for this peer (new, or its connection restarted). */
  reset(id: string) { this.peers.set(id, { views: new Map(), tokens: 0, seq: 0, packetAt: 0, asleep: false }); }
  removePeer(id: string) { this.peers.delete(id); }
  knows(id: string, e: Entity) { return !!this.peers.get(id)?.views.has(e); }
  /** Send the full description again, e.g. because the peer asked. */
  again(id: string, e: Entity) { this.peers.get(id)?.views.delete(e); }

  /** We no longer own it. With `destroyed` the peers delete it, otherwise its new owner takes over from here. */
  forget(e: Entity, destroyed: boolean) {
    for (const [id, p] of this.peers) {
      const v = p.views.get(e);
      if (v) { p.views.delete(e); if (destroyed) { writeRemove(this.begin(), v.handle); this.c.send(id, this.ops.finish()); } }
      else if (destroyed && e.epoch > 0) this.unannounced(id, e); // it changed hands before: they may show the previous owner's copy
    }
    this.sources.delete(e);
  }
  private begin() { return this.ops.reset().uint(Msg.Entities, 8); }

  // ───────────── gather ─────────────
  private refresh(e: Entity): Source | null {
    if (!e.ref) return null; let s = this.sources.get(e); if (!s) this.sources.set(e, (s = { e, x: 0, z: 0, important: false, meta: 1, blob: null, blobTick: -1, version: 0, rest: null }));
    const me = this.c.me;
    if (e.kind === 'v') { const v = asVehicle(e); s.x = v.pos.x; s.z = v.pos.z; s.important = (!!me && v.occupants.includes(me)) || !!v.data.netImportant; const m = vehicleMeta(v); if (!sameMeta(m, e.meta)) { e.meta = m; s.meta++; } }
    else { const c = asCharacter(e), at = c.vehicle ?? c; s.x = at.pos.x; s.z = at.pos.z; e.avatar = c === me; s.important = e.avatar; const m = characterMeta(c, c.vehicle ? (this.c.entities.of(c.vehicle)?.netId ?? '') : '', e.avatar); if (!sameMeta(m, e.meta)) { e.meta = m; s.meta++; } }
    return s;
  }
  /** Quantised state, encoded at most once per tick. `version` only moves when the bytes do. */
  private encode(s: Source): Uint8Array {
    if (s.blobTick === this.tickCount && s.blob) return s.blob; s.blobTick = this.tickCount; const w = this.state.reset();
    if (s.e.kind === 'v') {
      const n = (s.e.ref as Vehicle).getNet(), r = s.rest, still = Math.hypot(n.v[0], n.v[1], n.v[2]) < REST.speed && Math.hypot(n.w[0], n.w[1], n.w[2]) < REST.speed;
      // Physics never rests completely; hide sub-centimetre trembling so that parked cars cost nothing.
      if (still) { if (r && Math.hypot(n.p[0] - r.p[0], n.p[1] - r.p[1], n.p[2] - r.p[2]) < REST.move && Math.abs(n.q[0] * r.q[0] + n.q[1] * r.q[1] + n.q[2] * r.q[2] + n.q[3] * r.q[3]) > REST.turn) { n.p = [...r.p] as typeof n.p; n.q = [...r.q] as typeof n.q; } else s.rest = { p: [...n.p], q: [...n.q] }; n.v = [0, 0, 0]; n.w = [0, 0, 0]; } else s.rest = null;
      writeVehicle(w, n);
    } else {
      const c = asCharacter(s.e), n = c.getNet() as CharState; n.seated = !!c.vehicle && !!s.e.meta && s.e.meta.kind === 'c' && !!s.e.meta.veh;
      if (!n.seated && Math.hypot(n.v[0], n.v[1], n.v[2]) < REST.speed) { const r = s.rest; if (r && Math.hypot(n.p[0] - r.p[0], n.p[1] - r.p[1], n.p[2] - r.p[2]) < REST.move) n.p = [...r.p] as typeof n.p; else s.rest = { p: [...n.p], q: [] }; n.v = [0, 0, 0]; } else s.rest = null;
      writeCharacter(w, n);
    }
    const b = w.finish(); if (!s.blob || !same(b, s.blob)) { s.blob = b; s.version++; }
    return s.blob!;
  }

  // ───────────── send ─────────────
  tick(dt: number) {
    this.tickCount++; const list: Source[] = []; for (const e of this.c.entities.mine) { const s = this.refresh(e); if (s) list.push(s); }
    const n = Math.max(1, this.peers.size), rate = Math.min(SEND.perPeerMax, Math.max(SEND.perPeerMin, SEND.uploadBudget / n));
    for (const [id, p] of this.peers) if (this.c.session.isReady(id)) this.serve(id, p, list, dt, rate);
  }
  private serve(id: string, p: Peer, list: Source[], dt: number, rate: number) {
    const now = this.c.now(), f = this.c.focus.get(id), link = this.c.mesh.links.get(id)!;
    if (p.asleep !== link.asleep) { p.asleep = link.asleep; for (const v of p.views.values()) v.version = -1; }
    if (link.via) rate = Math.min(rate, 5000);
    p.tokens = Math.min(rate * .3 + 200, p.tokens + rate * dt);
    const fresh: { s: Source; d: number }[] = [], due: { s: Source; v: View }[] = []; let metas = false; this.begin();
    for (const s of list) {
      const d = f ? Math.hypot(s.x - f.x, s.z - f.z) : Infinity, v = p.views.get(s.e), [near, far] = s.e.kind === 'v' ? INTEREST.vehicle : INTEREST.character;
      if (!v) { if (s.important || d < near) fresh.push({ s, d: s.important ? -1 : d }); continue; }
      if (!s.important && d > far) { p.views.delete(s.e); writeRemove(this.ops, v.handle); metas = true; continue; }
      if (v.meta !== s.meta) { v.meta = s.meta; writeMetaOp(this.ops, v.handle, s.e.meta); metas = true; }
      v.due += dt * updateRate(s.e.kind, s.important, d);
      if (v.due >= 1 && !link.asleep) due.push({ s, v });
    }
    if (fresh.length) this.announce(p, fresh);
    if (metas || fresh.length) { const m = this.ops.finish(); if (m.length > 1) { p.tokens -= m.length; this.c.send(id, m); } }
    if (link.asleep) return;
    this.snapshot(id, p, due, now);
  }
  private announce(p: Peer, fresh: { s: Source; d: number }[]) {
    // Vehicles before the people who sit in them, near before far.
    fresh.sort((a, b) => +(a.s.e.kind === 'c') - +(b.s.e.kind === 'c') + (a.d < 0 ? -2 : 0) - (b.d < 0 ? -2 : 0) || a.d - b.d);
    let room = Math.min(SEND.announcePerTick, SEND.maxEntitiesPerPeer - p.views.size);
    for (const { s, d } of fresh) {
      if (d >= 0 && room-- <= 0) break;
      const w = new BitWriter(), e = s.e;
      if (e.kind === 'v') writeVehicle(w, asVehicle(e).getNet());
      else { const c = asCharacter(e), n = c.getNet() as CharState; n.seated = false; if (c.vehicle) n.p = c.vehicle.pos.toArray() as typeof n.p; writeCharacter(w, n); } // seated people still need a place to appear at
      writeSpawn(this.ops, e.handle, e.netId, e.epoch, e.meta, w.finish()); p.views.set(e, { handle: e.handle, meta: s.meta, version: -1, repeats: 0, sentAt: 0, due: 1 });
    }
  }
  private snapshot(id: string, p: Peer, due: { s: Source; v: View }[], now: number) {
    due.sort((a, b) => +b.s.important - +a.s.important || b.v.due - a.v.due);
    const me = this.c.g.player.pos, w = this.w; let open = false, sent = 0;
    const start = () => { writeSnapshotHeader(w.reset(), p.seq++, now, me.x, me.z); open = true; };
    const flush = () => { if (!open) return; const m = w.finish(); p.tokens -= m.length; p.packetAt = now; this.c.send(id, m, false); open = false; sent++; };
    for (const { s, v } of due) {
      const blob = this.encode(s), same = v.version === s.version;
      if (same && v.repeats >= SEND.idleRepeats && now - v.sentAt < SEND.idleEvery) { v.due = 1; continue; }
      if (open && w.byteLength + 2 + blob.length > SEND.maxPacket) flush();
      if (p.tokens - (open ? w.byteLength : SNAPSHOT_HEADER) - blob.length - 2 < 0) break; // over budget: it keeps its priority for next time
      if (!open) start();
      w.uint(v.handle, 16).bytes(blob); v.repeats = same ? v.repeats + 1 : 0; v.version = s.version; v.sentAt = now; v.due = 0;
    }
    flush(); if (!sent && now - p.packetAt > 240) { start(); flush(); } // position and clock for interest and timing
  }
}
function same(a: Uint8Array, b: Uint8Array) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
