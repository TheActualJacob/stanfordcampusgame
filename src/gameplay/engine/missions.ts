/** Runs one script at a time: start, checkpoints, pass and fail cards, retry, abort. Installs g.missions. */
import { CALLS } from '../story/calls';
import type { Game, MissionInfo, MissionsApi } from '../../core/types';
import { money, timeMedal, TUNE } from '../economy/model';
import { Mission } from './pursuit';
import type { Kit } from './scene';
import { Halt } from './script';
import type { Result, ScriptDef } from './types';

interface Snapshot { stage: number; x: number; z: number; heading: number; time: number; data: string; car: { key: string | null; spec: string; color: number; health: number } | null }
interface Run { def: ScriptDef; m: Mission; stage: number; from: Snapshot | null; replay: boolean; ended: boolean }
export const MEDALS = ['', 'Bronze', 'Silver', 'Gold'];
/** Seconds a title card stays up. */ const TITLE = 3.4;

export class MissionEngine implements MissionsApi {
  readonly defs = new Map<string, ScriptDef>(); run: Run | null = null; private last: { def: ScriptDef; snap: Snapshot | null } | null = null; private busy = false; private offer = 0; private infoCache = new Map<string, MissionInfo>();
  /** True while something else owns the screen: no starts, no retry offers. */ hold = false; /** Stops the running script's clock, e.g. while the player is being written up. */ paused = false; private back: { def: ScriptDef; snap: Snapshot | null } | null = null;
  constructor(private kit: Kit) {}
  private get g(): Game { return this.kit.g; }
  add(...defs: ScriptDef[]) { for (const d of defs) { if (this.defs.has(d.id)) throw new Error('duplicate script ' + d.id); this.defs.set(d.id, d); } }

  // ── contract ──
  get active(): MissionInfo | null { return this.run ? this.info(this.run.def) : null; }
  list(): MissionInfo[] { return [...this.defs.values()].filter(d => !d.unlisted).map(d => this.info(d)); }
  /** Story counts for 70 percent of the total, everything else for 30. */
  get progress(): number { const all = [...this.defs.values()].filter(d => !d.unlisted), s = all.filter(d => d.kind === 'story'), o = all.filter(d => d.kind !== 'story'), f = (l: ScriptDef[]) => (l.length ? l.filter(d => this.done(d.id)).length / l.length : 0); return f(s) * 0.7 + f(o) * 0.3; }
  start(id: string): void { const d = this.defs.get(id); if (!d) return; if (this.kit.mail.party) { this.g.ui.notify('Your friends are waiting. Finish the game first', { icon: 'mission' }); return; } if (this.run || this.busy || this.hold) { this.g.ui.notify('Finish what you are doing first', { icon: 'mission' }); return; } if (!this.unlocked(d)) { this.g.ui.notify('Not available yet', { icon: 'mission' }); return; } this.launch(d, null); }
  abort(reason = 'Cancelled'): void { const r = this.run; if (!r) return; this.offer = 0; r.m.halt(new Halt('abort', reason)); }

  // ── queries ──
  done(id: string) { return !!this.kit.state.d.done[id]; }
  unlocked(d: ScriptDef) { return (d.needs ?? []).every(n => this.done(n)) && (d.when?.() ?? true); }
  /** The object is stable per script, so lists do not churn. */
  info(d: ScriptDef): MissionInfo { const p = d.at(), r = this.kit.state.d.done[d.id]; let i = this.infoCache.get(d.id); if (!i) this.infoCache.set(d.id, (i = { id: d.id, name: d.name, giver: d.giver, kind: d.kind, done: false, available: false, pos: { x: 0, z: 0 }, text: CALLS[d.id] })); if (d.moves) { i.name = d.name; i.giver = d.giver; i.text = d.blurb; } i.done = !!r && !d.moves; i.available = this.unlocked(d); i.best = r?.best; i.pos.x = p.x; i.pos.z = p.z; return i; }

  // ── running ──
  /** Restart the last failed script from its checkpoint (or from the top). */
  retry(fromStart = false) { const l = this.last; if (!l || this.run || this.busy || this.hold) return; void this.relaunch(l.def, fromStart ? null : l.snap); }
  /** Run a short script in between, then offer the retry of whatever failed before it. */
  detour(def: ScriptDef) { if (this.run) return; const back = this.last; this.offer = 0; this.launch(def, null); this.back = back; }
  get canRetry() { return !!this.last && !this.run && !this.busy; }

