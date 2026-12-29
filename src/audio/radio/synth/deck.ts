/** Plays a compiled song: voices → channel strips → sends → bus. Runs in the worklet, in tests and in offline renders. */
import { Biquad, Noise, OnePole, Svf, Delay, clamp, dbToGain, sin1, softClip, tauCoef } from '../../dsp/core';
import { D, beatToSec, type Song, type Space } from '../song';
import { BusGlue, Chorus, PingPong, Plate, Spring } from './fx';
import type { Patch } from './patches';
import { FmVoice, OrganVoice, PluckVoice, SubVoice, type Voice } from './voices';

export interface StripDef { patch: Patch; gain: number; pan: number; reverb: number; delay: number; hp: number; lp: number; drive: number; duck: number; chorus: number; trem: [number, number] | null; auto: { target: 'gain' | 'lp'; points: [number, number][] }[]; poly: number }
/** Everything the synthesiser needs, in seconds. events: [t, dur, pitch, velocity, strip] sorted by t. */
export interface CompiledSong { id: string; seconds: number; beat: number; strips: StripDef[]; events: Float32Array; space: Space; trim: number; kit: string }
const STRIDE = 5, MAX_BLOCK = 128;

export function compile(song: Song): CompiledSong {
  const sec = beatToSec(song), rows: number[][] = [], strips: StripDef[] = song.tracks.map((t, i) => { const evs: [number, number][] = []; for (const n of t.notes) { const a = sec(n.t), b = sec(n.t + n.d); rows.push([a, Math.max(.01, b - a), n.p, n.v, i]); evs.push([a, 1], [b + releaseOf(t.patch), -1]); } evs.sort((x, y) => x[0] - y[0] || x[1] - y[1]); let c = 0, m = 0; for (const e of evs) { c += e[1]; if (c > m) m = c; }
    return { patch: t.patch, gain: t.gain, pan: t.pan ?? 0, reverb: t.reverb ?? 0, delay: t.delay ?? 0, hp: t.hp ?? 0, lp: t.lp ?? 0, drive: t.drive ?? 0, duck: t.duck ?? 0, chorus: t.chorus ?? 0, trem: t.trem ?? null, auto: (t.auto ?? []).map(a => ({ target: a.target, points: a.points.map(([b, v]) => [sec(b), v] as [number, number]) })), poly: t.patch.m === 'sub' && t.patch.glide ? 1 : clamp(m, 2, 14) }; });
  rows.sort((a, b) => a[0] - b[0]); return { id: `${song.title}#${song.seed}`, seconds: song.seconds, beat: 60 / song.bpm, strips, events: Float32Array.from(rows.flat()), space: song.space, trim: song.trim, kit: song.kit };
}
const releaseOf = (p: Patch) => (p.m === 'drums' ? 0 : p.m === 'organ' ? (p.r ?? .04) * 2 : p.r * 1.2);

class DrumVoice { buf: Float32Array | null = null; pos = 0; gain = 0; pan = 0; drum = -1; wait = 0; cut = 1; ck = 1; rate = 1; get active() { return this.buf !== null; } }
const DRUM_PAN: Record<number, number> = { [D.Hat]: .22, [D.OpenHat]: .22, [D.Ride]: -.3, [D.Crash]: -.25, [D.TomLo]: .35, [D.TomMid]: 0, [D.TomHi]: -.35, [D.Shaker]: -.4, [D.Tamb]: .4, [D.Conga]: -.3, [D.CongaHi]: -.15, [D.Cowbell]: .3, [D.Rim]: .12 };

