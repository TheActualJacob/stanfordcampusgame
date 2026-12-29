/** Hide and seek among campus buildings. Hiders can look like a bin, a bush, a scooter or a sign; whoever is found helps to search. */
import * as THREE from 'three';
import type { NetGame } from '../api';
import { DISGUISES, Disguises, LABELS } from './disguise';
import { outside } from './fields';
import { RUN, type Kit, type Play } from './kit';
import { fewOf, having, lineUp, rolesFor, set, type Referee, type Rules } from './rules';

export const HIDE = { hide: 35, seek: 150, rest: 8, maxRounds: 3, /** every so often a hider makes a noise */ noise: 25, /** how far off the noise seems to come from */ blur: 14, /** seconds outside before a hider counts as found */ away: 8, touch: 1.9, /** seconds of hiding per point */ perPoint: 15, /** how far a hider can make out a seeker, and for how many seconds they remember where */ sight: 45, recall: 1 };

function round(r: Referee, g: NetGame) {
  const ids = lineUp(r, g), chosen = rolesFor(ids, ++g.round, fewOf(ids.length)); r.memo.clear(); for (const id of ids) { g.players[id].role = chosen.has(id) ? 'seeker' : 'hider'; g.players[id].step = 0; set(g, id, '', r.now); } g.goal = 0; r.phase(g, 'hide', HIDE.hide);
}
function over(r: Referee, g: NetGame) {
  const left = having(g, 'hider'); for (const id of left) g.players[id].score += 5; if (!left.length) for (const id of having(g, 'seeker', '')) g.players[id].score += 3;
  for (const id in g.players) g.players[id].step = 0; r.phase(g, 'break', HIDE.rest); r.publish(g);
}
const check = (r: Referee, g: NetGame) => { if ((g.phase === 'seek' || g.phase === 'hide') && !having(g, 'hider').length) over(r, g); };
function found(r: Referee, g: NetGame, id: string) { const p = g.players[id]; p.role = 'seeker'; p.step = 0; set(g, id, 'found', r.now); r.publish(g); check(r, g); }

export const hideRules: Rules = {
  title: 'Hide and seek', about: 'Turn into a bin, a bush, a scooter or a sign. Whoever is found helps to search.', lobby: 20,
  setup(r, g, by) { g.field = r.field('hide', by); return !!g.field; },
  start(r, g) { const n = Object.keys(g.players).length; g.rounds = Math.max(2, Math.min(HIDE.maxRounds, Math.ceil(n / fewOf(n)))); round(r, g); },
  timeout(r, g) { if (g.phase === 'hide') { r.phase(g, 'seek', HIDE.seek); r.memo.set('noise', r.now); } else if (g.phase === 'seek') over(r, g); else if (g.round < g.rounds) round(r, g); else r.finish(g); },
  tick(r, g) {
    if (!g.field || (g.phase !== 'seek' && g.phase !== 'hide')) return; const hiders = having(g, 'hider');
    if (g.phase === 'seek') { const paid = r.memo.get('paid') ?? r.now; r.memo.set('paid', paid); if (r.now - paid >= HIDE.perPoint) { r.memo.set('paid', paid + HIDE.perPoint); for (const id of hiders) g.players[id].score++; } }
    for (const id of hiders) {
      const p = r.at(id), k = `out/${id}`; if (!p || outside(g.field, p.x, p.z) < 4) { r.memo.delete(k); continue; } const since = r.memo.get(k); if (since === undefined) r.memo.set(k, r.now); else if (r.now - since > HIDE.away) { r.memo.delete(k); found(r, g, id); }
    }
    if (g.phase !== 'seek' || !hiders.length) return; const last = r.memo.get('noise') ?? r.now; if (!r.memo.has('noise')) r.memo.set('noise', last); if (r.now - last < HIDE.noise) return;
    r.memo.set('noise', r.now); const who = hiders[Math.floor(Math.random() * hiders.length)], p = r.at(who); if (!p) return; const a = Math.random() * 2 * Math.PI, d = Math.random() * HIDE.blur; g.x = p.x + Math.cos(a) * d; g.z = p.z + Math.sin(a) * d; g.goal++; g.holder = who; r.publish(g);
  },
  act(r, g, from, a) {
    const me = g.players[from], p = g.players[a.who];
    if (a.what === 'wear') { if (me.role === 'hider' && (g.phase === 'hide' || g.phase === 'seek') && a.n < DISGUISES.length && r.now - me.since > .8) { me.step = a.n; me.since = r.now; r.publish(g); } }
    else if (a.what === 'find' && g.phase === 'seek' && me.role === 'seeker' && p?.role === 'hider' && r.touching(from, a.who)) { me.score += me.state === 'found' ? 1 : 2; found(r, g, a.who); }
  },
  join(r, g, id) { g.players[id].role = g.phase === 'hide' ? 'hider' : 'seeker'; set(g, id, g.phase === 'hide' ? '' : 'found', r.now); },
  leave(r, g) { check(r, g); if (g.phase !== 'break' && !having(g, 'seeker').length) { const id = lineUp(r, g)[0], p = g.players[id]; p.role = 'seeker'; p.step = 0; set(g, id, '', r.now); check(r, g); } },
};

