/**
 * The live audio stage. Before the first user gesture (and in Node, where WebAudio does not exist) `live` is null:
 * every call is accepted and does nothing audible, but loops are remembered and start once sound is allowed.
 */
import * as THREE from 'three';
import type { Game } from '../../core/types';
import { resolveSound, soundDef } from '../sfx/catalogue';
import { Bank } from './bank';
import { ContextOwner, audioSupported } from './context';
import { JobRunner } from './jobs';
import { Ducker, Mixer, sceneFor } from './mixer';
import { Occluder } from './occlusion';
import { PlaceProbe, PlaceReverb } from './place';
import { quietness } from '../world/quiet';
import { makeListener } from './spatial';
import { SILENT, VoicePool, type Handle, type PlayOptions } from './voices';

const VOICES = { low: 24, medium: 32, high: 40, ultra: 48 } as const;
export interface Live { ctx: AudioContext; mixer: Mixer; voices: VoicePool; reverb: PlaceReverb }
interface DeferredLoop { id: string; o: PlayOptions; handle: Handle | null; dead: boolean }

export class Stage {
  live: Live | null = null; /** 0 anywhere, 1 inside a quiet place (src/core/quiet.ts), smoothed */ quiet = 0; readonly listener = makeListener(); readonly occluder: Occluder; readonly probe: PlaceProbe; readonly jobs: JobRunner | null; readonly bank: Bank | null; readonly ducker = new Ducker();
  private owner: ContextOwner; private deferred: DeferredLoop[] = []; private onLive: ((l: Live) => void)[] = []; private unknown = new Set<string>(); private cam = new THREE.Vector3(); private last = new THREE.Vector3(); private seen = false;
  private lately = new Map<string, number>(); /** Number of play() calls accepted since boot, by resolved id (tests, debug). */ readonly played = new Map<string, number>();
  constructor(readonly g: Game) {
    this.occluder = new Occluder(g, this.listener); this.probe = new PlaceProbe(g);
    this.jobs = audioSupported() ? new JobRunner(typeof Worker === 'undefined' ? null : () => new Worker(new URL('./bank.worker.ts', import.meta.url), { type: 'module' })) : null; this.bank = this.jobs ? new Bank(this.jobs) : null;
    this.owner = new ContextOwner(ctx => this.build(ctx));
  }
  /** Runs now if sound is on, otherwise once it is. */
  whenLive(f: (l: Live) => void) { if (this.live) f(this.live); else this.onLive.push(f); }
  private build(ctx: AudioContext) {
    const mixer = new Mixer(ctx), voices = new VoicePool(ctx, mixer, this.bank!, this.listener, this.occluder, VOICES[this.g.settings.quality] ?? 40), reverb = new PlaceReverb(ctx, mixer.reverbIn, mixer.world, this.jobs);
    this.live = { ctx, mixer, voices, reverb }; mixer.setVolumes(this.g.settings.volume, .01); this.applyScene(.3);
    for (const f of this.onLive.splice(0)) try { f(this.live); } catch (e) { console.warn('[audio]', e); }
    for (const d of this.deferred.splice(0)) if (!d.dead) d.handle = voices.play(d.id, d.o);
  }
  unlock() { this.owner.unlock(); }
  play(id: string, o: PlayOptions = {}): Handle {
    const r = resolveSound(id); if (!r) { if (!this.unknown.has(String(id))) { this.unknown.add(String(id)); console.debug('[audio] unknown sound id', id); } return SILENT; }
    // An event and a direct call often announce the same thing (mission passed, purchase): play it once.
    if (!o.pos && !(o.loop ?? soundDef(r).loop)) { const t = this.clock(), gap = r.startsWith('ui.') ? .03 : r.startsWith('sting.') ? .8 : r.startsWith('bell.') || r === 'flow.build' ? 0 : r === 'camera.shutter' ? .7 : .2; if (t - (this.lately.get(r) ?? -9) < gap) return SILENT; this.lately.set(r, t); }
    this.played.set(r, (this.played.get(r) ?? 0) + 1); if (this.live) return this.live.voices.play(r, o);
    if (!(o.loop ?? soundDef(r).loop)) return SILENT;
    const d: DeferredLoop = { id: r, o: { ...o }, handle: null, dead: false }; if (audioSupported()) this.deferred.push(d);
    return { stop: f => { d.dead = true; if (d.handle) d.handle.stop(f); else this.deferred = this.deferred.filter(q => q !== d); }, set: q => { if (d.handle) d.handle.set(q); else Object.assign(d.o, q); } };
  }
  duck(amount: number, seconds: number) { this.ducker.add(amount, seconds, this.clock()); }
  private clock() { return performance.now() / 1000; }
  applyVolumes() { this.live?.mixer.setVolumes(this.g.settings.volume); }
  applyScene(glide?: number) { this.live?.mixer.setScene(sceneFor(this.g.state, this.g.net.active), glide); }
  /** Between the camera and what it looks at, facing along the camera, so sounds beside the player pan correctly and stay close. */
  private listen(dt: number) {
    const L = this.listener, e = this.g.camera.matrixWorld.elements, p = this.g.camera.position, f = this.g.player.pos ?? this.g.focus, near = p.distanceToSquared(f) < 900; this.cam.copy(p); if (near) { this.cam.lerp(f, .55); this.cam.y += .8; }
    if (!Number.isFinite(this.cam.x + this.cam.y + this.cam.z)) return;
    if (this.seen && dt > 0) { const k = 1 / dt, jump = this.last.distanceToSquared(this.cam) > 400; L.vx = jump ? 0 : L.vx + ((this.cam.x - this.last.x) * k - L.vx) * .3; L.vy = jump ? 0 : L.vy + ((this.cam.y - this.last.y) * k - L.vy) * .3; L.vz = jump ? 0 : L.vz + ((this.cam.z - this.last.z) * k - L.vz) * .3; }
    this.seen = true; this.last.copy(this.cam); L.x = this.cam.x; L.y = this.cam.y; L.z = this.cam.z; L.rx = e[0]; L.ry = e[1]; L.rz = e[2]; L.fx = -e[8]; L.fy = -e[9]; L.fz = -e[10];
  }
  update(dt: number) {
    this.listen(dt); this.quiet += (quietness(this.listener.x, this.listener.z) - this.quiet) * Math.min(1, dt * 2); const l = this.live; this.occluder.tick(); if (!l) return; l.mixer.setDuck(this.ducker.level(this.clock()));
    if (l.ctx.state !== 'running') return; if (this.probe.update(this.listener)) l.reverb.set(this.probe.kind, this.probe.wet); l.voices.update();
  }
  dispose() { this.live?.voices.stopAll(.01); this.live = null; this.owner.dispose(); }
}
