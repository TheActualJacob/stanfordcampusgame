/** Air time and drift scoring: always on for small change, and a two-minute session for a medal. */
import { money } from '../economy/model';
import type { Kit } from '../engine/scene';
import type { MissionEngine } from '../engine/missions';
import type { Mission } from '../engine/pursuit';
import { clockText } from '../engine/steps';
import { stage, type ScriptDef } from '../engine/types';

export const STUNT_GOALS = [600, 1500, 3000], STUNT_TIME = 120;
/** Points for one jump: length matters, height a little more. */ export const airScore = (seconds: number, distance: number) => Math.round(Math.min(6, seconds) ** 1.4 * 110 + Math.min(120, distance) * 6);
export class Stunts {
  private near = 0; private nearAge = 0; private listeners = new Set<(kind: string, points: number) => void>();
  constructor(private kit: Kit, engine: MissionEngine) {
    const { g } = kit, mine = (v: unknown) => !!g.player.vehicle && v === g.player.vehicle, eco = () => g.economy, best = (k: string, v: number) => { const s = kit.state.d.stats, old = s[k] ?? 0; if (v > old) { s[k] = Math.round(v * 100) / 100; kit.state.touch(); return old > 0; } return false; };
    g.events.on('airtime', e => { if (!mine(e.vehicle) || e.seconds < 0.6 || engine.hold) return; const p = airScore(e.seconds, e.distance); eco().stat('airSeconds', Math.min(10, e.seconds)); const rec = best('bestAir', e.seconds); this.tell('air', p); if (e.seconds > 1 && !engine.run) { const c = Math.min(120, Math.round(p / 12)); eco().add(c, 'Stunt'); g.ui.notify(`${e.seconds.toFixed(1)} s, ${Math.round(e.distance)} m${rec ? '. Personal best' : ''}`, { icon: 'stunt', title: `Air time ${money(c)}` }); } });
    g.events.on('drift', e => { if (!mine(e.vehicle) || !(e.score > 0) || engine.hold) return; const p = Math.round(Math.min(4000, e.score)); eco().stat('driftPoints', p); best('bestDrift', p); this.tell('drift', p); });
    // Only things count. If somebody on foot is that close, it was not a stunt.
    g.events.on('nearMiss', e => { if (!mine(e.vehicle) || g.characters.nearest(e.vehicle.pos, 5, c => !c.vehicle && c !== g.player.char)) return; this.nearAge = 0; this.near++; eco().stat('nearMisses', 1); this.tell('near miss', 25 * Math.min(8, this.near)); });
  }
  private tell(kind: string, n: number) { for (const f of this.listeners) f(kind, n); }
  update(dt: number) { if (this.near && (this.nearAge += dt) > 4) { if (this.near >= 5) this.kit.g.ui.notify(`${this.near} near misses in a row`, { icon: 'stunt' }); this.near = 0; } }
  onScore(f: (kind: string, points: number) => void) { this.listeners.add(f); return () => { this.listeners.delete(f); }; }
  script(): ScriptDef {
    const run = async (m: Mission) => {
      const { g } = this.kit; let score = 0, left = STUNT_TIME; if (!m.ride) { const at = this.kit.places.road('stockFarm'); m.car('loan', 'sports', at); await m.enterAny('Get in something fast'); } m.own(this.onScore((k, n) => { score += n; if (n > 80) g.ui.notify(`${k}, ${n} points`, { icon: 'stunt' }); })); m.objective('Jump, drift and squeeze past things'); const t = m.meter('stunt', 'Time'), s = m.meter('score', 'Points'); m.hint = { kind: 'stunt' }; m.stayOn(20);
      await m.until(dt => { left -= dt; t.set(clockText(left), left / STUNT_TIME, left < 15); const goal = STUNT_GOALS.find(q => q > score) ?? STUNT_GOALS[2]; s.set(`${score} of ${goal}`, Math.min(1, score / goal)); return left <= 0; });
      const medal = STUNT_GOALS.filter(q => score >= q).length; if (medal) g.economy.stat('stuntMedals', 1); m.data.result = { title: medal ? 'Crowd pleased' : 'Crowd dispersed', sub: `${score} points`, reward: [0, 150, 400, 900][medal], medal, best: score, better: 'high', won: medal > 0 };
    };
    return { id: 'stunt', name: 'Stunt session', giver: 'Moss', kind: 'activity', needs: ['s04'], blurb: 'Two minutes of air time, drifting and near misses. Moss is filming', at: () => this.kit.places.road('stockFarm'), stages: [stage('Session', run)] };
  }
}
