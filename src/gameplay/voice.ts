/**
 * What has just been said, per speaker. Nobody says the same thing twice within three minutes: not guards who hear a noise, not a regular who is greeted again,
 * and not the radio after a retry. Where lines are drawn from a list, `pick` takes one that is still fresh.
 */
import type { Game } from '../core/types';
import type { Line } from './engine/scene';

export const VOICE = { /** seconds */ memory: 180 };
export class Voice {
  private last = new Map<string, number>();
  constructor(private g: Game) {}
  private key(who: string, text: string) { return `${who}|${text}`; }
  heard(who: string, text: string): boolean { const t = this.last.get(this.key(who, text)); return t !== undefined && this.g.time.now - t < VOICE.memory; }
  note(who: string, text: string) { this.last.set(this.key(who, text), this.g.time.now); if (this.last.size > 400) for (const [k, t] of this.last) if (this.g.time.now - t > VOICE.memory) this.last.delete(k); }
  /** A line this speaker has not used lately, or null: then it is better to say nothing. With `r` a random one, otherwise the first. It still has to be said. */
  pick(who: string, lines: readonly string[], r?: () => number): string | null { const l = lines.filter(q => !this.heard(who, q)); return l.length ? l[r ? Math.min(l.length - 1, Math.floor(r() * l.length)) : 0] : null; }
  /** The same, and it counts as said: for groups, where it does not matter who of them says it. */
  take(who: string, lines: readonly string[], r?: () => number): string | null { const q = this.pick(who, lines, r); if (q) this.note(who, q); return q; }
  /** Straight to the screen, for people outside a scene. */
  tell(who: string, lines: readonly string[], ms?: number, r?: () => number): boolean { const q = this.pick(who, lines, r); if (!q) return false; this.note(who, q); void this.g.ui.subtitle(who, q, ms ?? 1400 + q.length * 48); return true; }
  /** Background talk without what was just heard. */ fresh(lines: readonly Line[]): Line[] { return lines.filter(l => !this.heard(l[0], l[1])); }
  /** A conversation that starts again goes on where it was: the beginning that is still in everybody's ears is left out. */
  rest(lines: readonly Line[]): Line[] { let i = 0; while (i < lines.length && this.heard(lines[i][0], lines[i][1])) i++; return lines.slice(i); }
}
