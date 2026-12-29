/** The net system's building blocks in isolation: encoding, codes, checks on hostile input, playback, clocks. */
import fs from 'node:fs'; import path from 'node:path'; import { describe, expect, it } from 'vitest';
import { rng } from '../src/core/rng'; import type { VehicleNetState } from '../src/core/types';
import { BitReader, BitWriter } from '../src/net/bits'; import { makePlayerId, makeRoomCode, parseRoomCode, shareLink, PLAYER_ID } from '../src/net/code';
import { ACTIONS, SNAPSHOT_HEADER, blankCharacter, blankVehicle, cellXZ, readEntityOps, readState, writeCharacter, writeMetaOp, writeRemove, writeSpawn, writeVehicle, type CharState, type Meta } from '../src/net/codec';
import { CharacterPlayback, VehiclePlayback } from '../src/net/playback'; import { SharedClock, Timeline } from '../src/net/timeline'; import { Bucket, Msg, cleanChat, cleanName, int, list, num, obj, readJson, packJson, safeJson, str } from '../src/net/wire';

const random = rng(42), between = (a: number, b: number) => a + random() * (b - a), utf = (s: string) => new TextEncoder().encode(s);
const turn = (h: number): [number, number, number, number] => [0, Math.sin(-h / 2), 0, Math.cos(-h / 2)];
const angle = (a: readonly number[], b: readonly number[]) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));

describe('encoding', () => {
  it('bits survive a round trip in any alignment and the reader never runs past the end', () => {
    for (let n = 0; n < 300; n++) {
      const w = new BitWriter(), items = Array.from({ length: 20 }, () => { const bits = 1 + Math.floor(random() * 32); return { bits, v: Math.floor(random() * 2 ** bits) }; }); for (const { v, bits } of items) w.uint(v, bits); const r = new BitReader(w.finish());
      for (const { v, bits } of items) expect(r.uint(bits)).toBe(v); expect(r.ok).toBe(true); r.uint(32); r.uint(8); expect(r.ok).toBe(false); expect(r.uint(5)).toBe(0);
    }
    const w = new BitWriter().quant(NaN, -5, 5, 8).signed(Infinity, 1, 8), r = new BitReader(w.finish()); expect(r.quant(-5, 5, 8)).toBeCloseTo(0, 1); expect(r.signed(1, 8)).toBe(0);
  });
  it('vehicle states keep centimetres and tenths of degrees in 24 bytes or fewer', () => {
    for (let n = 0; n < 500; n++) {
      const q = Array.from({ length: 4 }, () => between(-1, 1)), l = Math.hypot(...q), s: VehicleNetState = { p: [between(-2700, 2700), between(-900, 900), between(-2700, 2700)], q: q.map(x => x / l) as VehicleNetState['q'], v: [between(-80, 80), between(-20, 20), between(-80, 80)], w: [between(-5, 5), between(-5, 5), between(-5, 5)], s: between(-1, 1), t: random(), b: random(), f: 3, h: random() };
      const w = new BitWriter(); writeVehicle(w, s); const b = w.finish(), r = new BitReader(b), d = readState(r); expect(b.length).toBeLessThanOrEqual(24); expect(r.ok && r.pos === b.length * 8).toBe(true); if (d.kind !== 'v') throw new Error('kind');
      expect(Math.hypot(d.s.p[0] - s.p[0], d.s.p[1] - s.p[1], d.s.p[2] - s.p[2])).toBeLessThan(cellXZ * 1.5); expect(angle(d.s.q, s.q)).toBeLessThan(.004); for (let i = 0; i < 3; i++) { expect(d.s.v[i]).toBeCloseTo(s.v[i], 0); expect(Math.abs(d.s.w[i] - s.w[i])).toBeLessThan(.04); } expect(d.s.f).toBe(3);
    }
    const w = new BitWriter(); writeVehicle(w, { ...blankVehicle(), p: [10, 2, 3] }); expect(w.finish().length).toBeLessThanOrEqual(15);
  });
  it('character states survive a round trip; seated ones are tiny', () => {
    for (let n = 0; n < 300; n++) {
      const s: CharState = { p: [between(-2700, 2700), between(0, 80), between(-2700, 2700)], h: between(-3.1, 3.1), v: [between(-8, 8), 0, between(-8, 8)], f: 5, a: 'wave', n: 200, hp: Math.round(between(0, 100)), ap: between(-1, 1), seated: false }, w = new BitWriter(); writeCharacter(w, s); const d = readState(new BitReader(w.finish())); if (d.kind !== 'c') throw new Error('kind');
      expect(Math.hypot(d.s.p[0] - s.p[0], d.s.p[1] - s.p[1], d.s.p[2] - s.p[2])).toBeLessThan(.01); expect(Math.abs(Math.sin(d.s.h - s.h))).toBeLessThan(.01); expect([d.s.a, d.s.n, d.s.hp, d.s.f]).toEqual(['wave', 200, s.hp, 5]); expect(d.s.v[0]).toBeCloseTo(s.v[0], 0);
    }
    const w = new BitWriter(); writeCharacter(w, { ...blankCharacter(), seated: true }); expect(w.finish().length).toBeLessThanOrEqual(3);
  });
  it('hostile numbers in our own state never reach the wire', () => { const w = new BitWriter(); writeVehicle(w, { ...blankVehicle(), p: [NaN, Infinity, -Infinity], q: [NaN, 0, 0, NaN], v: [NaN, 1e99, 0], h: NaN }); const d = readState(new BitReader(w.finish())); expect([...d.s.p, ...d.s.v].every(Number.isFinite)).toBe(true); });
  it('entity operations survive a round trip and any damage is noticed or harmless', () => {
    const meta: Meta = { kind: 'v', spec: 'sedan', color: 0xabcdef, role: 'traffic', locked: true, lights: 'on' }, person: Meta = { kind: 'c', char: 'ped', look: 'look3', name: 'Zoë', avatar: false, veh: 'abcd:v1', seat: 2 }, st = new BitWriter(), sc = new BitWriter(); writeVehicle(st, blankVehicle()); writeCharacter(sc, blankCharacter());
    const w = new BitWriter().uint(Msg.Entities, 8); writeSpawn(w, 7, 'abcd:v1', 3, meta, st.finish()); writeSpawn(w, 8, 'abcd:c2', 0, person, sc.finish()); writeMetaOp(w, 7, meta); writeRemove(w, 9); const msg = w.finish(), ops = readEntityOps(msg)!;
    expect(ops.map(o => [o.op, o.handle])).toEqual([['spawn', 7], ['spawn', 8], ['meta', 7], ['remove', 9]]); expect(ops[0]).toMatchObject({ netId: 'abcd:v1', epoch: 3, meta }); expect(ops[1]).toMatchObject({ meta: person });
    for (let n = 0; n < 4000; n++) { const b = msg.slice(0, 1 + Math.floor(random() * msg.length)); for (let k = 0; k < 3; k++) b[1 + Math.floor(random() * (b.length - 1))] = random() * 256; const got = readEntityOps(b); for (const o of got ?? []) if (o.op === 'spawn') { expect(o.netId).toMatch(/^[\w:.\-]{1,40}$/); expect([...o.state.s.p, ...o.state.s.v].every(Number.isFinite)).toBe(true); } }
  });
});

