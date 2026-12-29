/** Splash flag: capture the flag with water balloons. Nobody is hurt; a soaked player walks back to base to dry off. */
import * as THREE from 'three';
import type { NetGame, NetGameField } from '../api';
import { asCharacter } from '../entities';
import { outside, toWorld } from './fields';
import { THROW, type Kit, type Play } from './kit';
import { levelTeams, makeTeams, set, smallerTeam, type Referee, type Rules } from './rules';
import { TEAM } from './stage';

export const SPLASH = { ready: 5, time: 300, golden: 90, toWin: 3, /** reach of a hand, size of a base */ grab: 2, base: 5, /** seconds at the base until dry, and safe afterwards */ dry: 2, safe: 2.5, /** a dropped flag goes home by itself */ home: 20, /** how far a balloon can be thrown, and how wide it splashes */ range: 45, wide: 1.4, refill: 24, /** seconds outside before a carrier loses the flag */ away: 3 };
/** Orange has its base at the near end, Blue at the far end. */
export const baseOf = (f: NetGameField, team: number) => toWorld(f, (team ? 1 : -1) * (f.l - 5), 0);
const wet = (g: NetGame, id: string) => g.players[id]?.state === 'soaked', on = (g: NetGame) => g.phase === 'play' || g.phase === 'golden';

function sendHome(r: Referee, g: NetGame, i: number) { const f = g.items[i], b = baseOf(g.field!, f.team); Object.assign(f, { x: b.x, z: b.z, by: '', home: true, since: r.now }); }
/** Whoever carries a flag loses it here. */
function drop(r: Referee, g: NetGame, id: string) { for (const f of g.items) if (f.by === id) { const p = r.at(id); if (p) { f.x = p.x; f.z = p.z; } f.by = ''; f.since = r.now; } }

export const flagRules: Rules = {
  title: 'Splash flag', about: 'Two teams, two flags, water balloons. Soaked players walk back to base to dry off.', lobby: 20, teams: true,
  setup(r, g, by) { g.field = r.field('run', by); return !!g.field; },
  start(r, g) { makeTeams(r, g); g.items = [0, 1].map(team => ({ team, x: 0, z: 0, by: '', home: true, since: 0 })); sendHome(r, g, 0); sendHome(r, g, 1); r.phase(g, 'ready', SPLASH.ready + 3); },
  timeout(r, g) { if (g.phase === 'ready') r.phase(g, 'play', SPLASH.time); else if (g.phase === 'play' && g.teams[0] === g.teams[1]) r.phase(g, 'golden', SPLASH.golden); else r.finish(g); },
  tick(r, g) {
    if (!on(g)) return; g.items.forEach((f, i) => {
      if (!f.by) { if (!f.home && r.now - f.since > SPLASH.home) { sendHome(r, g, i); r.publish(g); } return; }
      // Keep track of it, so that it falls where its carrier disappears, even if that was the host.
      const p = r.at(f.by), k = `out/${f.by}`; if (p && Math.hypot(p.x - f.x, p.z - f.z) > 7) { f.x = p.x; f.z = p.z; } if (!p || outside(g.field!, p.x, p.z) < 4) { r.memo.delete(k); return; } const t = r.memo.get(k); if (t === undefined) r.memo.set(k, r.now); else if (r.now - t > SPLASH.away) { r.memo.delete(k); sendHome(r, g, i); r.publish(g); }
    });
  },
  act(r, g, from, a) {
    const me = g.players[from], f = g.items[a.n], b = baseOf(g.field!, me.team); if (!on(g)) return;
    if (a.what === 'splash') {
      const p = g.players[a.who], at = r.at(a.who), k = `throw/${from}`; if (!p || !at || p.team === me.team || wet(g, from) || wet(g, a.who) || (p.state === 'dry' && r.now - p.since < SPLASH.safe) || r.now - (r.memo.get(k) ?? -9) < .25 || !r.near(from, at.x, at.z, SPLASH.range)) return;
      r.memo.set(k, r.now); drop(r, g, a.who); set(g, a.who, 'soaked', r.now); me.score++;
    } else if (a.what === 'dry') { if (!wet(g, from) || r.now - me.since < SPLASH.dry || !r.near(from, b.x, b.z, SPLASH.base)) return; set(g, from, 'dry', r.now); }
    else if (wet(g, from) || !f) return;
    else if (a.what === 'grab') { if (f.team === me.team || f.by || g.items.some(o => o.by === from) || !r.near(from, f.x, f.z, SPLASH.grab)) return; f.by = from; f.home = false; f.since = r.now; }
    else if (a.what === 'fetch') { if (f.team !== me.team || f.by || f.home || !r.near(from, f.x, f.z, SPLASH.grab)) return; sendHome(r, g, a.n); me.score++; }
    else if (a.what === 'score') {
      const own = g.items.find(o => o.team === me.team); if (f.by !== from || f.team === me.team || !own?.home || !r.near(from, b.x, b.z, SPLASH.base)) return;
      sendHome(r, g, a.n); g.teams[me.team]++; me.score += 5; g.holder = from; if (g.teams[me.team] >= SPLASH.toWin || g.phase === 'golden') return r.finish(g);
    } else return; r.publish(g);
  },
  join(r, g, id) { g.players[id].team = smallerTeam(g, id); set(g, id, 'dry', r.now); },
  leave(r, g, id) { drop(r, g, id); levelTeams(r, g); },
};

