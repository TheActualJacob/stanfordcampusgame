/**
 * Message framing. Every message starts with one type byte. Hot data (snapshots, entity operations) is binary,
 * everything rare is JSON. All parsing of peer input goes through here or codec.ts and returns null when anything is off.
 */
import { civil, isCivil } from './words';

export const enum Msg {
  // link layer
  Hello = 1, Bye = 2, Ping = 3, Pong = 4, Forward = 5,
  // session
  Roster = 10, Reject = 11,
  // entities
  Snapshot = 20, Entities = 21, Own = 22, Claim = 23, Deny = 24,
  // everything else
  World = 30, Status = 31, Chat = 32, App = 33, Shot = 34, Hit = 35, Game = 36, Ball = 37, Report = 38,
}

const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { fatal: true });

export function packJson(type: Msg, data: unknown): Uint8Array {
  const body = encoder.encode(JSON.stringify(data)), out = new Uint8Array(body.length + 1);
  out[0] = type; out.set(body, 1); return out;
}

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
/** Parses JSON from a peer. Undefined if malformed, too large, too deep, or holding a non-finite number or a key that could reach a prototype. */
export function safeJson(bytes: Uint8Array, maxBytes: number): unknown {
  if (bytes.length > maxBytes) return undefined;
  try { const v: unknown = JSON.parse(decoder.decode(bytes)); return harmless(v, 0) ? v : undefined; } catch { return undefined; }
}
function harmless(v: unknown, depth: number): boolean {
  if (typeof v === 'number') return Number.isFinite(v);
  if (v === null || typeof v !== 'object') return true;
  if (depth > 12) return false;
  if (Array.isArray(v)) return v.every(x => harmless(x, depth + 1));
  return Object.keys(v).every(k => !FORBIDDEN.has(k) && harmless((v as Record<string, unknown>)[k], depth + 1));
}

// ───────────────────────── schema checks ─────────────────────────
/** A check returns the cleaned value, or undefined to refuse the whole message. */
export type Check<T> = (v: unknown) => T | undefined;
type Shape = Record<string, Check<any>>;
type Of<S extends Shape> = { [K in keyof S]: S[K] extends Check<infer T> ? T : never };

/** Number clamped into the range (a wild value is a bug or an attack, but clamping keeps the game going). */
export const num = (min: number, max: number): Check<number> => v => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : undefined);
export const int = (min: number, max: number): Check<number> => v => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : undefined);
export const bool: Check<boolean> = v => (typeof v === 'boolean' ? v : undefined);
export const str = (max: number, re?: RegExp): Check<string> => v => (typeof v === 'string' && v.length <= max && (!re || re.test(v)) ? v : undefined);
export const oneOf = <T extends string>(...o: T[]): Check<T> => v => (o.includes(v as T) ? (v as T) : undefined);
export const list = <T>(c: Check<T>, max: number): Check<T[]> => v => {
  if (!Array.isArray(v) || v.length > max) return undefined;
  const out: T[] = []; for (const x of v) { const y = c(x); if (y === undefined) return undefined; out.push(y); }
  return out;
};
export const orNull = <T>(c: Check<T>): Check<T | null> => v => (v === null ? null : c(v));
/** Missing or null keys take the default; a present but wrong value still refuses. */
export const opt = <T>(c: Check<T>, def: T): Check<T> => v => (v === undefined || v === null ? def : c(v));
export const vec = (range: number): Check<[number, number, number]> => v => {
  const a = list(num(-range, range), 3)(v); return a && a.length === 3 ? (a as [number, number, number]) : undefined;
};
export const obj = <S extends Shape>(shape: S): Check<Of<S>> => v => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Record<string, unknown> = {};
  for (const k in shape) { const y = shape[k](Object.hasOwn(v, k) ? (v as Record<string, unknown>)[k] : undefined); if (y === undefined) return undefined; out[k] = y; }
  return out as Of<S>;
};
export type Infer<C> = C extends Check<infer T> ? T : never;

/** Reads a JSON message body (after the type byte) through a schema. */
export function readJson<T>(msg: Uint8Array, check: Check<T>, maxBytes = 4096): T | null {
  const v = safeJson(msg.subarray(1), maxBytes); if (v === undefined) return null;
  return check(v) ?? null;
}

// ───────────────────────── text from people ─────────────────────────
/** Control characters, zero-width characters and bidirectional overrides: all of them can spoof or break a line of text. */
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\uffff]/g;
const tidy = (s: string, max: number) => [...s.normalize('NFC').replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();

/** Player name: short, one line. The UI inserts text as text; dropping angle brackets is a second line of defence. */
export function cleanName(v: unknown, fallback = 'Player'): string {
  if (typeof v !== 'string' || v.length < 200 && names.has(v)) return typeof v === 'string' ? names.get(v) || fallback : fallback; const s = tidy(v.slice(0, 200).replace(/[<>]/g, ''), 20), ok = isCivil(s) ? s : ''; // a name is taken whole or not at all
  if (names.size > 200) names.clear(); if (v.length < 200) names.set(v, ok); return ok || fallback;
}
/** Names are cleaned many times per second and hardly ever change. */ const names = new Map<string, string>();
export function cleanChat(v: unknown): string {
  return typeof v === 'string' ? civil(tidy(v.slice(0, 1000).replace(/</g, '‹').replace(/>/g, '›'), 200)) : '';
}

/** Token bucket. `take` returns false when the budget is used up. */
export class Bucket {
  private level: number; private last: number;
  constructor(private rate: number, private burst: number, now: number) { this.level = burst; this.last = now; }
  take(cost: number, now: number): boolean {
    this.level = Math.min(this.burst, this.level + (Math.max(0, now - this.last) / 1000) * this.rate); this.last = now;
    if (this.level < cost) return false;
    this.level -= cost; return true;
  }
}
