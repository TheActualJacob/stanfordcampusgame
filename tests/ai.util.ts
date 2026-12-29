/** Shared helpers for the ai simulations. */
import { expect, it } from 'vitest';
import { headless, type Headless } from './harness';
import vehicles from '../src/vehicles/index'; import characters from '../src/characters/index'; import player from '../src/player/index'; import buildings from '../src/world/buildings/index'; import ai from '../src/ai/index';
import type { Ai } from '../src/ai/ai';
import type { RoadDriver } from '../src/ai/traffic/driver';

export const PLACES = { palm: [84, -556, -1.3], elCamino: [606, -1322, 0], quad: [0, 0, 0], downtown: [752, -2095, 0], westCampus: [-484, -318, 0] } as const;
/** `extra` systems load first, e.g. landmarks: without them the gates and arcades of the Quad are solid walls. */
export async function boot(at: readonly [number, number, number], tod = 14, extra: Parameters<typeof headless>[0] = []): Promise<Headless & { ai: Ai }> {
  const t = await headless([...extra, buildings, vehicles, characters, player, ai], { at: [...at] });
  t.g.net.now = () => t.g.time.now; // simulated clock, so lights keep pace with the simulation
  t.g.env.tod = tod;
  return Object.assign(t, { ai: t.g.systems.get('ai') as unknown as Ai });
}
export const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
export const quantile = (a: number[], q: number) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(b.length * q))] : 0; };

export interface TrafficStats { speed: number[]; moving: number; samples: number; lane: number[]; ranRed: number; crossedSignals: number; idleMax: number; idle: string[]; lost: number; maxCars: number; maxTotal: number; impacts: number; cost: number[] }
/** Watches ambient traffic: speeds, lane keeping, red lights. */
export function watch(t: Headless & { ai: Ai }): { stats: TrafficStats; sample(): void } {
  const { g, ai: sys } = t, seen = new WeakSet<object>(), stats: TrafficStats = { speed: [], moving: 0, samples: 0, lane: [], ranRed: 0, crossedSignals: 0, idleMax: 0, idle: [], lost: 0, maxCars: 0, maxTotal: 0, impacts: 0, cost: [] };
  let n = 0;
  return { stats, sample() {
    n++;
    for (const c of sys.traffic.cars.values()) {
      const d = c.driver as RoadDriver;
      if (c.mode !== 'car' || c.mood !== 'drive') continue;
      for (const q of d.path.gates) {
        if (seen.has(q) || d.s + c.v.spec.size[0] / 2 < q.stop + 1.2) continue;
        seen.add(q);
        const a = q.j.approaches.get(q.approach);
        if (!q.j.plan || !a) continue;
        stats.crossedSignals++;
        const l = sys.ctx.junctions.light(q.j, a.phase, g.net.now()), other = sys.ctx.junctions.light(q.j, a.phase, g.net.now() - 1.2);
        if (l.light === 'red' && other.light === 'red' && c.driver.style.lawful && Math.abs(c.v.speed) > 1) stats.ranRed++; // moving, that is: standing a little over the line is not running it
      }
      if (n % 30) continue;
      stats.samples++; stats.speed.push(Math.abs(c.v.speed)); if (Math.abs(c.v.speed) > 1) stats.moving++;
      if (Math.abs(c.v.speed) > 2 && Math.abs(d.nudge) < 0.1) stats.lane.push(Math.abs(d.lateral));
      if (d.holdup !== 'light' && d.idle > 20 && d.idle < 20.6) stats.idle.push(`${t.g.time.now.toFixed(0)}s ${c.v.spec.id} ${d.holdup} at ${c.v.pos.x.toFixed(0)},${c.v.pos.z.toFixed(0)} lead=${d.leader?.vehicle?.spec.id ?? d.leader?.char?.kind ?? '-'}/${d.leader?.vehicle?.role ?? ''} gap=${d.gap.toFixed(1)}`);
      if (d.holdup !== 'light') stats.idleMax = Math.max(stats.idleMax, d.idle);
      if (d.lost) stats.lost++;
    }
    stats.maxCars = Math.max(stats.maxCars, sys.traffic.cars.size); stats.maxTotal = Math.max(stats.maxTotal, g.vehicles.all.size + g.characters.all.size);
    if (n > 120) stats.cost.push(sys.lastCost);
  } };
}

/** The ten-minute soak every place has to survive. One file per place so vitest runs them in parallel. */
export function soak(place: keyof typeof PLACES) {
  it(`ten minutes of traffic: ${place}`, async () => {
    const t = await boot(PLACES[place]), w = watch(t);
    t.run(600, () => w.sample());
    const s = w.stats;
    expect(t.errors).toEqual([]);
    expect(s.maxCars).toBeGreaterThan(place === 'quad' ? 6 : 14);
    expect(s.maxCars).toBeLessThanOrEqual(44);
    expect(s.maxTotal).toBeLessThan(260);
    // flowing: most cars are moving at any time and nobody is wedged for minutes
    expect(s.moving / s.samples).toBeGreaterThan(0.5);
    expect(median(s.speed)).toBeGreaterThan(3);
    expect(s.idleMax).toBeLessThan(110);
    // lane keeping
    expect(quantile(s.lane, 0.95)).toBeLessThan(1);
    // red lights
    if (s.crossedSignals > 40) expect(s.ranRed / s.crossedSignals).toBeLessThan(0.025);
    expect(median(s.cost)).toBeLessThan(2.5);
  }, 600000);
}

type Sim = Headless & { ai: Ai };
/** Let the simulation run while promises (boarding, alighting) keep resolving. Stops early when `until` is true. */
export async function live(t: Sim, seconds: number, until?: () => boolean): Promise<boolean> {
  for (let s = 0; s < seconds; s += 0.25) { const hit = t.run(0.25, () => !!until?.()) < 0.25; await t.flush(); if (hit || until?.()) return true; }
  return false;
}
/** Put the player at the wheel of a fresh car on the nearest street. */
export async function seatPlayer(t: Sim, spec = 'sedan') {
  const { g } = t, p = g.player.pos, e = g.map.nearestEdge(p.x, p.z)!, v = g.vehicles.spawn(spec, { x: e.x, z: e.z }, e.heading, { role: 'player' });
  t.run(0.2);
  await g.characters.board(g.player.char, v, 0, { instant: true });
  t.run(0.2);
  return v;
}
/** Move the player, vehicle included, without anyone seeing them go. */
export function vanish(t: Sim, x: number, z: number) {
  const { g } = t, p = g.player.char.pos.clone().set(x, g.map.height(x, z) + 0.3, z);
  if (g.player.vehicle) g.player.vehicle.teleport(p, 0); else g.player.char.teleport(p);
}
export const police = (t: Sim) => [...t.g.vehicles.all].filter(v => v.role === 'police');
