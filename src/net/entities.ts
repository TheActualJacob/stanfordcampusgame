/**
 * Registry of every networked vehicle and character, ours and theirs, and the single place where ownership changes.
 *
 * Ownership is a last-writer-wins register (epoch, owner): a higher epoch wins, equal epochs go to the lower player id.
 * Every peer that hears all claims ends in the same state no matter in which order they arrive, so exactly one client
 * simulates an entity.
 */
import type { Character, Game, Vehicle } from '../core/types';
import { blankCharacter, type CharState, type Kind, type Meta } from './codec';
import { LIMITS } from './config';
import { CharacterPlayback, VehiclePlayback } from './playback';
import { cleanName } from './wire';

export interface Entity {
  readonly netId: string; readonly kind: Kind; /** null: known but not in our world right now (removed locally, blocked, unknown model) */ ref: Vehicle | Character | null;
  owner: string; epoch: number; /** somebody's player character; never changes owner */ avatar: boolean; meta: Meta;
  // ours
  /** Our number for it on the wire; new for each period of ownership. */ handle: number; /** Taken over from another player and driven by nobody's AI (time, 0 = no) */ adoptedAt: number; /** Our player last drove it */ usedAt: number;
  // theirs
  playback: VehiclePlayback | CharacterPlayback | null; heardAt: number; retryAt: number; /** owner vanished (time, 0 = no) */ orphanAt: number; /** times we asked a silent owner about it */ asked: number; seating: number; stepsAtRest: number;
}
export const asVehicle = (e: Entity) => e.ref as Vehicle, asCharacter = (e: Entity) => e.ref as Character;

export const wins = (epochA: number, ownerA: string, epochB: number, ownerB: string) => epochA > epochB || (epochA === epochB && ownerA < ownerB);

/** ms */ const GRAVE = 20_000;

export class Entities {
  readonly all = new Map<string, Entity>(); readonly mine = new Set<Entity>(); readonly theirs = new Set<Entity>();
  private refs = new Map<object, Entity>(); private handles = new Map<string, Map<number, Entity>>(); private nextHandle = 1; private busy = false; private doubles: { kind: Kind; ref: Vehicle | Character }[] = [];
  /** Entity whose remote state is being applied right now: events fired meanwhile are echoes, not local actions. */ applying: Entity | null = null;

  /** Our entity was deleted by the game. */ onDestroyed: (e: Entity, ref: Vehicle | Character) => void = () => {};
  /** Ownership moved (after the switch). */ onOwner: (e: Entity, previous: string) => void = () => {};
  private off: (() => void)[] = [];

  constructor(private g: Game, private selfId: string, private now: () => number) {}

  /** Start following the game's own entities. */
  start() {
    const ev = this.g.events;
    this.off = [ev.on('vehicleSpawn', v => this.local('v', v)), ev.on('characterSpawn', c => this.local('c', c)), ev.on('vehicleRemove', v => this.gone(v)), ev.on('characterRemove', c => this.gone(c))];
    for (const v of this.g.vehicles.all) this.local('v', v); for (const c of this.g.characters.all) this.local('c', c);
  }
  /** Leave the session: everything remote disappears, everything of ours stays. */
  stop() { for (const f of this.off) f(); this.off = []; for (const e of [...this.theirs]) this.drop(e); this.all.clear(); this.mine.clear(); this.refs.clear(); this.handles.clear(); this.graves.clear(); }

  of(ref: object | null | undefined): Entity | undefined { return ref ? this.refs.get(ref) : undefined; }
  byHandle(owner: string, handle: number) { return this.handles.get(owner)?.get(handle); }
  setHandle(e: Entity, handle: number) { let m = this.handles.get(e.owner); if (!m) this.handles.set(e.owner, (m = new Map())); this.unhandle(e); m.set(handle, e); e.handle = handle; }
  private unhandle(e: Entity) { const m = this.handles.get(e.owner); if (m?.get(e.handle) === e) m.delete(e.handle); }
  /** A peer's connection restarted: its old numbers mean nothing any more. */
  forgetHandles(owner: string) { this.handles.delete(owner); }
  countOf(owner: string) { return this.handles.get(owner)?.size ?? 0; }