export class FlagPlay implements Play {
  private flags: THREE.Group[] = []; private off: (() => void) | null = null; private had: { n: number | undefined; current: string } | null = null; private state = ''; private score = [0, 0]; private bearers = ['', '']; private blips: ReturnType<Kit['g']['ui']['blip']>[] = []; private filled = -1e9; private dripAt = 0; private told = false;
  constructor(private k: Kit) {}
  begin() {
    const { k } = this, s = k.stage, f = k.field; k.g.ai.clearArea(new THREE.Vector3(f.x, 0, f.z), f.l + 10); s.fence(f, 0xf2f0ea);
    for (const t of [0, 1]) {
      const b = baseOf(f, t); s.pad(b.x, b.z, SPLASH.base, TEAM[t].color); const o = new THREE.Group(), pole = s.mesh(s.shape(new THREE.CylinderGeometry(.03, .03, 2.1, 8)), s.paint(0xd8d4c8), o), cloth = s.mesh(s.shape(new THREE.PlaneGeometry(.95, .6, 8, 1).translate(.5, 0, 0)), this.cloth(t), o); pole.position.y = 1.05; cloth.position.y = 1.75; cloth.name = 'cloth'; s.root.add(o); o.position.set(b.x, s.ground(b.x, b.z), b.z); this.flags.push(o);
    }
    this.score = [...k.game.teams]; this.bearers = k.game.items.map(i => i.by);
    // Only what our own balloon hit counts here. The referee checks distance and pace.
    this.off = k.g.events.on('gadgetHit', e => { if (e.id !== 'balloon' || e.by !== k.c.me || !k.me || !on(k.game)) return; const hit = (e.target as { ref?: unknown } | undefined)?.ref ?? e.target; for (const id of k.others(p => p.team !== k.me!.team && p.state !== 'soaked')) { const c = k.c.avatars.get(id), p = c?.ref ? asCharacter(c) : null; if (p && (p === hit || (Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) < SPLASH.wide && Math.abs(p.pos.y + .9 - e.pos.y) < 2))) k.act('splash', id); } });
  }
  private cloth(t: number) { const m = this.k.stage.paint(TEAM[t].color, { glow: .15 }); m.side = THREE.DoubleSide; return m; }
  mine(joined: boolean) { if (joined) { this.arm(); void this.toBase(); } else { this.disarm(); if (this.told) { this.told = false; this.k.g.ui.objective(null); } } }
  phase() {
    const { k } = this, me = k.me; if (!me) return; const g = k.game;
    if (g.phase === 'ready') { this.arm(); void this.toBase(); k.g.ui.big(`You play for ${TEAM[me.team]?.name ?? 'Orange'}`, `Bring the ${TEAM[1 - me.team]?.name.toLowerCase() ?? 'other'} flag to your base`, 'info'); } else if (g.phase === 'play') k.g.audio.play('countdown.go'); else if (g.phase === 'golden') k.g.ui.big('Next flag wins', undefined, 'info');
  }
  rule() { return `Carry the ${TEAM[1 - this.k.me!.team]?.name.toLowerCase() ?? 'other'} flag to your base. ${THROW}`; }
  private async toBase() { const { k } = this, g = k.game, me = k.me!, f = k.field, i = Object.keys(g.players).filter(id => g.players[id].team === me.team).sort().indexOf(k.selfId), p = toWorld(f, (me.team ? 1 : -1) * (f.l - 5 + (i % 2) * 2), (i - 2) * 2.4 + 1.2); await k.travel(p.x, p.z, Math.atan2(f.z - p.z, f.x - p.x)); }
  // ───────────── balloons: lent for the game, everything as before afterwards ─────────────
  private arm() { const g = this.k.g.gadgets; if (!this.had) this.had = { n: g.owned.balloon, current: g.current }; this.fill(); g.select('balloon'); }
  private fill() { const g = this.k.g.gadgets, n = g.owned.balloon ?? 0; this.filled = this.k.now; if (n < SPLASH.refill) g.give('balloon', SPLASH.refill - n); }
  private disarm() { const h = this.had, { gadgets } = this.k.g; if (!h) return; this.had = null; if (h.n === undefined) delete gadgets.owned.balloon; else gadgets.owned.balloon = h.n; gadgets.select(h.current); }

  tick() {
    const { k } = this, g = k.game, me = k.me; g.items.forEach((f, i) => this.follow(i, f.by)); if (g.teams[0] !== this.score[0] || g.teams[1] !== this.score[1]) { this.score = [...g.teams]; if (me) k.g.ui.big(g.holder === k.selfId ? 'You scored' : `${k.name(g.holder)} scored`, `${TEAM[0].name} ${g.teams[0]}, ${TEAM[1].name} ${g.teams[1]}`, 'info'); k.g.audio.play('sting.passed', { volume: .6 }); }
    if (!me) return; k.onFoot(); k.hold(g.phase === 'ready'); const b = baseOf(k.field, me.team), home = k.distance(b.x, b.z), soaked = me.state === 'soaked';
    if (me.state !== this.state) { this.state = me.state; if (soaked) { k.g.ui.notify('Soaked. Walk back to your base to dry off.'); k.g.audio.play('hit.soft'); } else if (me.state === 'dry') { k.g.ui.notify('Dry again.'); this.fill(); k.g.gadgets.select('balloon'); } }
    if (soaked && k.g.gadgets.current !== 'fists') k.g.gadgets.select('fists'); // nothing to throw until dry
    if (soaked !== this.told) { this.told = soaked; k.g.ui.objective(soaked ? 'Back to your base' : null); } if (!soaked) k.stray();
    if (on(g)) {
      if (soaked) { if (home < SPLASH.base && k.now - me.since > SPLASH.dry) k.act('dry'); }
      else g.items.forEach((f, i) => { const d = k.distance(f.x, f.z); if (f.team === me.team) { if (!f.by && !f.home && d < SPLASH.grab) k.act('fetch', '', i); } else if (f.by === k.selfId) { if (home < SPLASH.base) { if (g.items.find(o => o.team === me.team)?.home) k.act('score', '', i); } } else if (!f.by && d < SPLASH.grab && !g.items.some(o => o.by === k.selfId)) k.act('grab', '', i); });
      if (!soaked && home < SPLASH.base && k.now - this.filled > 4) this.fill();
    }
    const carrying = g.items.some(f => f.by === k.selfId); k.stat(`${TEAM[0].name} ${g.teams[0]}, ${TEAM[1].name} ${g.teams[1]}${soaked ? ', soaked' : carrying ? ', you have the flag' : ''}`, k.clock(), undefined, soaked);
  }
  /** Everybody sees on the map where the flags are. */
  private follow(i: number, by: string) {
    const { k } = this, f = k.game.items[i], p = by ? k.person(by)?.pos : null, pos = p ? { x: p.x, z: p.z } : { x: f.x, z: f.z }; if (this.blips[i]) this.blips[i].update({ pos }); else this.blips[i] = k.g.ui.blip({ id: `net-flag-${i}`, pos, icon: 'flag', color: TEAM[f.team].css, label: `${TEAM[f.team].name} flag`, edge: true });
    if (by !== this.bearers[i]) { this.bearers[i] = by; if (k.me) k.g.ui.notify(by ? `${by === k.selfId ? 'You have' : k.name(by) + ' has'} the ${TEAM[f.team].name.toLowerCase()} flag` : f.home ? `The ${TEAM[f.team].name.toLowerCase()} flag is back home` : `The ${TEAM[f.team].name.toLowerCase()} flag lies on the ground`); }
  }
  frame(dt: number) {
    const { k } = this, g = k.game, t = k.g.time.now, u = 1 - Math.exp(-dt * 11);
    g.items.forEach((f, i) => { // glides from hand to hand and back to its base instead of jumping
      const o = this.flags[i], p = f.by ? k.person(f.by) : null, h = p ? p.heading : k.field.h; if (!o) return; if (p) { p.object.getWorldPosition(at); at.x -= Math.cos(h) * .28; at.z -= Math.sin(h) * .28; at.y += .35; } else at.set(f.x, k.stage.ground(f.x, f.z), f.z);
      if (p && o.position.distanceToSquared(at) < 1) o.position.copy(at); else o.position.lerp(at, u); o.rotation.set(0, -h + Math.PI, p ? .18 : 0); const c = o.children[1] as THREE.Mesh, y = c.geometry.attributes.position; for (let v = 0; v < y.count; v++) y.setZ(v, Math.sin(t * 6 + i - y.getX(v) * 5) * .09 * y.getX(v)); y.needsUpdate = true;
    });
    if ((this.dripAt -= dt) > 0) return; this.dripAt = .35; for (const id in g.players) if (wet(g, id)) { const p = k.person(id); if (p) k.g.fx.burst('water', at.copy(p.pos).setY(p.pos.y + 1.2), { count: 3, scale: .5 }); }
  }
  end() { this.off?.(); this.disarm(); for (const b of this.blips) b?.remove(); if (this.told) this.k.g.ui.objective(null); }
}
const at = new THREE.Vector3();
