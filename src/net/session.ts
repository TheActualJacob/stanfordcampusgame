/**
 * Who is in the game and who is host. The host owns the roster (join order, colour slot, capacity); everybody else
 * follows the roster with the highest term. If the host leaves or falls asleep, the longest-present awake member takes
 * over. Two hosts that meet (after a network split) compare group size, term and id, and the loser steps down.
 */
import { LINK, MAX_PLAYERS, SESSION } from './config';
import { PLAYER_ID } from './code';
import type { DownReason, Link, Mesh } from './mesh';
import { Msg, int, list, obj, oneOf, packJson, readJson, str } from './wire';

export interface Member { id: string; /** seniority: lower joined earlier */ order: number; /** 0..11, picks the colour */ slot: number }
export type SessionState = 'idle' | 'connecting' | 'online';

const ROSTER = obj({ term: int(1, 1e9), host: str(8, PLAYER_ID), members: list(obj({ id: str(8, PLAYER_ID), order: int(0, 1e9), slot: int(0, MAX_PLAYERS - 1) }), MAX_PLAYERS) });
const REJECT = obj({ why: oneOf('full', 'removed') });

export class Session {
  state: SessionState = 'idle'; hostId = ''; term = 0; members = new Map<string, Member>(); asleep = false;
  private ready = new Set<string>(); private hostLostAt = 0; private deadline = 0; private sent = ''; private versionProblem = false; private lastTick = 0;

  /** A player is in the game and reachable. Also called again when their connection restarted and they need our full state. */
  onReady: (id: string) => void = () => {};
  onGone: (id: string, why: DownReason) => void = () => {};
  onOnline: () => void = () => {};
  onFailed: (message: string) => void = () => {};
  onHostChange: (id: string) => void = () => {};

  constructor(readonly selfId: string, private mesh: Mesh, private clock: () => number) {
    mesh.onUp = l => this.linkUp(l); mesh.onDown = (l, why) => this.linkDown(l, why); mesh.onInfo = l => this.hearsay(l);
    mesh.wanted = () => this.members.keys();
    mesh.onVersionMismatch = () => { this.versionProblem = true; };
  }

  get isHost() { return this.hostId === this.selfId; }
  isReady(id: string) { return this.ready.has(id); }
  get readyIds(): ReadonlySet<string> { return this.ready; }
  order(id: string) { return this.members.get(id)?.order ?? 1e9; }

  startHosting() { this.members.set(this.selfId, { id: this.selfId, order: 0, slot: 0 }); this.term = 1; this.hostId = this.selfId; this.state = 'online'; this.onHostChange(this.selfId); this.onOnline(); }
  startJoining() { this.state = 'connecting'; this.deadline = this.clock() + SESSION.joinTimeout; }

  // ───────────── links ─────────────
  private linkUp(l: Link) { if (this.isHost) this.maintainRoster(l.id); this.refresh(l.id); }
  private linkDown(l: Link, why: DownReason) {
    if (this.ready.delete(l.id)) this.onGone(l.id, why);
    if (this.isHost) this.maintainRoster();
    // A deliberate goodbye by the host needs no waiting.
    if (why === 'left') { this.members.delete(l.id); if (l.id === this.hostId) this.hostLostAt = this.clock() - 1; this.elect(); }
  }
  /** Recompute who is ready; `restarted` is reported even if it already was. */
  private refresh(restarted?: string) {
    if (this.state !== 'online') return;
    for (const id of [...this.ready]) if (!this.members.has(id) || !this.mesh.up(id)) { this.ready.delete(id); this.onGone(id, 'lost'); }
    for (const id of this.members.keys()) if (id !== this.selfId && this.mesh.up(id) && (!this.ready.has(id) || id === restarted)) { this.ready.add(id); this.onReady(id); }
  }

