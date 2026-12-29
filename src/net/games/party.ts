/** Our side of party games: invitations, joining and leaving, one Play while a game runs, the score table, and the way back afterwards. */
import * as THREE from 'three';
import type { Character } from '../../core/types';
import type { GameChange, NetGame, PartyKind } from '../api';
import type { Context } from '../context';
import { isQuiet } from '../../core/quiet';
import { Board, table, verdict } from './board';
import { CALLED_OFF, type Games } from './engine';
import { Kit, type Play, type PlayMaker } from './kit';
import { isParty } from './model';
import { TEAM } from './stage';

/** Seconds: how long after the start others are still invited, and how long the way back is offered. */ const INVITE = 45, RETURN = 40, /** how long a title card is up */ CARD = 3.2;
interface Live { id: string; kit: Kit; play: Play; mine: boolean; key: string }

export class Party {
  private live: Live | null = null; private board = new Board(); private pos = new THREE.Vector3(); private off: (() => void)[] = []; private back: { x: number; z: number; h: number; until: number } | null = null; private ended: { g: NetGame; until: number } | null = null; /** The score table waits for the title card to go. */ private tableAt = 0; private lobby = false;
  constructor(private c: Context, private engine: Games, private plays: Record<PartyKind, PlayMaker>, private name: (id: string) => string) { engine.onRefused = kind => this.g.ui.notify(kind === 'bingo' ? 'Photo bingo needs the camera, which is not available.' : `There is no good place for ${engine.titleOf(kind).toLowerCase()} near here. Try it closer to the middle of campus.`); }
  private get g() { return this.c.g; }
  /** We are in the middle of one, or read the result. */ get playing(): boolean { return !!this.live?.mine || !!this.ended; }
  /** The game we take part in, open or running. */ get mine(): NetGame | undefined { const p = this.engine.party; return p?.players[this.c.selfId] ? p : undefined; }

  start(on: (cb: (g: NetGame, c: GameChange) => void) => () => void) {
    const at = this.pos, { interact } = this.g; this.c.teamColor = id => TEAM[this.teamOf(id)]?.css ?? null; this.off = [this.g.events.on('busted', () => { this.askedAt = this.g.time.now; }), this.g.events.on('caught', () => { this.askedAt = -1e9; }), on((g, c) => { if (isParty(g.kind)) this.changed(g, c); }),
      // Follows the player, so it can be answered anywhere. Real prompts nearby come first.
      interact.add({ pos: at, r: 6, when: 'any', priority: -1, label: () => this.invitation(), use: () => { const p = this.engine.party; if (p) this.engine.request({ op: 'join', id: p.id }); } }),
      interact.add({ pos: at, r: 6, when: 'any', priority: -1, label: () => (this.back && !this.mine && !this.invitation() ? 'Go back to where you were' : null), use: () => this.goBack() })];
  }
  stop() { this.end(); this.dress(); for (const f of this.off) f(); this.off = []; this.board.show(null); this.ended = null; this.back = null; }

  /** Why we cannot take part right now, or null. */
  busy(): string | null { const { g } = this; return g.missions.active ? 'Finish your current job first.' : g.wanted.stars > 0 ? 'Shake off campus safety first.' : this.g.time.now < this.askedAt + 90 ? 'Talk to campus safety first.' : null; }
  /** They have caught us and are waiting for an answer. (`player.locked` would not tell: menus and the phone lock the player too.) */ private askedAt = -1e9;
  private invitation(): string | null {
    const p = this.engine.party; if (!p || p.players[this.c.selfId] || this.busy()) return null; const now = this.engine.now; if (p.state === 'lobby') return `Join ${p.title.toLowerCase()}, starts in ${Math.max(0, Math.ceil(p.startAt - now))} s`; return now - p.startAt < INVITE ? `Join ${p.title.toLowerCase()}` : null;
  }
  private goBack() { const b = this.back; this.back = null; if (b) void this.g.player.teleport(b.x, b.z, b.h); }

