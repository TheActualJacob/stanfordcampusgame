/** Street races against AI drivers and bike time trials, on loops routed over the real road graph. */
import { MASK } from '../../core/mapdata';
import type { Vehicle, VehicleClass } from '../../core/types';
import { racePurse, timeMedal } from '../economy/model';
import type { Kit } from '../engine/scene';
import type { RaceSession } from '../coop';
import type { Mission, Rival } from '../engine/pursuit';
import { stage, type ScriptDef } from '../engine/types';
import type { PlaceId } from '../places';
import { buildCourse, type Course } from '../routes';

type Kind = 'cart' | 'street' | 'fast' | 'bike';
export interface RaceDef { id: string; name: string; blurb: string; kind: Kind; stops: PlaceId[]; loop: boolean; purse: number; /** m/s that a rival aims for, or a gold rider averages */ pace: number; needs: string[] }
const CLASSES: Record<Kind, VehicleClass[]> = { cart: ['cart'], street: ['compact', 'sedan', 'suv', 'pickup', 'sports', 'motorcycle', 'van'], fast: ['sports', 'sedan', 'motorcycle'], bike: ['bicycle', 'ebike', 'scooter', 'skateboard'] };
const LOAN: Record<Kind, string> = { cart: 'golfcart', street: 'compact', fast: 'ev', bike: 'bicycle' }, FIELD: Record<Kind, string[]> = { cart: ['golfcart', 'utility', 'golfcart'], street: ['compact', 'sedan', 'suv', 'pickup'], fast: ['sports', 'ev', 'motorcycle', 'sports'], bike: [] };
const NAMES = ['Kip', 'The TA', 'Section Leader', 'Unpaid Intern', 'Brisket', 'Dean of Cones', 'Two Majors', 'Gwen from Parking'];
export const RACES: RaceDef[] = [
  { id: 'r-lawn', name: 'Lawn Enforcement', blurb: 'Golf carts round the dorms. The rules are on a napkin', kind: 'cart', stops: ['stern', 'wilbur', 'mirrielees', 'evgr', 'gsb', 'hoover'], loop: true, purse: 300, pace: 10.4, needs: ['s02'] },
  { id: 'r-loop', name: 'The Loop', blurb: 'All the way round campus, the wrong way to spend a study break', kind: 'street', stops: ['oval', 'gates', 'roble', 'flomo', 'hq', 'wilbur', 'evPub', 'maples'], loop: true, purse: 900, pace: 16, needs: ['s04'] },
  { id: 'r-row', name: 'Row Your Boat', blurb: 'Up the Row and round the lake that is not there', kind: 'street', stops: ['tresidder', 'rowTop', 'knoll', 'elliott', 'roble'], loop: true, purse: 1200, pace: 15.5, needs: ['s06'] },
  { id: 'r-palm', name: 'Palm Drive Dash', blurb: 'Out to the train and back before it leaves', kind: 'fast', stops: ['oval', 'mausoleum', 'caltrain', 'townCountry', 'stadium', 'visitor'], loop: true, purse: 2400, pace: 20, needs: ['s08'] },
  { id: 'r-hill', name: 'Foothill Appeal', blurb: 'Climbs, bends and a view nobody has time for', kind: 'fast', stops: ['hanna', 'dish', 'evgr', 'wilbur'], loop: true, purse: 3200, pace: 20, needs: ['s10'] },
  { id: 'r-grand', name: 'The Grand Tour', blurb: 'Everything, once, quickly', kind: 'fast', stops: ['oval', 'mall', 'caltrain', 'university', 'townCountry', 'stadium', 'evPub', 'cali', 'hanna', 'knoll', 'roble', 'gates'], loop: true, purse: 6000, pace: 21, needs: ['s13'] },
  { id: 't-quad', name: 'Quad Trial', blurb: 'Once round the middle. Mind the tour groups', kind: 'bike', stops: ['claw', 'quad', 'hoover', 'lawSchool'], loop: true, purse: 150, pace: 7.4, needs: ['s01'] },
  { id: 't-lake', name: 'Lake Trial', blurb: 'Round the lake, or where it would be', kind: 'bike', stops: ['roble', 'windhover', 'knoll', 'elliott'], loop: true, purse: 250, pace: 7.6, needs: ['s01'] },
  { id: 't-science', name: 'Peer Review', blurb: 'Labs, more labs, and a hill with opinions', kind: 'bike', stops: ['dschool', 'huang', 'gates', 'cantor', 'memhall'], loop: true, purse: 300, pace: 7.6, needs: ['s02'] },
  { id: 't-village', name: 'Village People Mover', blurb: 'Through Escondido Village at a speed the signs discourage', kind: 'bike', stops: ['wilbur', 'mirrielees', 'evgr', 'evPub', 'maples'], loop: true, purse: 350, pace: 7.8, needs: ['s04'] },
  { id: 't-mausoleum', name: 'Dead Heat', blurb: 'Out to the mausoleum and back. Everybody finishes eventually', kind: 'bike', stops: ['oval', 'cactus', 'mausoleum', 'stadium', 'visitor'], loop: true, purse: 450, pace: 7.8, needs: ['s05'] },
];
const cache = new WeakMap<object, Map<string, Course | null>>();
export function courseFor(kit: Kit, d: RaceDef): Course | null { let c = cache.get(kit.places); if (!c) cache.set(kit.places, (c = new Map())); if (!c.has(d.id)) { const bike = d.kind === 'bike'; c.set(d.id, buildCourse(kit.g.map, d.stops.map(s => (bike ? kit.places.foot(s) : kit.places.road(s))), { loop: d.loop, gap: bike ? 110 : 180, mask: bike ? MASK.bike : MASK.drive })); } return c.get(d.id)!; }
export const goldTime = (c: Course, d: RaceDef) => Math.round(c.len / d.pace + (d.kind === 'bike' ? 4 : 8));