  private blank(netId: string, kind: Kind, owner: string, epoch: number, meta: Meta): Entity {
    return { netId, kind, ref: null, owner, epoch, avatar: false, meta, handle: 0, adoptedAt: 0, usedAt: 0, playback: null, heardAt: this.now(), retryAt: 0, orphanAt: 0, asked: 0, seating: 0, stepsAtRest: 0 };
  }

  // ───────────── the game's own spawns and removals ─────────────
  private local(kind: Kind, ref: Vehicle | Character) {
    if (this.busy || ref.remote || this.refs.has(ref)) return;
    const known = this.all.get(ref.netId);
    if (known) { // a deterministic id that another player already simulates: theirs stays
      if (known.owner !== this.selfId) this.doubles.push({ kind, ref });
      return; // removed on the next tick, not in the middle of the spawner's work
    }
    const e = this.blank(ref.netId, kind, this.selfId, 0, kind === 'v' ? vehicleMeta(ref as Vehicle) : characterMeta(ref as Character, '', false));
    e.ref = ref; e.handle = this.newHandle(); this.all.set(e.netId, e); this.refs.set(ref, e); this.mine.add(e);
  }
  /** Delete local copies of things other players already have. */
  flush() { for (const d of this.doubles.splice(0)) if (!this.refs.has(d.ref)) this.destroy(d.kind, d.ref); }
  private newHandle() { this.nextHandle = (this.nextHandle % 65535) + 1; return this.nextHandle; }
  private gone(ref: Vehicle | Character) {
    const e = this.refs.get(ref); if (!e || this.busy) return; this.refs.delete(ref); e.ref = null;
    if (e.owner === this.selfId) { this.onDestroyed(e, ref); if (e.owner === this.selfId) this.forget(e); }
    else e.retryAt = this.now() + 4000; // somebody cleared the area here; the owner still has it, so it comes back
  }

  // ───────────── remote entities ─────────────
  create(netId: string, owner: string, epoch: number, meta: Meta): Entity | null {
    if (this.theirs.size >= LIMITS.remoteEntities) return null;
    const e = this.blank(netId, meta.kind, owner, epoch, meta); e.playback = meta.kind === 'v' ? new VehiclePlayback() : new CharacterPlayback();
    this.all.set(netId, e); this.theirs.add(e); return e;
  }
  /** Put a remote entity into the world. False if that is impossible for now. */
  materialise(e: Entity, p: readonly number[], heading: number): boolean {
    const m = e.meta, pos = { x: p[0], y: p[1], z: p[2] }; if (e.ref) return true;
    this.busy = true;
    try {
      if (m.kind === 'v') {
        if (!Object.hasOwn(this.g.vehicles.specs, m.spec)) return false;
        const v = this.g.vehicles.spawn(m.spec, pos, heading, { role: remoteRole(m.role), color: m.color, netId: e.netId, remote: true, locked: m.locked }); v.headlights = m.lights; e.ref = v;
      } else {
        const looks = this.g.characters.looks, look = looks.some(l => l.id === m.look) ? m.look : looks[0]?.id;
        e.ref = this.g.characters.spawn({ kind: e.avatar ? 'remote' : m.char === 'player' || m.char === 'remote' ? 'npc' : m.char, pos, heading, look, name: e.avatar ? cleanName(m.name) : cleanName(m.name, ''), netId: e.netId, remote: true });
      }
    } catch (err) { console.warn('[net] could not create', e.netId, err); return false; } finally { this.busy = false; }
    if (!e.ref.remote) e.ref.setRemote(true);
    this.refs.set(e.ref, e); if (e.playback) e.playback.snap = true; return true;
  }
  /** Remove the object but keep the record. */
  dematerialise(e: Entity) { const r = e.ref; if (!r) return; this.refs.delete(r); e.ref = null; this.destroy(e.kind, r); }
  private destroy(kind: Kind, r: Vehicle | Character) { this.busy = true; try { if (kind === 'v') { for (const c of (r as Vehicle).occupants) if (c && !c.remote) void this.g.characters.alight(c, { instant: true }); this.g.vehicles.remove(r as Vehicle); } else this.g.characters.remove(r as Character); } finally { this.busy = false; } }
  /** What was removed lately, and by whose right. */ private graves = new Map<string, { epoch: number; owner: string; at: number }>();
  /** Two players may take over the same thing at once. If the rightful one has already deleted it, the late announcement of the other must not bring it back. */
  buried(netId: string, epoch: number, owner: string): boolean { const g = this.graves.get(netId); return !!g && g.owner !== owner && this.now() - g.at < GRAVE && !wins(epoch, owner, g.epoch, g.owner); }
  /** About once per second. */ slow() { const t = this.now(); for (const [k, g] of this.graves) if (t - g.at > GRAVE) this.graves.delete(k); }
  /** Remove a remote entity for good. */
  drop(e: Entity) { this.dematerialise(e); this.forget(e); }
  private forget(e: Entity) { this.graves.set(e.netId, { epoch: e.epoch, owner: e.owner, at: this.now() }); this.unhandle(e); this.all.delete(e.netId); this.mine.delete(e); this.theirs.delete(e); }
  /** Delete one of ours the normal way: the game's remove event then informs everybody. */
  removeOwn(e: Entity) { if (!e.ref) return; if (e.kind === 'v') this.g.vehicles.remove(asVehicle(e)); else this.g.characters.remove(asCharacter(e)); }

