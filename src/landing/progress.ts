/**
 * Turns the engine's loading reports into one number that only goes up.
 * The engine reports the map download as 0..1 on its own, then starts again near 0 once the other systems register, so the two
 * parts are weighted here: game code, then map, then systems.
 */
const CODE = .08, MAP = .52;
export class Progress {
  value = 0; private raw = 0; private systems = false; private mapDone = false;
  /** Engine code has arrived. */
  code() { this.raise(CODE); }
  report(f: number) {
    f = Number.isFinite(f) ? Math.max(0, Math.min(1, f)) : 0;
    if (!this.systems) { if (f >= .999) this.mapDone = true; if (this.mapDone && f < .9) this.systems = true; }
    this.raw = f; this.raise(this.systems ? MAP + (1 - MAP) * f * .99 : CODE + (MAP - CODE) * f);
  }
  done() { this.value = 1; }
  private raise(v: number) { if (v > this.value) this.value = v; }
  get percent() { return Math.floor(this.value * 100); }
}
