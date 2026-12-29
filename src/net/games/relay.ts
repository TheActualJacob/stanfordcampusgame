/** Relay delivery: one parcel per team, a new rider and another kind of vehicle on every leg, along real streets and paths. */
import * as THREE from 'three';
import { MASK, type MapData } from '../../core/mapdata';
import { isQuiet } from '../../core/quiet';
import type { Vehicle } from '../../core/types';
import type { NetGame } from '../api';
import { driving, type Kit, type Play } from './kit';
import { lineUp, makeTeams, set, smallerTeam, type Referee, type Rules } from './rules';
import { TEAM } from './stage';

export const RELAY = { ready: 6, time: 600, /** the other team may finish within this time */ rest: 45, leg: [220, 520], hand: 7, place: 14, finish: 12 };
/** One kind per leg; five or six riders in a team get five or six legs. */
export const RIDES = [{ spec: 'bicycle', by: 'by bike' }, { spec: 'golfcart', by: 'by golf cart' }, { spec: 'scooter', by: 'by scooter' }, { spec: 'motorcycle', by: 'by motorcycle' }, { spec: 'ebike', by: 'by e-bike' }, { spec: 'utility', by: 'by utility cart' }] as const;
/** Streets and campus paths, no steps. */ const STREETS = MASK.bike;

/** Where the legs start, and the finish: evenly spread along a route through town. Null if the streets around here do not allow it. */
export function route(map: MapData, from: { x: number; z: number }, legs: number, turn = 0): [number, number][] | null {
  const [lo, hi] = RELAY.leg;
  for (const far of [.62, .8, .5, .95, .4]) for (let k = 0; k < 12; k++) {
    const a = turn + (k * Math.PI) / 6, d = ((lo + hi) / 2) * legs * far, x = from.x + Math.cos(a) * d, z = from.z + Math.sin(a) * d; if (!map.inWorld(x, z, 120)) continue; const p = map.findPath(from, { x, z }, STREETS); if (!p || p.len < lo * legs || p.len > hi * legs) continue;
    let quiet = false; for (let i = 0; i < p.pts.length; i += 2) if (isQuiet(p.pts[i], p.pts[i + 1], 25)) quiet = true; if (quiet) continue;
    const step = p.len / legs, out: [number, number][] = []; for (let i = 0; i <= legs; i++) { const at = stop(map, p.pts, p.len, i * step); if (!at) break; out.push(at); }
    // A route that doubles back would bring the next stop into view of the last one.
    if (out.length === legs + 1 && !out.some((q, i) => i > 0 && Math.hypot(q[0] - out[i - 1][0], q[1] - out[i - 1][1]) < step * .4)) return out;
  } return null;
}

/** A place to wait near this distance along a route: not under a roof, with room on both sides. */
function stop(map: MapData, pts: ArrayLike<number>, len: number, along: number): [number, number] | null {
  for (const off of [0, 12, -12, 24, -24, 36, -36]) {
    let left = Math.max(1, Math.min(len - 1, along + off)); for (let i = 2; i < pts.length; i += 2) {
      const dx = pts[i] - pts[i - 2], dz = pts[i + 1] - pts[i - 1], s = Math.hypot(dx, dz); if (left > s) { left -= s; continue; } if (!s) continue; const x = pts[i - 2] + (dx / s) * left, z = pts[i - 1] + (dz / s) * left; if ([0, 3, -3].some(o => map.buildingAt(x - (dz / s) * o, z + (dx / s) * o))) break; return [Math.round(x * 10) / 10, Math.round(z * 10) / 10];
    }
  } return null;
}

