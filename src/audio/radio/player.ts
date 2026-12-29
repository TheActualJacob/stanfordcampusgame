/** Connects the tuner, the schedule and the radio worklet: keeps the right song playing at the right moment, from the right place. */
import type { Game } from '../../core/types';
import type { Live, Stage } from '../engine/stage';
import { hear, makeHeard } from '../engine/spatial';
import { onAir, type Item } from './schedule';
import { PRESENTERS } from './scripts';
import { STATIONS, stationById } from './stations';
import { Tuner, hasRadio } from './tuner';
import type { RadioMessage } from './worklet';

export interface NowPlaying { station: string; name: string; kind: 'song' | 'talk'; title: string; artist: string; /** shared-clock seconds */ start: number; end: number }
const MENU_STATION = 'palm', OUTSIDE_RANGE = 48, OUTSIDE_SECONDS = 40, PREPARE = 24;
interface Chain { node: AudioWorkletNode; hp: BiquadFilterNode; lp: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode }

export class Radio {
  readonly tuner = new Tuner(STATIONS.map(s => s.id), id => this.announce(id)); private live: Live | null = null; private chain: Chain | null = null; private kits = new Map<string, Promise<void>>(); private heard = makeHeard();
  private tunedTo: string | null = null; private session = 0; private nowKey = ''; private nextKey = ''; private offset = 0; private item: Item | null = null; private left = 0; private line = ''; private frame = 0; private titleAt = 0; private handled = -1;
  constructor(private g: Game, private st: Stage) { st.whenLive(l => void this.connect(l)); }
  get stations() { return STATIONS.map(({ id, name, tagline }) => ({ id, name, tagline })); }
  get nowPlaying(): NowPlaying | null { const s = this.tuner.station, i = s ? onAir(s, this.clock())?.now : null; return i ? { station: i.station, name: stationById(i.station)!.name, kind: i.kind, title: i.title, artist: i.artist, start: i.start, end: i.end } : null; }
  /** Shared by everyone in a session; wall time when alone, so the stations carry on between visits. */
  clock() { const { net } = this.g, t = net.active ? net.now() : NaN; return Number.isFinite(t) ? t : Date.now() / 1000; }
  set(id: string | null) { this.handled = this.g.time.frame; this.tuner.set(id); } next(d: 1 | -1 = 1) { this.handled = this.g.time.frame; this.tuner.next(d); }

