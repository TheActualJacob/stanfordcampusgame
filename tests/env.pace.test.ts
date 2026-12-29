import { expect, test } from 'vitest'; import { CUTS, Pace } from '../src/render/pace';
/** Run `seconds` of frames whose cost depends on the current state; returns the time of each change. */
const run = (p: Pace, seconds: number, cost: (p: Pace) => number) => { let t = 0; const log: { t: number; cut: number; scale: number }[] = []; while (t < seconds) { const dt = Math.max(1 / 60, cost(p) / 1000); t += dt; if (p.frame(dt)) log.push({ t, cut: p.cut, scale: +p.scale.toFixed(3) }); } return log; };
const ready = (floor = .87) => { const p = new Pace(floor); run(p, 7, () => 10); return p; };

test('effects go before resolution, and resolution stops at the floor', () => { const p = ready(), log = run(p, 60, () => 40); expect(log.find(e => e.scale < 1)!.cut).toBe(CUTS); expect(Math.min(...log.map(e => e.scale))).toBeCloseTo(.87); expect(p.cut).toBe(CUTS + 1); });
test('a fast machine never loses anything', () => { const p = ready(); expect(run(p, 120, () => 12)).toEqual([]); expect(p.scale).toBe(1); });
test('single hitches are ignored', () => { const p = ready(); let i = 0; expect(run(p, 60, () => (++i % 20 === 0 ? 120 : 14))).toEqual([]); });
test('slow frames while loading or after a teleport are ignored', () => { const p = new Pace(.87); expect(run(p, 5.5, () => 60)).toEqual([]); const q = ready(); q.pause(4); expect(run(q, 3.9, () => 60)).toEqual([]); });
test('resolution is back within 12 s of a slow spell ending', () => { const p = ready(); run(p, 30, () => 40); expect(p.scale).toBeCloseTo(.87); run(p, 12, () => 12); expect(p.scale).toBe(1); run(p, 15, () => 12); expect(p.cut).toBe(0); });
test('settles instead of bouncing when only part of the load fits', () => { const p = ready(); run(p, 90, q => 13 + 9 * q.scale ** 2 * (q.cut >= CUTS ? .7 : 1)); const late = run(p, 120, q => 13 + 9 * q.scale ** 2 * (q.cut >= CUTS ? .7 : 1)); expect(late.length).toBeLessThan(16); });
test('knows when it is out of ideas, and forgets it when things get better', () => { const p = ready(); run(p, 60, () => 40); expect(p.stuck).toBeGreaterThan(8); run(p, 4, () => 12); expect(p.stuck).toBe(0); const q = ready(); run(q, 60, () => 19.5); expect(q.stuck).toBe(0); });