// `teams[t]` counts the legs a team has finished, `step` holds the legs of a player as bits, `items[t]` is the parcel, `goal` the team that arrived first plus one.
const legsOf = (g: NetGame) => g.points.length - 1, has = (g: NetGame, id: string, leg: number) => !!(g.players[id].step & (1 << leg)), mates = (g: NetGame, t: number) => Object.keys(g.players).filter(id => g.players[id].team === t);
export const riderOf = (g: NetGame, t: number, leg: number) => mates(g, t).find(id => has(g, id, leg)) ?? '';
/** The next leg this player has to ride, or -1. */ export function nextLeg(g: NetGame, id: string): number { const p = g.players[id]; if (!p || p.team < 0) return -1; for (let i = g.teams[p.team]; i < legsOf(g); i++) if (has(g, id, i)) return i; return -1; }
const ahead = (g: NetGame, id: string) => { let n = 0; for (let i = g.teams[g.players[id].team]; i < legsOf(g); i++) if (has(g, id, i)) n++; return n; };
/** Every leg that is still to come needs a rider: those with the least to do get what nobody has. */
function deal(r: Referee, g: NetGame) {
  for (const t of [0, 1]) for (let i = g.teams[t]; i < legsOf(g); i++) if (!riderOf(g, t, i)) { const id = lineUp(r, g).filter(x => g.players[x].team === t).sort((a, b) => ahead(g, a) - ahead(g, b))[0]; if (id) g.players[id].step |= 1 << i; }
  for (const f of g.items) if (g.teams[f.team] < legsOf(g) && !g.players[f.by]) f.by = riderOf(g, f.team, g.teams[f.team]);
}
function arrived(r: Referee, g: NetGame, t: number) {
  const now = r.now, first = !g.goal; if (first) g.goal = t + 1; g.items[t].by = ''; g.items[t].home = true; g.items[t].since = now; if (first) for (const id of mates(g, t)) g.players[id].score += 2; const others = mates(g, 1 - t).length;
  if (!others) return r.finish(g, `Delivered in ${clock(now - g.startAt)}`); if (!first || g.items[1 - t].home) return decided(r, g); g.phaseEnd = Math.min(g.phaseEnd, now + RELAY.rest);
}
/** The faster team counts one more, so that it leads the table. */ const decided = (r: Referee, g: NetGame) => { g.teams[g.goal - 1]++; r.finish(g, `${TEAM[g.goal - 1].name} was faster`); };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const relayRules: Rules = {
  title: 'Relay delivery', about: 'One parcel, a new rider and another vehicle on every leg. Two teams from four players on.', lobby: 25, teams: true,
  setup(r, g, by) { const p = r.at(by); if (!p) return false; const turn = Math.random() * 6; if (!route(r.c.g.map, p, 4, turn)) return false; g.x = p.x; g.z = p.z; g.goal = turn; return true; }, // the number of legs depends on how many come
  start(r, g) {
    const n = Object.keys(g.players).length; if (n > 3) makeTeams(r, g); else for (const id in g.players) g.players[id].team = 0; const want = Math.max(4, Math.min(6, Math.ceil(n / 2))); for (const k of [want, 5, 4]) if (!g.points.length) g.points = route(r.c.g.map, { x: g.x, z: g.z }, k, g.goal) ?? []; const legs = g.points.length - 1; g.goal = 0; if (!g.points.length) return r.finish(g, 'No route from here');
    for (const t of n > 3 ? [0, 1] : [0]) { const riders = lineUp(r, g).filter(id => g.players[id].team === t); for (let i = 0; i < legs; i++) g.players[riders[i % riders.length]].step |= 1 << i; g.items.push({ team: t, x: g.points[0][0], z: g.points[0][1], by: riders[0], home: false, since: r.now }); } r.phase(g, 'ready', RELAY.ready + 3);
  },
  timeout(r, g) { if (g.phase === 'ready') { g.startAt = r.now; r.phase(g, 'play', RELAY.time); } else if (g.goal) decided(r, g); else r.finish(g, 'Too late'); },
  act(r, g, from, a) {
    const me = g.players[from], t = me.team, f = g.items[t], leg = g.teams[t]; if (g.phase !== 'play' || !f || leg >= legsOf(g)) return; const end = g.points[leg + 1];
    if (a.what === 'hand') { // the carrier or the next rider reports it, whoever sees it first
      const next = riderOf(g, t, leg + 1); if (leg + 1 >= legsOf(g) || !next || (from !== f.by && from !== next) || !r.near(f.by, end[0], end[1], RELAY.place) || (next !== f.by && !r.touching(f.by, next))) return; g.players[f.by].score++; g.teams[t]++; f.by = next; f.since = r.now; f.x = end[0]; f.z = end[1];
    } else if (a.what === 'deliver') { if (leg !== legsOf(g) - 1 || from !== f.by || !r.near(from, end[0], end[1], RELAY.finish)) return; me.score++; g.teams[t]++; arrived(r, g, t); if ((g.state as string) === 'done') return; }
    else return; r.publish(g);
  },
  join(r, g, id) {
    const p = g.players[id]; p.team = g.items.length > 1 ? smallerTeam(g, id) : 0; set(g, id, '', r.now); const t = p.team; // takes a leg from whoever has the most left, but none that is about to begin
    let from = '', most = 1; for (const x of mates(g, t)) if (x !== id && ahead(g, x) > most) { most = ahead(g, x); from = x; } if (from) for (let i = legsOf(g) - 1; i > g.teams[t] + 1; i--) if (has(g, from, i)) { g.players[from].step &= ~(1 << i); p.step |= 1 << i; break; }
  },
  leave(r, g) { for (const t of g.items.length > 1 ? [0, 1] : [0]) if (!mates(g, t).length) { const id = lineUp(r, g).filter(x => !g.items.some(i => i.by === x)).at(-1) ?? lineUp(r, g).at(-1)!; g.players[id].team = t; g.players[id].step = 0; } deal(r, g); },
};

