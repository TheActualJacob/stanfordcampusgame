/** Who is on, or stepping onto, each marked crossing (keyed by the road node it crosses). Shared by drivers and walkers. */
export class Zebras {
  private m = new Map<number, Map<object, number>>();
  /** Claim or refresh a crossing until `until` (simulated seconds). */
  use(node: number, who: object, until: number) { let s = this.m.get(node); if (!s) this.m.set(node, (s = new Map())); s.set(who, until); }
  leave(node: number, who: object) { const s = this.m.get(node); if (s) { s.delete(who); if (!s.size) this.m.delete(node); } }
  /** Crossings somebody has claimed lately. */
  active(): number[] { return [...this.m.keys()]; }
  /** Is anybody using it who satisfies `matters`? */
  busy(node: number, now: number, matters: (who: object) => boolean): boolean {
    const s = this.m.get(node);
    if (!s) return false;
    for (const [who, until] of s) { if (until < now) s.delete(who); else if (matters(who)) return true; }
    if (!s.size) this.m.delete(node);
    return false;
  }
}
