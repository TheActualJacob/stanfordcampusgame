/**
 * Keeps the frame rate by giving things up in order of how little they are missed, and takes them back when there is room.
 *   level 1..CUTS   effects (see Post.trim / index.ts): cheaper ambient occlusion, slower far shadows, no sun shafts, slower clouds, fewer shadow taps
 *   then            scene resolution, in steps, down to `floor`. The canvas itself never shrinks: the temporal filter rebuilds full size
 *   level CUTS+1    ambient occlusion off, for machines that are still slow at the floor
 * Safari has no GPU timers, so this works from frame times alone: to find out whether there is room it tries a step up and backs off if that was too much.
 */
export const CUTS = 3;
const BUDGET = 18.4, GOOD = 17.4, STEP = .07, STUCK = 21;
export class Pace {
  scale = 1; cut = 0; enabled = true; /** why it last changed, for the debug overlay */ note = ''; private times: number[] = []; private span = 0; private slow = 0; private good = 0; private hold = 6; private need = 3; private trial = 0;
  /** `floor` is the lowest linear scale. */
  constructor(public floor: number) {}
  /** seconds spent slow with nothing left to give up; the automatic quality choice looks at this */ stuck = 0;
  reset(floor: number) { this.floor = floor; this.scale = 1; this.cut = 0; this.need = 3; this.trial = 0; this.stuck = 0; this.pause(3); }
  /** Loading, teleports and quality changes are slow for reasons resolution cannot fix: look away for a while. */
  pause(seconds: number) { this.hold = Math.max(this.hold, seconds); this.times.length = 0; this.span = 0; this.slow = this.good = 0; }
  /** Returns true when something changed. */
  frame(dt: number): boolean {
    if (!this.enabled || dt <= 0 || globalThis.document?.hidden) return false; if (dt > .25) { this.pause(1.5); return false; } if (this.hold > 0) { this.hold -= dt; return false; }
    this.times.push(dt); this.span += dt; if (this.span < .75) return false;
    // The median ignores single hitches (a texture upload, garbage collection) that fewer pixels would not have prevented.
    this.times.sort((a, b) => a - b); const ms = this.times[this.times.length >> 1] * 1000; this.times.length = 0; this.span = 0;
    if (ms > BUDGET) {
      this.good = 0; if (++this.slow < 2) return false; this.slow = 0;
      if (this.trial > 0) { this.trial = 0; this.need = Math.min(24, this.need * 2); } // that step up was too much: wait longer before the next try
      if (this.down(ms)) return true; if (ms > STUCK) this.stuck += 1.5; return false;
    }
    this.slow = this.stuck = 0; if (this.trial > 0 && (this.trial -= .75) <= 0) this.need = Math.max(3, this.need / 2); if (ms > GOOD) return false;
    if ((this.good += .75) < this.need || (this.scale >= 1 && this.cut === 0)) return false; this.good = 0; this.trial = 4; return this.up();
  }
  private down(ms: number): boolean {
    this.hold = .6; if (this.cut < CUTS) { this.cut = ms > 26 ? CUTS : this.cut + 1; this.note = 'effects'; return true; }
    if (this.scale > this.floor + .005) { this.scale = Math.max(this.floor, this.scale - (ms > 26 ? STEP * 2 : STEP)); this.note = 'resolution'; return true; }
    if (this.cut === CUTS) { this.cut++; this.note = 'ambient occlusion'; return true; } return false;
  }
  private up(): boolean {
    this.hold = .4; this.note = 'recover'; if (this.cut > CUTS) { this.cut = CUTS; return true; } if (this.scale < 1) { this.scale = Math.min(1, this.scale + STEP); return true; } if (this.cut > 0) { this.cut--; return true; } return false;
  }
}
