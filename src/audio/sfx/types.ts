import type { SfxBus } from '../../core/types';
/** Renders one variant of a sound as mono samples at sample rate sr. */
export type Recipe = (sr: number, variant: number) => Float32Array;
export interface SoundDef {
  recipe: Recipe;
  /** Number of random variations. */ variants?: number;
  bus?: SfxBus; volume?: number;
  /** Distance (m) up to which it is at full level, and the distance at which it is dropped. */ ref?: number; max?: number;
  /** 0..10. Higher survives when voices run out. */ priority?: number;
  /** Simultaneous voices of this id, and the shortest gap between two starts (s). */ limit?: number; gap?: number;
  /** Random pitch spread in semitones. */ spread?: number;
  loop?: boolean; /** Amount sent to the place reverb. */ wet?: number;
}
export type SoundBank = Record<string, SoundDef>;
