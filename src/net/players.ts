/** The public player list (us included, as the screens and jobs of other systems expect), status updates and chat. */
import type { NetPlayer } from '../core/types';
import { LIMITS } from './config';
import type { Context } from './context';
import { Bucket, Msg, cleanChat, cleanName, int, num, obj, readJson, str } from './wire';

/** By roster slot. Distinct in hue and brightness, readable on dark and light ground. */
export const COLORS = ['#e4572e', '#3fa7d6', '#f2b134', '#59b36a', '#b76bd1', '#ef7fa2', '#38b6a5', '#d9c84a', '#7d8cf0', '#c98b52', '#9ad14b', '#d5d9de'];
const STATUS = obj({ name: str(200), stars: int(0, 5), cash: num(-1e9, 1e9) });
const CHAT = obj({ t: str(1000) });

export class Players {
  /** Whose chat our player does not want to read. */ silenced: (id: string) => boolean = () => false;
  private chat = new Map<string, Bucket>(); private sent = ''; private sentAt = -1e9; private ownChat: Bucket;
  constructor(private c: Context, private name: () => string, /** g.net.players; the same Map across sessions, so holding on to it is safe */ readonly map: Map<string, NetPlayer>) { this.ownChat = new Bucket(1.5, 6, c.now()); c.refresh = () => this.refresh(); }

  color(id: string) { return this.c.teamColor(id) ?? COLORS[(this.c.session.members.get(id)?.slot ?? 0) % COLORS.length]; }
  /** We are in the game. */
  start() { const { selfId, me } = this.c; this.map.set(selfId, { id: selfId, name: this.name(), color: this.color(selfId), char: me, ping: 0, stars: 0, inVehicle: null }); }
  add(id: string) {
    const known = this.map.get(id), name = this.c.mesh.links.get(id)?.name ?? 'Player'; this.status(id); if (known) return;
    this.map.set(id, { id, name, color: this.color(id), char: null, ping: 0, stars: 0, inVehicle: null });
    this.c.g.events.emit('playerJoin', { id, name });
  }
  remove(id: string) { const p = this.map.get(id); if (!p) return; this.map.delete(id); this.chat.delete(id); if (id !== this.c.selfId) this.c.g.events.emit('playerLeave', { id, name: p.name }); }

  /** About twice per second. */
  tick() {
    this.refresh(); const s = this.describe(), text = JSON.stringify(s), now = this.c.now(); if (text === this.sent || now - this.sentAt < 900) return; this.sent = text; this.sentAt = now; this.c.json(Msg.Status, s);
  }
  private refresh() {
    for (const p of this.map.values()) {
      if (p.id === this.c.selfId) { const d = this.describe(), me = this.c.me; Object.assign(p, d, { color: this.color(p.id), char: me, inVehicle: me?.vehicle?.netId ?? null }); continue; }
      const l = this.c.mesh.links.get(p.id), a = this.c.avatars.get(p.id); p.ping = Math.round(l?.rtt ?? 0); p.color = this.color(p.id); const c = (a?.ref as NetPlayer['char']) ?? null; if (c && c.name !== p.name) c.name = p.name; p.char = this.c.veiled(p.id) ? null : c; p.inVehicle = a?.meta.kind === 'c' && a.meta.veh ? a.meta.veh : null;
    }
  }
  private describe() { const g = this.c.g; return { name: this.name(), stars: Math.max(0, Math.min(5, Math.round(g.wanted.stars) || 0)), cash: Math.round(g.economy.cash) || 0 }; }
  private status(to: string) { this.c.json(Msg.Status, this.describe(), to); }
  onStatus(from: string, msg: Uint8Array) {
    const m = readJson(msg, STATUS, 1024), p = this.map.get(from); if (!m) return this.c.mesh.punish(from, 2); if (!p) return;
    p.name = cleanName(m.name); p.stars = m.stars; p.cash = Math.round(m.cash);
  }

  say(text: string) {
    const t = cleanChat(text); if (!t || !this.ownChat.take(1, this.c.now())) return;
    this.c.json(Msg.Chat, { t }); this.c.g.events.emit('chat', { from: this.c.selfId, name: this.name(), text: t });
  }
  onChat(from: string, msg: Uint8Array) {
    const m = readJson(msg, CHAT, 4096), p = this.map.get(from); if (!m) return this.c.mesh.punish(from, 2); if (!p) return;
    let b = this.chat.get(from); if (!b) this.chat.set(from, (b = new Bucket(LIMITS.chatPer10s / 10, LIMITS.chatPer10s, this.c.now()))); if (!b.take(1, this.c.now())) return this.c.mesh.punish(from, .3);
    if (this.silenced(from)) return; const t = cleanChat(m.t); if (t) this.c.g.events.emit('chat', { from, name: p.name, text: t });
  }
}
