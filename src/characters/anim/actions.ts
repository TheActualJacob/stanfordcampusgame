/** What each CharacterAction looks like: a clip on the upper body (whole body when standing still), or a pose built in code. */
import type { CharacterAction } from '../../core/types';
import type { Gesture } from './gestures';
import { SECS } from '../body/evade';
import { BODY, B, END } from '../rig/skeleton';

export type Pose = 'kick' | 'point' | 'handsup' | 'scared' | Gesture; export type Prop = 'phone' | 'cup' | 'camera' | 'book' | 'box';
export interface Act {
  clips?: string[]; /** seconds to skip at the start / stop before the end */ from?: number; to?: number; /** playback speed */ rate?: number;
  /** keeps going until stopAction */ hold?: boolean; /** legs join in when standing still */ legs?: boolean; /** fade in / out, s */ in?: number; out?: number;
  /** code pose */ pose?: Pose; sec?: number; /** object in the right hand, or between both */ prop?: Prop; /** lips move */ mouth?: number; mask?: 'upper' | 'arms' | 'right';
}
export const ACTS: Record<CharacterAction, Act> = {
  // nobody fights here (docs/PLAY.md): the old names stay so that callers keep working
  punch: { clips: ['wave'], legs: true, in: .2, out: .3, mask: 'arms' }, kick: { pose: 'kick', sec: .8, in: .1, out: .2 }, throw: { clips: ['throw'], legs: true, in: .08, out: .25, rate: 1.35, from: .12 },
  aim: { clips: ['aim'], hold: true, in: .14, out: .2 }, shoot: { clips: ['shoot'], in: .05, out: .25, to: .5 },
  wave: { clips: ['wave'], legs: true, in: .2, out: .3, mask: 'arms' }, talk: { clips: ['talk1', 'talk2'], hold: true, legs: true, in: .4, out: .5, mouth: .8 }, phone: { clips: ['text'], hold: true, legs: true, in: .4, out: .45, prop: 'phone' },
  cheer: { clips: ['cheer'], hold: true, legs: true, in: .25, out: .4, mouth: .7 }, dance: { clips: ['dance1', 'dance2'], hold: true, legs: true, in: .4, out: .5 }, sit: { clips: ['sit'], hold: true, legs: true, in: .55, out: .5 },
  scared: { pose: 'scared', hold: true, in: .18, out: .4, mouth: .3 }, point: { pose: 'point', sec: 1.6, in: .2, out: .3 }, pickup: { clips: ['pickup'], legs: true, in: .12, out: .25 }, handsup: { pose: 'handsup', hold: true, in: .3, out: .4 },
  drink: { clips: ['drink'], legs: true, in: .4, out: .5, prop: 'cup', mask: 'right' }, yell: { clips: ['yell'], hold: true, legs: true, in: .2, out: .4, mouth: 1 }, enterCar: { hold: true }, exitCar: { hold: true },
  clap: { clips: ['clap'], hold: true, legs: true, in: .3, out: .4 }, dive: { sec: SECS.dive }, tumble: { sec: SECS.front }, // whole-body moves, see Animator.stunt
  highfive: { pose: 'highfive', sec: 1, in: .1, out: .2 }, annoyed: { clips: ['angry'], pose: 'annoyed', legs: true, in: .25, out: .45, to: 3.4, mouth: .9 }, shrug: { pose: 'shrug', sec: 1.5, in: .1, out: .2 }, bow: { pose: 'bow', sec: 1.9, in: .1, out: .2 },
  photo: { pose: 'photo', sec: 2.6, in: .4, out: .4, prop: 'camera' }, study: { clips: ['sit'], pose: 'study', hold: true, legs: true, in: .55, out: .5, prop: 'book' }, carry: { pose: 'carry', hold: true, in: .3, out: .3, prop: 'box' },
  glide: { clips: ['sit'], pose: 'glide', hold: true, legs: true, in: .4, out: .3 }, kite: { pose: 'kite', hold: true, in: .4, out: .4 }, laugh: { clips: ['laugh'], legs: true, in: .3, out: .5, mouth: .8 }, idleLook: { clips: ['look1', 'look2'], legs: true, in: .5, out: .6 },
};
/** Brushing the dirt off after a tumble. Not something anybody asks for by name. */ export const DUST: Act = { clips: ['dust'], legs: true, in: .25, out: .35, rate: 1.12 };
const mask = (set: (m: Float32Array) => void) => { const m = new Float32Array(BODY); set(m); return m; }, fill = (m: Float32Array, b: number, v: number) => m.fill(v, b, END[b]);
export const MASK = {
  upper: mask(m => { fill(m, B.spine, 1); m[B.spine] = .35; m[B.spine1] = .7; }),
  arms: mask(m => { fill(m, B.clavL, 1); fill(m, B.clavR, 1); m[B.chest] = .5; m[B.neck] = m[B.head] = .6; m[B.spine1] = .3; }),
  right: mask(m => { fill(m, B.clavR, 1); m[B.chest] = .4; m[B.neck] = m[B.head] = .8; }),
  all: mask(m => m.fill(1)),
};
/** Seconds until a one-shot action is over, for everything that does not see the animation. */
export const LENGTH: Partial<Record<CharacterAction, number>> = { punch: 2.6, kick: .8, dive: SECS.dive, tumble: SECS.front, highfive: 1, annoyed: 3.4, shrug: 1.5, bow: 1.9, photo: 2.6, throw: .95, shoot: .5, wave: 2.6, pickup: .8, drink: 7.6, laugh: 6, idleLook: 4.6, point: 1.6, enterCar: 1.2, exitCar: 1.1 };
