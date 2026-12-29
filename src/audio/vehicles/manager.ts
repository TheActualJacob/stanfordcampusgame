/** Gives the nearest vehicles a generator in the worklet and keeps their parameters, horns and sirens up to date. */
import type { Game, Surface, Vehicle } from '../../core/types';
import type { Live, Stage } from '../engine/stage';
import { hear, makeHeard } from '../engine/spatial';
import type { Handle } from '../engine/voices';
import { isLight } from '../world/reactions';
import { P, PARAMS } from './dsp';
import { Gearbox } from './gearbox';
import { PROFILES, isElectric, profileFor } from './profiles';
import { assignSlots, type Candidate } from './select';

const SLOTS = { low: 6, medium: 8, high: 12, ultra: 12 } as const, RANGE = 170, SEND_EVERY = 2;
/** [paved, rough] per surface */
const GROUND: Record<Surface, [number, number]> = { asphalt: [1, 0], concrete: [1, .08], brick: [1, .55], grass: [0, .7], turf: [0, .4], dirt: [0, .75], sand: [0, .6], gravel: [0, 1], water: [0, .4], wood: [1, .35], metal: [1, .25] };
const HORN: Record<string, string> = { compact: 'horn.compact', sedan: 'horn.sedan', sports: 'horn.sports', suv: 'horn.suv', pickup: 'horn.pickup', van: 'horn.van', truck: 'horn.truck', bus: 'horn.bus', cart: 'horn.cart', police: 'horn.cruiser', fire: 'horn.fire', scooter: 'horn.scooter', motorcycle: 'horn.motorcycle' };

interface State { box: Gearbox; running: boolean; startAt: number; seed: number; horn: Handle | null; hornWas: boolean; siren: Handle | null; sirenId: string; wasFast: boolean; seen: number; paved: number; rough: number }
interface SlotNodes { lp: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode; send: GainNode }

export class VehicleSounds {
  private state = new WeakMap<Vehicle, State>(); private noisy = new Set<Vehicle>(); private slots: (Vehicle | null)[]; private heard = makeHeard(); private data: Float32Array; private node: AudioWorkletNode | null = null; private chain: SlotNodes[] = []; private frame = 0; private cands: Candidate<Vehicle>[] = []; private live: Live | null = null; private off: (() => void)[] = [];
  constructor(private g: Game, private st: Stage) {
    const n = SLOTS[g.settings.quality] ?? 12; this.slots = new Array(n).fill(null); this.data = new Float32Array(n * PARAMS); st.whenLive(l => void this.connect(l));
    this.off.push(g.events.on('vehicleEnter', e => { if (e.seat === 0) this.ignition(e.vehicle, true); }), g.events.on('vehicleExit', e => { if (e.seat === 0) this.ignition(e.vehicle, false); }), g.events.on('vehicleRemove', v => this.silence(v)));
  }
  private of(v: Vehicle): State { let s = this.state.get(v); if (!s) this.state.set(v, (s = { box: new Gearbox(), running: false, startAt: 0, seed: (v.id * 2654435761) % 997, horn: null, hornWas: false, siren: null, sirenId: '', wasFast: false, seen: -1, paved: 1, rough: 0 })); return s; }
  private async connect(l: Live) {
    try {
      const { default: url } = await import('./worklet.ts?worker&url'); await l.ctx.audioWorklet.addModule(url); if (this.st.live !== l) return; const { ctx } = l, n = this.slots.length;
      const node = new AudioWorkletNode(ctx, 'farmrun-vehicles', { numberOfInputs: 0, numberOfOutputs: n, outputChannelCount: new Array(n).fill(1) }); node.onprocessorerror = () => { console.warn('[audio] vehicle generator stopped'); this.node = null; };
      for (let i = 0; i < n; i++) { const lp = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner(), send = ctx.createGain(); lp.type = 'lowpass'; lp.Q.value = .5; gain.gain.value = 0; send.gain.value = .2; node.connect(lp, i); lp.connect(gain).connect(pan).connect(l.mixer.in.sfx); gain.connect(send).connect(l.mixer.reverbIn); this.chain.push({ lp, gain, pan, send }); }
      this.slots.fill(null); this.live = l; this.node = node;
    } catch (e) { console.warn('[audio] engine sounds unavailable:', e); }
  }
  /** Is the engine on? Drivers, moving traffic and anything rolling fast count. */
  private engineOn(v: Vehicle): boolean { if (v.wrecked) return false; if (v.driver) return true; return v.role !== 'parked' && v.role !== 'player' && (v.remote || v.role === 'traffic' || v.role === 'police') && Math.abs(v.speed) > .4; }
  private ignition(v: Vehicle, on: boolean) {
    const s = this.of(v); if (isLight(v) || v.wrecked) return; const now = this.g.time.now;
    if (on) { if (!s.running) { this.st.play(isElectric(v.spec) || v.spec.cls === 'cart' ? 'car.start.electric' : 'car.start', { pos: v.object, rate: /bus|truck|fire/.test(v.spec.cls) ? .75 : v.spec.cls === 'motorcycle' ? 1.2 : 1 }); s.startAt = now + (isElectric(v.spec) ? .1 : .62); } }
    else if (Math.abs(v.speed) < 3 && !isElectric(v.spec) && v.spec.cls !== 'cart') this.st.play('car.stop', { pos: v.object });
  }
  private silence(v: Vehicle) { const s = this.state.get(v); if (s) { s.horn?.stop(.05); s.siren?.stop(.1); s.horn = s.siren = null; } this.noisy.delete(v); const i = this.slots.indexOf(v); if (i >= 0) this.free(i); }
  private free(i: number) { this.slots[i] = null; const l = this.live; if (l && this.node) { this.chain[i].gain.gain.setTargetAtTime(0, l.ctx.currentTime, .03); this.data[i * PARAMS + P.On] = 0; } }