class Strip {
  readonly L = new Float32Array(MAX_BLOCK); readonly R = new Float32Array(MAX_BLOCK); voices: Voice[] = []; drums: DrumVoice[] = []; private hpL = new Svf(); private hpR = new Svf(); private lpL = new OnePole(); private lpR = new OnePole(); private lp2L = new OnePole(); private lp2R = new OnePole(); private chorus: Chorus | null; private tp = 0; private gain: number; private ai: number[]; private cut = 0; idle = 0;
  constructor(readonly d: StripDef, private sr: number, seed: number) {
    const mk = (i: number): Voice => { const p = d.patch, s = seed * 17 + i * 3 + 1; return p.m === 'sub' ? new SubVoice(p, sr, s) : p.m === 'fm' ? new FmVoice(p, sr, s) : p.m === 'pluck' ? new PluckVoice(p, sr, s) : new OrganVoice(p as Extract<Patch, { m: 'organ' }>, sr, s); };
    if (d.patch.m === 'drums') for (let i = 0; i < 14; i++) this.drums.push(new DrumVoice()); else for (let i = 0; i < d.poly; i++) this.voices.push(mk(i));
    if (d.hp) { this.hpL.set(d.hp, .7, sr); this.hpR.set(d.hp, .7, sr); } this.chorus = d.chorus ? new Chorus(sr, d.chorus) : null; this.gain = d.gain; this.ai = d.auto.map(() => 0); this.setLp(d.lp);
  }
  private setLp(hz: number) { if (hz === this.cut) return; this.cut = hz; if (hz) for (const f of [this.lpL, this.lpR, this.lp2L, this.lp2R]) f.set(hz, this.sr); }
  note(p: number, v: number, len: number, wait: number, kit: Float32Array[]) {
    this.idle = 0;
    if (this.d.patch.m === 'drums') { const buf = kit[p]; if (!buf) return; let s = this.drums[0]; for (const q of this.drums) { if (!q.active) { s = q; break; } if (q.pos > s.pos) s = q; } if (p === D.Hat || p === D.OpenHat) for (const q of this.drums) if (q.active && q.drum === D.OpenHat) q.ck = tauCoef(.008, this.sr); s.buf = buf; s.pos = 0; s.gain = v * v * .5 + v * .5; s.pan = DRUM_PAN[p] ?? 0; s.drum = p; s.wait = wait; s.cut = 1; s.ck = 1; s.rate = 1 + (((p * 7 + ((v * 1000) | 0)) % 11) - 5) * .0012; return; }
    let best = this.voices[0], age = -1; for (const q of this.voices) { if (!q.active) { best = q; age = 1e9; break; } const a = q.age + (q.left < 0 ? 1e6 : 0); if (a > age) { age = a; best = q; } } best.start(p, v, len, wait);
  }
  seek() { for (const v of this.voices) { v.quiet(); v.active = false; } for (const d of this.drums) d.buf = null; }
  /** Renders into L and R. Returns false if silent. */
  render(n: number, t: number, duck: Float32Array): boolean {
    const { L, R, d } = this; L.fill(0, 0, n); R.fill(0, 0, n); let any = false;
    for (const v of this.voices) if (v.active) { v.render(L, R, n); v.age++; any = true; }
    for (const q of this.drums) if (q.buf) { any = true; const gl = q.gain * (1 - Math.max(0, q.pan)), gr = q.gain * (1 + Math.min(0, q.pan)); let i = 0; if (q.wait) { i = Math.min(n, q.wait); q.wait -= i; } const b = q.buf; for (; i < n; i++) { const k = q.pos | 0; if (k >= b.length - 1 || q.cut < .001) { q.buf = null; break; } const f = q.pos - k, x = (b[k] + (b[k + 1] - b[k]) * f) * q.cut; q.pos += q.rate; q.cut *= q.ck; L[i] += x * gl; R[i] += x * gr; } }
    if (!any && this.idle++ > 60) return false; let g = d.gain; d.auto.forEach((a, k) => { const v = this.automation(k, t); if (a.target === 'gain') g *= v; else this.setLp(v); });
    if (d.hp) for (let i = 0; i < n; i++) { L[i] = this.hpL.hp(L[i]); R[i] = this.hpR.hp(R[i]); } if (d.drive) { const k = 1 + d.drive * 6, m = 1 / Math.pow(k, .55); for (let i = 0; i < n; i++) { L[i] = softClip(L[i] * k) * m; R[i] = softClip(R[i] * k) * m; } }
    if (this.cut) for (let i = 0; i < n; i++) { L[i] = this.lp2L.lp(this.lpL.lp(L[i])); R[i] = this.lp2R.lp(this.lpR.lp(R[i])); } this.chorus?.process(L, R, n);
    const dg = (g - this.gain) / n, pl = d.pan > 0 ? 1 - d.pan : 1, pr = d.pan < 0 ? 1 + d.pan : 1; let tl = 1, tr = 1; for (let i = 0; i < n; i++) { this.gain += dg; const e = this.gain * (1 - d.duck * duck[i]); if (d.trem) { this.tp += d.trem[1] / this.sr; if (this.tp >= 1) this.tp -= 1; const w = sin1(this.tp) * d.trem[0] * .5; tl = 1 - d.trem[0] * .5 + w; tr = 1 - d.trem[0] * .5 - w; } L[i] *= e * pl * tl; R[i] *= e * pr * tr; } return true;
  }
  private automation(k: number, t: number): number { const p = this.d.auto[k].points; if (!p.length) return 1; let i = this.ai[k]; if (i >= p.length || p[i][0] > t) i = 0; while (i < p.length - 1 && p[i + 1][0] <= t) i++; this.ai[k] = i; if (t <= p[0][0] || i >= p.length - 1) return p[t <= p[0][0] ? 0 : i][1]; const [a, x] = p[i], [b, y] = p[i + 1]; return x + ((y - x) * (t - a)) / Math.max(1e-6, b - a); }
}

