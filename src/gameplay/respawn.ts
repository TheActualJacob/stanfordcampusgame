/** What happens after `busted` and `wasted`: the slow beat, the fee, and waking up at the safety office or the health centre. */
import type { Character, Vehicle } from '../core/types';
import { bustedFee, money, wastedFee } from './economy/model';
import type { Kit } from './engine/scene';
import type { MissionEngine } from './engine/missions';
import { Script } from './engine/script';
import { dist, type PlaceId } from './places';

const CARE: PlaceId[] = ['vaden', 'hospital'], CELLS: PlaceId[] = ['safety'];
/** Was this done by somebody on another machine? */
const byOther = (by: Character | Vehicle | null | undefined) => !!by && (by.remote || ('driver' in by && !!by.driver?.remote));
export class Respawn {
  private seq: Script | null = null; private down = 0; private peak = 0; private peakAge = 0; /** Seconds in which a knockout still counts as another player's doing. */ private rude = 0;
  constructor(private kit: Kit, private engine: MissionEngine) {
    const { events } = kit.g; events.on('wasted', () => (this.rude > 0 ? this.pickUp() : this.run('wasted'))); events.on('busted', () => this.run('busted'));
    // Whoever knocks the player out may only report the knockout; turn that into `wasted` if nobody else does.
    events.on('ko', e => { if (e.char !== kit.g.player.char) return; this.down = 0.4; this.rude = byOther(e.by) ? 3 : 0; });
  }
  get active() { return !!this.seq; }
  update(dt: number) {
    const { g } = this.kit; this.rude -= dt; if (g.wanted.stars >= this.peak) { this.peak = g.wanted.stars; this.peakAge = 0; } else if ((this.peakAge += dt) > 6) this.peak = g.wanted.stars;
    if (this.down > 0 && (this.down -= dt) <= 0 && !this.seq && (g.player.char?.dead || (g.player.char?.health ?? 1) <= 0)) g.events.emit('wasted', { cause: 'ko' }); this.seq?.update(dt);
  }
  /** Knocked out by another player: no bill, no failed mission, back on your feet where you fell. */
  private pickUp() {
    if (this.seq) return; const { g, places } = this.kit, s = new Script(); this.seq = s; this.down = 0; s.own(() => { g.player.unlock('gameplay:respawn'); void g.ui.fade(0, 400); this.seq = null; });
    void (async () => {
      g.player.lock('gameplay:respawn'); await s.wait(1.6); void g.ui.fade(1, 300); await s.wait(0.4); const at = places.nearFoot(g.player.pos.x, g.player.pos.z); g.player.respawn({ x: at.x, z: at.z, heading: at.heading }); await s.wait(0.4);
      const c = g.player.char; if (c) { c.health = 100; c.stamina = 1; } this.rude = 0; g.ui.notify('Knocked out by another player. No charge', { icon: 'friend' });
    })().catch(() => {}).finally(() => s.close());
  }
  private run(kind: 'wasted' | 'busted') {
    if (this.seq) return; const { g, places, state } = this.kit, s = new Script(), eco = g.economy, stars = Math.max(1, this.peak, g.wanted.stars), solo = !g.net.active; this.seq = s; this.down = 0; this.engine.hold = true;
    this.engine.failActive(kind === 'busted' ? 'Busted' : 'You blacked out'); eco.stat(kind, 1);
    const fee = kind === 'busted' ? bustedFee(eco.cash, stars) : wastedFee(eco.cash), at = (kind === 'busted' ? CELLS : CARE).map(id => places.foot(id)).sort((a, b) => dist(a, g.player.pos) - dist(b, g.player.pos))[0];
    s.own(() => { g.player.unlock('gameplay:respawn'); g.env.setGrade(null); if (solo) g.time.scale = 1; void g.ui.fade(0, 500); this.engine.hold = false; this.seq = null; });
    void (async () => {
      g.player.lock('gameplay:respawn'); g.env.setGrade(kind); if (solo) g.time.scale = 0.35; g.ui.big(kind === 'busted' ? 'Busted' : 'Wasted', kind === 'busted' ? 'Campus safety would like a word' : 'The ground won', kind); await s.wait(solo ? 0.9 : 2.4); if (solo) g.time.scale = 1;
      void g.ui.fade(1, 500); await s.wait(0.7); g.wanted.clear(); g.wanted.immune(10); g.player.respawn({ x: at.x, z: at.z, heading: at.heading + Math.PI }); let t = 0; await s.until(dt => (t += dt) > 3 || (t > 0.3 && dist(g.player.pos, at) < 12)); const c = g.player.char; if (c) { c.health = 100; c.stamina = 1; }
      if (fee > 0 && eco.spend(fee, kind === 'busted' ? 'Fine' : 'Medical bill')) g.ui.notify(kind === 'busted' ? `Fine paid: ${money(fee)}` : `Medical bill: ${money(fee)}. The bandage was extra`, { icon: 'cash' }); else g.ui.notify(kind === 'busted' ? 'Let off with a warning and a leaflet' : 'Treated for free. They felt bad', { icon: 'cash' });
      state.commit();
    })().catch(() => {}).finally(() => s.close());
  }
}
