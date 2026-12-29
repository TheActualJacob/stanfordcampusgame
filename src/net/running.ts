/** One hosted or joined game: wires the parts together, routes messages, and keeps everybody's timing. */
import type { Game, NetPlayer } from '../core/types';
import type { NetGamesApi } from './api';
import { Actions } from './actions';
import { Adoption } from './adoption';
import { LIMITS, SEND } from './config';
import { Context } from './context';
import { Entities } from './entities';
import { isParty } from './games/model';
import { Gentle } from './gentle';
import { Games, GamesView, PLAYS, Party, RULES } from './games/index';
import { Outfit } from './outfit';
import { Mesh, type DownReason, type Link } from './mesh';
import { Ownership } from './ownership';
import type { People } from './people';
import { Players } from './players';
import { Receiver } from './receiver';
import { Sender } from './sender';
import { Session } from './session';
import type { SharedClock } from './timeline';
import type { Transport } from './transport/types';
import { Bucket, Msg, packJson, readJson } from './wire';
import { WorldSync } from './world';

export interface RunningHooks { online(): void; failed(message: string): void; host(id: string): void; app(type: string, data: unknown, from: string): void }
const APP_TYPE = /^[\w.:\-/]{1,48}$/;
/** Reliable messages that arrive before the roster has introduced their sender are held back up to this many. */
const EARLY = 200;

export class Running {
  readonly mesh: Mesh; readonly session: Session; readonly context: Context; readonly entities: Entities; readonly players: Players; readonly games: Games; readonly gamesApi: NetGamesApi;
  private sender: Sender; private receiver: Receiver; private ownership: Ownership; private adoption: Adoption; private actions: Actions; private world: WorldSync; private view: GamesView; readonly party: Party; private gentle: Gentle; private outfit: Outfit;
  private due = new Map<string, number>(); private early = new Map<string, Uint8Array[]>(); private appBudget = new Map<string, Bucket>(); private online = false; private hadHost = false; private netTick: number; private up = { at: 0, bytes: 0 };
  traffic = { up: 0, mine: 0, theirs: 0 };

  constructor(private g: Game, readonly room: string, readonly transport: Transport, selfId: string, private now: () => number, private clock: SharedClock, name: () => string, players: Map<string, NetPlayer>, readonly people: People, private hooks: RunningHooks) {
    this.netTick = now(); const mesh = (this.mesh = new Mesh(selfId, transport, now)), session = (this.session = new Session(selfId, mesh, now)), c = (this.context = new Context(g, selfId, mesh, session, now)), shared = () => clock.now();
    c.entities = this.entities = new Entities(g, selfId, now); this.players = new Players(c, name, players); this.sender = new Sender(c); this.ownership = new Ownership(c); this.receiver = new Receiver(c, this.ownership); this.adoption = new Adoption(c); this.gentle = new Gentle(c); this.outfit = new Outfit(c); this.actions = new Actions(c, this.gentle); this.world = new WorldSync(c, shared);
    const nameOf = (id: string) => (id === selfId ? name() : (this.players.map.get(id)?.name ?? 'Somebody'));
    this.games = new Games(c, shared, RULES); this.party = new Party(c, this.games, PLAYS, nameOf); this.gamesApi = this.games.api(); this.view = new GamesView(g, this.gamesApi, this.party, RULES, selfId, nameOf); this.gamesApi.menu = () => this.view.menu(); this.askFirst(); this.view.extra = () => [{ label: 'People here', desc: 'Mute, hide or report somebody.', icon: 'people', onSelect: () => { people.menu(); } }];
    people.attach(c, id => { const p = this.party.mine; return !!p && p.state === 'running' && !!p.players[id]; }); this.players.silenced = id => people.muted.has(id) || people.hidden.has(id);

    mesh.info = () => ({ host: session.hostId, term: session.term, size: Math.max(1, session.members.size), asleep: session.asleep, name: name() });
    mesh.sharedTime = shared; mesh.onClock = (l, rtt, t) => { if (l.id === session.hostId) clock.sample(t, rtt); };
    // Whatever a peer sends, it must not be able to interrupt our frame.
    mesh.onMessage = (l, type, data) => { try { this.route(l, type, data); } catch (e) { console.warn('[net] dropped a message of type', type, e); mesh.punish(l.id, 3); } };
    session.onOnline = () => { this.online = true; this.players.start(); this.entities.start(); this.ownership.start(); this.gentle.start(); this.actions.start(); this.party.start(this.gamesApi.on); hooks.online(); };
    session.onFailed = m => hooks.failed(m);
    session.onHostChange = id => { clock.rebase(); if (id === selfId && this.hadHost) g.ui.notify('You are hosting now.'); this.hadHost = true; hooks.host(id); this.games.hostChanged(id === selfId); };
    session.onReady = id => this.ready(id); session.onGone = (id, why) => this.gone(id, why);
    this.entities.onDestroyed = (e, ref) => { const handed = this.ownership.handOver(e, e.kind === 'v' ? (ref as never) : null); this.sender.forget(e, !handed); };
    this.entities.onOwner = (e, previous) => { if (previous === selfId) this.sender.forget(e, false); };
    this.ownership.again = (id, e) => this.sender.again(id, e); this.sender.unannounced = (id, e) => this.ownership.deleted(e, id); this.ownership.announce = e => this.sender.forget(e, false); this.ownership.knows = (id, e) => this.sender.knows(id, e);
  }

