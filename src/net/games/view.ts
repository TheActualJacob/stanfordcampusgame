/** Race, golden bike and deliveries through the ui contract, the menu that starts every game, and the chat commands. */
import { MASK } from '../../core/mapdata';
import type { Blip, Game, MenuItem } from '../../core/types';
import type { NetGame, NetGamesApi, PartyKind } from '../api';
import { PARTY, isParty } from './model';
import type { Party } from './party';
import type { Rules } from './rules';

const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

export class GamesView {
  /** More entries for the menu, e.g. the player list. */ extra: () => MenuItem[] = () => [];
  private blip: { update(p: Partial<Blip>): void; remove(): void } | null = null; private shown = ''; private off: () => void;
  constructor(private g: Game, private games: NetGamesApi, private party: Party, private rules: Record<PartyKind, Rules>, private selfId: string, private name: (id: string) => string) {
    this.off = games.on((n, change) => {
      if (isParty(n.kind)) return;
      const by = name(n.by), mine = n.by === selfId;
      if (change === 'new' && n.kind === 'race') g.ui.notify(mine ? 'Race created. Others can type /join.' : `${by} starts a race. Type /join to take part.`, { title: n.title });
      if (change === 'new' && n.kind === 'tag') g.ui.notify(`Ride the golden bike for ${Math.round(n.goal)} seconds in total to win.`, { title: n.title });
      if (change === 'new' && n.kind === 'delivery') g.ui.notify(`${n.orders.length} orders for the whole group.`, { title: n.title });
      if (change === 'start' && n.players[selfId]) g.ui.big('Go');
      if (change === 'done') { const [id, best] = winner(n) ?? []; g.ui.big(n.kind === 'delivery' ? (n.orders.every(o => o.done) ? 'All delivered' : 'Time is up') : id ? `${name(id)} wins` : 'Nobody wins', id && best ? describe(n, best.score) : undefined, id === selfId || (n.kind === 'delivery' && n.orders.every(o => o.done)) ? 'pass' : 'info'); }
    });
  }
  /** About five times per second. */
  tick() {
    const now = this.g.net.now(), n = [...this.games.all.values()].find(x => x.state !== 'done' && x.players[this.selfId] && (x.kind === 'race' || x.kind === 'tag'));
    if (!n || this.party.mine) return this.clear(); const me = n.players[this.selfId], at = n.kind === 'tag' ? [n.x, n.z] : n.points[me.step];
    if (at && this.shown === n.id && this.blip) this.blip.update({ pos: { x: at[0], z: at[1] }, hidden: n.holder === this.selfId });
    else if (at) { this.clear(); this.shown = n.id; this.blip = this.g.ui.blip({ id: 'net-game', pos: { x: at[0], z: at[1] }, icon: n.kind === 'tag' ? 'bike' : 'checkpoint', color: '#ffc83d', label: n.title, edge: true, route: n.kind === 'race' }); }
    if (n.kind === 'race') this.g.ui.stat('net-game', { label: n.state === 'lobby' ? 'Race starts in' : `Checkpoint ${Math.min(me.step + 1, n.points.length)} of ${n.points.length}`, value: clock(n.state === 'lobby' ? n.startAt - now : now - n.startAt), bar: n.state === 'lobby' ? undefined : me.step / n.points.length });
    else this.g.ui.stat('net-game', { label: n.holder ? `${n.holder === this.selfId ? 'You have' : this.name(n.holder) + ' has'} the bike` : 'The bike is free', value: `${Math.floor(me.score)} / ${Math.round(n.goal)} s`, bar: Math.min(1, me.score / n.goal), warn: !!n.holder && n.holder !== this.selfId });
  }
  private clear() { if (!this.shown) return; this.blip?.remove(); this.blip = null; this.shown = ''; this.g.ui.stat('net-game', null); }
  stop() { this.clear(); this.off(); }

