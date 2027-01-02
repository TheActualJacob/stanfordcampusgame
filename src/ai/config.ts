/** Every number worth tuning lives here. Metres, seconds, m/s unless noted. */
export const TRAFFIC = {
  /** Most AI-driven cars this client keeps alive at density 1, high quality. */
  maxCars: 26,
  maxBikes: 14,
  maxParked: 26,
  maxParkedBikes: 10,
  spawnMin: 90,
  spawnMax: 240,
  /** Bikes and carts are small, so they may appear a bit closer. */
  bikeSpawnMin: 60,
  bikeSpawnMax: 135,
  keep: 285,
  keepBike: 172,
  parkedSpawn: 135,
  parkedKeep: 165,
  /** Cars along the outer side of the ring around the Oval: how full by day and at night, and most of them at a time. It is open ground, so they may appear in view beyond `seen`. */
  ring: { day: 0.65, night: 0.12, most: 40, spawn: 170, keep: 200, seen: 125 },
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
  /** Close enough to be met. Further out the characters system draws distant walkers. */
  spawnMax: 92,
  keep: 118,
  visibleRange: 100,
  walk: [1.15, 1.65] as const,
  jog: 3.4,
  run: 5.2,
  /** Peds per metre of footpath before zone and time of day. */
  perMetre: 1 / 48,
  thinkNear: 0.1,
  thinkFar: 0.28,
  nearRange: 55,
} as const;

/** Gadgets nobody minds being thrown, flown or pointed at them. */
export const HARMLESS = /disc|frisbee|kite|camera|photo/i;

/** Getting out of the way of vehicles. */
export const EVADE = {
  /** Seconds before contact at which people move: for reckless drivers, and for ones who will stop anyway. */
  lead: 1.55,
  leadLawful: 0.55,
  /** Where no car should be, they jump sooner. */
  leadMall: 1.75,
  /** For the case that a turning car straightens up. */
  leadAlt: 1.05,
  /** Riders of two-wheelers swerve first, and hop off when there is less time than this. */
  hopOff: 1.15,
  /** Nobody dives earlier than this: a dive cannot be changed for over a second, and drivers do steer. */
  diveWithin: 0.95,
  /** Hopping aside, m/s. */
  step: 3.6,
  /** A dive without help from the characters system: speed and distances. */
  dive: 6.4,
  /** What `Character.dodge` does: how far it goes in all, and in which time. A dive covers 2.2 m in the first half second and rolls on. */
  own: { step: [1.45, 0.42], dive: [3.3, 0.97] },
  /** Room a person needs, and how much more per second of looking ahead. */
  body: 0.42,
  doubt: 0.3,
} as const;

/** What people think of the player (0 to 100, kept by the economy). */
export const GOODWILL = {
  step: 0.3, dive: 1.5, touch: 6, crossing: 1.5,
  /** Driving on a mall for people and bicycles: scares cost this much more, and every few seconds somebody tells you off. */
  mall: 1.5, toldOff: 0.4, every: [2.6, 4.5],
} as const;

/** The stream of bicycles between classes. */
export const CLASSES = {
  /** Hours before whose end people set off: from 8:50 to 16:50. */ first: 8, last: 16,
  /** Minutes past the hour when it begins to swell, and past the next hour when it has died down. */ from: 46, until: 11,
  /** Riders near the player at the height of it. They take the place of cars and of people on foot, so the totals stay the same. */ riders: 32, /** cars that stay at the least */ cars: 8, /** people on foot who make room */ walkers: 18,
  /** No new ones while this many are within 60 m of the player: a mall is 5 m wide. */ close: 13,
  /** A way counts if it passes this close to the player, m. Dorms further out than `far` from the Quad do not take part. */ reach: 60, far: 950,
  /** Most riders in a group. */ group: 4,
  /** Pace of a group, times the usual speed, and how much its members differ. */ pace: [0.78, 1.45], differ: 0.06,
  /** Metres riders keep to the right of the usual line where there is room. */ spread: [0, 0.8],
} as const;

export const TOURS = { max: 1, size: 7, every: 40, pace: 1.15, talk: [10, 18] as const } as const;
/** Shuttles at their stops, seconds. */
export const SHUTTLE = { dwell: 8, dwellForPlayer: 14, reach: 7 } as const;

/** What people do with each other and around the player (peds/social.ts). */
export const SOCIAL = {
  /** Share of walkers who are out with somebody. */ pairs: 0.3,
  /** People within 50 m that make a place look alive at a busy hour. */ near: 26,
  /** Metres to a bench worth walking to. */ bench: 11,
  /** Metres within which a horn is meant for you. */ horn: 17,
} as const;
