/**
 * Shared games. The session host is the referee: players say what happened, the host checks it, applies the rules and
 * sends the difference. Everybody holds a complete copy, so when the host leaves the next one simply carries on.
 */
import type { GameChange, NetGame, NetGameField, NetGamesApi, PartyKind } from '../api';
import type { Context } from '../context';
import { asVehicle } from '../entities';
import { Bucket, Msg, readJson } from '../wire';
import { Classic } from './classic';
import { nearestField, type FieldUse } from './fields';
import { ASK, MAX_GAMES, MAX_ORDERS, MAX_POINTS, UPDATE, changeOf, difference, isParty, newGame, newPlayer, patched, snapshot, type Ask } from './model';
import type { Referee, Rules } from './rules';

export const CALLED_OFF = 'Called off';
/** Seconds that a finished party game stays on screen. */ const RESULTS = 25;
/** Slack for the host's view of where people are: everybody is seen up to half a second late (metres). */ const NEAR = 5, TOUCH = 9;

export class Games implements Referee {
  readonly all = new Map<string, NetGame>(); readonly memo = new Map<string, number>(); ball: Referee['ball'] = null; private sent = new Map<string, NetGame>(); private listeners = new Set<(g: NetGame, c: GameChange) => void>(); private budgets = new Map<string, Bucket>(); private classic: Classic;
  private lastTick: number; private flushAt = 0; private doubtful = new Set<string>(); private doubtUntil = 0; private syncAt = 0;
  constructor(readonly c: Context, private shared: () => number, private rules: Record<PartyKind, Rules>) { this.lastTick = shared(); this.classic = new Classic(c, this); }

  /** We asked for a game that is not possible where we are. */ onRefused: (kind: PartyKind) => void = () => {};

  api(): NetGamesApi {
    const ask = (a: Partial<Ask> & { op: Ask['op'] }) => this.request(a);
    return { all: this.all, on: cb => { this.listeners.add(cb); return () => this.listeners.delete(cb); },
      race: (points, o = {}) => ask({ op: 'race', points: points.slice(0, MAX_POINTS), ...o }), tag: (at, o = {}) => ask({ op: 'tag', x: at.x, z: at.z, ...o }), delivery: (orders, o = {}) => ask({ op: 'delivery', orders: orders.slice(0, MAX_ORDERS), ...o } as Partial<Ask> & { op: 'delivery' }),
      open: (kind, o = {}) => ask({ op: 'open', kind, ...o }), go: id => ask({ op: 'go', id }), join: id => ask({ op: 'join', id }), quit: id => ask({ op: 'quit', id }), cancel: id => ask({ op: 'cancel', id }), takeOrder: (id, n) => ask({ op: 'take', id, n }), deliverOrder: (id, n) => ask({ op: 'deliver', id, n }) };
  }
  private tell(g: NetGame, change: GameChange) { for (const f of [...this.listeners]) try { f(g, change); } catch (e) { console.error('[net games]', e); } }
  private get host() { return this.c.session.isHost; }
  get now() { return this.shared(); }
  /** The party game that is open or running. */ get party(): NetGame | undefined { for (const g of this.all.values()) if (isParty(g.kind) && g.state !== 'done') return g; return undefined; }
  titleOf(k: PartyKind) { return this.rules[k].title; }
  ruleOf(g: NetGame): Rules | undefined { return isParty(g.kind) ? this.rules[g.kind] : undefined; }

