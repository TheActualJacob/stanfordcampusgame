/**
 * Session games: shared races, tag with a golden bike, co-op deliveries. Host-authoritative: players send requests, the
 * host checks and applies them and broadcasts the whole (small) game. No money moves here; gameplay pays its own player.
 */
import type { GameChange, NetGame, NetGamesApi } from './api';
import type { Context } from './context';
import { asVehicle } from './entities';
import { PLAYER_ID } from './code';
import { NET_ID } from './codec';
import { Bucket, Msg, bool, cleanChat, int, list, num, obj, oneOf, opt, packJson, readJson, str, type Infer } from './wire';

const MAX_GAMES = 6, MAX_POINTS = 48, MAX_ORDERS = 24, REACH = 16, GOLD = 0xffc83d;
const point = (v: unknown) => { const a = list(num(-2800, 2800), 2)(v); return a && a.length === 2 ? (a as [number, number]) : undefined; };
const order = obj({ x: num(-2800, 2800), z: num(-2800, 2800), label: str(80), by: str(8), done: bool });
const scores = (v: unknown) => {
  if (!v || typeof v !== 'object' || Object.keys(v).length > 16) return undefined; const out: NetGame['players'] = {}, one = obj({ score: num(0, 1e6), step: int(0, MAX_POINTS), finished: num(0, 1e12) });
  for (const [k, x] of Object.entries(v)) { const s = one(x); if (!s || !PLAYER_ID.test(k)) return undefined; out[k] = s; } return out;
};
const GAME = obj({ id: str(16, /^[a-z0-9]+$/), kind: oneOf('race', 'tag', 'delivery'), by: str(8, PLAYER_ID), title: str(120), state: oneOf('lobby', 'running', 'done'), startAt: num(0, 1e12), endAt: num(0, 1e12), players: scores, points: list(point, MAX_POINTS), orders: list(order, MAX_ORDERS), veh: str(40), holder: str(8), x: num(-2800, 2800), z: num(-2800, 2800), goal: num(0, 3600) });
const ASK = obj({
  op: oneOf('race', 'tag', 'delivery', 'join', 'quit', 'cancel', 'step', 'take', 'deliver'), id: opt(str(16), ''), title: opt(str(120), ''), points: opt(list(point, MAX_POINTS), []), orders: opt(list(obj({ x: num(-2800, 2800), z: num(-2800, 2800), label: str(80) }), MAX_ORDERS), []),
  x: opt(num(-2800, 2800), 0), z: opt(num(-2800, 2800), 0), n: opt(int(0, MAX_POINTS), 0), countdown: opt(num(3, 120), 15), seconds: opt(num(20, 3600), 600), goal: opt(num(5, 1800), 60),
});
type Ask = Infer<typeof ASK>;
const UPDATE = obj({ set: opt(GAME as (v: unknown) => NetGame | undefined, null as unknown as NetGame), del: opt(str(16), '') });

export class Games {
  readonly all = new Map<string, NetGame>(); private listeners = new Set<(g: NetGame, c: GameChange) => void>(); private budgets = new Map<string, Bucket>(); private lastTick: number; private lostSince = 0; private sentAt = 0; private askedStep = 0;
  constructor(private c: Context, private shared: () => number) { this.lastTick = shared(); }

  api(): NetGamesApi {
    const ask = (a: Partial<Ask> & { op: Ask['op'] }) => this.request(a);
    return { all: this.all, on: cb => { this.listeners.add(cb); return () => this.listeners.delete(cb); },
      race: (points, o = {}) => ask({ op: 'race', points: points.slice(0, MAX_POINTS), ...o }), tag: (at, o = {}) => ask({ op: 'tag', x: at.x, z: at.z, ...o }), delivery: (orders, o = {}) => ask({ op: 'delivery', orders: orders.slice(0, MAX_ORDERS), ...o }),
      join: id => ask({ op: 'join', id }), quit: id => ask({ op: 'quit', id }), cancel: id => ask({ op: 'cancel', id }), takeOrder: (id, n) => ask({ op: 'take', id, n }), deliverOrder: (id, n) => ask({ op: 'deliver', id, n }) };
  }
  private tell(g: NetGame, change: GameChange) { for (const f of [...this.listeners]) try { f(g, change); } catch (e) { console.error('[net games]', e); } }
  private get host() { return this.c.session.isHost; }