export class RelayPlay implements Play {
  private ride: { v: Vehicle; leg: number } | null = null; private going = false; private boxes: THREE.Object3D[] = []; private blip: ReturnType<Kit['g']['ui']['blip']> | null = null; private bearer = ''; private lostFor = 0; private done = -1;
  constructor(private k: Kit) {}
  private heading(leg: number): number { const { points } = this.k.game, [x, z] = points[leg], to = points[leg + 1] ?? points[leg], e = this.k.g.map.nearestEdge(x, z, STREETS, 30), a = Math.atan2(to[1] - z, to[0] - x); return e && Math.cos(e.heading - a) < 0 ? e.heading + Math.PI : (e?.heading ?? a); }
  /** Beside the road, one side per team. */ private spot(leg: number, team: number) { const [x, z] = this.k.game.points[leg], h = this.heading(leg), s = team ? -2.2 : 2.2; return { x: x - Math.sin(h) * s, z: z + Math.cos(h) * s, h }; }
  begin() {
    const { k } = this, s = k.stage, g = k.game; g.points.forEach(([x, z], i) => { s.pad(x, z, i === g.points.length - 1 ? 6 : 4.5, i === g.points.length - 1 ? 0xe4472e : 0xf2b134); });
    for (const f of g.items) { const o = new THREE.Group(), b = s.mesh(s.shape(new THREE.BoxGeometry(.42, .34, .42)), s.paint(0xc89a62), o); b.position.y = .17; const tape = s.mesh(s.shape(new THREE.BoxGeometry(.43, .345, .09)), s.paint(TEAM[f.team].color), o); tape.position.y = .17; s.root.add(o); this.boxes.push(o); }
  }
  mine(joined: boolean) { if (joined) void this.goTo(nextLeg(this.k.game, this.k.selfId)); else this.putAway(); }
  phase() {
    const { k } = this, g = k.game, me = k.me; if (!me) return; const leg = nextLeg(g, k.selfId);
    if (g.phase === 'ready') { void this.goTo(leg); k.g.ui.big(leg === 0 ? 'You start' : leg > 0 ? `You ride leg ${leg + 1}` : 'Relay delivery', leg === 0 ? `${cap(RIDES[0].by)} to the next rider` : leg > 0 ? `${cap(RIDES[leg % RIDES.length].by)}. Wait here for the parcel` : 'All legs have a rider. Cheer them on', 'info'); } else if (g.phase === 'play' && leg === 0) { k.g.audio.play('countdown.go'); k.g.ui.big('Go'); }
  }
  rule() { const { k } = this, leg = nextLeg(k.game, k.selfId); return leg < 0 ? null : `${leg ? 'Wait for the parcel, then take it' : 'Take the parcel'} to the ${leg === legsOf(k.game) - 1 ? 'red ring' : 'next rider'}. ${driving(k.g)}`; }
  /** To the start of a leg, with the vehicle for it. */
  private async goTo(leg: number) {
    const { k } = this, me = k.me; if (leg < 0 || !me || this.going || this.ride?.leg === leg) return; this.going = true;
    try {
      const at = this.spot(leg, me.team), near = k.distance(at.x, at.z) < 45; this.drop(); if (!near || k.game.phase === 'ready') { if (!(await k.travel(at.x + Math.sin(at.h) * 1.4, at.z - Math.cos(at.h) * 1.4, at.h)) || !k.me) return; }
      const spec = RIDES[leg % RIDES.length].spec, v = k.g.vehicles.spawn(k.g.vehicles.specs[spec] ? spec : 'bicycle', { x: at.x, y: k.stage.ground(at.x, at.z), z: at.z }, at.h, { role: 'player', color: TEAM[me.team].color, netId: `pg:${k.game.id}:${k.selfId}${leg}` }); v.data.netLock = v.data.netImportant = true; this.ride = { v, leg }; this.lostFor = 0; if (k.c.me) await k.g.characters.board(k.c.me, v, 0, { instant: true, force: true });
    } finally { this.going = false; }
  }
  private drop() { const r = this.ride, { k } = this; this.ride = null; if (!r || !k.g.vehicles.all.has(r.v)) return; if (k.c.me?.vehicle === r.v) void k.g.characters.alight(k.c.me, { instant: true }); k.g.vehicles.remove(r.v); }
  private putAway() { this.k.hold(false); this.drop(); this.blip?.remove(); this.blip = null; }