  // ───────────── messages ─────────────
  request(a: Partial<Ask> & { op: Ask['op'] }) { if (this.host) { const q = ASK(a); if (q) this.apply(this.c.selfId, q); } else this.c.json(Msg.Game, a, this.c.session.hostId); }
  receive(from: string, msg: Uint8Array) {
    if (this.host) {
      let b = this.budgets.get(from); if (!b) this.budgets.set(from, (b = new Bucket(8, 24, this.c.now()))); if (!b.take(1, this.c.now())) return;
      const a = readJson(msg, ASK, 8192); if (a) this.apply(from, a); else this.c.mesh.punish(from, 2); return;
    }
    if (from !== this.c.session.hostId) return; const u = readJson(msg, UPDATE, 24_000); if (!u) return this.c.mesh.punish(from, 2);
    if (u.no) return this.onRefused(u.no); if (u.del) { const g = this.all.get(u.del); if (g) { this.all.delete(u.del); this.tell(g, 'gone'); } }
    if (u.set) { this.doubtful.delete(u.set.id); if (this.all.has(u.set.id) || this.all.size < MAX_GAMES) this.accept(u.set); }
    if (u.id) {
      const old = this.all.get(u.id), next = old && old.rev + 1 === u.rev && !this.doubtful.has(u.id) ? patched(old, u.rev, u.g, u.p) : undefined; if (next) return this.accept(next); if (old && u.rev <= old.rev && !this.doubtful.has(u.id)) return;
      if (this.c.now() - this.syncAt > 700) { this.syncAt = this.c.now(); this.request({ op: 'sync', id: u.id }); } // we missed something: ask for the whole
    }
  }
  private accept(g: NetGame) { const old = this.all.get(g.id); this.all.set(g.id, g); this.tell(g, changeOf(old, g)); }

  /** Host only: bring a new player up to date. */
  sendAll(to: string) { for (const g of this.all.values()) this.c.json(Msg.Game, { set: this.sent.get(g.id) ?? this.keep(g) }, to); }
  /** Another player, or we ourselves, took over as host. */
  hostChanged(self: boolean) {
    this.lastTick = this.shared(); if (self) { this.doubtful.clear(); for (const g of this.all.values()) { g.rev++; this.c.json(Msg.Game, { set: this.keep(g) }); } }
    else { this.sent.clear(); this.urgent.clear(); this.doubtful = new Set(this.all.keys()); this.doubtUntil = this.c.now() + 6000; } // the new host confirms them, or they are gone
  }
  private keep(g: NetGame) { const s = snapshot(g); this.sent.set(g.id, s); return s; }
  /** Send what changed. Several small changes within a tenth of a second travel together. */
  publish(g: NetGame) { const old = this.sent.get(g.id); if (!old || old.state !== g.state) this.flush(g); else this.urgent.add(g.id); }
  private urgent = new Set<string>();
  private flush(g: NetGame) {
    this.urgent.delete(g.id); const old = this.sent.get(g.id); if (!old) { this.c.json(Msg.Game, { set: this.keep(g) }); return this.tell(g, 'new'); }
    const next = snapshot(g), d = difference(old, next); if (!Object.keys(d.g).length && !Object.keys(d.p).length) return;
    next.rev = ++g.rev; this.sent.set(g.id, next); this.c.json(Msg.Game, { id: g.id, rev: g.rev, ...d }); this.tell(g, changeOf(old, next));
  }
  remove(g: NetGame) {
    this.all.delete(g.id); this.sent.delete(g.id); this.urgent.delete(g.id); this.c.json(Msg.Game, { del: g.id }); this.tell(g, 'gone');
    if (g.veh) { const e = this.c.entities.all.get(g.veh); if (e && e.owner === this.c.selfId && !asVehicle(e)?.occupants.some(Boolean)) this.c.entities.removeOwn(e); }
  }
  finish(g: NetGame, note = '') { g.state = 'done'; g.phase = 'over'; g.endAt = this.shared(); g.note = note; this.publish(g); }
  phase(g: NetGame, name: string, seconds: number) { g.phase = name; g.phaseEnd = this.shared() + seconds; }

  // ───────────── what the referee sees ─────────────
  at(id: string) { if (id === this.c.selfId) { const p = this.c.g.player.pos; return { x: p.x, z: p.z }; } const f = this.c.focus.get(id); return f ? { x: f.x, z: f.z } : null; }
  near(id: string, x: number, z: number, d: number) { return this.c.distance(id, x, z) <= d + NEAR; }
  touching(a: string, b: string) { const p = this.at(a); return !!p && this.c.distance(b, p.x, p.z) <= TOUCH; }
  field(use: FieldUse, id: string): NetGameField | null { const p = this.at(id) ?? this.c.g.player.pos; const f = nearestField(this.c.g.map, use, p.x, p.z), r = (n: number) => Math.round(n * 100) / 100; return f && { name: f.name, x: r(f.x), z: r(f.z), h: r(f.h), l: r(f.l), w: r(f.w) }; } // rounded as it is sent, so everybody has exactly the same field

