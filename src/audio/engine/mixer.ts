/** Bus graph: five buses → world/music groups → limiter → safety clipper → master volume → speakers. */
import type { SfxBus } from '../../core/types';
import { clamp01 } from '../dsp/core';

export const BUSES: readonly SfxBus[] = ['sfx', 'music', 'voice', 'ui', 'ambience'];
export interface Volumes { master: number; sfx: number; music: number; voice: number }
export interface Scene { /** world sounds (sfx, voice, ambience) */ world: number; music: number; /** music low-pass, Hz */ musicCut: number }

/** Which groups are audible in each game state. `online` keeps the world running behind the pause menu. */
export function sceneFor(state: string, online: boolean): Scene {
  if (state === 'playing') return { world: 1, music: 1, musicCut: 20000 };
  if (state === 'paused') return { world: online ? .6 : 0, music: .45, musicCut: 750 };
  if (state === 'menu') return { world: .45, music: .9, musicCut: 20000 };
  return { world: 0, music: 0, musicCut: 20000 };
}
/** User volume for a bus. Sliders are perceptual, so square them. ui and ambience follow the effects slider. */
export function busVolume(bus: SfxBus, v: Volumes): number { const s = bus === 'music' ? v.music : bus === 'voice' ? v.voice : v.sfx; return Number.isFinite(s) ? clamp01(s) ** 2 : 1; }
export const masterVolume = (v: Volumes) => (Number.isFinite(v.master) ? clamp01(v.master) ** 2 * 1.25 : .8);

/** Overlapping duck requests: the deepest active one wins, each ends on its own. */
export class Ducker {
  private list: { amount: number; until: number }[] = [];
  add(amount: number, seconds: number, now: number) { const a = clamp01(amount); if (a > 0 && seconds > 0 && Number.isFinite(seconds)) this.list.push({ amount: a, until: now + seconds }); if (this.list.length > 24) this.list.shift(); }
  level(now: number): number { let d = 0, n = 0; for (const q of this.list) if (q.until > now) { this.list[n++] = q; if (q.amount > d) d = q.amount; } this.list.length = n; return 1 - d; }
}

export class Mixer {
  readonly in: Record<SfxBus, GainNode>; readonly reverbIn: GainNode; readonly world: GainNode;
  private musicGroup: GainNode; private musicLp: BiquadFilterNode; private duckNodes: Record<'music' | 'ambience' | 'sfx', GainNode>; private master: GainNode; private meter: AnalyserNode | null = null; private tail: AudioNode;
  constructor(readonly ctx: BaseAudioContext) {
    const G = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    this.in = Object.fromEntries(BUSES.map(b => [b, G()])) as Record<SfxBus, GainNode>;
    this.world = G(0); this.musicGroup = G(0); this.master = G(0); this.reverbIn = G(1); this.duckNodes = { music: G(), ambience: G(), sfx: G() };
    this.musicLp = ctx.createBiquadFilter(); this.musicLp.type = 'lowpass'; this.musicLp.frequency.value = 20000; this.musicLp.Q.value = .5;
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -7; lim.knee.value = 3; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .16;
    // The Web Audio spec adds (1 / full-range gain)^0.6 of make-up gain; undo it so the limiter only ever turns things down.
    const undo = G(Math.pow(10, (-(7 - 7 / 20) * .6) / 20)), clip = ctx.createWaveShaper(), n = 2049, curve = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < .8 ? a : .8 + .18 * Math.tanh((a - .8) / .18)); } clip.curve = curve;
    const sum = G(); this.in.sfx.connect(this.duckNodes.sfx).connect(this.world); this.in.voice.connect(this.world); this.in.ambience.connect(this.duckNodes.ambience).connect(this.world); this.world.connect(sum); this.in.ui.connect(sum);
    this.in.music.connect(this.duckNodes.music).connect(this.musicLp).connect(this.musicGroup).connect(sum);
    sum.connect(lim).connect(undo).connect(clip).connect(this.master).connect(ctx.destination); this.tail = clip;
  }
  setVolumes(v: Volumes, glide = .05) { const t = this.ctx.currentTime; for (const b of BUSES) this.in[b].gain.setTargetAtTime(busVolume(b, v), t, glide); this.master.gain.setTargetAtTime(masterVolume(v), t, glide); }
  setScene(s: Scene, glide = .12) { const t = this.ctx.currentTime; this.world.gain.setTargetAtTime(s.world, t, glide); this.musicGroup.gain.setTargetAtTime(s.music, t, glide); this.musicLp.frequency.setTargetAtTime(Math.min(s.musicCut, this.ctx.sampleRate * .45), t, glide); }
  private ducked = 1;
  setDuck(level: number) { if (Math.abs(level - this.ducked) < .005) return; const t = this.ctx.currentTime, tc = level < this.ducked ? .05 : .35; this.ducked = level; this.duckNodes.music.gain.setTargetAtTime(level, t, tc); this.duckNodes.ambience.gain.setTargetAtTime(.4 + .6 * level, t, tc); this.duckNodes.sfx.gain.setTargetAtTime(.65 + .35 * level, t, tc); }
  /** Peak level of the final mix (dev tools). */
  level(): number { if (!this.meter) { this.meter = this.ctx.createAnalyser(); this.meter.fftSize = 1024; this.tail.connect(this.meter); } const b = new Float32Array(1024); this.meter.getFloatTimeDomainData(b); let m = 0; for (const x of b) m = Math.max(m, Math.abs(x)); return m; }
}
