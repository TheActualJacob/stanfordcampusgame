/** Maps a remote sender's clock onto ours and measures jitter, from nothing but send and arrival times. */
export class Timeline {
  /** Two half-overlapping windows of the smallest transit time seen: follows drift and route changes, ignores spikes. */
  private a = Infinity; private b = Infinity; private turn = 0; private last32 = 0; private wraps = 0;
  /** Mean lateness against the fastest packet, ms. */ jitter = 0;

  /** Feed a packet stamped `sent32` (ms, u32) that arrived at `now` ms. Returns its time on our clock, as if transit were minimal. */
  receive(sent32: number, now: number): number {
    // Unwrap the 32-bit stamp (it only wraps after 49 days, but a hostile stamp must not break anything either).
    if (this.last32 - sent32 > 2 ** 31) this.wraps++; else if (sent32 - this.last32 > 2 ** 31 && this.wraps) return this.map(sent32 + (this.wraps - 1) * 2 ** 32);
    this.last32 = sent32; const sent = sent32 + this.wraps * 2 ** 32, transit = now - sent;
    if (now - this.turn > 5000) { this.a = this.b; this.b = Infinity; this.turn = now; }
    this.b = Math.min(this.b, transit); if (transit < this.a) this.a = transit;
    const late = transit - Math.min(this.a, this.b); this.jitter += (Math.min(late, 500) - this.jitter) * .06;
    return this.map(sent);
  }
  private map(sent: number) { return sent + Math.min(this.a, this.b); }
}

/**
 * Shared session clock in seconds. The host's own clock is the reference; everyone else follows it by ping samples,
 * trusting those with the shortest round trip. Small errors are slewed so that now() never runs backwards.
 */
export class SharedClock {
  private offset = 0; private target = 0; private samples: { rtt: number; offset: number; at: number }[] = []; private last: number;
  constructor(private localMs: () => number) { this.last = localMs(); }

  now(): number { return this.localMs() / 1000 + this.offset; }
  /** Host answered `hostNow` (seconds); the round trip took `rtt` ms and ended now. */
  sample(hostNow: number, rtt: number) {
    const at = this.localMs(), offset = hostNow + rtt / 2000 - at / 1000;
    this.samples.push({ rtt, offset, at }); if (this.samples.length > 12) this.samples.shift();
    let best = this.samples[0]; for (const s of this.samples) if (s.rtt + (at - s.at) * .002 < best.rtt + (at - best.at) * .002) best = s;
    this.target = best.offset; if (Math.abs(this.target - this.offset) > .75) this.offset = this.target;
  }
  /** Another host: forget its predecessor's samples but keep running from the current time. */
  rebase() { this.samples = []; this.target = this.offset; }
  reset() { this.samples = []; this.offset = this.target = 0; }
  tick() {
    const t = this.localMs(), dt = Math.max(0, t - this.last) / 1000; this.last = t;
    const d = this.target - this.offset, step = dt * .05; this.offset += Math.max(-step, Math.min(step, d));
  }
}