  // ───────────── requests ─────────────
  private request(a: object) { if (this.host) { const q = ASK(a); if (q) this.apply(this.c.selfId, q); } else this.c.json(Msg.Game, a, this.c.session.hostId); }
  receive(from: string, msg: Uint8Array) {
    if (this.host) {
      let b = this.budgets.get(from); if (!b) this.budgets.set(from, (b = new Bucket(6, 20, this.c.now()))); if (!b.take(1, this.c.now())) return;
      const a = readJson(msg, ASK, 8192); if (a) this.apply(from, a); else this.c.mesh.punish(from, 2); return;
    }
    if (from !== this.c.session.hostId) return; const u = readJson(msg, UPDATE, 24_000); if (!u) return this.c.mesh.punish(from, 2);
    if (u.del) { const g = this.all.get(u.del); if (g) { this.all.delete(u.del); this.tell(g, 'gone'); } }
    if (u.set && (this.all.has(u.set.id) || this.all.size < MAX_GAMES)) { const old = this.all.get(u.set.id); u.set.title = cleanChat(u.set.title); for (const o of u.set.orders) o.label = cleanChat(o.label); if (u.set.veh && !NET_ID.test(u.set.veh)) u.set.veh = ''; this.all.set(u.set.id, u.set); this.tell(u.set, changeOf(old, u.set)); }
  }
  /** Host only: bring a new player up to date. */
  sendAll(to: string) { for (const g of this.all.values()) this.c.send(to, packJson(Msg.Game, { set: g })); }
  private publish(g: NetGame, change: GameChange) { this.c.json(Msg.Game, { set: g }); this.tell(g, change); }
  private remove(g: NetGame) { this.all.delete(g.id); this.c.json(Msg.Game, { del: g.id }); this.tell(g, 'gone'); if (g.veh) { const e = this.c.entities.all.get(g.veh); if (e && e.owner === this.c.selfId && !asVehicle(e)?.occupants.some(Boolean)) this.c.entities.removeOwn(e); } }

  // ───────────── host rules ─────────────
  private apply(from: string, a: Ask) {
    const now = this.shared(), blank = { score: 0, step: 0, finished: 0 }, g = this.all.get(a.id);
    if (a.op === 'race' || a.op === 'tag' || a.op === 'delivery') {
      if ([...this.all.values()].some(o => o.kind === a.op && o.state !== 'done') || (a.op === 'race' && !a.points.length) || (a.op === 'delivery' && !a.orders.length)) return;
      for (const o of [...this.all.values()]) if (o.state === 'done') this.remove(o); if (this.all.size >= MAX_GAMES) return;
      const wait = a.op === 'race' ? a.countdown : 0, title = cleanChat(a.title) || { race: 'Street race', tag: 'Golden bike', delivery: 'Group delivery' }[a.op];
      const n: NetGame = { id: Math.random().toString(36).slice(2, 10) || 'g', kind: a.op, by: from, title, state: wait ? 'lobby' : 'running', startAt: now + wait, endAt: now + wait + a.seconds, players: { [from]: { ...blank } }, points: a.points, orders: a.orders.map(o => ({ ...o, label: cleanChat(o.label), by: '', done: false })), veh: '', holder: '', x: a.x, z: a.z, goal: a.goal };
      if (a.op !== 'race') for (const id of this.c.session.members.keys()) n.players[id] = { ...blank };
      this.all.set(n.id, n); if (a.op === 'tag') this.spawnBike(n); return this.publish(n, 'new');
    }
    if (!g || g.state === 'done') return; const p = g.players[from];
    if (a.op === 'cancel') { if (from === g.by || from === this.c.selfId) this.remove(g); }
    else if (a.op === 'join') { if (!p && (g.state === 'lobby' || g.kind !== 'race')) { g.players[from] = { ...blank }; this.publish(g, 'players'); } }
    else if (a.op === 'quit') { if (p) { delete g.players[from]; if (Object.keys(g.players).length) this.publish(g, 'players'); else this.remove(g); } }
    else if (a.op === 'step') {
      const at = g.points[a.n - 1]; if (g.kind !== 'race' || g.state !== 'running' || !p || p.finished || a.n !== p.step + 1 || !at || this.c.distance(from, at[0], at[1]) > REACH * 5) return;
      p.step = a.n; if (p.step === g.points.length) { p.finished = now; p.score = +(now - g.startAt).toFixed(2); g.endAt = Math.min(g.endAt, now + 60); } // a minute for the rest of the field
      if (Object.values(g.players).every(q => q.finished)) this.finish(g); else this.publish(g, 'progress');
    } else if (a.op === 'take' || a.op === 'deliver') {
      const o = g.orders[a.n]; if (g.kind !== 'delivery' || !p || !o || o.done) return;
      if (a.op === 'take') { if (o.by) return; o.by = from; } else { if (o.by !== from || this.c.distance(from, o.x, o.z) > 40) return; o.done = true; p.score++; }
      if (g.orders.every(q => q.done)) this.finish(g); else this.publish(g, 'progress');
    }
  }
  private finish(g: NetGame) { g.state = 'done'; g.endAt = this.shared(); this.publish(g, 'done'); }
  private spawnBike(g: NetGame) {
    const { g: game } = this.c, y = game.physics.groundY(g.x, g.z) ?? game.map.height(g.x, g.z); if (!game.vehicles.specs.bicycle) return;
    const v = game.vehicles.spawn('bicycle', { x: g.x, y, z: g.z }, 0, { role: 'player', color: GOLD }); v.data.netImportant = true; g.veh = v.netId;
  }

