/** Freeze tag: catchers freeze runners with a touch, runners free each other the same way. Everybody gets to be a catcher. */
import type { NetGame } from '../api';
import { RUN, type Kit, type Play } from './kit';
import { fewOf, having, lineUp, rolesFor, set, type Referee, type Rules } from './rules';
import { outside } from './fields';
import { PerPlayer } from './stage';

export const FREEZE = { ready: 6, /** the first time, with the rules */ first: 10, play: 100, rest: 7, maxRounds: 4, /** safe for so long after being freed */ safe: 2.5, /** seconds outside before a runner freezes there */ away: 5, touch: 1.7 };

function round(r: Referee, g: NetGame) {
  const ids = lineUp(r, g), chosen = rolesFor(ids, ++g.round, fewOf(ids.length)); r.memo.clear(); for (const id of ids) { g.players[id].role = chosen.has(id) ? 'catcher' : 'runner'; set(g, id, '', r.now); } r.phase(g, 'ready', g.round > 1 ? FREEZE.ready : FREEZE.first);
}
function over(r: Referee, g: NetGame) {
  const all = having(g, 'runner', 'frozen').length === having(g, 'runner').length; for (const id of having(g, 'catcher')) if (all) g.players[id].score += 3; for (const id of having(g, 'runner')) if (g.players[id].state !== 'frozen') g.players[id].score += 3; r.phase(g, 'break', FREEZE.rest); r.publish(g);
}
const check = (r: Referee, g: NetGame) => { if (g.phase === 'play' && !having(g, 'runner').some(id => g.players[id].state !== 'frozen')) over(r, g); };

export const freezeRules: Rules = {
  title: 'Freeze tag', about: 'Catchers freeze you with a touch. A friend can free you.', lobby: 20,
  setup(r, g, by) { g.field = r.field('run', by); return !!g.field; },
  start(r, g) { const n = Object.keys(g.players).length; g.rounds = Math.max(2, Math.min(FREEZE.maxRounds, Math.ceil(n / fewOf(n)))); round(r, g); },
  timeout(r, g) { if (g.phase === 'ready') r.phase(g, 'play', FREEZE.play); else if (g.phase === 'play') over(r, g); else if (g.round < g.rounds) round(r, g); else r.finish(g); },
  tick(r, g) {
    if (g.phase !== 'play' || !g.field) return; for (const id of having(g, 'runner')) {
      const p = r.at(id), out = p && g.players[id].state !== 'frozen' && outside(g.field, p.x, p.z) > 5; if (!out) { r.memo.delete(id); continue; } const since = r.memo.get(id); if (since === undefined) r.memo.set(id, r.now); else if (r.now - since > FREEZE.away) { r.memo.delete(id); set(g, id, 'frozen', r.now); r.publish(g); }
    } check(r, g);
  },
  act(r, g, from, a) {
    const me = g.players[from], p = g.players[a.who]; if (g.phase !== 'play' || !p || a.who === from || p.role !== 'runner' || !r.touching(from, a.who)) return;
    if (a.what === 'catch' && me.role === 'catcher' && p.state !== 'frozen' && !(p.state === 'free' && r.now - p.since < FREEZE.safe)) { set(g, a.who, 'frozen', r.now); me.score++; }
    else if (a.what === 'free' && me.role === 'runner' && me.state !== 'frozen' && p.state === 'frozen' && r.now - p.since > .8) { set(g, a.who, 'free', r.now); me.score++; } else return; r.publish(g); check(r, g);
  },
  join(r, g, id) { g.players[id].role = 'runner'; set(g, id, 'free', r.now); },
  leave(r, g) { if (!having(g, 'catcher').length) { const next = lineUp(r, g).find(id => g.players[id].state !== 'frozen') ?? lineUp(r, g)[0]; g.players[next].role = 'catcher'; set(g, next, '', r.now); } check(r, g); },
};

export class FreezePlay implements Play {
  private ice; private marks; private wasState = '';
  constructor(private k: Kit) { this.ice = new PerPlayer(k.stage, () => k.stage.ice()); this.marks = new PerPlayer(k.stage, () => k.stage.arrow(0xe4472e)); }
  begin() { this.k.stage.fence(this.k.field); }
  mine(joined: boolean) { if (joined) void this.go(); else this.k.hold(false); }
  phase() {
    const { k } = this, me = k.me, g = k.game; if (!me) return; const it = me.role === 'catcher';
    if (g.phase === 'ready') { void this.go(); k.g.ui.big(it ? 'You are catching' : 'Run', it ? 'Touch people to freeze them' : 'Stay away from the red arrows. Touch frozen friends to free them', 'info'); }
    else if (g.phase === 'play') k.g.audio.play('countdown.go'); else if (g.phase === 'break') k.g.ui.big(k.others(p => p.role === 'runner' && p.state !== 'frozen').length || (!it && me.state !== 'frozen') ? 'Time is up' : 'Everybody is frozen', g.round < g.rounds ? 'Next round in a moment' : undefined, 'info');
  }
  rule() { return `${this.k.me!.role === 'catcher' ? 'Touch everybody to freeze them.' : 'Keep away from the red arrows, and touch frozen friends to free them.'} ${RUN}`; }
  private async go() { const { k } = this, f = k.field, i = k.index(), s = k.me?.role === 'catcher' ? { x: f.x + Math.cos(i * 2) * 2.5, z: f.z + Math.sin(i * 2) * 2.5 } : k.spot(i + 2); await k.travel(s.x, s.z, Math.atan2(f.z - s.z, f.x - s.x)); }
  tick() {
    const { k } = this, me = k.me, g = k.game; if (!me) return; const it = me.role === 'catcher', frozen = me.state === 'frozen'; k.onFoot();
    k.hold(g.phase !== 'break' && (frozen || (it && g.phase === 'ready'))); if (!frozen) k.stray();
    if (me.state !== this.wasState) { this.wasState = me.state; if (frozen) { k.g.ui.notify('Frozen. A friend can free you.'); k.g.audio.play('hit.soft'); } else if (me.state === 'free') k.g.ui.notify('Free again'); }
    if (g.phase === 'play' && !frozen) { const who = k.reach(k.others(p => p.role === 'runner' && (it ? p.state !== 'frozen' && !(p.state === 'free' && k.now - p.since < FREEZE.safe) : p.state === 'frozen')), FREEZE.touch); if (who) k.act(it ? 'catch' : 'free', who); }
    const runners = Object.values(g.players).filter(p => p.role === 'runner'), cold = runners.filter(p => p.state === 'frozen').length; k.stat(g.phase === 'ready' ? 'Get ready' : `${cold} of ${runners.length} frozen, round ${g.round} of ${g.rounds}`, k.clock(), runners.length ? cold / runners.length : 0, it ? undefined : cold > runners.length / 2);
  }
  frame() {
    const { k } = this, p = k.game.players; this.marks.update(Object.keys(p).filter(id => p[id].role === 'catcher' && id !== k.selfId), (o, id) => k.above(o, id));
    this.ice.update(Object.keys(p).filter(id => p[id].state === 'frozen'), (o, id) => { const c = k.person(id); if (!c) return false; c.object.getWorldPosition(o.position); o.position.y += .97; return true; });
  }
}