export function raceScript(kit: Kit, d: RaceDef, open?: (id: string) => RaceSession | null): ScriptDef {
  const fits = (v: Vehicle | null) => !!v && !v.wrecked && CLASSES[d.kind].includes(v.spec.cls), start = () => (d.kind === 'bike' ? kit.places.foot(d.stops[0]) : kit.places.road(d.stops[0]));
  const run = async (m: Mission) => {
    const c = courseFor(kit, d); if (!c) m.fail('The road is closed'); const { g } = kit, shared = open?.(d.id) ?? null; if (shared) m.own(() => shared.close()); let v = m.ride; if (!fits(v)) { v = m.car('mine', LOAN[d.kind], c.start); await m.enter(v, `Get on the loan ${v.spec.name.toLowerCase()}, or bring your own next time`); } const mount = v!; m.vital(mount); await m.goTo(c.start, 'Go to the start line', { by: mount, r: 10, stop: true });
    if (shared) { m.objective('Wait for the others'); const w = m.meter('grid', 'Starts in'); await m.until(() => { const t = shared.wait(); w.set(`${Math.max(0, Math.ceil(t))} s`); return t <= 2.4; }); w.done(); }
    const gold = goldTime(c, d), skills = [1.02, 0.96, 0.91, 0.86], field = shared ? [] : FIELD[d.kind], rivals: Rival[] = field.map((spec, i) => ({ name: NAMES[(d.id.length * 3 + i) % NAMES.length], spec, skill: skills[i % skills.length] }));
    const res = await m.race(c, { rivals, mount, speed: d.pace, limit: Math.round(gold * 2.2 + 30), r: d.kind === 'bike' ? 8 : 14, onGate: i => shared?.gate(i) }), place = shared ? shared.finish(res.time) : res.place, medal = d.kind === 'bike' ? timeMedal(res.time, gold) : place <= 3 ? 4 - place : 0, reward = d.kind === 'bike' ? Math.round(d.purse * [0, 0.4, 0.7, 1][medal]) : racePurse(d.purse, place), won = d.kind === 'bike' ? medal > 0 : place === 1;
    if (won) g.economy.stat(d.kind === 'bike' ? 'trialsBeaten' : 'racesWon', 1); g.economy.stat('racesRun', 1); const ord = ['', '1st', '2nd', '3rd'][place] ?? `${place}th`; m.data.result = { title: d.kind === 'bike' ? (won ? 'Trial beaten' : 'Trial over') : won ? 'You won' : `You came ${ord}`, sub: `${d.name}, ${res.time.toFixed(1)} s${d.kind === 'bike' ? `, gold is ${gold} s` : ''}`, reward, medal, best: Math.round(res.time * 10) / 10, better: 'low', won };
  };
  return { id: d.id, name: d.name, giver: d.kind === 'bike' ? 'Time trial' : 'Street race', kind: 'race', needs: d.needs, blurb: d.blurb, at: start, stages: [stage('Race', run)] };
}