  /** About five times per second. */
  tick() {
    const now = this.shared(), dt = Math.max(0, Math.min(2, now - this.lastTick)); this.lastTick = now;
    for (const g of [...this.all.values()]) {
      // The bike is relevant to everybody wherever it stands, no matter who simulates it at the moment.
      const e = g.veh ? this.c.entities.all.get(g.veh) : undefined; if (e?.ref) { asVehicle(e).data.netImportant = g.state === 'running'; g.x = e.ref.pos.x; g.z = e.ref.pos.z; }
      if (this.host) this.run(g, now, dt, !!e);
      if (g.kind === 'race' && g.state === 'running') this.checkpoints(g);
    }
  }
  private run(g: NetGame, now: number, dt: number, bike: boolean) {
    for (const id in g.players) if (!this.c.session.members.has(id) && g.kind === 'race' && !g.players[id].finished) { delete g.players[id]; if (!Object.keys(g.players).length) return this.remove(g); }
    if (g.state === 'lobby' && now >= g.startAt) { g.state = 'running'; return this.publish(g, 'start'); }
    if (g.state === 'done') { if (now > g.endAt + 60) this.remove(g); return; }
    if (g.state !== 'running') return; if (now > g.endAt) return this.finish(g); if (g.kind !== 'tag') return;
    const before = g.holder; g.holder = ''; const own = this.c.me?.vehicle; if (own?.netId === g.veh && own.driver === this.c.me) g.holder = this.c.selfId;
    for (const [id, a] of this.c.avatars) if (a.meta.kind === 'c' && a.meta.veh === g.veh && a.meta.seat === 0) g.holder = id;
    if (g.holder) { const p = (g.players[g.holder] ??= { score: 0, step: 0, finished: 0 }); p.score += dt; if (p.score >= g.goal) return this.finish(g); }
    if (bike) this.lostSince = now; else if (now - this.lostSince > 4) { this.spawnBike(g); this.lostSince = now; return this.publish(g, 'progress'); } // it left with its owner
    if (before !== g.holder || (g.holder && now - this.sentAt > 2)) { this.sentAt = now; this.publish(g, 'progress'); }
  }
  /** Our own progress in a race; the host double-checks the position. */
  private checkpoints(g: NetGame) {
    const p = g.players[this.c.selfId], at = p && !p.finished ? g.points[p.step] : undefined; if (!at || this.c.distance(this.c.selfId, at[0], at[1]) > REACH) return;
    const now = this.c.now(); if (now - this.askedStep < 300) return; this.askedStep = now; this.request({ op: 'step', id: g.id, n: p.step + 1 });
  }
}
function changeOf(old: NetGame | undefined, g: NetGame): GameChange {
  if (!old) return 'new'; if (old.state !== g.state) return g.state === 'done' ? 'done' : 'start';
  return Object.keys(old.players).length !== Object.keys(g.players).length ? 'players' : 'progress';
}
