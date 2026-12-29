import { Cls, type AreaKind } from '../../core/mapdata';
/** Colours and rules for the drawn map: a warm paper map read at dusk. Shared by the radar and the full map. */
export const LAND = '#2a231d', OFFMAP = '#1a1512';
export const AREA: Partial<Record<AreaKind, { c: string; /** paint order */ z: number; /** hide above this many metres per pixel */ max: number }>> = {
  zone_university: { c: '#332a21', z: 0, max: 99 }, zone_residential: { c: '#2d2620', z: 0, max: 99 }, zone_commercial: { c: '#332822', z: 1, max: 99 }, zone_retail: { c: '#3a2b24', z: 1, max: 99 }, zone_industrial: { c: '#2f2a26', z: 1, max: 99 }, zone_school: { c: '#362d22', z: 1, max: 99 }, zone_hospital: { c: '#3a2a27', z: 1, max: 99 },
  farm: { c: '#3b3620', z: 2, max: 99 }, scrub: { c: '#343420', z: 2, max: 99 }, meadow: { c: '#3b3c24', z: 2, max: 99 }, wood: { c: '#2c3a24', z: 3, max: 99 }, golf: { c: '#3a4626', z: 2, max: 99 }, cemetery: { c: '#353c28', z: 2, max: 99 }, park: { c: '#374225', z: 3, max: 99 }, grass: { c: '#3a4426', z: 4, max: 9 }, dirt: { c: '#40352a', z: 4, max: 5 }, sand: { c: '#5d5138', z: 5, max: 3 },
  parking: { c: '#393029', z: 5, max: 5 }, plaza: { c: '#54483a', z: 6, max: 9 }, stadium: { c: '#4a3b31', z: 5, max: 99 }, pitch: { c: '#455b30', z: 7, max: 9 }, track: { c: '#7a4534', z: 6, max: 9 }, playground: { c: '#5a4a33', z: 7, max: 3 }, flowerbed: { c: '#5c4032', z: 7, max: 2 }, water: { c: '#2f5a6b', z: 9, max: 99 }, pool: { c: '#3f8197', z: 9, max: 3 }, fountain: { c: '#3f8197', z: 9, max: 3 },
};
export interface RoadStyle { c: string; edge?: string; /** minimum width in pixels */ min: number; max: number; z: number; dash?: number[] }
const P = '#6b5d4c';
export const ROAD: Record<number, RoadStyle> = {
  [Cls.Motorway]: { c: '#d9a44a', edge: '#5b3d1c', min: 3, max: 99, z: 20 }, [Cls.Trunk]: { c: '#cfa35c', edge: '#54391d', min: 2.6, max: 99, z: 19 }, [Cls.Primary]: { c: '#c3a06a', edge: '#4a3622', min: 2.3, max: 99, z: 18 }, [Cls.Secondary]: { c: '#b3946a', edge: '#42321f', min: 1.9, max: 99, z: 17 }, [Cls.Tertiary]: { c: '#a08767', edge: '#3a2d20', min: 1.6, max: 99, z: 16 },
  [Cls.Residential]: { c: '#857159', edge: '#342921', min: 1.1, max: 99, z: 15 }, [Cls.Service]: { c: '#6d5d4b', min: .9, max: 5, z: 14 }, [Cls.Driveway]: { c: '#55483b', min: .7, max: 1.2, z: 12 }, [Cls.ParkingAisle]: { c: '#574a3d', min: .7, max: 2.5, z: 12 }, [Cls.Track]: { c: '#5f5140', min: .8, max: 5, z: 11, dash: [5, 3] },
  [Cls.Cycleway]: { c: '#7a7a4e', min: 1, max: 5, z: 10 }, [Cls.Pedestrian]: { c: '#7d6b55', min: 1.2, max: 9, z: 10 }, [Cls.Footway]: { c: P, min: .8, max: 2.5, z: 9 }, [Cls.Path]: { c: P, min: .8, max: 4.5, z: 9, dash: [3, 2.500] }, [Cls.Steps]: { c: '#8a7a62', min: 1, max: 1.2, z: 9, dash: [1.500, 1.500] }, [Cls.Sidewalk]: { c: '#4c4136', min: .6, max: 1.2, z: 8 }, [Cls.Crossing]: { c: '#4c4136', min: .6, max: 1.2, z: 8 },
};
export const BUILDING = { campus: '#8d7654', other: '#5d4f41', edgeCampus: '#c4a97c', edge: '#7a6954', minArea: [0, 20, 90, 260, 900] };
export const ROUTE = { way: '#e0a83a', job: '#e8505f', under: 'rgb(20 14 11 / .75)' };
