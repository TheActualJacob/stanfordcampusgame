/** Renders the real worklets and mixer graph in an OfflineAudioContext and measures the result. Driven by the browser test. */
import { bands, lufs, stats } from '../dsp/measure';
import { Mixer } from '../engine/mixer';
import { produce } from '../radio/produce';
import { stationById } from '../radio/stations';
import { renderKit } from '../radio/synth/kits';
import radioUrl from '../radio/worklet.ts?worker&url';
import { SOUNDS, rateOf } from '../sfx/catalogue';
import { P, PARAMS } from '../vehicles/dsp';
import vehicleUrl from '../vehicles/worklet.ts?worker&url';

const SR = 44100;
export interface Report { seconds: number; lufs: number; peak: number; dc: number; nan: number; silence: number; bands: number[]; /** wall time per second of audio, ms */ cost: number; stereo: number }
async function finish(ctx: OfflineAudioContext): Promise<Report> {
  const t = performance.now(), b = await ctx.startRendering(), ms = performance.now() - t, L = b.getChannelData(0), R = b.getChannelData(1), a = stats(L, SR), c = stats(R, SR); let side = 0, mid = 0; for (let i = 0; i < L.length; i++) { side += (L[i] - R[i]) ** 2; mid += (L[i] + R[i]) ** 2; }
  return { seconds: b.duration, lufs: lufs([L, R], SR), peak: Math.max(a.peak, c.peak), dc: Math.max(Math.abs(a.dc), Math.abs(c.dc)), nan: a.nan + c.nan, silence: Math.max(a.silence, c.silence), bands: bands(L, SR), cost: ms / b.duration, stereo: side / (mid || 1) };
}
function songSetup(id: string, seed: number, from: number) { const s = stationById(id)!, song = produce({ kind: 'song', station: id, seed }); return [{ t: 'kit', name: song.kit, data: renderKit(song.kit, SR) }, { t: 'song', song, at: -from * s.composer.plan(seed).seconds }]; }
const radioNode = (ctx: BaseAudioContext, setup: unknown[]) => new AudioWorkletNode(ctx, 'farmrun-radio', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { setup } });
export interface Drive { profile: string; rpm: number; load: number; speed: number; slip?: number; wet?: number }
function vehicleNode(ctx: BaseAudioContext, list: Drive[]) { const data = new Float32Array(list.length * PARAMS); list.forEach((d, i) => { const o = i * PARAMS; data[o + P.On] = 1; data[o + P.Rpm] = d.rpm; data[o + P.Load] = d.load; data[o + P.Speed] = d.speed; data[o + P.Slip] = d.slip ?? 0; data[o + P.Paved] = 1; data[o + P.Wet] = d.wet ?? 0; data[o + P.Pitch] = 1; }); return new AudioWorkletNode(ctx, 'farmrun-vehicles', { numberOfInputs: 0, numberOfOutputs: list.length, outputChannelCount: list.map(() => 1), processorOptions: { setup: [...list.map((d, slot) => ({ t: 'assign', slot, profile: d.profile, seed: slot + 1 })), { t: 'params', data }] } }); }

/** One station, straight from its worklet. `from` is a fraction of the song. */
async function station(id: string, seed: number, from: number, seconds: number) { const ctx = new OfflineAudioContext(2, SR * seconds, SR); await ctx.audioWorklet.addModule(radioUrl); radioNode(ctx, songSetup(id, seed, from)).connect(ctx.destination); return finish(ctx); }
async function engine(d: Drive, seconds: number) { const ctx = new OfflineAudioContext(2, SR * seconds, SR); await ctx.audioWorklet.addModule(vehicleUrl); vehicleNode(ctx, [d]).connect(ctx.destination); return finish(ctx); }
/** Worst case: radio, twelve engines and a pile of crashes through the real bus graph and limiter. */
async function everything(seconds: number) {
  const ctx = new OfflineAudioContext(2, SR * seconds, SR); await ctx.audioWorklet.addModule(radioUrl); await ctx.audioWorklet.addModule(vehicleUrl); const m = new Mixer(ctx); m.setVolumes({ master: 1, sfx: 1, music: 1, voice: 1 }, .001); m.setScene({ world: 1, music: 1, musicCut: 20000 }, .001); radioNode(ctx, songSetup('fountain', 3, .5)).connect(m.in.music);
  const names = ['v6', 'v8', 'i4', 'diesel'], v = vehicleNode(ctx, Array.from({ length: 12 }, (_, i) => ({ profile: (window as any).profiles[i % (window as any).profiles.length] ?? names[0], rpm: .3 + .05 * i, load: .8, speed: 10 + i, slip: i % 4 === 0 ? 5 : 0 }))); for (let i = 0; i < 12; i++) v.connect(m.in.sfx, i);
  for (const [k, id] of ['soda.geyser', 'crash.big', 'horn.truck', 'glass.break', 'steam.hiss', 'crowd.goal', 'sting.wasted'].entries()) { const sr = rateOf(id), d = SOUNDS[id].recipe(sr, 0), b = new AudioBuffer({ length: d.length, numberOfChannels: 1, sampleRate: sr }); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); const s = ctx.createBufferSource(); s.buffer = b; s.connect(m.in.sfx); s.start(.3 + k * .05); }
  return finish(ctx);
}
Object.assign(window, { render: { station, engine, everything }, profiles: ['sports', 'sedan', 'truck', 'motorcycle', 'compact', 'suv'], ready: true });
