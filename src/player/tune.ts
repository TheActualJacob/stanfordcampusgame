/** Every number worth turning, in one place. Metres, seconds, radians. */
export const MOVE = {
  walk: 1.6, jog: 3.9, sprint: 6.7, tired: 4.7, crouch: 1.75, aim: 2.2, swim: 1.5, swimFast: 2.5,
  /** m/s² */ accel: 15, sprintAccel: 8.5, brake: 19, air: 4.5,
  /** Turn rate of the direction of travel at a walk and at a sprint, rad/s. */ turnSlow: 13, turnFast: 4.6,
  /** Seconds of sprint in a full lungful, seconds to refill, wait before refilling. */ breath: 11, refill: 6, rest: .8, jumpCost: .05,
  jumpBuffer: .14, /** landing speed that costs Cool and ends in a roll, and the speed after which the player sits there dizzy, m/s */ hurtFall: 10.5, knockFall: 13.5, /** seconds of that */ dizzy: 1.7,
};
export const VAULT = { /** wall height for a vault, a mantle, a climb */ min: .42, vault: 1.15, climb: 2.05, reach: .75, /** wall thicker than this is climbed onto */ thick: .95 };
/** Empty hands. Metres: how close for a high five, a door, a wave. `clap`: seconds until the hands meet. `again`: before the same person wants another one. `thanks`: between goodwill for it. */
export const HANDS = { five: 1.9, door: 1.7, wave: 10, clap: .42, gap: .9, again: 90, thanks: 20 };
export const BOARD = { reach: 3.4, hold: .36, /** m/s: nobody catches a vehicle faster than this */ catch: 3.5, /** m/s: above this the player bails out */ bail: 7.5, /** below this he steps out */ step: 2.6, timeout: 9 };
export const CAM = {
  foot: { dist: 3.7, far: 5.6, height: 1.52, shoulder: .36, rise: .2, pitch: -.125 }, aim: { dist: 1.55, shoulder: .56, fov: -15 }, inside: 2.5,
  /** Paragliding: far enough back to see the whole wing, looking a little down on the campus. */ glide: { dist: 11.5, far: 18, height: 2.6, pitch: -.2, fov: 4, roll: .3 },
  car: { dist: 2.05, len: .9, far: 1.55, height: .92, pitch: -.105 },
  /** Sphere the camera keeps clear of walls. Must cover the near plane corners. */ radius: .34,
  /** Extra field of view at speed, degrees, reached at `fovAt` m/s. */ fovCar: 13, fovAt: 46, fovSprint: 5, /** extra distance at speed */ pull: 1.1,
  /** Auto-centre: wait after the last look input, then ease with this time constant. */ wait: .85, ease: .42,
  /** First person: from the head joint to the lens. */ eye: { ahead: .16, up: .1, left: .07 },
  sway: .0032, shake: .05, minPitch: -1.25, maxPitch: 1.1,
};
