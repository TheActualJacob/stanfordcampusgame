import type { AudioApi, Game, System } from '../core/types';
import { Stage } from './engine/stage';
import { Radio, type NowPlaying } from './radio/player';
import { VehicleSounds } from './vehicles/manager';
import { Ambience } from './world/ambience';
import { Bells } from './world/bells';
import { FlowSound } from './world/flow';
import { installReactions } from './world/reactions';
import { SafetySounds } from './world/safety';
import { Steps } from './world/steps';

/** What this system offers beyond the shared contract. */
export interface FullAudioApi extends AudioApi { /** current song or talk break on the tuned station */ readonly nowPlaying: NowPlaying | null }

export class AudioSystem implements System {
  readonly id = 'audio'; readonly stage: Stage; readonly radio: Radio; private timers: { at: number; f: () => void }[] = []; private off: () => void = () => {}; private volumeKey = ''; private vehicles: VehicleSounds | null = null; private world: { update?(dt: number): void; dispose?(): void }[] = [];
  constructor(private g: Game) {
    const st = (this.stage = new Stage(g)), radio = (this.radio = new Radio(g, st));
    const api: FullAudioApi = { play: (id, o) => st.play(id, o), stations: radio.stations, get station() { return radio.tuner.station; }, get nowPlaying() { return radio.nowPlaying; }, setStation: id => radio.set(id), nextStation: d => radio.next(d), duck: (a, s) => st.duck(a, s), resume: () => st.unlock() };
    g.audio = api;
  }
  init() { this.stage.bank?.prepareAll(); }
  start() {
    this.vehicles = new VehicleSounds(this.g, this.stage); this.world = [new Ambience(this.g, this.stage), new Bells(this.g, this.stage), new Steps(this.g, this.stage), new SafetySounds(this.g, this.stage), new FlowSound(this.g, this.stage)]; this.off = installReactions(this.g, this.stage, (s, f) => this.timers.push({ at: this.g.time.now + s, f }));
  }
  update(dt: number) {
    const now = this.g.time.now; for (let i = this.timers.length - 1; i >= 0; i--) if (this.timers[i].at <= now) { const [t] = this.timers.splice(i, 1); t.f(); }
    // Settings may be changed in place without an event; compare cheaply once a second.
    if (this.g.time.frame % 60 === 0) { const v = this.g.settings.volume, k = `${v.master}|${v.sfx}|${v.music}|${v.voice}`; if (k !== this.volumeKey) { this.volumeKey = k; this.stage.applyVolumes(); } }
  }
  late(dt: number) { this.stage.update(dt); this.vehicles?.update(dt); if (dt > 0) for (const w of this.world) w.update?.(dt); this.radio.update(dt); }
  dispose() { this.off(); this.vehicles?.dispose(); for (const w of this.world) w.dispose?.(); this.radio.dispose(); this.stage.dispose(); }
}
