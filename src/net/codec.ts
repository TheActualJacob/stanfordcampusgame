/**
 * Quantised binary encoding of vehicle and character states, snapshot packets and entity operations.
 * Sizes: a driving car 26 bytes, a parked one 17, a walking person 16, a seated one 5 (all including the 2-byte handle).
 */
import type { CharacterAction, CharacterKind, CharacterNetState, VehicleNetState, VehicleRole } from '../core/types';
import { BitReader, BitWriter } from './bits';
import { Msg } from './wire';

export type Kind = 'v' | 'c';
/** Character state plus "sits in a vehicle", in which case position and velocity are not sent. */
export interface CharState extends CharacterNetState { seated: boolean }

/** Order is part of the protocol: append only, up to 64. A number that is not in the list reads as no action. */
export const ACTIONS: CharacterAction[] = ['punch', 'kick', 'throw', 'aim', 'shoot', 'wave', 'talk', 'phone', 'cheer', 'dance', 'sit', 'scared', 'point', 'pickup', 'handsup', 'drink', 'yell', 'enterCar', 'exitCar', 'clap', 'laugh', 'idleLook',
  'dive', 'tumble', 'highfive', 'annoyed', 'photo', 'study', 'carry', 'glide', 'kite', 'bow', 'shrug'];
const ROLES: VehicleRole[] = ['player', 'traffic', 'parked', 'traffic' /* a number that is no longer sent; older versions may */, 'mission', 'remote'];
const KINDS: CharacterKind[] = ['player', 'ped', 'cop', 'npc', 'remote'];
const LIGHTS = ['auto', 'on', 'off'] as const;

/** Half extents of the encodable space. x/z cover the map; y covers bridges as well as interiors far below the world. */
const XZ = 2800, Y = 1000;
export const cellXZ = (2 * XZ) / 2 ** 20;

const writePos = (w: BitWriter, p: readonly number[]) => { w.quant(p[0], -XZ, XZ, 20).quant(p[2], -XZ, XZ, 20).quant(p[1], -Y, Y, 18); };
const readPos = (r: BitReader, p: number[]) => { p[0] = r.quant(-XZ, XZ, 20); p[2] = r.quant(-XZ, XZ, 20); p[1] = r.quant(-Y, Y, 18); };

/** "Smallest three": drop the largest component, send the others with 11 bits each (error below 0.1°). */
function writeQuat(w: BitWriter, q: readonly number[]) {
  let k = 0; for (let i = 1; i < 4; i++) if (Math.abs(q[i]) > Math.abs(q[k])) k = i;
  const s = q[k] < 0 ? -1 : 1; w.uint(k, 2);
  for (let i = 0; i < 4; i++) if (i !== k) w.signed(q[i] * s, Math.SQRT1_2, 11);
}
function readQuat(r: BitReader, q: number[]) {
  const k = r.uint(2); let sum = 0;
  for (let i = 0; i < 4; i++) if (i !== k) { q[i] = r.signed(Math.SQRT1_2, 11); sum += q[i] * q[i]; }
  q[k] = Math.sqrt(Math.max(0, 1 - sum));
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; for (let i = 0; i < 4; i++) q[i] /= n;
}

const small = (v: readonly number[], eps: number) => Math.abs(v[0]) < eps && Math.abs(v[1]) < eps && Math.abs(v[2]) < eps;