  private changed(g: NetGame, change: GameChange) {
    const { ui } = this.g, by = this.name(g.by), here = !!g.players[this.c.selfId], where = g.field ? ` at ${g.field.name}` : '';
    if (g.field && isQuiet(g.field.x, g.field.z, 40)) { if (here) this.engine.request({ op: 'quit', id: g.id }); return; } // no referee may send us there
    if (change === 'new' && g.state === 'lobby') { this.ended = null; ui.notify(g.by === this.c.selfId ? `${g.title}${where}. Waiting for others to join.` : `${by} opens ${g.title.toLowerCase()}${where}. Press interact to join.`, { title: g.title, ms: 9000 }); }
    if (g.state === 'done') { const was = this.live?.id === g.id && this.live.mine; if (was || (here && this.lobby)) this.result(g); if (this.live?.id === g.id) this.end(); }
    else if (change === 'gone') { if (this.live?.id === g.id) this.end(); if (here && g.state === 'lobby') ui.notify(`${g.title} was called off.`); }
    this.sync();
  }
  private result(g: NetGame) {
    const v = verdict(g, this.name, this.c.selfId); if (this.lobby && !this.live) { this.g.ui.notify(g.note || 'The game was called off.', { title: g.title }); return; }
    const off = g.note === CALLED_OFF; this.g.ui.big(off ? g.title : v.title, g.note || undefined, v.mine && !off ? 'pass' : 'info'); this.tableAt = this.engine.now + CARD; this.ended = { g, until: this.tableAt + 10 };
  }
  private end() { const l = this.live; if (!l) return; this.live = null; const h = l.kit.home; if (h && Math.hypot(h.x - this.g.player.pos.x, h.z - this.g.player.pos.z) > 120) this.back = { ...h, until: this.engine.now + RETURN }; this.guard(() => l.play.end?.()); l.kit.end(); }
  /** 0, 1, or -1: not in a game of two teams. */
  private teamOf(id: string): number { const p = this.live && this.engine.all.get(this.live.id); return p?.state === 'running' && this.engine.ruleOf(p)?.teams && Object.values(p.players).some(q => q.team === 1) ? (p.players[id]?.team ?? -1) : -1; }
  /** Everybody in a team wears its colour, on the screens of those who only watch as well. */
  private dress() {
    const now = new Map<Character, number>(); if (this.live) for (const id in this.engine.all.get(this.live.id)?.players) { const t = TEAM[this.teamOf(id)], c = t && this.live.kit.person(id); if (c) now.set(c, t.color); }
    let changed = false; for (const c of this.shirts.keys()) if (!now.has(c)) { c.shirt?.(null); changed = true; } for (const [c, color] of now) if (this.shirts.get(c) !== color) { c.shirt?.(color); changed = true; } this.shirts = now; if (changed) this.c.refresh();
  }
  private shirts = new Map<Character, number>();
  private guard(f: () => void) { try { f(); } catch (e) { console.error('[net games]', e); } }
  /** Bring our side in line with the latest state. */
  private sync() {
    const p = this.engine.party, here = !!p?.players[this.c.selfId]; if (this.live && (this.live.id !== p?.id || p.state !== 'running')) this.end(); if (!p || p.state !== 'running' || (p.field && isQuiet(p.field.x, p.field.z, 40))) return;
    let l = this.live; if (!l && here && this.g.missions.active) { this.g.ui.notify(`${p.title} starts without you, because you have taken on a job.`); this.engine.request({ op: 'quit', id: p.id }); return; }
    if (!l) { const kit = new Kit(this.c, this.engine, p.id, this.name); l = this.live = { id: p.id, kit, play: this.plays[p.kind as PartyKind](kit), mine: here, key: '' }; this.guard(() => l!.play.begin?.()); if (here) this.back = null; }
    if (l.mine !== here) { l.mine = here; this.guard(() => l!.play.mine?.(here)); if (!here) { l.kit.release(); this.back = l.kit.home ? { ...l.kit.home, until: this.engine.now + RETURN } : null; } else { l.key = ''; } }
    const key = `${p.round}/${p.phase}`; if (key !== l.key) { l.key = key; if (p.phase === 'break') this.tableAt = this.engine.now + CARD; this.guard(() => { l!.play.phase?.(); if (here) l!.kit.explain(l!.play.rule?.()); }); }
  }

  /** About ten times per second. */
  tick() {
    const { g } = this, p = this.engine.party, now = this.engine.now; this.pos.copy(g.player.pos); if (this.back && now > this.back.until) this.back = null; this.sync();
    if (this.live) this.guard(() => this.live!.play.tick?.()); this.dress(); this.lobby = !!p && p.state === 'lobby' && !!p.players[this.c.selfId];
    if (this.lobby) { const n = Object.keys(p!.players).length; g.ui.stat('net-game', { label: `${p!.title}, ${n} ${n === 1 ? 'player' : 'players'}`, value: `${Math.max(0, Math.ceil(p!.startAt - now))} s` }); } else if (!this.live && this.shown) g.ui.stat('net-game', null); this.shown = this.lobby;
    if (this.live?.mine) g.wanted.immune(2); // campus safety has better things to do
    if (this.ended && now > this.ended.until) this.ended = null; const show = this.ended?.g ?? (this.live?.mine && p?.phase === 'break' ? p : null); this.board.show(show && now > this.tableAt ? table(show, this.name, this.c.selfId) : null);
  }
  private shown = false;
  frame(dt: number) { this.pos.copy(this.g.player.pos); if (this.live) { this.live.kit.frame(dt); this.guard(() => this.live!.play.frame?.(dt)); } }
  packet(from: string, m: Uint8Array) { this.live?.kit.onPacket(from, m); }
  fixed(dt: number) { if (this.live) this.guard(() => this.live!.play.fixed?.(dt)); }
}
