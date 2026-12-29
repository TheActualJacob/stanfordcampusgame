/** The 18 vehicles as the rest of the game sees them. Handling lives in tuning.ts, looks in model.ts. */
import type { VehicleClass, VehicleSpec } from '../core/types';
import type { LoadArea } from './contract';
import { makeRig, type Rig } from './tuning';

type Seat = VehicleSpec['seats'][number]; type Pose = Seat['pose'];
/** Mirrored rows of car seats: [x, hip height, half spacing]. */
const rows = (pose: Pose, ...r: [number, number, number][]): Seat[] => r.flatMap(([x, y, z]) => [{ pos: [x, y, -z], side: -1, pose }, { pos: [x, y, z], side: 1, pose }] as Seat[]);
const ride = (pose: Pose, ...p: [number, number][]): Seat[] => p.map(([x, y]) => ({ pos: [x, y, 0], side: -1, pose }));
/** Bus: driver at the front left, passengers in pairs; everyone uses the front right door. */
const busSeats: Seat[] = [{ pos: [4, 1.3, -.7], side: 1, pose: 'car' }, ...[2.2, 1.2, .2].flatMap(x => [{ pos: [x, 1.3, .75], side: 1, pose: 'car' }, { pos: [x, 1.3, -.75], side: 1, pose: 'car' }] as Seat[]), { pos: [-.8, 1.3, .75], side: 1, pose: 'car' }];