export function writeVehicle(w: BitWriter, s: VehicleNetState) {
  w.bool(false); writePos(w, s.p); writeQuat(w, s.q);
  const moving = !small(s.v, .04); w.bool(moving); if (moving) w.signed(s.v[0], 100, 13).signed(s.v[2], 100, 13).signed(s.v[1], 60, 11);
  const spin = !small(s.w, .04); w.bool(spin); if (spin) for (let i = 0; i < 3; i++) w.signed(s.w[i], 16, 9);
  const input = !!(s.s || s.t || s.b); w.bool(input); if (input) w.signed(s.s, 1, 6).quant(s.t, 0, 1, 4).quant(s.b, 0, 1, 4);
  w.quant(s.h, 0, 1, 7).flags(s.f); w.align();
}
export function writeCharacter(w: BitWriter, s: CharState) {
  w.bool(true).bool(s.seated);
  if (!s.seated) {
    writePos(w, s.p); w.uint(Math.round((((s.h % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * 512) & 511, 9);
    const moving = !small(s.v, .05); w.bool(moving);
    if (moving) { w.signed(s.v[0], 64, 11).signed(s.v[2], 64, 11); const up = Math.abs(s.v[1]) >= .3; w.bool(up); if (up) w.signed(s.v[1], 64, 9); }
  }
  w.flags(s.f);
  const a = s.a ? ACTIONS.indexOf(s.a as CharacterAction) : -1; w.bool(a >= 0); if (a >= 0) w.uint(a, 6).uint(s.n & 255, 8);
  w.quant(s.hp, 0, 127, 7); const pitch = Math.abs(s.ap) > .01; w.bool(pitch); if (pitch) w.signed(s.ap, 1.6, 7);
  w.align();
}

export const blankVehicle = (): VehicleNetState => ({ p: [0, 0, 0], q: [0, 0, 0, 1], v: [0, 0, 0], w: [0, 0, 0], s: 0, t: 0, b: 0, f: 0, h: 1 });
export const blankCharacter = (): CharState => ({ p: [0, 0, 0], h: 0, v: [0, 0, 0], f: 0, a: '', n: 0, hp: 100, ap: 0, seated: false });

/** Reads one state of either kind into fresh objects. */
export function readState(r: BitReader): { kind: 'v'; s: VehicleNetState } | { kind: 'c'; s: CharState } {
  if (!r.bool()) {
    const s = blankVehicle(); readPos(r, s.p); readQuat(r, s.q);
    if (r.bool()) { s.v[0] = r.signed(100, 13); s.v[2] = r.signed(100, 13); s.v[1] = r.signed(60, 11); }
    if (r.bool()) for (let i = 0; i < 3; i++) s.w[i] = r.signed(16, 9);
    if (r.bool()) { s.s = r.signed(1, 6); s.t = r.quant(0, 1, 4); s.b = r.quant(0, 1, 4); }
    s.h = r.quant(0, 1, 7); s.f = r.flags(); r.align(); return { kind: 'v', s };
  }
  const s = blankCharacter(); s.seated = r.bool();
  if (!s.seated) {
    readPos(r, s.p); s.h = (r.uint(9) / 512) * 2 * Math.PI; if (s.h > Math.PI) s.h -= 2 * Math.PI;
    if (r.bool()) { s.v[0] = r.signed(64, 11); s.v[2] = r.signed(64, 11); if (r.bool()) s.v[1] = r.signed(64, 9); }
  }
  s.f = r.flags(); if (r.bool()) { s.a = ACTIONS[r.uint(6)] ?? ''; s.n = r.uint(8); }
  s.hp = r.quant(0, 127, 7); if (r.bool()) s.ap = r.signed(1.6, 7);
  r.align(); return { kind: 'c', s };
}

// ───────────────────────── snapshot packets ─────────────────────────
/** type, sequence u16, sender clock u32 ms, sender focus x/z (2 × 16 bit), then [handle u16][state] until the end. */
export const SNAPSHOT_HEADER = 11;
export function writeSnapshotHeader(w: BitWriter, seq: number, timeMs: number, x: number, z: number) {
  w.uint(Msg.Snapshot, 8).uint(seq & 0xffff, 16).uint(timeMs >>> 0, 32).quant(x, -XZ, XZ, 16).quant(z, -XZ, XZ, 16);
}
export interface SnapshotHeader { seq: number; time: number; x: number; z: number }
export function readSnapshotHeader(r: BitReader): SnapshotHeader {
  return { seq: r.uint(16), time: r.uint(32), x: r.quant(-XZ, XZ, 16), z: r.quant(-XZ, XZ, 16) };
}

// ───────────────────────── entity operations ─────────────────────────
/** What a peer needs to know once about an entity; sent reliably on announce and again whenever it changes. */
export type Meta =
  | { kind: 'v'; spec: string; color: number; role: VehicleRole; locked: boolean; lights: 'auto' | 'on' | 'off' }
  | { kind: 'c'; char: CharacterKind; look: string; name: string; avatar: boolean; /** netId of the vehicle it sits in, or '' */ veh: string; seat: number };
export type EntityOp =
  | { op: 'spawn'; handle: number; netId: string; epoch: number; meta: Meta; state: ReturnType<typeof readState> }
  | { op: 'meta'; handle: number; meta: Meta }
  | { op: 'remove'; handle: number };

/** Entity ids look like "ab12cd34:v17"; other systems may use their own deterministic ids, so allow a wider alphabet. */
export const NET_ID = /^[\w:.\-]{1,40}$/;

function writeMeta(w: BitWriter, m: Meta) {
  if (m.kind === 'v') w.uint(0, 8).str(m.spec, 32).uint(m.color & 0xffffff, 24).uint(Math.max(0, ROLES.indexOf(m.role)), 4).bool(m.locked).uint(LIGHTS.indexOf(m.lights), 3);
  else w.uint(1, 8).str(m.look, 40).str(m.name, 80).uint(Math.max(0, KINDS.indexOf(m.char)), 4).bool(m.avatar).uint(0, 3).str(m.veh, 40).uint(m.seat & 255, 8);
}
function readMeta(r: BitReader): Meta {
  if (r.uint(8) === 0) return { kind: 'v', spec: r.str(), color: r.uint(24), role: ROLES[r.uint(4)] ?? 'parked', locked: r.bool(), lights: LIGHTS[r.uint(3)] ?? 'auto' };
  const look = r.str(), name = r.str(), char = KINDS[r.uint(4)] ?? 'npc', avatar = r.bool(); r.uint(3);
  return { kind: 'c', look, name, char, avatar, veh: r.str(), seat: r.uint(8) };
}

export const writeSpawn = (w: BitWriter, handle: number, netId: string, epoch: number, meta: Meta, state: Uint8Array) => { w.uint(1, 8).uint(handle, 16).str(netId, 40).uint(epoch, 32); writeMeta(w, meta); w.bytes(state); };
export const writeMetaOp = (w: BitWriter, handle: number, meta: Meta) => { w.uint(2, 8).uint(handle, 16); writeMeta(w, meta); };
export const writeRemove = (w: BitWriter, handle: number) => { w.uint(3, 8).uint(handle, 16); };

/** Parses an Entities message; null if anything in it is malformed. */
export function readEntityOps(msg: Uint8Array): EntityOp[] | null {
  const r = new BitReader(msg, 1), out: EntityOp[] = [];
  while (r.more && out.length < 256) {
    const op = r.uint(8), handle = r.uint(16);
    if (op === 1) {
      const netId = r.str(), epoch = r.uint(32), meta = readMeta(r), state = readState(r);
      if (!r.ok || !NET_ID.test(netId) || state.kind !== meta.kind) return null;
      out.push({ op: 'spawn', handle, netId, epoch, meta, state });
    } else if (op === 2) out.push({ op: 'meta', handle, meta: readMeta(r) });
    else if (op === 3) out.push({ op: 'remove', handle });
    else return null;
    if (!r.ok) return null;
  }
  return out;
}
