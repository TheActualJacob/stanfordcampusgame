/** A second bot that never teleports: it steers, brakes, runs and presses buttons through the input system like a careful player. Used to check that clocks can be beaten. */
import { MASK } from '../src/core/mapdata'; import type { Vehicle } from '../src/core/types'; import { posOf } from '../src/gameplay/engine/scene'; import { angDiff, dist, headingTo, type XZ } from '../src/gameplay/places'; import { Polyline } from '../src/gameplay/routes'; import { rng } from '../src/core/rng'; import type { Rig } from './gameplay.bot';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), TWO = /bicycle|ebike|scooter|skateboard|motorcycle/;
export interface Trip { stuck: number; driven: number; ran: number }
export interface DriverOpts { /** Top speed it dares, m/s. */ pace?: number; /** Honk at couriers, as the mission asks. */ honk?: boolean; /** Shaky hands: a seed for up to 5% random steering. */ noise?: number; /** Miss a corner: this many seconds into an escort, keep going straight for `run` seconds. */ lapse?: { at: number; run: number } }
export function driverBot(t: Rig, o: DriverOpts = {}) {
  const { g, input, gp } = t, trip: Trip = { stuck: 0, driven: 0, ran: 0 }, pace = o.pace ?? 17; let line: Polyline | null = null, s = 0, end: XZ = { x: 1e9, z: 1e9 }, wheels = false, age = 0, still = 0, back = 0, cool = 0, side = 1, dodge = 0, lane = 0; const last = { x: 0, z: 0 }, trail: XZ[] = [], shaky = o.noise === undefined ? null : rng('hands' + o.noise); let escort = 0;
  /** Where to drive. After a wrong turn the nearest road may only lead further away, so turning round and going back the way it came counts as a route too. */
  const route = (me: XZ, to: XZ, mask: number, driving: boolean): ArrayLike<number> => {
    const plan = (q: XZ) => g.map.findPath(q, to, mask, { oneway: false }), p = plan(me), d = dist(me, to); if (!driving || (p && p.len < d * 1.5 + 30)) return p?.pts ?? []; let best: ArrayLike<number> = p?.pts ?? [], len = p?.len ?? 1e9, back = 0;
    for (let i = trail.length - 1, at = me; i >= 0; at = trail[i--]) { back += dist(at, trail[i]); if (back + dist(trail[i], to) > len) break; if ((trail.length - i) % 3) continue; const q = plan(trail[i]); if (q && back + q.len + 15 < len) { len = back + q.len + 15; best = [...trail.slice(i).reverse().flatMap(w => [w.x, w.z]), ...q.pts]; } }
    return best;
  };
  const idle = () => { input.throttle = input.brake = input.moveX = input.moveY = 0; input.hold('sprint' as any, false); };
  /** Follow a route to `to`, slowing for bends. `r` = stop there. */
  const go = (to: XZ, r: number, stop: boolean, given?: Polyline, fast = pace) => {
    const v = g.player.vehicle, me = g.player.pos, d = dist(me, to); age += 0.05; if (given) { if (line !== given) { line = given; s = 0; end = to; } } else if (!line || wheels !== !!v || dist(end, to) > Math.max(8, Math.min(90, d * 0.4)) /* far away, stick to a plan: changing it every second leads nowhere */ || age > 25) { const mask = v ? (TWO.test(v.spec.cls) && v.spec.cls !== 'motorcycle' ? MASK.bike : MASK.drive) : MASK.all, p = d > 14 ? route(me, to, mask, !!v) : []; line = new Polyline([me.x, me.z, ...Array.from(p), to.x, to.z]); s = 0; end = { x: to.x, z: to.z }; wheels = !!v; age = 0; }
    const q = line.project(me.x, me.z, s - 4, s + 40); s = Math.max(s, q.s); if (q.dist > 25 && age > 3 && !given) line = null; if (!line) return;
    const moved = dist(me, last); last.x = me.x; last.z = me.z; if (moved < 0.02) still += 0.05; else still = 0;
    if (!v) { idle(); trip.ran += moved; if (d < r) return; const a = d < 6 ? to : line.at(s + 2.5); g.player.camera.yaw = headingTo(me, a); input.moveY = 1; input.hold('sprint' as any, d > 5); if (still > 1.2) { trip.stuck++; still = 0; input.tap('jump'); side = trip.stuck % 6 < 3 ? 1.35 : -1.35; dodge = 0.8 + (trip.stuck % 3) * 0.7; } if (dodge > 0 && (dodge -= 0.05) >= 0) { g.player.camera.yaw += side; if (dodge < 0.05) line = null; } return; }
    trip.driven += moved; const was = trail[trail.length - 1]; if (was && dist(was, me) > 30) trail.length = 0; if (!was || dist(was, me) > 4) { trail.push({ x: me.x, z: me.z }); if (trail.length > 60) trail.shift(); } const sp = v.speed, look = line.at(s + 4 + Math.max(0, sp) * 0.5); if (given) { const slow = [...g.vehicles.all].find(q => q !== v && dist(q.pos, me) < 15 && Math.abs(angDiff(v.heading, headingTo(me, q.pos))) < 0.5 && q.speed < fast); lane += ((slow ? 3.4 : 0) - lane) * (slow ? 0.12 : 0.02); const hx = look.heading; look.x += Math.sin(hx) * lane; look.z -= Math.cos(hx) * lane; } const err = angDiff(v.heading, headingTo(me, look)), h0 = line.at(s + 2).heading, bend = Math.max(Math.abs(angDiff(h0, line.at(s + 7 + sp * 0.8).heading)), Math.abs(angDiff(h0, line.at(s + 7 + sp * 1.6).heading)) * 0.8), left = line.len - s;
    const want = Math.min(fast, v.spec.topSpeed, bend > 0.25 ? Math.max(bend > 2 && TWO.test(v.spec.cls) ? 2.2 /* bikes brake hard for hairpins */ : 4.5, 15 - bend * 8) : 99, stop ? (d < r * 0.8 ? 0 : 2.5 + Math.max(0, left - r * 0.5) * 0.4) : 99); if (still > 2.5 && want > 1) { back = 1.4; still = 0; trip.stuck++; }
    if (back > 0) { back -= 0.05; input.throttle = 0; input.brake = 1; input.moveX = clamp(-err * 2, -1, 1); return; } input.moveX = clamp(err * 1.8, -1, 1); input.throttle = sp < want ? clamp((want - sp) / 3, 0.25, 1) : 0; input.brake = sp > want + 1.5 || want === 0 && sp > 0.4 ? clamp((sp - want) / 5, 0.2, 1) : 0;
  };
  const think = () => {
    const m = gp.engine.run?.m, h = m?.hint, p = g.player; cool -= 0.05; if (!m || !h) return idle(); if (m.inScene || h.kind === 'say') { idle(); if (cool <= 0) { input.tap('ui_ok'); cool = 0.6; } return; } const press = (a: string) => { if (cool <= 0) { input.tap(a as any); cool = 0.8; } };
    const board = (v: Vehicle) => { if (p.vehicle) return leave(); const reach = 2.4 + v.spec.size[0] / 3; if (dist(p.pos, v.pos) > reach) return go(v.pos, reach - 0.5, true); idle(); press(g.vehicles.nearest(p.pos, 6, q => !q.wrecked) === v ? 'enter' : 'interact'); }, leave = () => { input.throttle = 0; input.moveX = 0; input.brake = p.vehicle!.speed > 0.5 ? 1 : 0; if (Math.abs(p.vehicle!.speed) < 1) press('enter'); };
    const by = h.by; if (by && typeof by === 'object' && p.vehicle !== by) return board(by); if ((by === 'foot' || (h.kind === 'use' && h.when === 'foot')) && p.vehicle) { const q = 'target' in h && h.target ? posOf(h.target as any) : null; return q && dist(q, p.pos) > 35 ? go(q, 16, true) : leave(); }
    switch (h.kind) {
      case 'goto': case 'use': case 'photo': { const q = h.target && posOf(h.target); if (!q) return idle(); const near = h.kind === 'goto' ? h.r * (p.vehicle ? 0.8 : 0.5) : Math.min(2, h.r * 0.6); go(q, near, true); if (dist(p.pos, q) < Math.max(near, h.kind === 'goto' ? 0 : h.r * 0.85)) { if (h.kind === 'photo') p.camera.yaw = headingTo(p.pos, q); if (h.kind !== 'goto') press('interact'); } return; }
      case 'enter': return board(h.vehicle); case 'leave': return p.vehicle ? leave() : idle(); case 'enterAny': { const v = g.vehicles.nearest(p.pos, 60, q => !q.wrecked && h.ok(q)); return v ? board(v) : idle(); }
      case 'heat': { g.wanted.clear(); return; } case 'race': return go(h.course.gates[h.course.gates.length - 1], 1, false, h.course.line);
      case 'chase': return go(posOf(h.target as any), 3, false, undefined, 28); case 'follow': case 'protect': { const q = posOf(h.target as any); if (h.kind === 'protect') { const f = [...h.foes].map(f => f.v).sort((a, b) => dist(a.pos, p.pos) - dist(b.pos, p.pos))[0]; input.hold('horn' as any, o.honk !== false && !!f && dist(f.pos, p.pos) < 15); if (f && dist(f.pos, q) < 60) return go(f.pos, 3, false); } return go(q, 11, true); }
      case 'tail': return go(posOf(h.target as any), 42, true); case 'shake': { const c = h.cars.map(c => c.v.pos).sort((a, b) => dist(a, p.pos) - dist(b, p.pos))[0], away = gp.kit.places.nearRoad(p.pos.x + (p.pos.x - c.x > 0 ? 700 : -700), p.pos.z + (p.pos.z - c.z > 0 ? 500 : -500)); return go(age > 20 || !line ? away : end, 5, false, undefined, 24); }
      default: idle();
    }
  };
  const step = () => {
    const kind = gp.engine.run?.m.hint?.kind; if (kind !== 'protect') input.hold('horn' as any, false); think(); if (!g.player.vehicle) return; if (shaky) input.moveX = clamp(input.moveX + (shaky() * 2 - 1) * 0.05, -1, 1);
    if (kind === 'protect' && o.lapse) { escort += 0.05; if (escort > o.lapse.at && escort < o.lapse.at + o.lapse.run) { input.throttle = 1; input.brake = input.moveX = 0; line = null; } }
  };
  return { step, trip };
}
