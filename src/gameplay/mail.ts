/**
 * Messages nobody asked for: texts from people, news, offers, "new on the map". While the player is in a party game (`g.net.inParty`), a mission, a job or a
 * scene, nothing of the kind appears; it waits here and comes afterwards, one at a time. `result` is for what the player just achieved: that only waits for parties. Answers to something the player just did go to `g.ui.notify` directly.
 */
import type { Game } from '../core/types';

export const MAIL = { /** seconds after the score table is gone */ first: 4, /** between two that waited */ gap: 6, /** older ones are dropped */ most: 8 };
type Note = Parameters<Game['ui']['notify']>[1];
export class Mail {
  private waiting: { text: string; o: Note }[] = []; private t = 0;
  constructor(private g: Game) {}
  /** Friends are playing a game together, and we are in it. */ get party(): boolean { return !!this.g.net.inParty; }
  /** A mission, a job or a scene is running. */ job: () => boolean = () => false;
  get count() { return this.waiting.length; }
  result(text: string, o?: Note) { if (this.party) this.post(text, o); else this.g.ui.notify(text, o); }
  post(text: string, o?: Note) {
    if (!this.party && !this.job() && !this.waiting.length) return void this.g.ui.notify(text, o); if (this.waiting.some(q => q.text === text)) return;
    this.waiting.push({ text, o }); if (this.waiting.length > MAIL.most) this.waiting.shift();
  }
  update(dt: number) { if (this.party || this.job()) { this.t = MAIL.first; return; } if (!this.waiting.length || (this.t -= dt) > 0) return; this.t = MAIL.gap; const q = this.waiting.shift()!; this.g.ui.notify(q.text, q.o); }
}
