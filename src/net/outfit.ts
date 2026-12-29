/** Everybody starts the game in the same jacket. In a session, whoever still wears it gets another outfit, close to the colour of their name tag, until they leave. */
import type { Context } from './context';

export const FIRST = 'cardinal-hoodie';
/** One per place in the session, in the order of COLORS in players.ts. */
export const OUTFITS = [FIRST, 'blue-windbreaker', 'mustard-tee', 'forest-hoodie', 'plum-hoodie', 'pink-blouse', 'teal-windbreaker', 'striped-polo-olive', 'denim-shirt', 'rust-top', 'sage-blouse', 'white-blouse'] as const;

export class Outfit {
  private lent = ''; private done = false;
  constructor(private c: Context) {}
  /** Until it has worked once. Afterwards everybody wears what they like, the red jacket too. */
  tick() {
    const { c } = this, me = c.me, slot = c.session.members.get(c.selfId)?.slot; if (this.done || !me || slot === undefined) return;
    if (me.look !== FIRST) { this.done = true; return; } if (c.g.wanted.stars > 0) return; // new clothes would shake off campus safety
    this.done = true; const look = OUTFITS[slot % OUTFITS.length]; if (look === FIRST || !c.g.characters.looks.some(l => l.id === look)) return; me.setLook(look); this.lent = look;
  }
  stop() { const { me } = this.c; if (this.lent && me?.look === this.lent) me.setLook(FIRST); this.lent = ''; this.done = false; }
}
