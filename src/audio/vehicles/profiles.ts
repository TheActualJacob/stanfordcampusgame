/** Sound character of each vehicle class. */
import type { VehicleClass, VehicleSpec } from '../../core/types';

export interface CombustionProfile {
  kind: 'combustion'; idle: number; redline: number;
  /** Firing points over one 720° cycle, 0..1, with the exhaust bank each cylinder feeds. Uneven spacing gives V8 burble. */ fire: { at: number; bank: 0 | 1; level: number }[];
  /** Exhaust pipe round trip per bank, ms, and its reflection strength. */ pipe: [number, number]; reflect: number;
  /** Fixed resonances [Hz, Q, level]. */ body: [number, number, number][];
  /** Muffler cutoff at no load / full load. */ cut: [number, number];
  /** Combustion pulse length, ms. */ pulse: number; hiss: number; whine: number; /** diesel clatter */ knock: number; turbo: number; /** overrun crackle */ pops: number; /** cycle-to-cycle variation */ rough: number; drive: number; level: number;
}
export interface ElectricProfile { kind: 'electric'; /** tone in Hz at rest and gained per m/s */ base: number; perMs: number; partials: [number, number][]; inverter: number; buzz: number; hum: number; level: number }
export interface RollingProfile { kind: 'rolling'; /** ratchet clicks per metre, 0 = none */ ratchet: number; chain: number; rumble: number; /** pavement joints */ seams: number; motor: ElectricProfile | null; level: number }
export type EngineProfile = CombustionProfile | ElectricProfile | RollingProfile;

const even = (n: number, banks: 1 | 2 = 1, wobble = .04): CombustionProfile['fire'] => Array.from({ length: n }, (_, i) => ({ at: i / n, bank: (banks === 2 ? i % 2 : 0) as 0 | 1, level: 1 + wobble * [1, -.6, .4, -1, .7, -.3, .9, -.5][i % 8] }));
/** Cross-plane V8: evenly spaced firing, but each bank receives its pulses at 90-180-270-180° gaps. */
const V8 = [0, 1, 1, 0, 1, 0, 0, 1].map((bank, i) => ({ at: i / 8, bank: bank as 0 | 1, level: 1 + [.08, -.05, .03, -.08, .06, .02, -.06, 0][i] }));
/** Single-pin twin: two pulses close together, then a pause. */
const TWIN = [{ at: 0, bank: 0 as const, level: 1 }, { at: .3125, bank: 1 as const, level: .92 }];
const C = (p: Partial<CombustionProfile>): CombustionProfile => ({ kind: 'combustion', idle: 780, redline: 6500, fire: even(4), pipe: [15, 15], reflect: .5, body: [[120, 1.4, .6], [430, 1.3, .55], [1100, 1.2, .3]], cut: [560, 3400], pulse: 2.6, hiss: .12, whine: .03, knock: 0, turbo: 0, pops: 0, rough: .08, drive: 1.3, level: 1, ...p });

const FOUR = C({ body: [[135, 1.4, .5], [480, 1.3, .7], [1250, 1.2, .4]], pipe: [13, 13], cut: [700, 4200], pulse: 2.1, whine: .035 });
const SIX = C({ fire: even(6, 2), idle: 700, redline: 6400, body: [[105, 1.4, .55], [390, 1.3, .6], [1000, 1.2, .35]], pipe: [17, 19], cut: [600, 3800], pulse: 2.2 });
const EIGHT = C({ fire: V8, idle: 640, redline: 5800, body: [[82, 1.5, .8], [260, 1.3, .65], [760, 1.2, .38]], pipe: [21, 25], reflect: .55, cut: [560, 3400], pulse: 2.7, hiss: .1, rough: .1, drive: 1.6 });
const DIESEL = C({ fire: even(6, 1, .07), idle: 620, redline: 2500, body: [[74, 1.5, .8], [230, 1.3, .7], [640, 1.2, .4]], pipe: [27, 27], cut: [520, 2500], pulse: 4, hiss: .1, knock: .5, turbo: .16, rough: .13, drive: 1.5, whine: .02 });

const ENGINES: Record<VehicleClass, EngineProfile> = {
  compact: FOUR, sedan: { ...SIX, level: .95 }, suv: { ...SIX, body: [[92, 1.4, .7], [330, 1.3, .6], [850, 1.2, .3]], cut: [520, 3000] }, pickup: EIGHT, van: { ...FOUR, redline: 5200, body: [[98, 1.4, .7], [360, 1.3, .65], [900, 1.2, .3]], cut: [560, 2900] },
  sports: C({ fire: V8, idle: 860, redline: 8200, body: [[125, 1.6, .7], [470, 1.4, .55], [1250, 1.6, .28]], pipe: [11, 13.5], reflect: .6, cut: [800, 5200], pulse: 1.7, hiss: .16, whine: .05, pops: .4, drive: 2 }),
  police: { ...EIGHT, redline: 6200, cut: [640, 4200], pulse: 2.2 }, truck: DIESEL, bus: { ...DIESEL, knock: .38, cut: [460, 2100] }, fire: { ...DIESEL, knock: .6, turbo: .24, level: 1.1 },
  motorcycle: C({ fire: TWIN, idle: 950, redline: 8600, body: [[165, 1.3, .55], [620, 1.2, .7], [1500, 1.2, .4]], pipe: [7, 8.4], reflect: .55, cut: [900, 5600], pulse: 2, hiss: .14, whine: .05, pops: .4, rough: .12, drive: 1.9 }),
  cart: { kind: 'electric', base: 46, perMs: 34, partials: [[1, 1], [2, .55], [3, .4], [5, .22], [7.02, .16], [12.1, .09]], inverter: 0, buzz: .5, hum: .3, level: .8 },
  bicycle: { kind: 'rolling', ratchet: 11, chain: .8, rumble: .3, seams: 0, motor: null, level: 1.6 },
  ebike: { kind: 'rolling', ratchet: 11, chain: .3, rumble: .14, seams: 0, motor: { kind: 'electric', base: 60, perMs: 62, partials: [[1, .7], [2, .5], [4.02, .25]], inverter: .05, buzz: .15, hum: 0, level: .5 }, level: .75 },
  scooter: { kind: 'rolling', ratchet: 0, chain: 0, rumble: .3, seams: .35, motor: { kind: 'electric', base: 90, perMs: 78, partials: [[1, .8], [2, .4], [3, .3], [6.03, .12]], inverter: .06, buzz: .1, hum: 0, level: .6 }, level: .8 },
  skateboard: { kind: 'rolling', ratchet: 0, chain: 0, rumble: 1, seams: 1, motor: null, level: 1 },
};
const EV: ElectricProfile = { kind: 'electric', base: 110, perMs: 21, partials: [[1, .8], [1.5, .3], [2, .35], [3, .2], [8.1, .1]], inverter: .05, buzz: .04, hum: .35, level: .6 };
export const isElectric = (s: Pick<VehicleSpec, 'id' | 'name' | 'cls' | 'tags'>) => /(^|[^a-z])(ev|electric)([^a-z]|$)|volta/i.test(`${s.id} ${s.name} ${s.tags?.join(' ') ?? ''}`) && !/bicycle|ebike|scooter|skateboard|cart/.test(s.cls);
export const PROFILES: Record<string, EngineProfile> = { ...ENGINES, ev: EV };
/** Profile key for a vehicle: its class, except electric cars. */
export const profileFor = (s: Pick<VehicleSpec, 'id' | 'name' | 'cls' | 'tags'>): string => (isElectric(s) ? 'ev' : PROFILES[s.cls] ? s.cls : 'sedan');