describe('character actions', () => {
  /** The names as the contract lists them. Types do not exist at run time, so read the source. */
  const names = () => { const src = fs.readFileSync(path.resolve(__dirname, '../src/core/types.ts'), 'utf8'), from = src.indexOf('export type CharacterAction ='), text = src.slice(from, src.indexOf(';', from)).replace(/\/\*[\s\S]*?\*\//g, ''); return [...text.matchAll(/'(\w+)'/g)].map(m => m[1]); };
  const trip = (a: string, n = 3) => { const w = new BitWriter(); writeCharacter(w, { ...blankCharacter(), a, n }); const r = new BitReader(w.finish()), s = readState(r); expect(r.ok).toBe(true); return s.s as CharState; };
  it('every action of the contract is sent: add new ones to the end of ACTIONS in codec.ts', () => { const all = names(); expect(all.length).toBeGreaterThan(30); expect([...ACTIONS].sort()).toEqual([...all].sort()); expect(new Set(ACTIONS).size).toBe(ACTIONS.length); expect(ACTIONS.length).toBeLessThanOrEqual(64); for (const a of all) expect(trip(a)).toMatchObject({ a, n: 3 }); });
  it('an action the other side does not know reads as none, and the rest of the state survives', () => {
    expect(trip('moonwalk')).toMatchObject({ a: '', hp: 100 }); const known = ACTIONS.length; (ACTIONS as string[]).push('moonwalk'); const w = new BitWriter(); try { writeCharacter(w, { ...blankCharacter(), p: [10, 2, -30], a: 'moonwalk', n: 7, hp: 55, ap: .5 }); } finally { ACTIONS.length = known; } // sent by a newer game
    const r = new BitReader(w.finish()), s = readState(r).s as CharState; expect(r.ok).toBe(true); expect(s.a).toBe(''); expect(s.hp).toBe(55); expect(s.ap).toBeCloseTo(.5, 1); expect(s.p[0]).toBeCloseTo(10, 1);
  });
});

describe('room codes', () => {
  it('are short, readable and unique enough', () => { const seen = new Set(Array.from({ length: 2000 }, makeRoomCode)); expect(seen.size).toBeGreaterThan(1990); for (const c of seen) { expect(c).toMatch(/^[BCDFGHJKMNPQRTVWXY23479]{5}$/); expect(parseRoomCode(c)).toBe(c); } });
  it('are found in whatever people type or paste', () => {
    const c = 'B2GHK'; for (const s of [c, 'b2ghk', ' b2 gh-k ', '8z6hk', 'https://x.y/game/?join=B2GHK&net=tabs', '?at=1,2&join=b2ghk#x', 'join me: https://x.y/?join=b2-ghk']) expect(parseRoomCode(s)).toBe(c);
    for (const s of ['', 'B2GH', 'B2GHKK', 'A2GHK', '<script>', '?join=%E0%A4%A', null, 5, {}, 'x'.repeat(1000)]) expect(parseRoomCode(s)).toBeNull();
  });
  it('make links that lead back to the same room and transport', () => { const l = shareLink('B2GHK', new URLSearchParams('net=relay&relay=wss://a.b/c&cam=1'), 'https://x.y/g/'); expect(l).toMatch(/^https:\/\/x\.y\/g\/\?join=B2GHK/); const q = new URL(l).searchParams; expect([q.get('net'), q.get('relay'), q.get('cam')]).toEqual(['relay', 'wss://a.b/c', null]); expect(makePlayerId()).toMatch(PLAYER_ID); });
});

describe('hostile input', () => {
  it('JSON is refused when it is too big, too deep, not finite or touches prototypes', () => {
    const deep = '['.repeat(30) + ']'.repeat(30); for (const s of ['', '{', '{"a":1e999}', '{"__proto__":{"x":1}}', '{"a":{"constructor":1}}', deep]) expect(safeJson(utf(s), 1000)).toBeUndefined(); expect(safeJson(utf(`"${'x'.repeat(50)}"`), 40)).toBeUndefined(); expect(safeJson(new Uint8Array([34, 255, 34]), 100)).toBeUndefined(); expect(safeJson(utf('{"a":[1,"b",null]}'), 100)).toEqual({ a: [1, 'b', null] });
    const check = obj({ n: num(0, 10), i: int(0, 5), s: str(3), l: list(int(0, 9), 2) }), good = { n: 99, i: 3, s: 'abc', l: [1, 2] }, read = (o: object) => readJson(packJson(Msg.App, o), check); expect(read({ ...good, extra: 1 })).toEqual({ n: 10, i: 3, s: 'abc', l: [1, 2] });
    for (const bad of [{ n: 'x' }, { n: null }, { i: 6 }, { i: 1.5 }, { s: 'abcd' }, { l: [1, 2, 3] }, { l: 'no' }, { l: { length: 1 } }]) expect(read({ ...good, ...bad })).toBeNull();
  });
  it('names and chat lose markup, control characters and direction overrides', () => {
    expect(cleanName('<img src=x onerror=alert(1)>')).not.toMatch(/[<>]/); expect(cleanName('  a\u202e\u200bb\n\tc  ')).toBe('a b c'); expect([...cleanName('🎉'.repeat(50))].length).toBe(20); for (const v of ['', ' \u200b ', 5, null, undefined, {}]) expect(cleanName(v)).toBe('Player');
    expect(cleanChat('<b>hi</b>\u0000 there')).toBe('‹b›hi‹/b› there'); expect(cleanChat('x'.repeat(5000)).length).toBe(200); expect(cleanChat({ toString: () => 'x' })).toBe('');
  });
  it('a token bucket allows bursts and then the steady rate', () => { const b = new Bucket(10, 20, 0); let n = 0; for (let i = 0; i < 100; i++) if (b.take(1, 0)) n++; expect(n).toBe(20); for (let t = 0; t < 10_000; t += 10) if (b.take(1, t)) n++; expect(n).toBeGreaterThan(115); expect(n).toBeLessThan(122); });
});

describe('playback', () => {
  /** A car on a curve, sampled at `rate` Hz, delivered with latency, jitter, loss and reordering. */
  function drive(o: { rate: number; latency: number; jitter: number; loss: number; seconds: number; cut?: [number, number] }) {
    const at = (t: number) => { const a = t * .4, r = 50; return { p: [Math.cos(a) * r, 0, Math.sin(a) * r] as [number, number, number], v: [-Math.sin(a) * r * .4, 0, Math.cos(a) * r * .4] as [number, number, number], h: a + Math.PI / 2 }; };
    const queue: { at: number; sent: number }[] = [], tl = new Timeline(), p = new VehiclePlayback(), base = 7_654_321; for (let t = 0; t < o.seconds * 1000; t += 1000 / o.rate) if (random() >= o.loss && !(o.cut && t > o.cut[0] && t < o.cut[1])) queue.push({ at: t + o.latency + random() * o.jitter, sent: t }); queue.sort((a, b) => a.at - b.at);
    const errors: number[] = [], steps: number[] = []; let last: number[] | null = null;
    for (let t = 0; t < o.seconds * 1000; t += 1000 / 60) { while (queue.length && queue[0].at <= t) { const { sent, at: got } = queue.shift()!, s = at(sent / 1000); p.push(tl.receive((sent + base) % 2 ** 32, got), { ...blankVehicle(), p: s.p, v: s.v, q: turn(s.h), w: [0, -.4, 0] }); } if (!p.newest) continue; const s = p.sample(t, 1 / 60, tl.jitter); if (t < 1500) { last = [...s.p]; continue; } let best = Infinity; for (let k = 0; k < 90; k++) { const q = at((t - k * 10) / 1000).p; best = Math.min(best, Math.hypot(q[0] - s.p[0], q[2] - s.p[2])); } errors.push(best); steps.push(Math.hypot(s.p[0] - last![0], s.p[2] - last![2]) * 60); last = [...s.p]; }
    return { path: Math.max(...errors), slow: Math.min(...steps), fast: Math.max(...steps), lag: p.lag };
  }
  it('stays on the true path at steady speed on a clean connection', () => { const r = drive({ rate: 20, latency: 40, jitter: 5, loss: 0, seconds: 12 }); expect(r.path).toBeLessThan(.1); expect(r.slow).toBeGreaterThan(17); expect(r.fast).toBeLessThan(23); expect(r.lag).toBeLessThan(.15); });
  it('stays smooth with 120 ms latency, 40 ms jitter and 5% loss', () => { const r = drive({ rate: 20, latency: 120, jitter: 40, loss: .05, seconds: 30 }); expect(r.path).toBeLessThan(.3); expect(r.slow).toBeGreaterThan(14); expect(r.fast).toBeLessThan(26); expect(r.lag).toBeLessThan(.25); });
  it('coasts through a short gap and stops instead of flying off in a long one', () => {
    const p = new VehiclePlayback(); for (let i = 0; i < 10; i++) p.push(i * 50, { ...blankVehicle(), p: [i, 0, 0], v: [20, 0, 0] }); let x = 0; for (let t = 450; t < 5000; t += 1000 / 60) { const n = p.sample(t, 1 / 60, 5).p[0]; expect(n).toBeGreaterThanOrEqual(x - 1e-6); x = n; } expect(x).toBeGreaterThan(11); expect(x).toBeLessThan(18); expect(p.out.v[0]).toBeCloseTo(0);
  });
  it('snaps on teleports, starts gently after a rest and shows late packets', () => {
    const p = new CharacterPlayback(); p.push(0, blankCharacter()); p.sample(0, 1 / 60, 5); p.snap = false; p.push(3000, { ...blankCharacter(), p: [.2, 0, 0], v: [3, 0, 0] }); expect(p.snap).toBe(false); expect(p.sample(2700, 1 / 60, 5).p[0]).toBeLessThan(.01); p.push(3050, { ...blankCharacter(), p: [300, 0, 0] }); expect(p.snap).toBe(true); p.push(3050, blankCharacter()); p.push(2000, blankCharacter()); expect(p.newest!.p[0]).toBe(300);
  });
});

describe('clocks', () => {
  it('the shared clock agrees within milliseconds, is monotonic and survives a change of host', () => {
    let t = 0; const c = new SharedClock(() => t), host = () => t / 1000 + 9000, other = () => t / 1000 + 9000.02; let last = -1;
    const run = (ms: number, h: () => number) => { for (const end = t + ms; t < end; t += 16) { if (Math.floor(t / 1000) !== Math.floor((t - 16) / 1000)) { const up = 60 + random() * 60, down = 60 + random() * 60; c.sample(h() - down / 1000, up + down); } c.tick(); if (last > 100) expect(c.now()).toBeGreaterThanOrEqual(last); last = c.now(); } };
    run(8000, host); expect(Math.abs(c.now() - host())).toBeLessThan(.035); const before = c.now(); c.rebase(); expect(c.now()).toBeCloseTo(before, 6); run(8000, other); expect(Math.abs(c.now() - other())).toBeLessThan(.035);
  });
  it('sender stamps may wrap or lie without breaking playback times', () => { const l = new Timeline(); const a = l.receive(2 ** 32 - 50, 1000), b = l.receive(0, 1050); expect(b - a).toBeCloseTo(50); for (let i = 0; i < 1000; i++) expect(Number.isFinite(l.receive(Math.floor(random() * 2 ** 32), 1100 + i))).toBe(true); expect(Number.isFinite(l.jitter)).toBe(true); });
});