  /** Party games take our player elsewhere, so not in the middle of a job or a chase, whoever asks: menu, chat, phone or another system. */
  private askFirst() {
    const api = this.gamesApi, { open, join } = api, may = () => { const why = this.party.busy(); if (why) this.g.ui.notify(why); return !why; };
    api.open = (kind, o) => { if (may()) open(kind, o); }; api.join = id => { const n = this.games.all.get(id); if (!n || !isParty(n.kind) || may()) join(id); };
  }

  // ───────────── peers ─────────────
  private ready(id: string) {
    this.receiver.reset(id); this.sender.reset(id); this.players.add(id); if (this.session.isHost) { this.world.send(id); this.games.sendAll(id); }
    const waiting = this.early.get(id), l = this.mesh.links.get(id); this.early.delete(id); if (waiting && l) for (const m of waiting) this.route(l, m[0], m);
  }
  private gone(id: string, _why: DownReason) {
    this.early.delete(id); this.context.focus.delete(id); this.sender.removePeer(id); this.receiver.reset(id); this.ownership.ownerGone(id); this.actions.removePeer(id); this.appBudget.delete(id); this.players.remove(id);
  }

  private route(l: Link, type: Msg, data: Uint8Array) {
    if (type === Msg.Roster || type === Msg.Reject) return this.session.receive(l, type, data);
    const from = l.id;
    if (!this.session.isReady(from)) { if (type !== Msg.Snapshot) { let q = this.early.get(from); if (!q) this.early.set(from, (q = [])); if (q.length < EARLY) q.push(data.slice()); } return; }
    switch (type) {
      case Msg.Snapshot: return this.receiver.onSnapshot(from, data);
      case Msg.Entities: return this.receiver.onEntities(from, data);
      case Msg.Own: return this.ownership.onOwn(from, data);
      case Msg.Claim: return this.ownership.onClaim(from, data);
      case Msg.Deny: return this.ownership.onDeny(from, data);
      case Msg.World: return this.world.receive(from, data);
      case Msg.Status: return this.players.onStatus(from, data);
      case Msg.Chat: return this.players.onChat(from, data);
      case Msg.Shot: return this.actions.onShot(from, data);
      case Msg.Hit: return this.actions.onHit(from, data);
      case Msg.Game: return this.games.receive(from, data);
      case Msg.Report: return this.people.onReport(from, data);
      case Msg.Ball: return this.party.packet(from, data);
      case Msg.App: return this.onApp(from, data);
      default: this.mesh.punish(from, 2);
    }
  }

