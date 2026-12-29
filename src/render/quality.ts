import type { Quality } from '../core/types';
export interface Tier { /** texels per cascade side */ shadow: number; /** near shadows every n frames while the camera is slow */ near: number; taps: number; contact: boolean; ao: string | null; aoHalf: boolean; /** most pixels in the canvas, millions */ out: number; /** pixels the scene is drawn with, millions; the temporal filter makes up the difference */ mp: number; /** lowest linear scene scale under load */ minScale: number; clouds: [number, number]; cloudFrames: number; cloudSteps: number; far: number; shafts: boolean; drops: number; splashes: number }
export const TIERS: Record<Quality, Tier> = {
  low: { shadow: 1024, near: 2, taps: 4, contact: false, ao: null, aoHalf: true, out: 2.3, mp: 1.1, minScale: .74, clouds: [1024, 320], cloudFrames: 128, cloudSteps: 28, far: 380, shafts: false, drops: 2500, splashes: 90 },
  medium: { shadow: 1536, near: 2, taps: 6, contact: false, ao: 'Performance', aoHalf: true, out: 6, mp: 1.9, minScale: .8, clouds: [2048, 448], cloudFrames: 112, cloudSteps: 36, far: 460, shafts: true, drops: 5000, splashes: 160 },
  high: { shadow: 2048, near: 1, taps: 6, contact: true, ao: 'Performance', aoHalf: true, out: 6, mp: 3.2, minScale: .87, clouds: [3072, 640], cloudFrames: 96, cloudSteps: 48, far: 520, shafts: true, drops: 9000, splashes: 260 },
  ultra: { shadow: 3072, near: 1, taps: 12, contact: true, ao: 'Medium', aoHalf: false, out: 9, mp: 5.5, minScale: .87, clouds: [4096, 768], cloudFrames: 96, cloudSteps: 64, far: 640, shafts: true, drops: 14000, splashes: 380 },
};
