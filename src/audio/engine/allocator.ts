/** Decides which sounds get one of the limited voices. Pure logic; the WebAudio side only follows its answers. */
export interface Slot { index: number; id: string; busy: boolean; priority: number; gain: number; start: number; end: number; loop: boolean; /** changes on every reuse, so stale handles are detected */ serial: number }
export interface Ask { id: string; priority: number; /** audible level after distance, 0..1 */ gain: number; duration: number; loop?: boolean; limit?: number; gap?: number }
export interface Grant { slot: Slot; stole: boolean }

/** Higher = more worth keeping. Loudness counts, but priority dominates; loops are sticky; old one-shots fade in value. */
export function worth(s: { priority: number; gain: number; loop: boolean; start: number; end: number }, now: number): number {
  const life = s.loop ? .5 : Math.max(0, (s.end - now) / Math.max(.05, s.end - s.start));
  return s.priority + 4 * Math.sqrt(Math.max(0, s.gain)) + life;
}
export class Allocator {
  readonly slots: Slot[] = []; private last = new Map<string, number>(); private serial = 1;
  constructor(readonly size: number) { for (let i = 0; i < size; i++) this.slots.push({ index: i, id: '', busy: false, priority: 0, gain: 0, start: 0, end: 0, loop: false, serial: 0 }); }
  /** Frees one-shots that have run out. Returns how many voices are in use. */
  sweep(now: number): number { let n = 0; for (const s of this.slots) if (s.busy) { if (!s.loop && now >= s.end) s.busy = false; else n++; } return n; }
  request(a: Ask, now: number): Grant | null {
    const prev = this.last.get(a.id); if (a.gap && prev !== undefined && now >= prev && now - prev < a.gap) return null;
    let free: Slot | null = null, same = 0, weakestSame: Slot | null = null, weakest: Slot | null = null, ws = Infinity, w = Infinity;
    for (const s of this.slots) {
      if (!s.busy || (!s.loop && now >= s.end)) { s.busy = false; free ??= s; continue; }
      const q = worth(s, now); if (q < w) { w = q; weakest = s; } if (s.id === a.id) { same++; if (q < ws) { ws = q; weakestSame = s; } }
    }
    const mine = worth({ priority: a.priority, gain: a.gain, loop: !!a.loop, start: now, end: now + a.duration }, now); let slot = free, stole = false;
    if (a.limit && same >= a.limit) { if (!weakestSame || ws > mine) return null; slot = weakestSame; stole = true; } else if (!slot) { if (!weakest || w >= mine) return null; slot = weakest; stole = true; }
    if (!slot) return null;
    slot.id = a.id; slot.busy = true; slot.priority = a.priority; slot.gain = a.gain; slot.start = now; slot.end = now + a.duration; slot.loop = !!a.loop; slot.serial = this.serial++; this.last.set(a.id, now); return { slot, stole };
  }
  release(s: Slot, serial: number) { if (s.serial === serial) s.busy = false; }
}
