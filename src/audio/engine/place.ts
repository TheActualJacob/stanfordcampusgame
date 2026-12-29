/** Listens to the surroundings: one ray per few frames finds walls and roofs, two convolvers cross-fade between places. */
import type { Game } from '../../core/types';
import { G } from '../../core/physics';
import { classify, impulse, type PlaceKind } from './impulse';
import type { JobRunner } from './jobs';
import type { Listener } from './spatial';

const DIRS = 8, REACH = 45;
export class PlaceProbe {
  private hit = new Float32Array(DIRS).fill(REACH); private roof = false; private i = 0; private tick = 0; private origin = { x: 0, y: 0, z: 0 }; private dir = { x: 0, y: 0, z: 0 };
  kind: PlaceKind = 'open'; wet = .2;
  constructor(private g: Game) {}
  /** Costs one short raycast every third frame. Returns true when the verdict was refreshed. */
  update(L: Listener): boolean {
    if (this.tick++ % 3) return false;
    const inside = this.g.interiors.current;
    if (inside) { const k = /church|chapel/i.test(inside) ? 'church' : /hall|gym|library|arena|dining|stadium|museum/i.test(inside) ? 'hall' : 'room', v = classify(1, 5, true, k); this.kind = v.kind; this.wet = v.wet; return true; }
    const o = this.origin, d = this.dir; o.x = L.x; o.y = L.y + .5; o.z = L.z; const up = this.i === DIRS; d.x = up ? 0 : Math.cos((this.i / DIRS) * 6.2832); d.y = up ? 1 : 0; d.z = up ? 0 : Math.sin((this.i / DIRS) * 6.2832);
    let dist: number | null = null; try { dist = this.g.physics.raycast(o, d, up ? 14 : REACH, G.STATIC)?.dist ?? null; } catch { /* physics busy or disposed */ }
    if (up) this.roof = dist !== null && dist > .05; else this.hit[this.i] = dist ?? REACH; this.i = (this.i + 1) % (DIRS + 1); if (this.i) return false;
    let n = 0, sum = 0; for (const h of this.hit) if (h < REACH) { n++; sum += h; } const v = classify(n / DIRS, n ? sum / n : REACH, this.roof, 'none'); this.kind = v.kind; this.wet = v.wet; return true;
  }
}
export class PlaceReverb {
  private conv: [ConvolverNode, ConvolverNode]; private gain: [GainNode, GainNode]; private cur = 0; private kind: PlaceKind | null = null; private want: PlaceKind | null = null; private buffers = new Map<PlaceKind, AudioBuffer>(); private changed = -9; private wet = 0;
  constructor(private ctx: BaseAudioContext, input: AudioNode, output: AudioNode, private jobs: JobRunner | null) {
    const mk = () => { const c = ctx.createConvolver(), g = ctx.createGain(); c.normalize = false; g.gain.value = 0; input.connect(c); c.connect(g).connect(output); return [c, g] as const; }; const a = mk(), b = mk(); this.conv = [a[0], b[0]]; this.gain = [a[1], b[1]];
  }
  private async buffer(kind: PlaceKind): Promise<AudioBuffer> { const have = this.buffers.get(kind); if (have) return have; const sr = this.ctx.sampleRate, ch = this.jobs ? await this.jobs.run({ kind: 'impulse', place: kind, sr }, 60) : impulse(kind, sr), b = this.ctx.createBuffer(2, ch[0].length, sr); b.copyToChannel(ch[0] as Float32Array<ArrayBuffer>, 0); b.copyToChannel(ch[1] as Float32Array<ArrayBuffer>, 1); this.buffers.set(kind, b); return b; }
  set(kind: PlaceKind, wet: number) {
    const now = this.ctx.currentTime;
    if (kind !== this.kind && this.want === null && now - this.changed > 1.2) { this.want = kind; this.changed = now; void this.buffer(kind).then(b => { const next = 1 - this.cur, t = this.ctx.currentTime; this.conv[next].buffer = b; this.gain[next].gain.setTargetAtTime(this.wet, t, .25); this.gain[this.cur].gain.setTargetAtTime(0, t, .25); this.cur = next; this.kind = kind; this.want = null; }, () => { this.want = null; }); }
    if (Math.abs(wet - this.wet) > .02) { this.wet = wet; if (this.kind) this.gain[this.cur].gain.setTargetAtTime(wet, now, .3); }
  }
}
