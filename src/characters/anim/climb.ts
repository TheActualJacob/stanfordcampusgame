/**
 * Vaulting over and climbing onto things. The player system moves the body along its path; this puts hands and feet on the real edge.
 * Everything is in the person's own space: x ahead, y up, z to the right, feet at the origin.
 */
import { B } from '../rig/skeleton';
import { axis, fk, reach, sample, settle, shift, spin } from '../rig/pose';
import type { Animator } from './animator';

export interface ClimbState { kind: 'vault' | 'mantle' | 'climb'; /** 0..1 */ t: number; /** distance to the edge */ x: number; /** its height above the feet right now */ y: number }
const ease = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const ARMS = [[B.armL, B.foreL, B.handL, -1], [B.armR, B.foreR, B.handR, 1]] as const, LEGS = [[B.thighL, B.calfL, B.footL, -1], [B.thighR, B.calfR, B.footR, 1]] as const;

export function climbPose(a: Animator, c: ClimbState, dt: number, bones: readonly number[]) {
  const { pose, bank, rest, body: o } = a, P = o.p, { t, x, y } = c, vault = c.kind === 'vault';
  if (vault) sample(pose, bank.get('air'), .2, 1, bones, true);
  else { // hang, fold up over the edge, stand
    const fold = ease((t - .2) / .3), up = ease((t - .72) / .28); sample(pose, bank.get('air'), .2, (1 - fold) * (1 - up), bones, true); sample(pose, bank.get('crouch'), 0, fold * (1 - up), bones, false); if (up > 0) sample(pose, bank.get('idle1', rest.sex), 0, up, bones, false);
  }
  settle(pose, bones); a.bridged(dt, bones); fk(rest, pose, o, bones);
  if (vault) {
    const over = Math.sin(Math.PI * Math.min(1, t * 1.08)); axis(1, 0, 0, -.95 * over); spin(o, B.pelvis); axis(1, 0, 0, .55 * over); spin(o, B.spine1); axis(0, 0, 1, -.3 * over); spin(o, B.spine1);
    const w = ease(t / .14) * (1 - ease((t - .56) / .16)), [s, f, h] = ARMS[0]; shift(o, 0, -.06 * w, 0); reach(o, s, f, h, x + .16, y + .035, -.3, -.7, .1, -1, w);
    // both feet clear the top while they are above it
    for (const [th, ca, fo, side] of LEGS) { const k = fo * 3, near = ease((P[k] - x + .35) / .3) * over; if (near > 0 && P[k + 1] < y + .16) reach(o, th, ca, fo, P[k] + .1, y + .16, P[k + 2] + (side < 0 ? .06 : .12), 1, .35, .3, near); }
    return;
  }
  const bend = Math.sin(Math.PI * Math.min(1, t / .9)); axis(0, 0, 1, -.42 * bend); spin(o, B.spine1);
  const hold = ease(t / .1) * (1 - ease((t - .58) / .2)); for (const [s, f, h, side] of ARMS) reach(o, s, f, h, x + .07, y + .035, side * .23, -.45, .1, side, hold);
  const step = ease((t - .34) / .16) * (1 - ease((t - .78) / .2)); { const [th, ca, fo] = LEGS[1]; reach(o, th, ca, fo, Math.max(x + .2, P[fo * 3]), y + rest.ankle, .1, 1, .2, .25, step); }
  // nobody puts a shin through the wall: what is still below the edge stays in front of it
  for (const [th, ca, fo, side] of LEGS) { const k = fo * 3, below = ease((y + .02 - P[k + 1]) / .12) * (side > 0 ? 1 - step : 1); if (below > 0 && P[k] > x - .13) reach(o, th, ca, fo, x - .13, P[k + 1], P[k + 2], .6, -.2, side * .8, below); }
}