  // ───────────── ownership ─────────────
  /** Make (epoch, owner) current. The caller has checked that it wins. */
  setOwner(e: Entity, owner: string, epoch: number) {
    const previous = e.owner; e.epoch = epoch; e.orphanAt = 0; e.asked = 0; e.heardAt = this.now(); if (previous === owner) return;
    this.unhandle(e); e.handle = 0; e.owner = owner;
    if (owner === this.selfId) this.takeOver(e); else if (previous === this.selfId) this.letGo(e);
    this.onOwner(e, previous);
  }
  private takeOver(e: Entity) {
    this.theirs.delete(e); this.mine.add(e); e.handle = this.newHandle(); e.adoptedAt = this.now(); const out = e.playback?.out; e.playback = null;
    if (!e.ref) { const s = out?.p ?? [0, 0, 0]; if (!this.materialise(e, s, 0)) { this.forget(e); return; } }
    e.ref!.setRemote(false);
    if (e.kind === 'v') {
      const v = asVehicle(e), s = out as VehiclePlayback['out'] | undefined; if (v.role === 'remote') v.role = 'parked';
      Object.assign(v.controls, { throttle: 0, brake: 0, steer: 0, handbrake: false, horn: false, boost: false });
      if (s) { v.body.setLinvel({ x: s.v[0], y: s.v[1], z: s.v[2] }, true); v.body.setAngvel({ x: s.w[0], y: s.w[1], z: s.w[2] }, true); }
    }
  }
  private letGo(e: Entity) {
    this.mine.delete(e); this.theirs.add(e); e.adoptedAt = 0; e.stepsAtRest = 0; const t = this.now();
    // Seed the playback with the last state we simulated, so that the picture continues until the new owner's data arrives.
    if (e.kind === 'v') { const p = (e.playback = new VehiclePlayback()); if (e.ref) { const v = asVehicle(e); p.push(t, structuredClone(v.getNet())); p.snap = false; if (v.role === 'player') v.role = 'remote'; } }
    else { const p = (e.playback = new CharacterPlayback()); if (e.ref) { p.push(t, { ...blankCharacter(), ...structuredClone(asCharacter(e).getNet()), seated: !!asCharacter(e).vehicle } as CharState); p.snap = false; } }
    e.ref?.setRemote(true);
  }
}

export const remoteRole = (r: Vehicle['role']): Vehicle['role'] => (r === 'player' ? 'remote' : r);
export const vehicleMeta = (v: Vehicle): Meta => ({ kind: 'v', spec: v.spec.id, color: v.color, role: v.role, locked: v.locked, lights: v.headlights });
export const characterMeta = (c: Character, vehicleId: string, avatar: boolean): Meta => ({ kind: 'c', char: c.kind, look: c.look, name: c.name, avatar, veh: vehicleId, seat: vehicleId ? c.seat : 0 });
export function sameMeta(a: Meta, b: Meta): boolean { for (const k in a) if ((a as Record<string, unknown>)[k] !== (b as Record<string, unknown>)[k]) return false; return true; }
