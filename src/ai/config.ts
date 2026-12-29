/** Every number worth tuning lives here. Metres, seconds, m/s unless noted. */
export const TRAFFIC = {
  /** Most AI-driven cars this client keeps alive at density 1, high quality. */
  maxCars: 26,
  maxBikes: 9,
  maxParked: 26,
  maxParkedBikes: 10,
  spawnMin: 90,
  spawnMax: 240,
  /** Bikes and carts are small, so they may appear a bit closer. */
  bikeSpawnMin: 60,
  bikeSpawnMax: 150,
  keep: 285,
  keepBike: 190,
  parkedSpawn: 135,
  parkedKeep: 165,
  /** Nothing appears inside the camera frustum closer than this unless a building hides it. */
  visibleRange: 230,
  /** Cars get a seated driver character inside this range (hysteresis below). */
  driverIn: 110,
  driverOut: 135,
  /** Vehicles per metre of road by class, before zone and time of day. */
  perMetre: { motorway: 1 / 45, primary: 1 / 60, secondary: 1 / 75, tertiary: 1 / 95, residential: 1 / 330, service: 1 / 1100, aisle: 1 / 1500 },
  /** Comfortable lateral acceleration in corners. */
  latAccel: 2.6,
  latAccelAggressive: 5.5,
  minGap: 2.1,
  thinkHz: 12,
  /** Seconds of zero progress before a car starts improvising, and before it is retired out of view. */
  blockedSwerve: 2.5,
  blockedRetire: 28,
} as const;

export const SIGNALS = { greenMajor: 20, greenMinor: 13, yellow: 3.4, allRed: 1.8, pedOnly: 12 } as const;

export const PEDS = {
  max: 70,
  spawnMin: 45,
  spawnMax: 115,
  keep: 140,
  visibleRange: 100,
  walk: [1.15, 1.65] as const,
  jog: 3.4,
  run: 5.2,
  /** Peds per metre of footpath before zone and time of day. */
  perMetre: 1 / 48,
  thinkNear: 0.1,
  thinkFar: 0.28,
  nearRange: 55,
  /** A car faster than this heading at a ped makes them dive. */
  diveSpeed: 4.5,
  diveTime: 1.15,
} as const;

/** Heat added per crime at scale 1. Star thresholds are in WANTED.stars. */
export const CRIME_HEAT = {
  hitPed: 14, hitCop: 34, ramCop: 24, stealCar: 16, recklessDriving: 4, pathDriving: 4, assault: 12, propDamage: 3, trespass: 6, evade: 5, gadgetPed: 7, redLight: 3, wreckVehicle: 18,
} as const;

export const WANTED = {
  /** Heat needed for 1..5 stars. */
  stars: [12, 40, 85, 150, 240],
  maxHeat: 300,
  /** Seconds unseen in `search` before the heat is dropped, by star. */
  evadeSeconds: [0, 11, 16, 23, 31, 40],
  /** Seconds without line of sight before a pursuit turns into a search, by star. */
  loseSight: [0, 2.2, 2.6, 3.2, 3.8, 4.5],
  /** How far officers can see the player on foot and in a vehicle. */
  seeFoot: 48,
  seeVehicle: 85,
  /** Multiplier once the player has swapped vehicle or changed from car to foot unseen. */
  disguised: 0.3,
  witnessRange: 42,
  officerRange: 70,
  /** Seconds a bystander needs on the phone before the report lands. */
  callSeconds: [1.8, 3.4] as const,
  /** Heat fades while not wanted. */
  heatDecay: 0.6,
  /** Seconds of being held to be busted, by star. */
  bustSeconds: [0, 3.4, 3.1, 2.8, 2.5, 2.2],
  bustReach: 2.3,
  /** A vehicle slower than this can be approached and opened. */
  bustVehicleSpeed: 2.2,
} as const;

/** Units on scene per star. `road` = roadblocks laid ahead of the player. */
export const DISPATCH = [
  { bikes: 0, carts: 0, cruisers: 0, road: 0, every: 9 },
  { bikes: 2, carts: 0, cruisers: 0, road: 0, every: 6 },
  { bikes: 1, carts: 2, cruisers: 0, road: 0, every: 5.5 },
  { bikes: 0, carts: 1, cruisers: 2, road: 0, every: 5 },
  { bikes: 0, carts: 1, cruisers: 4, road: 1, every: 4.2 },
  { bikes: 0, carts: 2, cruisers: 5, road: 2, every: 3.4 },
] as const;

export const POLICE = {
  spawnMin: 75,
  spawnMax: 165,
  keep: 260,
  /** Officers leave the vehicle inside this range of a slow or on-foot player. */
  dismount: 13,
  remount: 26,
  runSpeed: [0, 5.0, 5.2, 5.5, 5.8, 6.0],
  /** Share of the vehicle's top speed a pursuing driver will use, by star. */
  pace: [0, 0.8, 0.85, 0.8, 0.88, 0.95],
  maxPursuitSpeed: 38,
  tackleStars: 3,
} as const;
