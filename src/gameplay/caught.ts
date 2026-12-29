/**
 * Campus safety caught up with the player (`busted`, shown as "Written up"). Three ways out: pay the fine, talk, or do a minute of community service.
 * Talking is a short timing game that gets harder each time. If it works, the running mission goes on as if nothing happened.
 */
import { bustedFee, money } from './economy/model';
import { serviceJob } from './activities/service';
import type { MissionEngine } from './engine/missions';
import type { Kit } from './engine/scene';
import { Script } from './engine/script';

/** What they ask, what you say. */
const EXCUSES: [string, string][] = [
  ['Do you know why I stopped you?', 'I was hoping one of us did.'], ['How fast do you think you were going?', 'It was downhill. Emotionally.'], ['Is this your vehicle?', 'We are seeing each other.'],
  ['Where are you going?', 'Away from the noise. I think the noise was me.'], ['Do you have a permit for that?', 'I have a permit for a different thing. It is laminated.'], ['You drove past a sign.', 'It was very well placed. I admired it.'],
  ['Name?', 'Is it that kind of form?'], ['Have you been carrying soup?', 'I would rather not say in front of the soup.'], ['Did you see the cones?', 'I counted them. You are one short. I can help you look.'],
  ['What is your hurry?', 'I am early for something tomorrow.'], ['Is that glitter?', 'It is always glitter. Since March.'], ['Do you think this is funny?', 'I think it will be. In about a year.'],
];
/** Rounds of the talking game, how many have to land, and how it tightens with every recent try. */
export const TALK = { rounds: 3, need: 2, zone: 0.32, tighter: 0.04, zoneMin: 0.16, speed: 0.7, faster: 0.1, speedMax: 1.1, patience: 7, /** seconds of play until one try is forgotten */ forget: 480, /** extra on the fine when it does not work */ extra: 1.25 };

export class Caught {
  private seq: Script | null = null; private peak = 0; private peakAge = 0; private tries = 0; private age = 0;
  constructor(private kit: Kit, private engine: MissionEngine) { kit.g.events.on('busted', () => this.run()); }
  get active() { return !!this.seq; }
  /** Highest trouble in the last few seconds: it is often already falling when they reach you. */
  update(dt: number) {
    const { wanted } = this.kit.g; if (wanted.stars >= this.peak) { this.peak = wanted.stars; this.peakAge = 0; } else if ((this.peakAge += dt) > 6) this.peak = wanted.stars;
    if (this.tries && (this.age += dt) > TALK.forget) { this.tries--; this.age = 0; } this.seq?.update(dt);
  }

  private run() {
    if (this.seq || this.engine.hold) return; const { g, state } = this.kit, s = new Script(), eco = g.economy, stars = Math.max(1, this.peak, g.wanted.stars), solo = !g.net.active, fee = bustedFee(eco.cash, stars); let next: (() => void) | null = null;
    this.seq = s; this.engine.hold = this.engine.paused = true; eco.stat('busted', 1); s.own(() => { g.player.unlock('gameplay:caught'); g.env.setGrade(null); g.ui.help(null); g.ui.stat('gp:talk', null); if (solo) g.time.scale = 1; this.engine.hold = this.engine.paused = false; this.seq = null; });
    const pay = (n: number, why: string) => { this.engine.failActive('Written up'); if (n > 0 && eco.spend(n, 'Fine')) g.ui.notify(`${why} ${money(n)}`, { icon: 'note' }); else g.ui.notify('Let off with a warning and a leaflet', { icon: 'note' }); g.events.emit('caught', { how: 'fine' }); };
    void (async () => {
      g.player.lock('gameplay:caught'); g.env.setGrade('busted'); if (solo) g.time.scale = 0.35; g.ui.big('Written up', 'Campus safety would like a word', 'busted'); await s.wait(solo ? 0.9 : 2.4); if (solo) g.time.scale = 1;
      g.wanted.clear(); g.wanted.immune(40); const c = g.player.char; if (c && c.health < 40) c.health = 40; const i = await s.ext(g.ui.choice('What now?', [fee > 0 ? `Pay the fine, ${money(fee)}` : 'Take the leaflet', 'Talk your way out', 'Do a minute of community service']));
      if (i === 1) { if (await this.talk(s)) { g.ui.big('On your way', 'They closed the notebook', 'info'); eco.stat('talkedOut', 1); g.events.emit('caught', { how: 'talk' }); } else pay(Math.round(Math.min(eco.cash, fee * TALK.extra)), 'They have heard that one before. Fine paid:'); }
      else if (i === 2) { this.engine.failActive('Written up'); next = () => this.engine.detour(serviceJob(this.kit, fee)); } else pay(fee, 'Fine paid:');
      g.wanted.immune(10); state.commit();
    })().catch(e => { if (e?.name !== 'Halt') console.error('[caught]', e); }).finally(() => { s.close(); next?.(); });
  }

  /** The needle runs back and forth. Press while it is in the bright part. */
  private async talk(s: Script): Promise<boolean> {
    const { g } = this.kit, zone = Math.max(TALK.zoneMin, TALK.zone - this.tries * TALK.tighter), speed = Math.min(TALK.speedMax, TALK.speed + this.tries * TALK.faster), fresh = EXCUSES.filter(q => !this.kit.voice.heard('Campus safety', q[0])), left = fresh.length >= TALK.rounds ? fresh : [...EXCUSES]; let won = 0; this.tries++; this.age = 0; g.player.char?.play('talk', { hold: true });
    const view = { line: '', needle: 0, from: 0, to: 0, round: 1, rounds: TALK.rounds }, off = g.ui.feed?.('talk', () => view); if (off) s.own(off); // without that part of the screen, a plain bar does
    for (let k = 0; k < TALK.rounds && won < TALK.need && k - won <= TALK.rounds - TALK.need; k++) {
      const [ask, answer] = left.splice(Math.floor(((g.time.now * 7.3 + k * 3.1) % 1) * left.length), 1)[0], mid = 0.45 + ((g.time.now * 3.7 + k * 0.41) % 1) * 0.4; this.kit.voice.note('Campus safety', ask); void g.ui.subtitle('Campus safety', ask, 2600); g.ui.help(off ? 'Press [E] while the needle is in the bright part' : 'Press [E] when the bar says "Now"'); Object.assign(view, { line: ask, from: mid - zone / 2, to: mid + zone / 2, round: k + 1 });
      let t = 0, hit: boolean | null = null; await s.until(dt => { t += dt; const u = (t * speed) % 2, x = u > 1 ? 2 - u : u, on = Math.abs(x - mid) < zone / 2; view.needle = x; if (!off) g.ui.stat('gp:talk', { label: `Your story, ${k + 1} of ${TALK.rounds}`, value: on ? 'Now' : 'Wait', bar: x, warn: !on }); if (t > 0.35 && (g.input.pressed('interact') || g.input.pressed('ui_ok'))) hit = on; else if (t > TALK.patience) hit = false; return hit !== null; });
      if (hit) won++; g.audio.play(hit ? 'ui_ok' : 'ui_back'); view.line = hit ? answer : 'Um.'; view.from = view.to = 0; void g.ui.subtitle(this.kit.g.settings.name?.trim() || 'You', hit ? answer : 'Um.', 1700); await s.wait(1.5);
    }
    off?.(); g.ui.stat('gp:talk', null); g.ui.help(null); g.player.char?.stopAction(); return won >= TALK.need;
  }
}
