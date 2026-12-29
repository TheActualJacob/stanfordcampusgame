/// <reference path="../dsp/worklet.d.ts" />
import { VehicleBank } from './dsp';

/** All audible vehicles in one node, one mono output per slot. */
class VehicleProcessor extends AudioWorkletProcessor {
  private bank: VehicleBank; private alive = true;
  constructor(o?: AudioWorkletNodeOptions) {
    super(); this.bank = new VehicleBank(sampleRate, o?.numberOfOutputs ?? 1);
    const take = (m: { t: string; slot?: number; profile?: string | null; seed?: number; data?: Float32Array }) => { if (m.t === 'params') this.bank.feed(m.data!); else if (m.t === 'assign') this.bank.assign(m.slot!, m.profile ?? null, m.seed ?? 1); else if (m.t === 'end') this.alive = false; };
    for (const m of o?.processorOptions?.setup ?? []) take(m); this.port.onmessage = e => take(e.data);
  }
  process(_in: Float32Array[][], out: Float32Array[][]) { for (let s = 0; s < out.length; s++) { const c = out[s][0]; if (c) this.bank.process(s, c, c.length); } return this.alive; }
}
registerProcessor('farmrun-vehicles', VehicleProcessor);
