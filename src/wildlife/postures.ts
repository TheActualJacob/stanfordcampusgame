/** Named ways to stand, sit and look for each kind of body. Angles in radians, see KEYS in quad.ts. */
import type { Posture } from './quad';
export const SQUIRREL = {
  stand: { t1: .1, t2: .25, t3: .25, t4: 0, t5: -.35, neck: .05, head: -.05 },
  run: { t1: -.12, t2: -.1, t3: -.15, t4: -.2, t5: -.2, neck: .05, neck2: .05, head: -.05 },
  sit: { drop: .22, fwd: -.1, pitch: .85, bend1: .22, bend2: -.5, neck: .25, neck2: .05, head: -.3, t1: .75, t2: .7, t3: .35, t4: -.45, t5: -1, paws: 1, pawF: .32, pawU: -.4, flat: 1, hind: .12 },
  tall: { drop: -.25, fwd: -.15, pitch: 1.2, bend1: .15, bend2: 0, neck: 1.2, neck2: .7, head: .02, t1: .1, t2: -.1, t3: .1, t4: .1, t5: .1, paws: 1, pawF: .12, pawU: -.75, flat: 1, hind: .25 },
  sniff: { drop: -.05, pitch: -.12, bend1: -.12, bend2: -.2, neck: -.7, neck2: -.85, head: -.95, t1: .3, t2: .3, t3: .3, t4: -.1, t5: -.4 },
  dig: { drop: -.05, pitch: -.1, bend1: -.2, bend2: -.25, neck: -.8, neck2: -.95, head: -1.05, front: .12, t1: .6, t2: .5, t3: .3, t4: -.4, t5: -.7 },
  cling: { t1: 0, t2: -.05, t3: -.1, t4: -.1, t5: -.05, wide: .5, neck: .25, neck2: .35, head: .3, drop: .22 },
} satisfies Record<string, Posture>;
import type { BPosture } from './bird';
/** Birds. Species add their own standing angle on top (see STANCE). */
export const BIRD = {
  stand: {}, alert: { drop: -.12, n1: .25, n2: .2, n3: .15, pitch: .15 }, peck: { pitch: -.62, n1: -.75, n2: -.95, n3: -1.05, head: -1.15, peck: 1, tail: .1 }, look: { pitch: -.05, head: .1 },
  preen: { n1: .5, n2: .2, n3: -.5, head: -.9, yaw: 2.2, droop: .5, puff: 1 }, rest: { drop: .38, puff: 1.6, n1: .12, n2: .1, head: -.05, n3: .05 }, call: { pitch: -.28, n1: -.35, n2: -.35, n3: -.2, head: .05, jaw: .5, fan: .25, droop: .3 }, sun: { drop: .3, droop: 1, fan: .5, puff: 1.2 },
  crouch: { drop: .4, pitch: -.12, n1: -.1, head: .1, open: 0 }, fly: { open: 1, tuck: 1, pitch: 0, fan: .12, n1: -.35, n2: -.3, n3: -.15 }, brake: { open: 1, tuck: .55, pitch: .75, fan: .55, tail: -.5, n1: -.1 }, swim: { swim: 1, tail: .12 }, dabble: { swim: 1, pitch: -1.45, n1: -1.9, n2: -1.9, n3: -1.9, head: -1.9, tail: .2 }, sip: { swim: 1, pitch: -.12, n1: -.6, n2: -.9, n3: -.8, head: -.5 },
} satisfies Record<string, BPosture>;
