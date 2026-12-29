/** Plays bank sounds through a fixed pool of filter → gain → pan chains. */
import type * as THREE from 'three';
import type { SfxBus } from '../../core/types';
import { soundDef } from '../sfx/catalogue';
import type { SoundDef } from '../sfx/types';
import { Allocator, type Slot } from './allocator';
import type { Bank } from './bank';
import type { Mixer } from './mixer';
import { hear, makeHeard, type Listener } from './spatial';

export type Pos = THREE.Vector3 | THREE.Object3D;
export interface PlayOptions { pos?: Pos; volume?: number; rate?: number; loop?: boolean; bus?: SfxBus }
export interface Handle { stop(fade?: number): void; set(o: { volume?: number; rate?: number }): void }
export const SILENT: Handle = { stop() {}, set() {} };
/** Answers "is there a building between the listener and this point?" for a slot, a little at a time. */
export interface Occlusion { of(key: object, x: number, y: number, z: number, dist: number): number }

export function readPos(p: Pos, out: { x: number; y: number; z: number }) {
  const o = p as THREE.Object3D;
  if (o.isObject3D) { const par = o.parent as (THREE.Object3D & { isScene?: boolean }) | null; if (!par || par.isScene) { out.x = o.position.x; out.y = o.position.y; out.z = o.position.z; } else { const e = o.matrixWorld.elements; out.x = e[12]; out.y = e[13]; out.z = e[14]; } }
  else { const v = p as THREE.Vector3; out.x = v.x; out.y = v.y; out.z = v.z; }
  return Number.isFinite(out.x + out.y + out.z);
}
interface Chain { lp: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode; send: GainNode; src: AudioBufferSourceNode | null; bus: SfxBus | null; lastGain: number; lastPan: number; lastCut: number; lastRate: number }
/** One logical sound. Loops outlive their voice: out of range they give it back and later ask again. */
interface Sound { id: string; def: SoundDef; bus: SfxBus; pos: Pos | null; copy: { x: number; y: number; z: number } | null; volume: number; rate: number; loop: boolean; slot: Slot | null; serial: number; dead: boolean; retry: number }