  /** Runs even without WebAudio, so gear changes, horns and sirens stay testable. */
  update(dt: number) {
    this.frame++; const now = this.g.time.now, L = this.st.listener, own = this.g.player.vehicle; if (this.frame % 12 === 1) this.pick(own);
    for (const v of this.g.vehicles.all) { if (v.controls.horn || v.siren || this.noisy.has(v)) this.signals(v, now); }
    const live = this.live; if (dt <= 0) return;
    for (let i = 0; i < this.slots.length; i++) {
      const v = this.slots[i]; if (!v) continue; const s = this.of(v), b = s.box, sp = Math.abs(v.speed); s.running = this.engineOn(v);
      b.update({ speed: v.speed, rpm: v.rpm, gear: v.gear, throttle: v.controls.throttle || (v.speed < -.5 ? v.controls.brake * .6 : 0) || (v.remote ? v.throttle : 0), topSpeed: v.spec.topSpeed, cls: v.spec.cls, remote: v.remote }, dt);
      if (b.shifted && v === own && PROFILES[v.spec.cls]?.kind === 'combustion' && !isElectric(v.spec)) { this.st.play('car.gear', { pos: v.object }); if (v.spec.cls === 'sports' && b.rpm > .7 && Math.random() < .5) this.st.play('car.backfire', { pos: v.object, volume: .6 }); }
      if (/bus|truck|fire/.test(v.spec.cls)) { if (sp > 4) s.wasFast = true; else if (s.wasFast && sp < .5) { s.wasFast = false; this.st.play('car.brake.air', { pos: v.object }); } }
      if (!live || !this.node) continue;
      if ((this.frame + i) % 8 === 0) { let k: Surface = 'asphalt'; try { k = this.g.ground.surfaceAt(v.pos.x, v.pos.z, v.pos.y); } catch { /* ground not ready */ } const q = GROUND[k] ?? GROUND.asphalt; s.paved = q[0]; s.rough = q[1]; }
      const p = v.object.position, h = this.heard, occ = v === own ? 0 : this.st.occluder.of(v, p.x, p.y, p.z, Math.hypot(p.x - L.x, p.y - L.y, p.z - L.z)); hear(L, p.x, p.y + .5, p.z, v === own ? 9 : 6, RANGE, occ, h, v.vel.x, v.vel.y, v.vel.z);
      const d = this.data, o = i * PARAMS, wet = this.g.env.wet, air = v.grounded ? 1 : .15; d[o + P.On] = s.running && now >= s.startAt ? 1 : 0; d[o + P.Rpm] = b.rpm; d[o + P.Load] = b.load; d[o + P.Speed] = v.grounded ? sp : sp * .3; d[o + P.Slip] = v.slip * air; d[o + P.Paved] = s.paved; d[o + P.Rough] = s.rough; d[o + P.Wet] = Number.isFinite(wet) ? wet : 0; d[o + P.Damage] = 1 - v.health; d[o + P.Pitch] = v === own ? 1 : h.doppler; d[o + P.Wind] = v === own ? 1 : 0;
      if ((this.frame + i) % 2 === 0) { const c = this.chain[i], t = live.ctx.currentTime, gain = h.gain * (v === own ? .72 : .8); c.gain.gain.setTargetAtTime(gain, t, .04); c.pan.pan.setTargetAtTime(v === own ? h.pan * .4 : h.pan, t, .04); c.lp.frequency.setTargetAtTime(Math.min(h.cutoff, live.ctx.sampleRate * .45), t, .05); c.send.gain.setTargetAtTime(v === own ? .16 : .3, t, .1); }
    }
    if (this.node && this.frame % SEND_EVERY === 0) this.node.port.postMessage({ t: 'params', data: this.data });
  }
  private pick(own: Vehicle | null) {
    const L = this.st.listener, c = this.cands; c.length = 0; for (const v of this.g.vehicles.all) { const on = this.engineOn(v), dx = v.pos.x - L.x, dz = v.pos.z - L.z, d2 = dx * dx + dz * dz; if (d2 > RANGE * RANGE || (!on && Math.abs(v.speed) < .5 && v.slip < .1)) continue; c.push({ ref: v, d2, weight: v === own ? 100 : /bus|truck|fire|sports|motorcycle/.test(v.spec.cls) ? 1.8 : isLight(v) ? .35 : 1 }); }
    const next = assignSlots(c, this.slots, RANGE); for (let i = 0; i < next.length; i++) { const v = next[i]; if (v === this.slots[i]) continue; if (this.slots[i]) this.free(i); if (v) { this.slots[i] = v; this.data.fill(0, i * PARAMS, (i + 1) * PARAMS); if (this.node) this.node.port.postMessage({ t: 'assign', slot: i, profile: profileFor(v.spec), seed: this.of(v).seed }); } }
  }
  private signals(v: Vehicle, now: number) {
    const s = this.of(v), cls = v.spec.cls, horn = v.controls.horn && !v.wrecked;
    if (horn && !s.hornWas) { if (cls === 'bicycle' || cls === 'ebike') this.st.play('bike.bell', { pos: v.object }); else if (cls === 'skateboard') this.st.play('voice.hey', { pos: v.object }); else s.horn = this.st.play(HORN[cls] ?? 'horn.sedan', { pos: v.object }); } else if (!horn && s.horn) { s.horn.stop(.06); s.horn = null; } s.hornWas = horn;
    const on = v.siren && !v.wrecked && this.st.quiet < .5, want = !on ? '' : cls === 'fire' ? 'siren.fire' : cls === 'police' ? ((now + v.id * 3.7) % 24 < 5 ? 'siren.yelp' : 'siren.wail') : 'siren.hilo'; if (want !== s.sirenId) { s.siren?.stop(.12); s.siren = want ? this.st.play(want, { pos: v.object, rate: 1 + ((s.seed % 7) - 3) * .006 }) : null; s.sirenId = want; }
    if (s.horn || s.siren || horn) this.noisy.add(v); else this.noisy.delete(v);
  }
  /** Names of the vehicles currently holding a generator (debug, tests). */
  audible(): (Vehicle | null)[] { return this.slots; }
  dispose() { for (const f of this.off) f(); this.node?.port.postMessage({ t: 'end' }); this.node?.disconnect(); this.node = null; }
}
