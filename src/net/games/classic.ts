/**
 * The three activities that run alongside everything else: a race, the golden bike and group deliveries. No lobby screen,
 * no field, and one of each at a time. No money moves here; gameplay pays its own player.
 */
import type { NetGame } from '../api';
import type { Context } from '../context';
import { asVehicle } from '../entities';
import { cleanChat } from '../wire';
import { MAX_GAMES, newGame, newPlayer, type Ask } from './model';

const REACH = 16, GOLD = 0xffc83d, TITLES = { race: 'Street race', tag: 'Golden bike', delivery: 'Group delivery' };
export interface ClassicHost { readonly all: Map<string, NetGame>; readonly now: number; publish(g: NetGame): void; remove(g: NetGame): void; finish(g: NetGame): void; request(a: Partial<Ask> & { op: Ask['op'] }): void }

export class Classic {
  private lostSince = 0; private sentAt = 0; private askedStep = 0;
  constructor(private c: Context, private h: ClassicHost) {}

  open(from: string, a: Ask, kind: 'race' | 'tag' | 'delivery') {
    const { all, now } = this.h; if ([...all.values()].some(o => o.kind === kind && o.state !== 'done') || (kind === 'race' && !a.points.length) || (kind === 'delivery' && !a.orders.length)) return;
    for (const o of [...all.values()]) if (o.state === 'done') this.h.remove(o); if (all.size >= MAX_GAMES) return;
    const wait = kind === 'race' ? a.countdown || 15 : 0, g = newGame(kind, from, cleanChat(a.title) || TITLES[kind]);
    Object.assign(g, { state: wait ? 'lobby' : 'running', startAt: now + wait, endAt: now + wait + a.seconds, points: a.points, orders: a.orders.map(o => ({ ...o, label: cleanChat(o.label), by: '', done: false })), x: a.x, z: a.z, goal: a.goal } satisfies Partial<NetGame>);
    g.players[from] = newPlayer(); if (kind !== 'race') for (const id of this.c.session.members.keys()) g.players[id] = newPlayer();
    all.set(g.id, g); if (kind === 'tag') this.spawnBike(g); this.h.publish(g);
  }
  mayJoin(g: NetGame) { return g.state === 'lobby' || g.kind !== 'race'; }
  act(from: string, a: Ask, g: NetGame) {
    const now = this.h.now, p = g.players[from];
    if (a.op === 'step') {
      const at = g.points[a.n - 1]; if (g.kind !== 'race' || g.state !== 'running' || !p || p.finished || a.n !== p.step + 1 || !at || this.c.distance(from, at[0], at[1]) > REACH * 5) return;
      p.step = a.n; if (p.step === g.points.length) { p.finished = now; p.score = +(now - g.startAt).toFixed(2); g.endAt = Math.min(g.endAt, now + 60); } // a minute for the rest of the field
      if (Object.values(g.players).every(q => q.finished)) this.h.finish(g); else this.h.publish(g);
    } else if (a.op === 'take' || a.op === 'deliver') {
      const o = g.orders[a.n]; if (g.kind !== 'delivery' || !p || !o || o.done) return;
      if (a.op === 'take') { if (o.by) return; o.by = from; } else { if (o.by !== from || this.c.distance(from, o.x, o.z) > 40) return; o.done = true; p.score++; }
      if (g.orders.every(q => q.done)) this.h.finish(g); else this.h.publish(g);
    }
  }
  private spawnBike(g: NetGame) {
    const { g: game } = this.c, y = game.physics.groundY(g.x, g.z) ?? game.map.height(g.x, g.z); if (!game.vehicles.specs.bicycle) return;
    const v = game.vehicles.spawn('bicycle', { x: g.x, y, z: g.z }, 0, { role: 'player', color: GOLD }); v.data.netImportant = true; g.veh = v.netId;
  }

  /** On every client, about ten times per second. */
  follow(g: NetGame) {
    // The bike is relevant to everybody wherever it stands, no matter who simulates it at the moment.
    const e = g.veh ? this.c.entities.all.get(g.veh) : undefined; if (e?.ref) { asVehicle(e).data.netImportant = g.state === 'running'; g.x = e.ref.pos.x; g.z = e.ref.pos.z; }
    if (g.kind === 'race' && g.state === 'running') this.checkpoints(g);
  }
  /** On the host. */
  run(g: NetGame, dt: number) {
    const now = this.h.now, members = this.c.session.members;
    for (const id in g.players) if (!members.has(id) && g.kind === 'race' && !g.players[id].finished) { delete g.players[id]; if (!Object.keys(g.players).length) return this.h.remove(g); }
    if (g.state === 'lobby' && now >= g.startAt) { g.state = 'running'; return this.h.publish(g); }
    if (g.state === 'done') { if (now > g.endAt + 60) this.h.remove(g); return; }
    if (now > g.endAt) return this.h.finish(g); if (g.kind !== 'tag') return;
    const before = g.holder; g.holder = ''; const own = this.c.me?.vehicle; if (own?.netId === g.veh && own.driver === this.c.me) g.holder = this.c.selfId;
    for (const [id, a] of this.c.avatars) if (a.meta.kind === 'c' && a.meta.veh === g.veh && a.meta.seat === 0) g.holder = id;
    if (g.holder) { const p = (g.players[g.holder] ??= newPlayer()); p.score += dt; if (p.score >= g.goal) return this.h.finish(g); }
    if (this.c.entities.all.get(g.veh)) this.lostSince = now; else if (now - this.lostSince > 4) { this.spawnBike(g); this.lostSince = now; return this.h.publish(g); } // it left with its owner
    if (before !== g.holder || (g.holder && now - this.sentAt > 2)) { this.sentAt = now; this.h.publish(g); }
  }
  /** Our own progress in a race; the host double-checks the position. */
  private checkpoints(g: NetGame) {
    const p = g.players[this.c.selfId], at = p && !p.finished ? g.points[p.step] : undefined; if (!at || this.c.distance(this.c.selfId, at[0], at[1]) > REACH) return;
    const now = this.c.now(); if (now - this.askedStep < 300) return; this.askedStep = now; this.h.request({ op: 'step', id: g.id, n: p.step + 1 });
  }
}