  private launch(def: ScriptDef, snap: Snapshot | null) {
    this.kit.litter.purge(false); const m = new Mission(this.kit), run: Run = { def, m, stage: snap?.stage ?? 0, from: snap, replay: this.done(def.id), ended: false }; this.run = run; this.last = null; if (snap) { m.data = JSON.parse(snap.data); m.time = snap.time; }
    m.onHalt = h => this.finish(run, h.outcome, h.reason); this.g.events.emit('missionStart', { id: def.id, name: def.name }); if (!snap && def.kind === 'story') { this.g.ui.big(def.name, undefined, 'info'); this.kit.titleT = TITLE; }
    void this.exec(run).then(() => this.finish(run, 'pass'), e => { if (!run.ended) { if (e?.name !== 'Halt') console.error(`[mission ${def.id}]`, e); this.finish(run, 'fail', 'Something went wrong. It was not you.'); } });
  }
  private async exec(run: Run) {
    const { def, m } = run; if (run.from?.car) await this.remount(m, run.from);
    for (let i = run.stage; i < def.stages.length; i++) { run.stage = i; if (i > 0) m.nextStage(); if (i > 0 && i !== run.from?.stage) { run.from = this.snapshot(run); this.g.events.emit('checkpoint', { index: i, total: def.stages.length }); this.kit.state.touch(); } await def.stages[i].run(m); m.check(); }
  }
  private snapshot(run: Run): Snapshot { const p = this.g.player, v = p.vehicle; return { stage: run.stage, x: p.pos.x, z: p.pos.z, heading: v?.heading ?? p.char?.heading ?? 0, time: run.m.time, data: JSON.stringify(run.m.data), car: v && p.char.seat === 0 ? { key: [...run.m.cars].find(([, q]) => q === v)?.[0] ?? null, spec: v.spec.id, color: v.color, health: Math.max(0.5, v.health) } : null }; }
  private async remount(m: Mission, s: Snapshot) {
    const c = s.car!, spot = { x: s.x, z: s.z, heading: s.heading }; let v; if (c.key) v = m.car(c.key, c.spec, spot, { color: c.color }); else { v = this.g.vehicles.spawn(c.spec, { x: s.x, y: m.ground(s.x, s.z), z: s.z }, s.heading, { role: 'player', color: c.color }); this.kit.litter.vehicle(v); }
    if (v.health < c.health) v.repair(); await m.seat(this.g.player.char, v, 0);
  }
  private async relaunch(def: ScriptDef, snap: Snapshot | null) {
    this.busy = true; const { ui, player, wanted } = this.g; try { await ui.fade(1, 300); this.kit.litter.purge(); if (snap) await player.teleport(snap.x, snap.z, snap.heading); else { const p = def.at(); await player.teleport(p.x, p.z); } if (player.char) { player.char.health = 100; } wanted.clear(); } finally { this.busy = false; void ui.fade(0, 400); } if (this.g.state !== 'menu' && !this.run) this.launch(def, snap);
  }

  private finish(run: Run, outcome: 'pass' | 'fail' | 'abort', reason = '') {
    if (run.ended) return; run.ended = true; const { def, m } = run, { g } = this, eco = g.economy, res: Result = (m.data.result as Result) ?? {}; if (outcome === 'pass') def.onPass?.(m); else def.onFail?.(m); m.close(); if (this.run === run) this.run = null;
    if (outcome === 'pass') {
      const won = res.won !== false, rec = this.kit.state.d.done, old = rec[def.id]; let reward = res.reward ?? def.reward ?? 0; if (run.replay && def.kind === 'story') reward = Math.round(reward * TUNE.replayShare);
      const medal = res.medal ?? (def.gold ? Math.max(1, timeMedal(m.time, def.gold)) : 0), best = res.best ?? (def.gold ? Math.round(m.time) : undefined), high = res.better === 'high';
      if (won && !def.unlisted) { rec[def.id] = { n: (old?.n ?? 0) + 1, best: best === undefined ? old?.best : old?.best === undefined ? best : high ? Math.max(best, old.best) : Math.min(best, old.best), medal: Math.max(medal, old?.medal ?? 0) || undefined }; eco.stat(def.kind === 'story' ? 'missionsPassed' : 'activitiesDone', 1); }
      if (reward) eco.add(reward, def.name); this.kit.state.commit(); const line = [res.sub, reward ? money(reward) : '', medal && won ? `${MEDALS[medal]}${def.kind === 'story' ? ' · ' + Math.round(m.time) + ' s' : ''}` : ''].filter(Boolean).join(' · ');
      g.ui.big(res.title ?? (def.kind === 'story' ? 'Mission passed' : def.name), line || undefined, won ? 'pass' : 'info'); g.audio.play(won ? 'missionPassed' : 'notify'); g.events.emit('missionEnd', { id: def.id, name: def.name, passed: won, reward }); g.save.flush();
    } else {
      if (outcome === 'fail') { eco.stat('missionsFailed', 1); g.ui.big(def.kind === 'story' ? 'Mission failed' : 'Not this time', reason, 'fail'); g.audio.play('missionFailed'); } else g.ui.notify(reason || 'Cancelled', { title: def.name, icon: 'mission' });
      g.events.emit('missionEnd', { id: def.id, name: def.name, passed: false }); this.last = { def, snap: run.from };
      // Offer a retry once the card has been read, unless it failed at once (which would only fail again).
      if (outcome === 'fail' && m.time > 2 && !def.unlisted) this.offer = 2.2;
    }
    if (def.unlisted) { this.last = this.back; if (this.back) this.offer = 2.2; this.back = null; }
  }
  private async askRetry() {
    const l = this.last; if (!l || this.busy) return; this.busy = true; let i = -1; const opts = l.snap ? ['Retry from checkpoint', 'Start over', 'Leave it'] : ['Try again', 'Leave it'];
    try { i = await this.g.ui.choice(l.def.name, opts); } catch { i = opts.length - 1; } finally { this.busy = false; } if (this.last !== l) return; if (l.snap ? i === 0 : i === 0) this.retry(); else if (l.snap && i === 1) this.retry(true);
  }
  update(dt: number) { if (!this.paused) this.run?.m.update(dt); if (this.offer > 0 && !this.hold && !this.run) { this.offer -= dt; if (this.offer <= 0) void this.askRetry(); } }
  /** Fail whatever is running (written up, wiped out). */
  failActive(reason: string) { const r = this.run; r?.m.halt(new Halt('fail', reason)); }
}