  // ───────────── starting, joining, leaving ─────────────
  private get current() { return [...this.games.all.values()].filter(x => x.state !== 'done'); }
  private open(kind: PartyKind) { const why = this.party.busy(), running = this.current.find(x => isParty(x.kind)); if (why) this.g.ui.notify(why); else if (running) this.g.ui.notify(`${running.title} is still going on.`); else this.games.open(kind); }
  private tag() { const { g } = this, p = g.player.pos, e = g.map.nearestEdge(p.x + 25, p.z, MASK.all, 120); this.games.tag({ x: e?.x ?? p.x + 5, z: e?.z ?? p.z }); }
  private race() {
    const { g } = this, w = g.ui.waypoint; if (!w) return g.ui.notify('Set a waypoint on the map first. It becomes the finish line.');
    const path = g.map.findPath(g.player.pos, w); if (!path || path.len < 120) return g.ui.notify('That finish line is too close or cannot be reached.'); this.games.race(checkpointsAlong(path.pts, path.len));
  }
  private join() { const n = this.current.find(x => !x.players[this.selfId]); if (!n) return this.g.ui.notify('Nothing to join right now.'); const why = isParty(n.kind) && this.party.busy(); if (why) this.g.ui.notify(why); else this.games.join(n.id); }
  private leave(n: NetGame | undefined = this.party.mine ?? this.current.find(x => x.by === this.selfId) ?? this.current.find(x => x.players[this.selfId])) {
    if (!n) return this.g.ui.notify('Nothing is running.'); if (!isParty(n.kind) && (n.by === this.selfId || this.g.net.isHost)) this.games.cancel(n.id); else this.games.quit(n.id);
  }
  menu() {
    const { g } = this, items = (): MenuItem[] => {
      const p = this.current.find(x => isParty(x.kind)), out: MenuItem[] = [], close = (f: () => void) => () => { f(); return 'close' as const; }, boss = !!p && (p.by === this.selfId || g.net.isHost);
      if (p && !p.players[this.selfId]) out.push({ label: `Join ${p.title.toLowerCase()}`, right: `${Object.keys(p.players).length} in`, icon: 'flag', onSelect: close(() => this.join()) });
      if (p && p.state === 'lobby' && boss && Object.keys(p.players).length > 1) out.push({ label: 'Start now', icon: 'play', onSelect: close(() => this.games.go(p.id)) });
      if (p?.players[this.selfId]) out.push({ label: `Leave ${p.title.toLowerCase()}`, icon: 'door', onSelect: close(() => this.leave(p)) }); if (p && boss) out.push({ label: 'Call it off for everybody', icon: 'cross', onSelect: close(() => this.games.cancel(p.id)) });
      if (!p) for (const k of PARTY) out.push({ label: this.rules[k].title, desc: this.rules[k].about, icon: 'flag', onSelect: close(() => this.open(k)) });
      if (!this.current.some(x => x.kind === 'race')) out.push({ label: 'Race to my waypoint', desc: 'The waypoint on your map is the finish line.', icon: 'race', onSelect: close(() => this.race()) });
      if (!this.current.some(x => x.kind === 'tag')) out.push({ label: 'Golden bike', desc: 'Whoever rides it longest wins. Runs alongside everything else.', icon: 'bike', onSelect: close(() => this.tag()) }); return [...out, ...this.extra()];
    }; g.ui.menu({ title: 'Play together', subtitle: 'Everybody nearby is asked to join', items });
  }

  /** Handles "/something" typed into the chat. */
  command(text: string, players: string[]) {
    const word = text.slice(1).trim().split(/\s+/)[0].toLowerCase(), say = (t: string) => this.g.ui.notify(t), kind = WORDS[word];
    if (kind) this.open(kind); else if (word === 'play') this.menu(); else if (word === 'tag') this.tag(); else if (word === 'race') this.race(); else if (word === 'join') this.join(); else if (word === 'stop' || word === 'leave') this.leave();
    else if (word === 'who') say(players.length ? `Here: you, ${players.join(', ')}` : 'You are alone here.');
    else say('Commands: /play, /ball, /flag, /hide, /freeze, /relay, /bingo, /race, /tag, /join, /leave, /people, /mute, /who');
  }
}
const WORDS: Record<string, PartyKind | undefined> = { freeze: 'freeze', hide: 'hide', seek: 'hide', ball: 'ball', flag: 'flag', relay: 'relay', bingo: 'bingo' };
export function winner(n: NetGame) {
  const all = Object.entries(n.players).filter(([, p]) => (n.kind === 'race' ? p.finished > 0 : p.score > 0));
  return all.sort((a, b) => (n.kind === 'race' ? a[1].finished - b[1].finished : b[1].score - a[1].score) || (a[0] < b[0] ? -1 : 1))[0];
}
const describe = (n: NetGame, s: number) => (n.kind === 'race' ? `Time ${clock(s)}` : n.kind === 'tag' ? `${Math.floor(s)} seconds on the bike` : `${s} orders`);
/** Points every 200 to 400 m along a route, the last one at its end. */
export function checkpointsAlong(pts: ArrayLike<number>, len: number): [number, number][] {
  const n = Math.max(1, Math.min(40, Math.round(len / 300))), step = len / n, out: [number, number][] = []; let done = 0, next = step;
  for (let i = 2; i < pts.length && out.length < n - 1; i += 2) { const d = Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]); while (d > 0 && done + d >= next && out.length < n - 1) { const u = (next - done) / d; out.push([pts[i - 2] + (pts[i] - pts[i - 2]) * u, pts[i - 1] + (pts[i + 1] - pts[i - 1]) * u]); next += step; } done += d; }
  out.push([pts[pts.length - 2], pts[pts.length - 1]]); return out;
}
