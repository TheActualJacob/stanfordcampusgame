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
  cling: { t1: 0, t2: -.05, t3: -.1, t4: -.1, t5: -.05, wide: .62, front: .16, hind: -.16, neck: .25, neck2: .35, head: .3, drop: .3 },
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
/** A dog that carries its tail low and its head level. */
export const COYOTE = { ...DOG, stand: {}, run: { neck: -.3, neck2: -.25, head: .06, earP: -.15, t1: .28, t2: .2, t3: .1 }, go: { neck: -.22, neck2: -.18, head: .04 }, look: { neck: .12, neck2: .12, head: .08, earP: .1 }, sniff: { ...DOG.sniff, neck: -1.15, neck2: -1.35, head: -.8, t1: 0, t2: 0 } } satisfies Record<string, Posture>;
/** Deer and cattle. Necks are measured from how they are carried: about 60 degrees up for a deer, level for a cow. */
export const DEER = {
  stand: {}, walk: { neck: -.2, neck2: -.15, head: .02 }, run: { neck: -.3, neck2: -.2, head: .12, earP: -.4, t1: .9 }, alert: { neck: .16, neck2: .2, head: .12, earP: .25, t1: .15 }, graze: { drop: .02, pitch: -.05, bend1: -.06, bend2: -.14, neck: -1.72, neck2: -1.98, head: -.72, front: .12, wide: .3 },
  lie: { drop: .7, pitch: .02, neck: .05, neck2: .05, flat: 1, hind: .3, front: .34, wide: .35 }, groom: { neck: -.4, neck2: -1, head: -.7, yaw: 2.1, bend2: -.05 },
} satisfies Record<string, Posture>;
export const COW = { stand: {}, walk: { neck: -.22, neck2: -.2, head: .08 }, run: { neck: -.1, neck2: -.05, head: .14, t1: .8, t2: .3 }, alert: { neck: .16, neck2: .2, head: .24, earP: .2 }, graze: { drop: .04, pitch: -.07, bend1: -.03, bend2: -.1, neck: -1.62, neck2: -1.82, head: -.3, front: .14, wide: .15 }, lie: { drop: .66, neck: -.05, neck2: 0, flat: 1, hind: .26, front: .22, wide: .3 } } satisfies Record<string, Posture>;
/** The hare is built sitting, so 0 is its crouch; it unfolds to hop and run. */
export const RABBIT = {
  loaf: { drop: .16, bend2: -.06, neck: -.35, neck2: -.3, head: .02, earP: 1.15, front: -.08 }, graze: { drop: .02, pitch: -.1, bend1: -.12, bend2: -.22, neck: -1.15, neck2: -1.25, head: -.75, earP: .35 }, alert: { pitch: .12, bend1: .04, neck: .12, neck2: .15, head: .02, earP: -.12 },
  tall: { drop: -.35, fwd: -.12, pitch: .95, bend1: .1, bend2: .05, neck: .35, neck2: .25, head: 0, earP: -.12, paws: 1, pawF: .1, pawU: -.75, hind: .15 }, hop: { drop: -.12, neck: -.1, earP: .15 }, run: { drop: -.34, bend1: -.04, bend2: -.04, neck: -.4, neck2: -.35, head: .06, earP: .75, t1: .5 }, groom: { pitch: .42, bend1: .05, bend2: -.3, neck: -.2, neck2: -.5, head: -.6, paws: 1, pawF: .3, pawU: -.18, earP: .5 },
} satisfies Record<string, Posture>;
export const LIZARD = { bask: { drop: -.12, pitch: .1, neck: .28, neck2: .2, head: .12, wide: .12 }, run: { drop: .02, neck: .1, wide: .1 } } satisfies Record<string, Posture>;
/** Birds. Species add their own standing angle on top (see STANCE). */
export const BIRD = {
  stand: {}, alert: { drop: -.12, n1: .25, n2: .2, n3: .15, pitch: .15 }, peck: { pitch: -.62, n1: -.75, n2: -.95, n3: -1.05, head: -1.15, peck: 1, tail: .1 }, look: { pitch: -.05, head: .1 },
  preen: { n1: .5, n2: .2, n3: -.5, head: -.9, yaw: 2.2, droop: .5, puff: 1 }, rest: { drop: .38, puff: 1.6, n1: .12, n2: .1, head: -.05, n3: .05 }, call: { pitch: -.28, n1: -.35, n2: -.35, n3: -.2, head: .05, jaw: .5, fan: .25, droop: .3 }, sun: { drop: .3, droop: 1, fan: .5, puff: 1.2 },
  crouch: { drop: .4, pitch: -.12, n1: -.1, head: .1, open: 0 }, fly: { open: 1, tuck: 1, pitch: 0, fan: .12, n1: -.35, n2: -.3, n3: -.15 }, brake: { open: 1, tuck: .55, pitch: .75, fan: .55, tail: -.5, n1: -.1 }, swim: { swim: 1, tail: .12 }, dabble: { swim: 1, pitch: -1.45, n1: -1.9, n2: -1.9, n3: -1.9, head: -1.9, tail: .2 }, sip: { swim: 1, pitch: -.12, n1: -.6, n2: -.9, n3: -.8, head: -.5 },
} satisfies Record<string, BPosture>;