const LOOP_RETRY = .4, tmp = { x: 0, y: 0, z: 0 };
export class VoicePool {
  readonly alloc: Allocator; private chains: Chain[] = []; private sounds = new Set<Sound>(); private heard = makeHeard(); private owner: (Sound | null)[];
  constructor(private ctx: BaseAudioContext, private mixer: Mixer, private bank: Bank, private L: Listener, private occ: Occlusion | null, size: number) {
    this.alloc = new Allocator(size); this.owner = new Array(size).fill(null);
    for (let i = 0; i < size; i++) { const lp = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner(), send = ctx.createGain(); lp.type = 'lowpass'; lp.Q.value = .5; gain.gain.value = 0; send.gain.value = 0; lp.connect(gain).connect(pan); gain.connect(send).connect(mixer.reverbIn); this.chains.push({ lp, gain, pan, send, src: null, bus: null, lastGain: 0, lastPan: 0, lastCut: 0, lastRate: 0 }); }
  }
  get active() { return this.alloc.sweep(this.ctx.currentTime); }
  play(id: string, o: PlayOptions = {}): Handle {
    const def = soundDef(id), loop = o.loop ?? def.loop ?? false, s: Sound = { id, def, bus: o.bus ?? def.bus ?? 'sfx', pos: null, copy: null, volume: finite(o.volume, 1), rate: Math.max(.05, finite(o.rate, 1)), loop, slot: null, serial: 0, dead: false, retry: 0 };
    // One-shots copy vectors, because callers reuse scratch vectors. Loops and Object3Ds are followed.
    if (o.pos) { if (!loop && !(o.pos as THREE.Object3D).isObject3D) { s.copy = { x: 0, y: 0, z: 0 }; if (!readPos(o.pos, s.copy)) return SILENT; } else s.pos = o.pos; }
    if (!this.start(s, true)) { if (!loop) return SILENT; s.retry = this.ctx.currentTime + LOOP_RETRY; } if (loop || s.slot) this.sounds.add(s);
    return { stop: f => this.stop(s, f), set: q => { if (q.volume !== undefined) s.volume = finite(q.volume, s.volume); if (q.rate !== undefined) s.rate = Math.max(.05, finite(q.rate, s.rate)); } };
  }
  private locate(s: Sound): boolean { if (s.copy) { tmp.x = s.copy.x; tmp.y = s.copy.y; tmp.z = s.copy.z; return true; } return s.pos ? readPos(s.pos, tmp) : false; }
  /** Level, pan and cutoff for a sound right now, into this.heard. */
  private measure(s: Sound) {
    const h = this.heard;
    if ((s.pos || s.copy) && this.locate(s)) { const ref = s.def.ref ?? 5, max = s.def.max ?? ref * 22, L = this.L, d = Math.hypot(tmp.x - L.x, tmp.y - L.y, tmp.z - L.z), oc = this.occ && d > 5 && d < max ? this.occ.of(s, tmp.x, tmp.y, tmp.z, d) : 0; hear(L, tmp.x, tmp.y, tmp.z, ref, max, oc, h); if (!s.loop) h.doppler = 1; }
    else { h.gain = 1; h.pan = 0; h.cutoff = 20000; h.dist = 0; h.doppler = 1; }
    h.gain *= s.volume * (s.def.volume ?? 1);
  }
  private start(s: Sound, fresh: boolean): boolean {
    const now = this.ctx.currentTime; this.measure(s); const h = this.heard; if (h.gain < .0012) return false;
    const buf = this.bank.get(s.id); if (!buf) { if (!s.loop && fresh) this.bank.whenReady(s.id, () => { if (!s.dead && this.ctx.currentTime - now < .3 && this.start(s, false)) this.sounds.add(s); }); return false; }
    const spread = s.def.spread && !s.loop ? Math.pow(2, ((Math.random() * 2 - 1) * s.def.spread) / 12) : 1, rate = s.rate * spread, grant = this.alloc.request({ id: s.id, priority: s.def.priority ?? 4, gain: Math.min(1, h.gain), duration: buf.duration / rate + .03, loop: s.loop, limit: s.def.limit, gap: fresh ? s.def.gap : 0 }, now); if (!grant) return false;
    const c = this.chains[grant.slot.index], prev = this.owner[grant.slot.index]; if (prev && prev.slot === grant.slot) prev.slot = null; this.owner[grant.slot.index] = s; s.slot = grant.slot; s.serial = grant.slot.serial; s.rate = rate;
    if (c.src) { try { c.src.onended = null; c.src.stop(); } catch { /* already stopped */ } c.src.disconnect(); }
    if (c.bus !== s.bus) { c.pan.disconnect(); c.pan.connect(this.mixer.in[s.bus]); c.bus = s.bus; }
    const src = (c.src = this.ctx.createBufferSource()); src.buffer = buf; src.loop = s.loop; src.playbackRate.value = rate * h.doppler; src.connect(c.lp);
    const g = c.gain.gain; g.cancelScheduledValues(now); if (s.loop || grant.stole) { g.setValueAtTime(0, now); g.linearRampToValueAtTime(h.gain, now + (s.loop ? .12 : .003)); } else g.setValueAtTime(h.gain, now);
    c.pan.pan.cancelScheduledValues(now); c.pan.pan.setValueAtTime(h.pan, now); c.lp.frequency.cancelScheduledValues(now); c.lp.frequency.setValueAtTime(Math.min(h.cutoff, this.ctx.sampleRate * .45), now); c.send.gain.cancelScheduledValues(now); c.send.gain.setValueAtTime(s.bus === 'ui' || s.bus === 'music' ? 0 : (s.def.wet ?? .35) * (.4 + .6 * Math.min(1, h.dist / 25)), now);
    c.lastGain = h.gain; c.lastPan = h.pan; c.lastCut = h.cutoff; c.lastRate = rate * h.doppler; src.start(now, s.loop ? Math.random() * buf.duration : 0); return true;
  }
  stop(s: Sound, fade = .04) {
    if (s.dead) return; s.dead = true; this.sounds.delete(s); const slot = s.slot; if (!slot || slot.serial !== s.serial) return; s.slot = null;
    const c = this.chains[slot.index], t = this.ctx.currentTime, f = Math.max(.008, finite(fade, .04)), src = c.src; c.gain.gain.cancelScheduledValues(t); c.gain.gain.setValueAtTime(c.lastGain, t); c.gain.gain.linearRampToValueAtTime(0, t + f); try { src?.stop(t + f + .01); } catch { /* already stopped */ }
    slot.loop = false; slot.start = t; slot.end = t + f + .02; slot.priority = 0; slot.gain = 0;
  }
  /** Once per frame: move, fade and revive sounds. */
  update() {
    const t = this.ctx.currentTime, h = this.heard;
    for (const s of this.sounds) {
      const slot = s.slot; if (!slot || slot.serial !== s.serial) { s.slot = null; if (!s.loop) { s.dead = true; this.sounds.delete(s); } else if (t >= s.retry) { s.retry = t + LOOP_RETRY; this.start(s, false); } continue; }
      if (!s.loop && t >= slot.end) { s.dead = true; s.slot = null; slot.busy = false; this.sounds.delete(s); continue; }
      this.measure(s); const c = this.chains[slot.index]; slot.gain = Math.min(1, h.gain);
      if (s.loop && h.gain < .0008) { try { c.src?.stop(t + .06); } catch { /* already stopped */ } c.gain.gain.setTargetAtTime(0, t, .015); slot.busy = false; s.slot = null; s.retry = t + LOOP_RETRY; continue; }
      if (Math.abs(h.gain - c.lastGain) > c.lastGain * .02 + .0005) { c.gain.gain.setTargetAtTime(h.gain, t, .03); c.lastGain = h.gain; }
      if (Math.abs(h.pan - c.lastPan) > .015) { c.pan.pan.setTargetAtTime(h.pan, t, .03); c.lastPan = h.pan; }
      if (Math.abs(h.cutoff - c.lastCut) > c.lastCut * .04) { c.lp.frequency.setTargetAtTime(Math.min(h.cutoff, this.ctx.sampleRate * .45), t, .05); c.lastCut = h.cutoff; }
      const r = s.rate * h.doppler; if (c.src && Math.abs(r - c.lastRate) > .003) { c.src.playbackRate.setTargetAtTime(r, t, .04); c.lastRate = r; }
    }
  }
  stopAll(fade = .1) { for (const s of [...this.sounds]) this.stop(s, fade); }
}
const finite = (x: number | undefined, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