  // ───────────── messages of other systems ─────────────
  sendApp(type: string, data: unknown, to?: string | null) {
    if (!APP_TYPE.test(type)) return console.warn('[net] bad message type', type);
    const m = packJson(Msg.App, [type, data ?? null]); if (m.length > LIMITS.appMessageBytes) return console.warn(`[net] message "${type}" is too large (${m.length} bytes)`);
    if (to) this.context.send(to, m); else this.context.broadcast(m);
  }
  private onApp(from: string, data: Uint8Array) {
    let b = this.appBudget.get(from); if (!b) this.appBudget.set(from, (b = new Bucket(LIMITS.appMessagesPerSecond, LIMITS.appMessagesPerSecond * 3, this.now()))); if (!b.take(1, this.now())) return this.mesh.punish(from, .2);
    const m = readJson(data, v => (Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && APP_TYPE.test(v[0]) ? (v as [string, unknown]) : undefined), LIMITS.appMessageBytes); if (!m) return this.mesh.punish(from, 2);
    this.hooks.app(m[0], m[1], from);
  }
  chat(text: string) { const cmd = /^\/(\w+)\s*(.*)$/.exec(text.trim()); if (cmd && this.people.command(cmd[1].toLowerCase(), cmd[2])) return; if (text.trim().startsWith('/')) this.view.command(text.trim(), [...this.players.map.values()].filter(p => p.id !== this.context.selfId).map(p => p.name)); else this.players.say(text); }

  // ───────────── time ─────────────
  private every(what: string, ms: number): boolean { const t = this.now(), d = this.due.get(what) ?? 0; if (t < d) return false; this.due.set(what, d < t - ms * 3 ? t + ms : d + ms); return true; }
  /** 60 Hz before physics. */
  fixed(dt: number) { if (!this.online) return; this.receiver.fixed(dt); this.gentle.fixed(dt); this.party.fixed(dt); }
  /** After everybody else has moved things. */
  late(dt: number) { if (!this.online) return; this.party.frame(dt); this.people.frame(); }
  /** Per frame, or about once a second while the tab is hidden. */
  update() {
    if (this.every('mesh', 100)) this.mesh.tick(); if (this.every('session', 200)) this.session.tick(); if (!this.online) return;
    const t = this.now(); if (this.every('net', 1000 / SEND.tickRate(this.session.readyIds.size))) { this.entities.flush(); this.ownership.tick(); if (!this.session.asleep) this.sender.tick(Math.min(.25, (t - this.netTick) / 1000)); this.netTick = t; }
    if (this.every('tidy', 160)) this.receiver.tidy();
    if (this.every('games', 100)) { this.games.tick(); this.party.tick(); this.view.tick(); }
    if (this.every('half', 500)) { this.world.tick(); this.outfit.tick(); this.players.tick(); }
    if (this.every('slow', 1000)) this.slow(t);
  }
  private slow(t: number) {
    this.entities.slow(); this.receiver.checkStale(); this.ownership.slow(); this.adoption.slow(); this.actions.slow();
    const s = (t - this.up.at) / 1000; if (this.up.at && s > 0) this.traffic.up += ((this.mesh.sentBytes - this.up.bytes) / s - this.traffic.up) * .3; this.up = { at: t, bytes: this.mesh.sentBytes }; this.traffic.mine = this.entities.mine.size; this.traffic.theirs = this.entities.theirs.size;
  }

  /** The tab went to the background, where nothing is simulated: hand our surroundings to the others and say so. */
  sleep(on: boolean) { if (this.session.asleep === on) return; if (on && this.online) this.ownership.handOffAll(); this.session.asleep = on; this.mesh.pingAll(); }
  stop() {
    // Say goodbye first; our entities stay with us, the others adopt their copies.
    this.mesh.close(); this.actions.stop(); this.party.stop(); this.outfit.stop(); this.people.detach(); this.gentle.stop(); this.ownership.stop(); this.view.stop(); this.online = false; for (const id of [...this.players.map.keys()]) this.players.remove(id); this.entities.stop(); this.session.state = 'idle';
  }
}
