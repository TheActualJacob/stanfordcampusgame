/** The player ran out of cool (`wasted`, shown as "Wiped out"): sit down for a moment somewhere calm, pay for the smoothie, carry on. */
import type { Character, Vehicle } from '../core/types';
import { money, wastedFee } from './economy/model';
import type { Kit } from './engine/scene';
import type { MissionEngine } from './engine/missions';
import { Script } from './engine/script';
import { dist, type PlaceId } from './places';

/** Calm places with something to sit on. */
const REST: PlaceId[] = ['tresidder', 'claw', 'wilbur', 'evPub', 'hq', 'visitor', 'huang', 'redBarn', 'townCountry', 'cali', 'university', 'hanna'];
const WHY = ['The ground won', 'That was a lot', 'Everything went sideways, then you did', 'A short break has been scheduled for you'], AFTER = ['It was the green one', 'You asked for no straw and got two', 'The bench was free'];
/** Whoever did this from another machine, if anybody. */
const other = (by: Character | Vehicle | null | undefined): { name: string } | null => (!by ? null : 'driver' in by ? (by.remote || by.driver?.remote ? { name: by.driver?.name ?? 'somebody' } : null) : by.remote ? by : null);
export class Respawn {
  private seq: Script | null = null; private down = 0; private n = 0;
  /** Another player's doing: how, by whom, and for how many seconds it still counts. */ private rude: { word: string; name: string; t: number } | null = null;
  constructor(private kit: Kit, private engine: MissionEngine) {
    const { events } = kit.g, mine = (c: unknown) => c === kit.g.player.char; events.on('wasted', () => (this.rude ? this.pickUp(this.rude) : this.run()));
    events.on('gadgetHit', e => { if (mine(e.target) || mine(e.target?.ref)) this.blame('Soaked', other(e.by)); });
    // Whoever knocks the player out may only report the knockout; turn that into `wasted` if nobody else does.
    events.on('ko', e => { if (!mine(e.char)) return; this.down = 0.4; if (this.rude?.word !== 'Soaked') this.blame(e.by && 'driver' in e.by ? 'Bumped' : 'Bamboozled', other(e.by)); });
  }
  get active() { return !!this.seq; }
  private blame(word: string, by: { name: string } | null) { if (by) this.rude = { word, name: by.name || 'somebody', t: 3 }; }
  update(dt: number) {
    const c = this.kit.g.player.char; if (this.rude && !this.seq && (this.rude.t -= dt) <= 0) this.rude = null;
    if (this.down > 0 && (this.down -= dt) <= 0 && !this.seq && (c?.dead || (c?.health ?? 1) <= 0)) this.kit.g.events.emit('wasted', { cause: 'ko' }); this.seq?.update(dt);
  }
  private revive() { const c = this.kit.g.player.char; if (c) { c.health = 100; c.stamina = 1; } }
  /** Done by another player: no bill, no failed mission, back on your feet where you were. */
  private pickUp(by: { word: string; name: string }) {
    if (this.seq || this.engine.hold) return; const { g, places } = this.kit, s = new Script(); this.seq = s; this.down = 0; s.own(() => { g.player.unlock('gameplay:respawn'); void g.ui.fade(0, 400); this.seq = null; this.rude = null; });
    void (async () => {
      g.player.lock('gameplay:respawn'); await s.wait(1.6); void g.ui.fade(1, 300); await s.wait(0.4); const at = places.nearFoot(g.player.pos.x, g.player.pos.z); g.player.respawn({ x: at.x, z: at.z, heading: at.heading }); await s.wait(0.4); this.revive(); g.ui.notify(`${by.word} by ${by.name}. No charge`, { icon: 'friend' });
    })().catch(() => {}).finally(() => s.close());
  }
  private run() {
    if (this.seq || this.engine.hold) return; const { g, places, state } = this.kit, s = new Script(), eco = g.economy, solo = !g.net.active, fee = wastedFee(eco.cash), n = this.n++; this.seq = s; this.down = 0; this.engine.hold = true; this.engine.failActive('You ran out of cool'); eco.stat('wasted', 1);
    const at = REST.map(id => places.foot(id)).sort((a, b) => dist(a, g.player.pos) - dist(b, g.player.pos))[0]; s.own(() => { g.player.unlock('gameplay:respawn'); g.env.setGrade(null); if (solo) g.time.scale = 1; void g.ui.fade(0, 500); this.engine.hold = false; this.seq = null; });
    void (async () => {
      g.player.lock('gameplay:respawn'); g.env.setGrade('wasted'); if (solo) g.time.scale = 0.35; g.ui.big('Wiped out', WHY[n % WHY.length], 'wasted'); await s.wait(solo ? 0.9 : 2.4); if (solo) g.time.scale = 1;
      void g.ui.fade(1, 500); await s.wait(0.7); g.wanted.clear(); g.wanted.immune(10); g.player.respawn({ x: at.x, z: at.z, heading: at.heading + Math.PI }); let t = 0; await s.until(dt => (t += dt) > 3 || (t > 0.3 && dist(g.player.pos, at) < 12)); this.revive(); void g.ui.fade(0, 500); g.player.char?.play('sit', { hold: true }); await s.wait(1.2); g.player.char?.stopAction();
      if (fee > 0 && eco.spend(fee, 'Smoothie')) g.ui.notify(`A smoothie and a sit-down: ${money(fee)}. ${AFTER[n % AFTER.length]}`, { icon: 'cash' }); else g.ui.notify('A sit-down on the house. You looked like you needed it', { icon: 'cash' });
      state.commit();
    })().catch(() => {}).finally(() => s.close());
  }
}
