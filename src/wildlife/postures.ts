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