  tick() {
    const { k } = this, g = k.game, me = k.me; if (!me) return; k.hold(g.phase === 'ready'); const f = g.items[me.team], leg = g.teams[me.team], legs = legsOf(g), mine = f?.by === k.selfId, next = nextLeg(g, k.selfId); if (!f) return;
    if (f.by !== this.bearer) { this.bearer = f.by; if (mine && leg > 0) { k.g.ui.big('You have the parcel', leg === legs - 1 ? 'Last leg, to the red ring' : `${cap(RIDES[leg % RIDES.length].by)} to the next rider`, 'info'); k.g.audio.play('pickup'); } else if (f.by && g.phase === 'play') k.g.ui.notify(`${k.name(f.by)} ${f.by === k.selfId ? 'have' : 'has'} the parcel, leg ${leg + 1} of ${legs}.`); }
    // On to our next leg: at once when we wait for it, a moment after handing over, and on the spot when the parcel stays with us.
    if (next >= 0 && this.ride?.leg !== next && (mine || !this.ride || this.ride.leg < leg)) { if (this.done < 0) this.done = k.now; if (mine || k.now - this.done > 2) { this.done = -1; void this.goTo(next); } } else this.done = -1;
    if (g.phase === 'play') {
      const [x, z] = g.points[Math.min(leg + 1, legs)], then = riderOf(g, me.team, leg + 1);
      if (mine && leg === legs - 1) { if (k.distance(x, z) < RELAY.finish) k.act('deliver', '', leg); }
      else if (leg < legs - 1 && (mine || then === k.selfId)) { const a = k.person(f.by), b = k.person(then); if (a && b && k.distance(x, z) < RELAY.place + (mine ? 0 : 10) && (a === b || Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) < RELAY.hand)) k.act('hand', '', leg); }
      if (mine) this.keepRide();
    }
    // A route for whoever carries it, the parcel itself for everybody else.
    const p = mine ? null : k.person(f.by)?.pos, goal = g.points[Math.min(leg + 1, legs)], b = mine || !p ? { x: goal[0], z: goal[1] } : { x: p.x, z: p.z }; if (this.blip) this.blip.update({ pos: b, route: mine, label: mine ? 'Next stop' : 'The parcel' }); else this.blip = k.g.ui.blip({ id: 'net-relay', pos: b, icon: 'bag', color: TEAM[me.team].css, label: mine ? 'Next stop' : 'The parcel', edge: true, route: mine });
    const two = g.items.length > 1; k.stat(two ? `${TEAM[0].name} leg ${Math.min(g.teams[0] + 1, legs)}, ${TEAM[1].name} leg ${Math.min(g.teams[1] + 1, legs)}` : `Leg ${Math.min(leg + 1, legs)} of ${legs}`, g.phase === 'ready' ? k.clock() : g.goal ? k.clock() : clock(k.now - g.startAt), leg / legs, !!g.goal && g.goal - 1 !== me.team);
  }
  /** The carrier uses the vehicle of this leg. If it is lost, another one stands next to them. */
  private keepRide() {
    const { k } = this, r = this.ride, me = k.c.me; if (!r || !me || this.going) return; if (me.vehicle && me.vehicle !== r.v) { void k.g.characters.alight(me, { instant: true }); k.g.ui.notify(`This leg goes ${RIDES[r.leg % RIDES.length].by}.`); return; }
    const gone = !k.g.vehicles.all.has(r.v) || r.v.wrecked, far = !me.vehicle && Math.hypot(r.v.pos.x - me.pos.x, r.v.pos.z - me.pos.z) > 30, over = 1 - 2 * (r.v.quat.x ** 2 + r.v.quat.z ** 2) < .4 && r.v.spec.seats[0].pose !== 'bike' && r.v.spec.seats[0].pose !== 'stand' && r.v.spec.seats[0].pose !== 'moto'; this.lostFor = gone || far || over ? this.lostFor + 1 : 0; if (this.lostFor < 25) return; this.lostFor = 0;
    if (over && !gone && !far) return r.v.flip(); const e = k.g.map.nearestEdge(me.pos.x, me.pos.z, STREETS, 40), x = e?.x ?? me.pos.x + 2, z = e?.z ?? me.pos.z; if (gone) { this.ride = null; void this.goTo(r.leg); } else r.v.teleport(new THREE.Vector3(x, k.stage.ground(x, z), z), e?.heading ?? me.heading);
  }
  fixed() { if (this.k.game.phase === 'ready') this.k.park(this.ride?.v); }
  frame(dt: number) {
    const { k } = this, g = k.game; g.items.forEach((f, i) => { const o = this.boxes[i], p = f.by ? k.person(f.by) : null; if (!o) return; if (p) { p.object.getWorldPosition(at); const h = p.vehicle?.heading ?? p.heading; at.x -= Math.cos(h) * .3; at.z -= Math.sin(h) * .3; at.y += p.vehicle ? .75 : .95; } else at.set(f.x, k.stage.ground(f.x, f.z), f.z); if (o.position.distanceToSquared(at) < 1.5) o.position.copy(at); else o.position.lerp(at, 1 - Math.exp(-dt * 11)); });
  }
  end() { this.putAway(); }
}
const at = new THREE.Vector3(), cap = (s: string) => s[0].toUpperCase() + s.slice(1);
