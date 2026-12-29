import { expect, it } from 'vitest';
import type { Vehicle } from '../src/core/types';
import { BIKE_MASK } from '../src/ai/road/graph';
import { boot, live } from './ai.util';

/** The first ride of the first mission, from Wilbur towards the Quad, and Escondido Mall both ways, in the middle of the change of classes. The roundabout in between is left out: there one has to steer, and this rider does not. */
const WILBUR = { x: 560, z: 292 }, ROAD = { x: 210, z: 190 }, WEST = { x: -210, z: 82 }, EAST = { x: 48, z: 151 };
const touching = (a: Vehicle, b: Vehicle) => { // two footprints, by the points of one in the other
  const inside = (p: Vehicle, q: Vehicle) => { const c = Math.cos(p.heading), s = Math.sin(p.heading), l = p.spec.size[0] / 2, w = p.spec.size[2] / 2, C = Math.cos(q.heading), S = Math.sin(q.heading), L = q.spec.size[0] / 2, W = q.spec.size[2] / 2;
    for (const u of [-1, -0.5, 0, 0.5, 1]) for (const k of [-1, 1]) { const x = p.pos.x + c * u * l - s * k * w - q.pos.x, z = p.pos.z + s * u * l + c * k * w - q.pos.z; if (Math.abs(x * C + z * S) < L && Math.abs(z * C - x * S) < W) return true; } return false; };
  return inside(a, b) || inside(b, a);
};

/** Rides on the correct side at 8 m/s and brakes for nobody who comes the other way. Slows down only behind somebody ahead. */
for (const spec of ['bicycle', 'scooter']) it(`the player rides 300 m against the stream on a ${spec} and nobody gets in the way`, async () => {
  let metres = 0, met = 0; const contacts: string[] = [], rides: string[] = [];
  for (const [seed, a, b] of [[0, WILBUR, ROAD], [5, WEST, EAST], [9, EAST, WEST]] as const) {
    const t = await boot([a.x, a.z, 0], 9.87), { g } = t, { graph, router } = t.ai.ctx;
    for (let i = 0; i < seed * 7; i++) t.ai.ctx.rnd();
    await live(t, 14, () => false); // the stream sets off
    const way = router.route(a, b, { mask: BIKE_MASK, oneway: true, maxNodes: 20000 })!, line: { x: number; z: number }[] = [];
    way.d.forEach((d, i) => { const len = graph.edge(d).len; for (let s = i ? 0 : way.s0; s < (i === way.d.length - 1 ? way.s1 : len); s += 1.5) line.push(graph.point(d, s, graph.offset(d, 0, 'bike'), { x: 0, z: 0 })); });
    const h0 = Math.atan2(line[3].z - line[0].z, line[3].x - line[0].x);
    g.ai.clearArea(g.player.pos.clone().set(line[0].x, 0, line[0].z), 14);
    const v = g.vehicles.spawn(spec, { x: line[0].x, z: line[0].z }, h0, { role: 'player' });
    await g.characters.board(g.player.char, v, 0, { instant: true });
    let k = 0, fell = false; const seen = new Set<Vehicle>();
    g.events.on('vehicleExit', e => { if (e.char === g.player.char) fell = true; });
    const before = metres;
    await live(t, 75, () => {
      if (g.wanted.stars) g.wanted.clear(); // whoever rides like this is soon asked to stop
      while (k < line.length - 1 && Math.hypot(line[k].x - v.pos.x, line[k].z - v.pos.z) < 3.2) k++;
      const c = Math.cos(v.heading), s = Math.sin(v.heading), off = Math.atan2(Math.sin(Math.atan2(line[k].z - v.pos.z, line[k].x - v.pos.x) - v.heading), Math.cos(Math.atan2(line[k].z - v.pos.z, line[k].x - v.pos.x) - v.heading));
      // slows down for bends like anybody else
      const on = line[Math.min(line.length - 1, k + 5)], bend = Math.abs(Math.atan2(Math.sin(Math.atan2(on.z - line[k].z, on.x - line[k].x) - v.heading), Math.cos(Math.atan2(on.z - line[k].z, on.x - line[k].x) - v.heading)));
      let want = Math.abs(off) > 0.7 ? 2.2 : bend > 0.7 || Math.abs(off) > 0.4 ? 4 : 8;
      for (const o of g.vehicles.all) {
        if (o === v) continue;
        const rx = o.pos.x - v.pos.x, rz = o.pos.z - v.pos.z, f = rx * c + rz * s, r = rz * c - rx * s, d = Math.hypot(rx, rz), facing = Math.cos(o.heading - v.heading) < -0.4;
        if (!facing && o.occupants[0] && f > 0 && f < 12 && Math.abs(r) < 0.9 + o.spec.size[2] / 2) want = Math.min(want, Math.max(0, o.speed + (f - 4) * 0.7));
        if (facing && d < 12 && /bicycle|ebike|scooter|skateboard/.test(o.spec.cls)) seen.add(o);
        // what stands or lies about without a rider is for the player to steer round, and this one cannot
        if (facing && d < 4 && (o.occupants[0] || o.speed > 0.5) && touching(v, o)) contacts.push(`${o.spec.cls} at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)} ${v.speed.toFixed(1)} against ${o.speed.toFixed(1)} m/s`);
      }
      v.controls.steer = Math.max(-1, Math.min(1, off * 1.6)); v.controls.throttle = v.speed < want ? 0.8 : 0; v.controls.brake = v.speed > want + 1 ? 0.6 : 0;
      metres += Math.max(0, v.speed) / 60;
      return k >= line.length - 2 || fell || contacts.length > 0;
    });
    met += seen.size;
    rides.push(`${(metres - before).toFixed(0)} m${fell ? ', fell' : ''}${k >= line.length - 2 ? '' : `, stopped at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)}`}`);
    expect(t.errors).toEqual([]);
  }
  console.log(`${spec}: ${metres.toFixed(0)} m, met ${met} riders, ${contacts.length} contacts ${contacts.slice(0, 2).join('; ')} (${rides.join(' / ')})`);
  expect(metres).toBeGreaterThan(600);
  expect(met, 'there is a stream').toBeGreaterThan(8);
  expect(contacts).toEqual([]);
}, 180000);