const PAINT = [0x8a8f94, 0x1d1f22, 0xe8e8e6, 0x7a1f1a, 0x24406b, 0xb9b4a7, 0x3e4f45], BRIGHT = [0xd6452c, 0x2f7fb8, 0xf0c33c, 0x4f9d69, 0xe8e8e6, 0x1d1f22];
interface Row { id: string; name: string; cls: VehicleClass; size: [number, number, number]; mass: number; top: number; traffic: number; parked: number; seats: Seat[]; price: number; colors?: number[]; tags: string[]; load?: LoadArea }
/** Load area, measured on the models (a motorcycle carries on the passenger's seat): floor centre [x, y], room [length, height, width], walls [front, rear, sides], kg. */
const load = (x: number, y: number, size: [number, number, number], [front, rear, side]: [number, number, number], capacity: number, roof = false): LoadArea => ({ pos: [x, y, 0], size, walls: { front, rear, left: side, right: side }, roof, capacity });
const ROWS: Row[] = [
  { id: 'sedan', name: 'Arbor', cls: 'sedan', size: [4.7, 1.45, 1.85], mass: 1500, top: 48, traffic: 10, parked: 10, seats: rows('car', [.15, .55, .38], [-.75, .57, .38]), price: 9000, tags: ['car', 'petrol'] },
  { id: 'compact', name: 'Tresi', cls: 'compact', size: [4, 1.5, 1.75], mass: 1150, top: 42, traffic: 8, parked: 10, seats: rows('car', [.1, .58, .36], [-.72, .6, .36]), price: 6000, colors: [...PAINT, 0xd6452c, 0xf0c33c], tags: ['car', 'petrol'] },
  { id: 'ev', name: 'Volta S', cls: 'sedan', size: [4.9, 1.44, 1.95], mass: 2000, top: 62, traffic: 6, parked: 5, seats: rows('car', [.15, .53, .4], [-.8, .55, .4]), price: 30000, tags: ['car', 'electric'] },
  { id: 'suv', name: 'Foothill', cls: 'suv', size: [4.8, 1.75, 1.95], mass: 2100, top: 46, traffic: 7, parked: 7, seats: rows('car', [.2, .78, .4], [-.72, .8, .4]), price: 16000, tags: ['car', 'petrol', 'offroad'] },
  { id: 'pickup', name: 'Ranchero 6', cls: 'pickup', size: [5.5, 1.85, 2], mass: 2200, top: 45, traffic: 4, parked: 3, seats: rows('car', [.35, .85, .42]), price: 14000, tags: ['car', 'petrol', 'offroad', 'bed'], load: load(-1.77, .8, [1.72, 1.4, 1.3], [.57, .55, .55], 600) },
  { id: 'sports', name: 'Skyline GT', cls: 'sports', size: [4.5, 1.25, 1.95], mass: 1450, top: 78, traffic: 1, parked: 1, seats: rows('car', [-.15, .4, .38]), price: 85000, colors: BRIGHT, tags: ['car', 'petrol', 'fast'] },
  { id: 'van', name: 'Dining Van', cls: 'van', size: [5.6, 2.4, 2.05], mass: 2600, top: 38, traffic: 2, parked: 1, seats: rows('car', [1.35, 1, .45]), price: 12000, tags: ['car', 'petrol', 'service', 'cargo'], load: load(-1.05, .72, [3.1, 1.5, 1.72], [1.5, 1.5, 1.5], 900, true) },
  { id: 'icecream', name: 'Scoop Truck', cls: 'van', size: [5.4, 2.7, 2.1], mass: 2900, top: 30, traffic: .4, parked: 0, seats: rows('car', [1.3, 1.05, .45]), price: 15000, colors: [0xf6e7d2, 0xf2b8c6, 0xbfe3e0], tags: ['car', 'petrol', 'service', 'chimes'], load: load(-1.05, .64, [2.8, 1.75, 1.8], [1.75, 1.75, 1.75], 700, true) },
  { id: 'shuttle', name: 'Margo Shuttle', cls: 'bus', size: [10.5, 3.1, 2.5], mass: 9500, top: 27, traffic: 1, parked: 0, seats: busSeats, price: 40000, colors: [0xf3efe4], tags: ['bus', 'diesel', 'service', 'heavy'] },
  { id: 'firetruck', name: 'Engine 6', cls: 'fire', size: [9, 3.1, 2.5], mass: 13000, top: 34, traffic: 0, parked: 0, seats: rows('car', [3.2, 1.55, .62], [2.1, 1.55, .62]), price: 60000, colors: [0xb01c14], tags: ['truck', 'diesel', 'emergency', 'siren', 'heavy'] },
  { id: 'cruiser', name: 'Safety Cruiser', cls: 'police', size: [4.9, 1.5, 1.95], mass: 1800, top: 60, traffic: 0, parked: 0, seats: rows('car', [.15, .57, .4], [-.8, .59, .4]), price: 0, colors: [0x14161a], tags: ['car', 'petrol', 'emergency', 'siren', 'fast'] },
  { id: 'golfcart', name: 'Golf Cart', cls: 'cart', size: [2.5, 1.85, 1.25], mass: 450, top: 13, traffic: 2, parked: 3, seats: rows('cart', [-.2, .72, .27]), price: 1500, colors: [0xf4f4f0, 0xd9d2bd, 0x2e5a3c], tags: ['cart', 'electric', 'open'], load: load(-.84, .69, [.36, 1.1, 1.02], [.43, .05, .05], 80) },
  { id: 'utility', name: 'Utility Cart', cls: 'cart', size: [3, 1.9, 1.35], mass: 700, top: 14, traffic: 1, parked: 1, seats: rows('cart', [.15, .76, .3]), price: 2000, colors: [0xe8e8e6, 0x3e4f45, 0xf0c33c], tags: ['cart', 'electric', 'open', 'service', 'cargo'], load: load(-.91, .74, [1.1, 1.05, 1.12], [.43, .31, .31], 250) },
  { id: 'bicycle', name: 'Cruiser Bike', cls: 'bicycle', size: [1.75, 1.05, .5], mass: 95, top: 11, traffic: 0, parked: 8, seats: ride('bike', [-.22, .95]), price: 120, colors: BRIGHT, tags: ['two', 'human', 'open'], load: load(-.58, .75, [.31, .6, .3], [.13, .05, .05], 15) },
  { id: 'ebike', name: 'E-Bike', cls: 'ebike', size: [1.8, 1.1, .5], mass: 110, top: 16, traffic: 0, parked: 3, seats: ride('bike', [-.22, .95]), price: 900, colors: BRIGHT, tags: ['two', 'electric', 'open'], load: load(-.58, .71, [.31, .6, .3], [.13, .05, .05], 20) },
  { id: 'scooter', name: 'E-Scooter', cls: 'scooter', size: [1.15, 1.2, .45], mass: 90, top: 11, traffic: 0, parked: 4, seats: ride('stand', [-.08, 1.08]), price: 300, colors: BRIGHT, tags: ['two', 'electric', 'open', 'stand'] },
  { id: 'skateboard', name: 'Longboard', cls: 'skateboard', size: [1, .15, .28], mass: 80, top: 9, traffic: 0, parked: 1, seats: ride('stand', [0, 1.05]), price: 90, colors: BRIGHT, tags: ['board', 'human', 'open', 'stand'] },
  { id: 'motorcycle', name: 'Loma 500', cls: 'motorcycle', size: [2.1, 1.15, .75], mass: 260, top: 58, traffic: .6, parked: .8, seats: ride('moto', [-.2, .84], [-.62, .92]), price: 8000, colors: BRIGHT, tags: ['two', 'petrol', 'open', 'fast'], load: load(-.65, .97, [.31, .6, .3], [.13, .05, .05], 20) },
];
const ten = (x: number) => Math.round(Math.max(.5, Math.min(10, x)) * 10) / 10;
/** UI ratings come from the handling numbers, so shop cards never lie. */
const stats = (r: Row, rig: Rig) => { const t = rig.tune, g = t.sprint[0] / t.sprint[1]; return { speed: ten(r.top / 7.8), accel: ten(g * 1.28), handling: ten((t.grip - .62) * 11 * (t.turnIn / 5 + .35) + (t.kind === 'car' ? 0 : 1)), mass: ten(Math.log10(r.mass / 40) * 4) }; };
export const RIGS: Record<string, Rig> = {};
export const SPECS: VehicleSpec[] = ROWS.map(r => { const s: VehicleSpec = { id: r.id, name: r.name, cls: r.cls, size: r.size, mass: r.mass, topSpeed: r.top, price: r.price, traffic: r.traffic, parked: r.parked, colors: r.colors ?? PAINT, tags: r.tags, seats: r.seats, ...(r.load && { load: r.load }), stats: { speed: 0, accel: 0, handling: 0, mass: 0 } }; s.stats = stats(r, (RIGS[r.id] = makeRig(s))); return s; });
/** Bus passengers board through this x (vehicle space) instead of beside their seat. */
export const DOOR_X: Record<string, number> = { shuttle: 4.35 };