  private announce(id: string | null) { this.titleAt = id ? this.g.time.now + 4.2 : 0; this.g.events.emit('radio', { station: id, name: id ? stationById(id)!.name : 'Radio off' }); }
  private async connect(l: Live) {
    try {
      const { default: url } = await import('./worklet.ts?worker&url'); await l.ctx.audioWorklet.addModule(url); if (this.st.live !== l) return; const { ctx } = l;
      const node = new AudioWorkletNode(ctx, 'farmrun-radio', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] }), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner(); node.onprocessorerror = () => { console.warn('[audio] radio stopped'); this.chain = null; };
      hp.type = 'highpass'; hp.frequency.value = 30; hp.Q.value = .6; lp.type = 'lowpass'; lp.frequency.value = 18000; lp.Q.value = .6; gain.gain.value = 0; node.connect(hp).connect(lp).connect(gain).connect(pan).connect(l.mixer.in.music); this.live = l; this.chain = { node, hp, lp, gain, pan }; this.tunedTo = null;
    } catch (e) { console.warn('[audio] radio unavailable:', e); }
  }
  private post(m: RadioMessage, t: Transferable[] = []) { this.chain?.node.port.postMessage(m, t); }
  private kit(name: string): Promise<void> { let p = this.kits.get(name); if (!p) { p = this.st.jobs!.run({ kind: 'kit', name, sr: this.live!.ctx.sampleRate }, 1000).then(data => this.post({ t: 'kit', name, data }, data.map(b => b.buffer as ArrayBuffer))); this.kits.set(name, p); } return p; }
  /** Has the song composed off-thread and handed to the set with its exact start time. */
  private async cue(i: Item) {
    const mine = this.session; try { const song = await this.st.jobs!.run(i.plan ? { kind: 'song', station: i.station, seed: i.seed } : { kind: 'song', station: i.station, seed: i.seed, bed: i.end - i.start - .3 }, 1000); await this.kit(song.kit); if (mine !== this.session || !this.live) return; this.offset = this.live.ctx.currentTime - this.clock(); this.post({ t: 'song', song, at: i.start + this.offset }, [song.events.buffer as ArrayBuffer]); } catch (e) { console.warn('[audio] song failed', i.key, e); }
  }

  update(dt: number) {
    const { g, tuner: t } = this; this.frame++; t.follow(g.player.vehicle);
    if (g.input.pressed('radio') && this.handled !== g.time.frame && !g.ui.captured && g.state === 'playing' && hasRadio(g.player.vehicle)) t.next(1);
    t.menu(g.state === 'menu', MENU_STATION); if (t.where === 'outside') { this.left += dt; const c = t.car!, d = Math.hypot(c.pos.x - g.player.pos.x, c.pos.z - g.player.pos.z); if (d > OUTSIDE_RANGE || this.left > OUTSIDE_SECONDS || c.wrecked || !g.vehicles.all.has(c)) t.stop(); } else this.left = 0;
    const l = this.live; if (!l || !this.chain || l.ctx.state !== 'running') return;
    if (t.sounding !== this.tunedTo) { this.tunedTo = t.sounding; this.session++; this.nowKey = this.nextKey = ''; this.item = null; this.hush(); this.post({ t: this.tunedTo ? (t.where === 'menu' ? 'off' : 'tune') : 'off' }); }
    this.place(l); if (!this.tunedTo || this.frame % 6) return; const time = this.clock();
    // The audio clock stops while the tab is hidden and the shared clock jumps on joining a session: line up again.
    if (this.nowKey && Math.abs(l.ctx.currentTime - time - this.offset) > .35) { this.session++; this.nowKey = this.nextKey = ''; this.offset = l.ctx.currentTime - time; }
    const a = onAir(this.tunedTo, time); if (!a) return; if (a.now.key !== this.nowKey) { if (a.now.key !== this.nextKey) void this.cue(a.now); if (this.item && a.now.kind === 'song') this.titleAt = g.time.now + .5; this.nowKey = a.now.key; this.item = a.now; if (!this.offset) this.offset = l.ctx.currentTime - time; }
    if (a.now.end - time < PREPARE && this.nextKey !== a.next.key) { this.nextKey = a.next.key; void this.cue(a.next); }
    if (t.where === 'car' || t.where === 'phone') { this.present(a.now, time - a.now.start); if (this.titleAt && g.time.now >= this.titleAt) { this.titleAt = 0; if (a.now.kind === 'song') g.events.emit('radio', { station: a.now.station, name: `${a.now.title}, ${a.now.artist}` }); } }
  }
  /** Where the sound comes from: cabin speakers, a car nearby with its doors shut, or a phone. It turns itself down near the quiet places. */
  private place(l: Live) {
    const { hp, lp, gain, pan } = this.chain!, now = l.ctx.currentTime, w = this.tuner.where, hush = 1 - .94 * this.st.quiet, go = (p: AudioParam, v: number, tc = .08) => p.setTargetAtTime(v * (p === gain.gain ? hush : 1), now, tc);
    if (w === 'outside') { const c = this.tuner.car!, p = c.object.position, L = this.st.listener, h = hear(L, p.x, p.y + .6, p.z, 3.5, OUTSIDE_RANGE, this.st.occluder.of(c, p.x, p.y, p.z, Math.hypot(p.x - L.x, p.z - L.z)), this.heard), fade = Math.min(1, (OUTSIDE_SECONDS - this.left) / 6); go(hp.frequency, 40); go(lp.frequency, Math.min(520, h.cutoff)); go(gain.gain, h.gain * .65 * Math.max(0, fade)); go(pan.pan, h.pan); }
    else if (w === 'phone') { go(hp.frequency, 340); go(lp.frequency, 6500); go(gain.gain, .5); go(pan.pan, 0); } else if (w === 'car') { go(hp.frequency, 38); go(lp.frequency, 15000); go(gain.gain, .82); go(pan.pan, 0); } else if (w === 'menu') { go(hp.frequency, 30); go(lp.frequency, 18000); go(gain.gain, .6, .8); go(pan.pan, 0); }
  }
  /** Presenter lines as subtitles, and spoken if the player turned that on. Missions keep the subtitle line to themselves, and nobody jokes near the quiet places. */
  private present(i: Item, at: number) {
    const q = i.lines.find(x => at >= x.at && at < x.at + x.seconds * .6), id = q ? i.key + q.at : ''; if (!q || id === this.line) return; this.line = id; const { g } = this; if (g.missions.active || g.state !== 'playing' || this.st.quiet > .4) return;
    if (g.settings.radioText !== false) void g.ui.subtitle(q.speaker, q.text, Math.max(2200, q.seconds * 1000));
    if (g.settings.radioVoice === true && typeof speechSynthesis !== 'undefined') { const p = PRESENTERS[i.station], u = new SpeechSynthesisUtterance(q.text), host = q.speaker === i.artist, v = g.settings.volume; u.rate = p.rate * (host ? 1.05 : 1.15); u.pitch = host ? p.pitch : 1.15; u.volume = Math.max(0, Math.min(1, v.master * v.voice)); speechSynthesis.speak(u); }
  }
  private hush() { this.line = ''; if (typeof speechSynthesis !== 'undefined' && this.g.settings.radioVoice === true) speechSynthesis.cancel(); }
  dispose() { this.hush(); this.post({ t: 'end' }); this.chain?.node.disconnect(); this.chain = null; this.live = null; }
}
