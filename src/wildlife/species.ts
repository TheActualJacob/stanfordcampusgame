import type { GaitSpec } from './quad'; import type { BirdMove, BPosture } from './bird';
export interface Look { gait?: GaitSpec; postures?: 'SQUIRREL'; bird?: BirdMove; stance?: BPosture }
export const SPECIES: Record<string, Look> = {
  squirrel: { gait: { hop: true, stride: [1.6, 2.6], leap: .75, flex: .5, lift: .28, fold: .7, quick: 13, tail: 1.4 }, postures: 'SQUIRREL' },
  robin: { bird: { flap: 9, amp: 1, flex: .85, stride: 1.7, bob: 0 }, stance: { pitch: .5, tail: .1 } },
  jay: { bird: { hop: true, flap: 7, amp: .95, flex: .75 }, stance: { pitch: .42, tail: -.1 } },
  crow: { bird: { flap: 3.6, amp: .72, flex: .5, stride: 1.4, bob: .22 }, stance: { pitch: .28 } },
  pigeon: { bird: { flap: 6.5, amp: 1.05, flex: .6, stride: 1.5, bob: .5, trail: true, sweep: .15 }, stance: { pitch: .22 } },
  gull: { bird: { flap: 2.7, amp: .55, flex: .5, stride: 1.3, bob: .1, trail: true, sweep: .2, dihedral: .1 }, stance: { pitch: .06 } },
};