export class HidePlay implements Play {
  private things; private noise = 0; private blip: { remove(): void } | null = null; private blipUntil = 0; private wasFound = false; private sky = false; private changedAt = -1e9;
  constructor(private k: Kit) { this.things = new Disguises(k); }
  private get hider() { const g = this.k.game; return this.k.me?.role === 'hider' && (g.phase === 'hide' || g.phase === 'seek'); }
  begin() {
    const { k } = this; k.stage.fence(k.field, 0x7b5bb5); this.noise = k.game.goal;
    // Seekers and onlookers get no name tags, map arrows or list entries that would give a hider away. Hiders know where a seeker is only while they see them.
    k.veil(id => { const g = k.game, p = g.players[id]; if (!p || (g.phase !== 'hide' && g.phase !== 'seek')) return false; return k.me?.role === 'hider' ? p.role === 'seeker' && !this.spotted.has(id) : p.role === 'hider'; });
    k.prompt(() => (this.hider && k.now - this.changedAt > 1 ? `Turn into ${LABELS[this.next]}` : null), () => { this.changedAt = k.now; k.act('wear', '', this.next); k.g.fx.burst('leaves', k.g.player.pos, { count: 10 }); }, 3);
  }
  private spotted = new Map<string, number>();
  private watch() { const { k } = this, before = this.spotted.size; let changed = false; for (const id of k.others(p => p.role === 'seeker')) if (k.sees(id, HIDE.sight)) { changed ||= !this.spotted.has(id); this.spotted.set(id, k.now); } for (const [id, at] of this.spotted) if (k.now - at > HIDE.recall) this.spotted.delete(id); if (changed || this.spotted.size !== before) k.refresh(); }
  rule() { return this.k.me!.role === 'seeker' ? `Count to thirty, then walk right up to whatever looks wrong. ${RUN}` : 'Find a good place and keep still. [E] turns you into something else, [Shift] makes you run.'; }
  private get next() { return ((this.k.me?.step ?? 0) + 1) % DISGUISES.length; }
  mine(joined: boolean) { if (joined) void this.go(); else { this.k.hold(false); this.look(false); } }
  phase() {
    const { k } = this, me = k.me, g = k.game; k.refresh(); if (!me) return; this.wasFound = me.state === 'found'; const it = me.role === 'seeker';
    if (g.phase === 'hide') { void this.go(); k.g.ui.big(it ? 'You are seeking' : 'Hide', it ? 'Count to thirty and do not look' : 'Press interact to turn into something. Stay inside the cones', 'info'); }
    else if (g.phase === 'seek') { k.g.audio.play('countdown.go'); k.g.ui.big(it ? 'Go and find them' : 'They are coming', it ? 'Walk right up to anything suspicious' : 'Do not move', 'info'); }
    else k.g.ui.big(Object.values(g.players).some(p => p.role === 'hider') ? 'Not everybody was found' : 'Everybody was found', g.round < g.rounds ? 'Next round in a moment' : undefined, 'info');
  }
  private async go() { const { k } = this, f = k.field, s = k.me?.role === 'seeker' ? k.spot(0) : k.spot(k.index() + 1); await k.travel(s.x, s.z, Math.atan2(f.z - s.z, f.x - s.x)); }
  /** Eyes on the sky while the others hide. */
  private look(up: boolean) { const { g } = this.k; if (up === this.sky) return; this.sky = up; if (!up) return g.player.camera.shot(null); const p = g.player.pos; g.player.camera.shot({ pos: new THREE.Vector3(p.x, p.y + 1.7, p.z), look: new THREE.Vector3(p.x + 4, p.y + 60, p.z + 9), blend: .4 }); }
  tick() {
    const { k } = this, me = k.me, g = k.game, ui = k.g.ui; if (this.blip && k.now > this.blipUntil) { this.blip.remove(); this.blip = null; }
    if (g.goal !== this.noise) { this.noise = g.goal; if (g.phase === 'seek' && me) { if (g.holder === k.selfId) ui.notify('Your stomach rumbles. Somebody may have heard it.'); else if (me.role === 'seeker') { ui.notify('You hear something. Look near the marker.'); this.blip?.remove(); this.blip = ui.blip({ id: 'net-noise', pos: { x: g.x, z: g.z }, icon: 'search', color: '#b79be0', label: 'A noise', edge: true }); this.blipUntil = k.now + 9; k.g.audio.play('ui.message', { volume: .7 }); } } }
    if (!me) return; if (this.hider) this.watch(); const it = me.role === 'seeker', wait = it && g.phase === 'hide'; k.onFoot(); k.hold(wait); this.look(wait && !k.travelling); if (!wait) k.stray();
    if (me.state === 'found' && !this.wasFound) { this.wasFound = true; ui.notify('Found. Now help to look for the others.'); k.refresh(); }
    if (it && g.phase === 'seek') { const who = k.reach(k.others(p => p.role === 'hider'), HIDE.touch); if (who) k.act('find', who); }
    const all = Object.values(g.players), left = all.filter(p => p.role === 'hider').length; k.stat(g.phase === 'hide' ? (it ? 'Counting' : 'Find a place') : `${left} still hidden, round ${g.round} of ${g.rounds}`, k.clock(), undefined, g.phase === 'hide' && !it && k.left < 8);
  }
  frame() { const { k } = this, g = k.game, worn = new Map<string, number>(); for (const [id, p] of Object.entries(g.players)) if (p.role === 'hider' && p.step) worn.set(id, p.step); this.things.frame(worn); }
  end() { this.look(false); this.blip?.remove(); this.things.end(); }
}