  // ───────────── requests ─────────────
  private apply(from: string, a: Ask) {
    if (a.op === 'race' || a.op === 'tag' || a.op === 'delivery') return this.classic.open(from, a, a.op); if (a.op === 'open') return this.open(from, a);
    const g = this.all.get(a.id); if (a.op === 'sync') { this.c.json(Msg.Game, g ? { set: this.sent.get(g.id) ?? this.keep(g) } : { del: a.id }, from); return; }
    if (!g || g.state === 'done') return; const p = g.players[from], rules = this.ruleOf(g), starter = from === g.by || from === this.c.selfId;
    if (a.op === 'cancel') { if (starter) { if (rules && g.state === 'running') this.finish(g, CALLED_OFF); else this.remove(g); } }
    else if (a.op === 'join') { if (!p && (rules || this.classic.mayJoin(g))) { g.players[from] = newPlayer(); if (rules && g.state === 'running') rules.join?.(this, g, from); this.publish(g); } }
    else if (a.op === 'quit') { if (p) this.dropPlayer(g, from); }
    else if (a.op === 'go') { if (rules && starter && g.state === 'lobby' && Object.keys(g.players).length > 1) { g.startAt = Math.min(g.startAt, this.shared() + 3); this.publish(g); } }
    else if (a.op === 'act') { if (p && rules && g.state === 'running') rules.act?.(this, g, from, a); }
    else if (!rules) this.classic.act(from, a, g);
  }
  private open(from: string, a: Ask) {
    const rules = this.rules[a.kind]; if (!rules || this.party) return; for (const o of [...this.all.values()]) if (o.state === 'done') this.remove(o); if (this.all.size >= MAX_GAMES) return;
    const g = newGame(a.kind, from, rules.title); g.players[from] = newPlayer(); if (rules.setup && !rules.setup(this, g, from)) { if (from === this.c.selfId) this.onRefused(a.kind); else this.c.json(Msg.Game, { no: a.kind }, from); return; } this.memo.clear(); g.startAt = this.shared() + (a.countdown || rules.lobby); this.all.set(g.id, g); this.publish(g);
  }
  private dropPlayer(g: NetGame, id: string) {
    delete g.players[id]; const n = Object.keys(g.players).length, rules = this.ruleOf(g); if (!n) return this.remove(g);
    if (rules && g.state === 'running') { if (n < 2) return this.finish(g, 'Everybody else has left'); rules.leave?.(this, g, id); } if (g.state !== 'done') this.publish(g);
  }

  // ───────────── time ─────────────
  /** About ten times per second. */
  tick() {
    const now = this.shared(), dt = Math.max(0, Math.min(2, now - this.lastTick)), flush = now - this.flushAt > .5 || now < this.flushAt; this.lastTick = now; if (flush) this.flushAt = now;
    if (!this.host && this.doubtful.size && this.c.now() > this.doubtUntil) { for (const id of this.doubtful) { const g = this.all.get(id); if (g && this.all.delete(id)) this.tell(g, 'gone'); } this.doubtful.clear(); }
    for (const g of [...this.all.values()]) {
      const rules = this.ruleOf(g); if (!rules) { this.classic.follow(g); if (this.host) { this.classic.run(g, dt); if (this.urgent.has(g.id) && this.all.has(g.id)) this.flush(g); } continue; }
      if (this.host) { this.referee(g, rules, now, dt); if ((flush || this.urgent.has(g.id)) && this.all.has(g.id)) this.flush(g); }
    }
  }
  private referee(g: NetGame, rules: Rules, now: number, dt: number) {
    if (g.state === 'done') { if (now > g.endAt + RESULTS) this.remove(g); return; }
    for (const id of Object.keys(g.players)) if (!this.c.session.members.has(id)) { this.dropPlayer(g, id); if (!this.all.has(g.id) || (g.state as string) === 'done') return; }
    if (g.state === 'lobby') { if (now < g.startAt) return; if (Object.keys(g.players).length < 2) return this.finish(g, 'Nobody else joined'); g.state = 'running'; rules.start(this, g); return this.publish(g); }
    if (g.phaseEnd && now >= g.phaseEnd) { rules.timeout(this, g); if ((g.state as string) !== 'done') this.publish(g); return; }
    rules.tick?.(this, g, dt);
  }
}
