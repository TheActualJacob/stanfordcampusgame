/// <reference path="../dsp/worklet.d.ts" />
/** The radio set: plays compiled songs at exact times on the audio clock, with static while tuning. */
import { Noise, Svf, sin1, tauCoef } from '../dsp/core';
import { Deck, type CompiledSong } from './synth/deck';

export type RadioMessage = { t: 'kit'; name: string; data: Float32Array[] } | { t: 'song'; song: CompiledSong; /** audio-clock time of the first beat */ at: number } | { t: 'tune' } | { t: 'off' } | { t: 'end' };

class RadioProcessor extends AudioWorkletProcessor {
  private deck = new Deck(sampleRate); private kits = new Map<string, Float32Array[]>(); private queue: { song: CompiledSong; at: number }[] = []; private alive = true;
  private noise = new Noise(77); private band = new Svf(); private hiss = 0; private hissTo = 0; private level = 0; private levelTo = 1; private sweep = 0; private whistle = 0; private slow = tauCoef(.09, sampleRate); private fast = tauCoef(.02, sampleRate); private wantStatic = false;
  constructor(o?: AudioWorkletNodeOptions) {
    super(); const take = (m: RadioMessage) => {
      if (m.t === 'kit') this.kits.set(m.name, m.data); else if (m.t === 'song') { this.queue = this.queue.filter(q => Math.abs(q.at - m.at) > .5 && q.at < m.at); this.queue.push(m); }
      else if (m.t === 'tune') { this.queue.length = 0; this.hissTo = 1; this.levelTo = 0; this.sweep = 0; this.wantStatic = true; } else if (m.t === 'off') { this.queue.length = 0; this.levelTo = 0; this.hissTo = 0; this.wantStatic = false; } else if (m.t === 'end') this.alive = false; };
    for (const m of o?.processorOptions?.setup ?? []) take(m); this.port.onmessage = e => take(e.data);
  }
  process(_in: Float32Array[][], out: Float32Array[][]) {
    const L = out[0][0], R = out[0][1] ?? L, n = L.length, q = this.queue[0], now = currentTime;
    // Wait for the old programme to fade before swapping it, unless it has finished anyway.
    if (q && now + n / sampleRate >= q.at && (this.level < .02 || !this.deck.playing || !this.wantStatic)) { this.queue.shift(); this.deck.load(q.song, this.kits.get(q.song.kit) ?? [], Math.max(0, now - q.at)); this.level = this.wantStatic ? 0 : 1; this.levelTo = 1; this.hissTo = 0; this.wantStatic = false; }
    if (this.deck.playing && (this.level > 1e-4 || this.levelTo > 0)) this.deck.process(L, R, n); else { L.fill(0); R.fill(0); }
    const hissing = this.hiss > 1e-4 || this.hissTo > 0; if (hissing) this.band.set(900 + 1500 * (1 + sin1(this.sweep * .7 % 1)), .75, sampleRate);
    for (let i = 0; i < n; i++) { this.level = this.levelTo + (this.level - this.levelTo) * (this.levelTo ? this.slow : this.fast); let h = 0; if (hissing) { this.hiss = this.hissTo + (this.hiss - this.hissTo) * (this.hissTo ? this.fast : this.slow); this.sweep += 1 / sampleRate; const f = 2400 * Math.exp(-this.sweep * 2.2) + 320; this.whistle = (this.whistle + f / sampleRate) % 1; h = (this.band.bp(this.noise.next()) * .16 + sin1(this.whistle) * .025 * Math.exp(-this.sweep * 1.6)) * this.hiss; } L[i] = L[i] * this.level + h; if (R !== L) R[i] = R[i] * this.level + h * .85; }
    return this.alive;
  }
}
registerProcessor('farmrun-radio', RadioProcessor);