export class Deck {
  private strips: Strip[] = []; private song: CompiledSong | null = null; private kit: Float32Array[] = []; private at = 0; private pos = 0; private plate: Plate; private spring: Spring | null = null; private echo: PingPong; private glue: BusGlue; private duck = new Float32Array(MAX_BLOCK); private duckV = 0; private duckK: number; private rev = new Float32Array(MAX_BLOCK); private dly = new Float32Array(MAX_BLOCK); private trim = 1; private shelves: Biquad[] = []; private mlp: OnePole[] | null = null; private wow: [Delay, Delay] | null = null; private wp = 0; private wp2 = 0; private crackle: Noise | null = null; private pop = 0; private popLp = new OnePole(); private hiss = new OnePole(); private kickStrip = -1; private quiet = 0;
  constructor(readonly sr: number) { this.plate = new Plate(sr, 1.6, .4); this.echo = new PingPong(sr, .4, .3); this.glue = new BusGlue(sr); this.duckK = tauCoef(.11, sr); this.popLp.set(2600, sr); this.hiss.set(3600, sr); }
  get time() { return this.pos / this.sr; } get playing() { return this.song !== null && this.time < this.song.seconds; }
  load(song: CompiledSong | null, kit: Float32Array[], from = 0) {
    this.song = song; this.kit = kit; if (!song) { this.strips = []; return; } const s = song.space, sr = this.sr; this.strips = song.strips.map((d, i) => new Strip(d, sr, i + 1)); this.plate = new Plate(sr, s.decay, s.damp); this.spring = s.spring ? new Spring(sr, s.spring) : null; this.echo = new PingPong(sr, s.echo * song.beat, s.feedback); this.trim = dbToGain(song.trim);
    this.shelves = [new Biquad().lowShelf(110, s.lowDb ?? 0, sr), new Biquad().lowShelf(110, s.lowDb ?? 0, sr), new Biquad().highShelf(5200, s.highDb ?? 0, sr), new Biquad().highShelf(5200, s.highDb ?? 0, sr)]; this.mlp = s.lpMaster ? [0, 1, 2, 3].map(() => new OnePole().set(s.lpMaster!, sr)) : null; this.wow = s.wow ? [new Delay(sr * .03), new Delay(sr * .03)] : null; this.crackle = s.crackle ? new Noise(9176) : null; this.kickStrip = song.strips.findIndex(d => d.patch.m === 'drums'); this.seek(from);
  }
  /** Jump anywhere. Notes that should already be sounding are started with what is left of them. */
  seek(t: number) {
    const s = this.song; if (!s) return; for (const q of this.strips) q.seek(); this.pos = Math.max(0, Math.round(t * this.sr)); const e = s.events; let i = 0; while (i < e.length && e[i] < t) { const left = e[i] + e[i + 1] - t; if (left > .15 && s.strips[e[i + 4]].patch.m !== 'drums') this.strips[e[i + 4]].note(e[i + 2], e[i + 3], left * this.sr, 0, this.kit); i += STRIDE; } this.at = i;
  }
  process(outL: Float32Array, outR: Float32Array, n: number) { for (let o = 0; o < n; o += MAX_BLOCK) this.block(outL, outR, o, Math.min(MAX_BLOCK, n - o)); }
  private block(outL: Float32Array, outR: Float32Array, o: number, n: number) {
    const s = this.song; if (!s) { outL.fill(0, o, o + n); outR.fill(0, o, o + n); return; } const sr = this.sr, e = s.events, end = this.pos + n; let kickAt = -1;
    while (this.at < e.length && e[this.at] * sr < end) { const i = this.at, w = Math.max(0, Math.floor(e[i] * sr - this.pos)), st = e[i + 4]; this.strips[st].note(e[i + 2], e[i + 3], Math.max(32, Math.round(e[i + 1] * sr)), w, this.kit); if (st === this.kickStrip && e[i + 2] === D.Kick && e[i + 3] > .35) kickAt = w; this.at += STRIDE; }
    for (let i = 0; i < n; i++) { if (i === kickAt) this.duckV = 1; this.duck[i] = this.duckV; this.duckV *= this.duckK; } const L = outL.subarray(o, o + n), R = outR.subarray(o, o + n); L.fill(0); R.fill(0); this.rev.fill(0); this.dly.fill(0); const t = this.pos / sr;
    for (const st of this.strips) if (st.render(n, t, this.duck)) { const { reverb: rv, delay: dl } = st.d; for (let i = 0; i < n; i++) { const a = st.L[i], b = st.R[i], m = (a + b) * .5; L[i] += a; R[i] += b; this.rev[i] += m * rv; this.dly[i] += m * dl; } }
    const sp = s.space, drive = 1 + (sp.drive ?? 0); for (let i = 0; i < n; i++) { this.echo.tick(this.dly[i]); const x = this.rev[i] + (this.echo.outL + this.echo.outR) * .12; this.plate.tick(x); L[i] += this.echo.outL + this.plate.outL; R[i] += this.echo.outR + this.plate.outR; if (this.spring) { this.spring.tick(this.rev[i]); L[i] += this.spring.outL * .8; R[i] += this.spring.outR * .8; } }
    if (this.crackle) { const c = this.crackle, a = sp.crackle!; for (let i = 0; i < n; i++) { const w = c.next(); if (w > .99982) this.pop = (w - .99982) * 5200 * (c.next() > 0 ? 1 : -1); const k = this.popLp.lp(this.pop) * .5 + this.hiss.lp(w) * .011; this.pop *= .72; L[i] += k * a; R[i] += k * a * .85; } }
    if (this.wow) { const [a, b] = this.wow, d = sp.wow!; for (let i = 0; i < n; i++) { this.wp += .55 / sr; if (this.wp >= 1) this.wp -= 1; this.wp2 += 5.7 / sr; if (this.wp2 >= 1) this.wp2 -= 1; const w = (.011 + (sin1(this.wp) * .0011 + sin1(this.wp2) * .00006) * d) * sr; a.write(L[i]); b.write(R[i]); L[i] = a.readFrac(w); R[i] = b.readFrac(w); } }
    const [a, b, c, d] = this.shelves, g = this.trim; for (let i = 0; i < n; i++) { let x = c.tick(a.tick(L[i])) * g, y = d.tick(b.tick(R[i])) * g; if (drive > 1) { x = softClip(x * drive) / Math.sqrt(drive); y = softClip(y * drive) / Math.sqrt(drive); } if (this.mlp) { x = this.mlp[1].lp(this.mlp[0].lp(x)); y = this.mlp[3].lp(this.mlp[2].lp(y)); } L[i] = x; R[i] = y; }
    this.glue.process(L, R, n); this.pos = end;
    for (let i = 0; i < n; i++) if (L[i] !== L[i] || R[i] !== R[i]) { L.fill(0); R.fill(0); if (this.quiet++ < 3) { const at = this.time; this.load(s, this.kit, at); } break; } // a filter blew up: restart this song in place
  }
}