  // ───────────── host duties ─────────────
  /** Host: this player has to go and cannot come back. They keep their connection to nobody: everyone follows the roster. */
  remove(id: string) { if (!this.isHost || id === this.selfId || !this.members.has(id)) return; this.removed.add(id); this.mesh.send(id, packJson(Msg.Reject, { why: 'removed' }), true); this.members.delete(id); this.maintainRoster(); }
  private readonly removed = new Set<string>();
  private maintainRoster(resend?: string) {
    if (!this.isHost || this.state !== 'online') return;
    for (const id of [...this.members.keys()]) if (id !== this.selfId && !this.mesh.up(id)) this.members.delete(id);
    for (const l of this.mesh.links.values()) {
      if (!l.up || this.members.has(l.id) || (l.host && l.host !== this.selfId && !this.beats(l))) continue;
      if (this.removed.has(l.id)) { if (resend === l.id) this.mesh.send(l.id, packJson(Msg.Reject, { why: 'removed' }), true); continue; }
      if (this.members.size >= MAX_PLAYERS) { if (resend === l.id) this.mesh.send(l.id, packJson(Msg.Reject, { why: 'full' }), true); continue; }
      if (l.host && l.host !== this.selfId) this.term = Math.max(this.term, l.term + 1);
      const used = new Set([...this.members.values()].map(m => m.slot)); let slot = 0; while (used.has(slot)) slot++;
      this.members.set(l.id, { id: l.id, order: 1 + Math.max(...[...this.members.values()].map(m => m.order)), slot });
    }
    const data = { term: this.term, host: this.selfId, members: [...this.members.values()] }, text = JSON.stringify(data);
    if (text !== this.sent) { this.sent = text; for (const id of this.members.keys()) if (id !== this.selfId) this.mesh.send(id, packJson(Msg.Roster, data), true); this.refresh(); }
    else if (resend && this.members.has(resend)) this.mesh.send(resend, packJson(Msg.Roster, data), true);
  }
  /** Does our group win against the one this peer belongs to? Bigger, then newer, then lower host id. */
  private beats(l: Link): boolean {
    if (l.size !== this.members.size) return this.members.size > l.size;
    if (l.term !== this.term) return this.term > l.term;
    return this.selfId < l.host;
  }
  /** Somebody mentioned another host. */
  private hearsay(l: Link) {
    if (this.state !== 'online' || !this.isHost || !l.host || l.host === this.selfId) return;
    // Our own members keep naming their previous host until our roster reaches them.
    if (this.members.has(l.id) && l.term < this.term) return;
    // The winner's roster must be newer than the loser's, or its members would ignore it.
    if (this.beats(l)) { this.term = Math.max(this.term, l.term + 1); this.maintainRoster(l.id); } else this.stepDown();
  }
  /** The winner's roster is on its way; only if it never comes do we hold an election. */
  private stepDown() { this.hostId = ''; this.hostLostAt = this.clock() + 4000; this.sent = ''; }

  // ───────────── messages ─────────────
  receive(l: Link, type: Msg, data: Uint8Array) {
    if (this.state === 'idle') return;
    if (type === Msg.Reject) { const r = readJson(data, REJECT); if (r?.why === 'removed' && (this.state === 'connecting' || l.id === this.hostId)) this.fail('The host has removed you from this game.'); else if (r?.why === 'full' && this.state === 'connecting') this.fail('That game is full.'); return; }
    const r = readJson(data, ROSTER); if (!r) return this.mesh.punish(l.id, 3);
    if (r.host !== l.id || !r.members.some(m => m.id === this.selfId) || !r.members.some(m => m.id === l.id)) return;
    const newer = this.state === 'connecting' || r.term > this.term || (r.term === this.term && (l.id === this.hostId || l.id < (this.hostId || '~')));
    if (!newer) return;
    const changed = this.hostId !== l.id; this.term = r.term; this.hostId = l.id; this.hostLostAt = 0; this.sent = ''; this.members = new Map(r.members.map(m => [m.id, m]));
    if (this.state === 'connecting') { this.state = 'online'; this.onOnline(); }
    if (changed) this.onHostChange(l.id);
    this.refresh();
  }
  private fail(message: string) { this.state = 'idle'; this.onFailed(message); }

  // ───────────── time ─────────────
  tick() {
    const now = this.clock(), gap = this.lastTick ? now - this.lastTick : 0; this.lastTick = now;
    // We were frozen: somebody has probably taken over meanwhile. Listen first; if nobody did, the election brings us back.
    if (gap > SESSION.frozenHost && this.state === 'online' && this.isHost && this.members.size > 1) this.stepDown();
    if (this.state === 'connecting' && now > this.deadline) {
      const somebody = [...this.mesh.links.values()].some(l => l.up);
      return this.fail(this.versionProblem ? 'That game runs a different version. Reload the page and try again.' : somebody ? 'That game timed out: its host is not answering.' : 'Nobody is hosting a game with that code.');
    }
    if (this.state !== 'online') return;
    if (this.isHost) this.maintainRoster(); else this.elect();
  }
  private elect() {
    if (this.state !== 'online' || this.isHost) return;
    const now = this.clock(), h = this.mesh.links.get(this.hostId), fine = !!h?.up && !(h.asleep && now - h.asleepSince > SESSION.hostSleepGrace);
    if (fine) { this.hostLostAt = 0; return; }
    if (!this.hostLostAt) this.hostLostAt = now;
    if (this.asleep) return;
    const awake = [...this.members.values()].filter(m => m.id !== this.hostId && (m.id === this.selfId || (this.mesh.up(m.id) && !this.mesh.links.get(m.id)!.asleep))).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
    const turn = awake.findIndex(m => m.id === this.selfId); if (turn < 0 || now - this.hostLostAt < turn * SESSION.electionStep) return;
    this.term++; this.hostId = this.selfId; this.hostLostAt = 0; this.sent = ''; this.onHostChange(this.selfId); this.maintainRoster(); this.refresh();
  }
  /** A silent link times out after this long; exported so callers can explain delays. */
  static readonly timeout = LINK.timeout;
}
