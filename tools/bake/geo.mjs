// Shared projection. World metres: +X east, +Z south, +Y up. Origin = Main Quad.
export const LAT0 = 37.4275, LON0 = -122.1697, MLAT = 110985.6, MLON = 88510.6;
export const WORLD = { x0: -2624, z0: -2592, size: 5120, cell: 4, n: 1281, chunk: 256 };
export const toX = lon => (lon - LON0) * MLON;
export const toZ = lat => (LAT0 - lat) * MLAT;
export const toLon = x => x / MLON + LON0;
export const toLat = z => LAT0 - z / MLAT;
export const BBOX = { S: 37.403, W: -122.200, N: 37.451, E: -122.141 };
