/** Named ways to stand, sit and look for each kind of body. Angles in radians, see KEYS in quad.ts. */
import type { Posture } from './quad';
import type { BPosture } from './bird';
export const SQUIRREL = {
  stand: { t1: .35, t2: .4, t3: .3, t4: -.35, t5: -.85, neck: .05, head: -.05 },
  run: { t1: -.12, t2: -.1, t3: -.15, t4: -.2, t5: -.2, neck: .05, neck2: .05, head: -.05 },
  sit: { drop: .26, fwd: -.08, pitch: .8, bend1: .2, bend2: -.38, neck: .3, neck2: .1, head: -.22, t1: .85, t2: .8, t3: .35, t4: -.6, t5: -1.15, paws: 1, pawF: .5, pawU: -.3, flat: 1, hind: .14 },
  tall: { drop: -.25, fwd: -.15, pitch: 1.2, bend1: .15, bend2: 0, neck: 1.2, neck2: .7, head: .02, t1: .1, t2: -.1, t3: .1, t4: .1, t5: .1, paws: 1, pawF: .12, pawU: -.75, flat: 1, hind: .25 },
  sniff: { drop: -.05, pitch: -.12, bend1: -.12, bend2: -.2, neck: -.7, neck2: -.85, head: -.95, t1: .5, t2: .4, t3: .3, t4: -.4, t5: -.8 },
  dig: { drop: -.05, pitch: -.1, bend1: -.2, bend2: -.25, neck: -.8, neck2: -.95, head: -1.05, front: .12, t1: .75, t2: .5, t3: .25, t4: -.6, t5: -.95 },
  cling: { t1: 0, t2: -.05, t3: -.1, t4: -.1, t5: -.05, wide: .5, neck: .25, neck2: .35, head: .3, drop: .22 },
} satisfies Record<string, Posture>;
/** Dogs, coyotes and cats. The neck and head are 0 when carried as the animal is built. */
export const DOG = {
  stand: { t1: .15, t2: .1 }, run: { t1: .2, t2: .05, neck: -.28, neck2: -.18, head: .02, earP: -.25 }, happy: { t1: .75, t2: .45, t3: .25, neck: .12, head: .12 },
  sit: { drop: .52, fwd: -.12, pitch: .6, bend1: .06, bend2: -.08, neck: .25, neck2: .15, head: .02, t1: .55, t2: .35, flat: 1, hind: .3, front: -.06 },
  lie: { drop: .68, fwd: 0, pitch: .02, bend1: .02, bend2: .02, neck: .15, neck2: .12, head: .02, t1: .3, t2: .4, t3: .2, flat: 1, hind: .34, front: .62, wide: .55 },
  sniff: { drop: -.02, pitch: -.08, bend1: -.06, bend2: -.14, neck: -1.35, neck2: -1.5, head: -.95, t1: .35, t2: .2 },
  bow: { drop: -.06, fwd: -.05, pitch: -.3, bend1: -.1, bend2: -.02, neck: .55, neck2: .4, head: .15, front: .42, t1: 1.3, t2: .5, wide: .25 },
  shake: { neck: -.15, neck2: -.1, wide: .35, t1: .2 }, look: { neck: .15, neck2: .1, head: .06, t1: .35, t2: .2 }, stalk: { drop: .16, neck: -.62, neck2: -.45, head: .05, t1: -.1 },
} satisfies Record<string, Posture>;
/** Deer and cattle. Necks are measured from how they are carried: about 60 degrees up for a deer, level for a cow. */
export const DEER = {
  stand: {}, walk: { neck: -.2, neck2: -.15, head: .02 }, run: { neck: -.3, neck2: -.2, head: .12, earP: -.4, t1: .9 }, alert: { neck: .16, neck2: .2, head: .12, earP: .25, t1: .15 }, graze: { drop: .02, pitch: -.05, bend1: -.06, bend2: -.14, neck: -1.72, neck2: -1.98, head: -.72, front: .12, wide: .3 },
  lie: { drop: .7, pitch: .02, neck: .05, neck2: .05, flat: 1, hind: .3, front: .34, wide: .35 }, groom: { neck: -.4, neck2: -1, head: -.7, yaw: 2.1, bend2: -.05 },
} satisfies Record<string, Posture>;
export const COW = { stand: {}, walk: { neck: -.08, head: .03 }, run: { neck: .15, neck2: .15, head: .1, t1: .8 }, alert: { neck: .38, neck2: .36, head: .32, earP: .2 }, graze: { pitch: -.03, bend1: -.03, bend2: -.08, neck: -.98, neck2: -1.12, head: -.42, front: .06 }, lie: { drop: .66, neck: .12, neck2: .1, flat: 1, hind: .26, front: .22, wide: .3 } } satisfies Record<string, Posture>;
export const RABBIT = {
  loaf: { drop: .42, fwd: .05, pitch: .1, bend1: -.05, bend2: -.1, neck: -.15, head: .1, earP: 1.05, flat: 1, hind: .42, front: -.12 }, graze: { drop: .3, pitch: -.05, bend1: -.12, bend2: -.2, neck: -.95, neck2: -1, head: -.5, earP: .25, flat: 1, hind: .4 }, alert: { drop: .34, pitch: .2, bend2: -.05, neck: .3, neck2: .25, head: .02, earP: -.3, flat: 1, hind: .4 },
  tall: { drop: .1, fwd: -.1, pitch: 1.05, bend1: .12, bend2: -.05, neck: .5, neck2: .4, head: .02, earP: -.25, paws: 1, pawF: .05, pawU: -.62, flat: 1, hind: .5 }, hop: { neck: -.1, earP: .15 }, run: { neck: -.25, neck2: -.2, head: .1, earP: .5, t1: .5 }, groom: { drop: .3, pitch: .45, bend1: -.1, bend2: -.3, neck: -.2, neck2: -.5, head: -.7, paws: 1, pawF: .35, pawU: -.2, flat: 1, hind: .45, earP: .5 },
} satisfies Record<string, Posture>;
export const CAT = {
  stand: { t1: .3, t2: .1 }, run: { drop: .08, neck: -.35, neck2: -.3, head: .05, earP: -.3, t1: -.2 }, look: { drop: .06, neck: .15, neck2: .12, head: .04 }, sit: { drop: .54, fwd: -.12, pitch: .66, bend1: .02, bend2: -.12, neck: .3, neck2: .2, head: -.02, t1: -.35, t2: -.2, tyaw: 1.3, flat: 1, hind: .34, front: -.12 }, loaf: { drop: .6, bend2: -.04, neck: .1, neck2: .1, head: 0, t1: -.55, tyaw: 1.5, flat: 1, hind: .3, front: .12, wide: -.2 },
  groom: { drop: .54, fwd: -.12, pitch: .6, bend1: -.05, bend2: -.35, neck: -.35, neck2: -.7, head: -.75, yaw: .5, t1: -.35, tyaw: 1.3, flat: 1, hind: .34, front: -.12 }, stretch: { drop: -.06, pitch: -.42, bend1: -.12, bend2: .05, neck: .6, neck2: .4, head: .15, front: .45, t1: 1.1, t2: .3 }, rub: { neck: .1, head: .15, t1: 1.15, t2: .25, t3: .1 }, stalk: { drop: .2, neck: -.4, neck2: -.35, head: .1, t1: -.3 }, go: { neck: -.12, neck2: -.1, head: .04, t1: -.1 }, sniff: { neck: -1.05, neck2: -1.2, head: -.7 },
} satisfies Record<string, Posture>;
export const LIZARD = { bask: { drop: -.12, pitch: .1, neck: .28, neck2: .2, head: .12, wide: .12 }, run: { drop: .02, neck: .1, wide: .1 } } satisfies Record<string, Posture>;
/** Birds. Species add their own standing angle on top (see STANCE). */
export const BIRD = {
  stand: {}, alert: { drop: -.12, n1: .25, n2: .2, n3: .15, pitch: .15 }, peck: { pitch: -.62, n1: -.75, n2: -.95, n3: -1.05, head: -1.15, peck: 1, tail: .1 }, look: { pitch: -.05, head: .1 },
  preen: { n1: .5, n2: .2, n3: -.5, head: -.9, yaw: 2.2, droop: .5, puff: 1 }, rest: { drop: .38, puff: 1.6, n1: .12, n2: .1, head: -.05, n3: .05 }, call: { pitch: -.28, n1: -.35, n2: -.35, n3: -.2, head: .05, jaw: .5, fan: .25, droop: .3 }, sun: { drop: .3, droop: 1, fan: .5, puff: 1.2 },
  crouch: { drop: .4, pitch: -.12, n1: -.1, head: .1, open: 0 }, fly: { open: 1, tuck: 1, pitch: 0, fan: .12, n1: -.35, n2: -.3, n3: -.15 }, brake: { open: 1, tuck: .55, pitch: .75, fan: .55, tail: -.5, n1: -.1 }, swim: { swim: 1, tail: .12 }, dabble: { swim: 1, pitch: -1.45, n1: -1.9, n2: -1.9, n3: -1.9, head: -1.9, tail: .2 }, sip: { swim: 1, pitch: -.12, n1: -.6, n2: -.9, n3: -.8, head: -.5 },
} satisfies Record<string, BPosture>;
