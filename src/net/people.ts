/** What one can do about a player: mute their chat, hide them, report them to the host, and, as the host, send them away. */
import type { Game, MenuItem } from '../core/types';
import type { NetPeopleApi, NetReport, ReportReason } from './api';
import type { Context } from './context';
import { asCharacter } from './entities';
import { PLAYER_ID } from './code';
import { Bucket, Msg, obj, oneOf, readJson, str } from './wire';

export const REASONS: { id: ReportReason; label: string }[] = [{ id: 'rude', label: 'Rude or hateful' }, { id: 'name', label: 'Offensive name' }, { id: 'spam', label: 'Spam' }, { id: 'cheating', label: 'Cheating' }, { id: 'annoying', label: 'Spoils the game on purpose' }];
const REPORT = obj({ who: str(8, PLAYER_ID), why: oneOf<ReportReason>('rude', 'name', 'spam', 'cheating', 'annoying') });

/** Choices last as long as the page: they survive leaving and joining again. */
export class People {
  readonly muted = new Set<string>(); readonly hidden = new Set<string>(); reports: NetReport[] = []; private c: Context | null = null; private budgets = new Map<string, Bucket>(); private sent = new Map<string, number>(); private unseen = new Set<{ visible: boolean }>(); private together: (id: string) => boolean = () => false;
  constructor(private g: Game, private name: (id: string) => string) {}
  /** A session begins. `together`: we are playing a party game with them right now, so they have to be visible. */
  attach(c: Context, together: (id: string) => boolean) { this.c = c; this.together = together; c.unseen = id => this.hidden.has(id) && !this.together(id); c.veils.add(c.unseen); }
  detach() { this.show(); this.c = null; this.reports = []; this.budgets.clear(); }

  api(): NetPeopleApi {
    return { muted: id => this.muted.has(id) || this.hidden.has(id), hidden: id => this.hidden.has(id), mute: (id, on = true) => { this.put(this.muted, id, on); }, hide: (id, on = true) => { this.put(this.hidden, id, on); this.c?.refresh(); }, report: (id, why) => this.report(id, why), remove: id => { this.c?.session.remove(id); }, reports: () => this.reports, menu: () => this.menu() };
  }
  private put(s: Set<string>, id: string, on: boolean) { if (id === this.c?.selfId) return; if (on) s.add(id); else s.delete(id); }
  private report(who: string, why: ReportReason) {
    const { c } = this; if (!c || who === c.selfId || !c.session.members.has(who)) return; const now = c.now(); if (now - (this.sent.get(who) ?? -1e9) < 30_000) return this.g.ui.notify('You have already reported them.'); this.sent.set(who, now); this.muted.add(who);
    if (c.session.isHost) this.menu(who); else if (who === c.session.hostId) this.g.ui.notify('They are hosting this session, so nobody can remove them. You will not see their chat any more, and you can leave at any time.'); else { c.json(Msg.Report, { who, why }, c.session.hostId); this.g.ui.notify(`Reported to the host. You will not see chat from ${this.name(who)} any more.`); }
  }
  /** Host: somebody complains. The host decides; nothing happens by itself, or a few players could throw anybody out. */
  onReport(from: string, msg: Uint8Array) {
    const { c } = this; if (!c) return; const m = readJson(msg, REPORT, 256); if (!m) return c.mesh.punish(from, 2); let b = this.budgets.get(from); if (!b) this.budgets.set(from, (b = new Bucket(.05, 3, c.now()))); if (!b.take(1, c.now())) return;
    if (!c.session.isHost || m.who === from || m.who === c.selfId || !c.session.members.has(m.who) || this.reports.some(r => r.by === from && r.who === m.who)) return; this.reports.push({ who: m.who, by: from, why: m.why, at: c.now() }); if (this.reports.length > 30) this.reports.shift();
    this.g.ui.notify(`${this.name(from)} reports ${this.name(m.who)}: ${REASONS.find(r => r.id === m.why)!.label.toLowerCase()}. Type /people to see what you can do.`, { title: 'A report', ms: 9000 });
  }

  /** Every frame, after everybody else has moved things. */
  frame() {
    const { c } = this, now = new Set<{ visible: boolean }>(); if (c && this.hidden.size) for (const [id, e] of c.avatars) if (e.ref && c.unseen(id)) { const p = asCharacter(e); now.add(p.object); if (p.vehicle?.occupants.every(o => !o || (!!c.entities.of(o)?.avatar && c.unseen(c.entities.of(o)!.owner)))) now.add(p.vehicle.object); }
    for (const o of this.unseen) if (!now.has(o)) o.visible = true; for (const o of now) o.visible = false; this.unseen = now;
  }
  private show() { for (const o of this.unseen) o.visible = true; this.unseen.clear(); }

  // ───────────── menu and chat commands ─────────────
  menu(only?: string) {
    const { g, c } = this; if (!c) return; if (only) return void g.ui.menu({ title: this.name(only), items: () => this.about(only) }); const list = [...c.session.members.keys()].filter(id => id !== c.selfId);
    g.ui.menu({ title: 'People here', subtitle: list.length ? undefined : 'You are alone here', items: () => list.filter(id => c.session.members.has(id)).map(id => ({ label: this.name(id), right: this.hidden.has(id) ? 'Hidden' : this.muted.has(id) ? 'Muted' : this.reports.some(r => r.who === id) ? 'Reported' : id === c.session.hostId ? 'Host' : undefined, icon: 'person', onSelect: () => { this.menu(id); } })) });
  }
  private about(id: string): MenuItem[] {
    const { g, c } = this, out: MenuItem[] = []; if (!c || !c.session.members.has(id)) return [{ label: 'They have left', disabled: true }]; for (const r of this.reports.filter(r => r.who === id)) out.push({ label: `Reported by ${this.name(r.by)}`, right: REASONS.find(x => x.id === r.why)!.label, disabled: true, icon: 'warning' });
    const flip = (s: Set<string>, on: string, off: string, desc: string): MenuItem => ({ label: s.has(id) ? off : on, desc, onSelect: () => { this.put(s, id, !s.has(id)); c.refresh(); return 'refresh'; } });
    out.push(flip(this.muted, 'Mute', 'Unmute', 'Do not show what they write.'), flip(this.hidden, 'Hide', 'Show again', 'Do not see them at all, except in a game you play together.'));
    if (c.session.isHost) out.push({ label: 'Remove from this session', desc: 'They cannot come back while you are hosting.', icon: 'door', onSelect: () => { c.session.remove(id); return 'close'; } }); else out.push({ label: 'Report to the host', icon: 'flag', onSelect: () => { g.ui.menu({ title: `Report ${this.name(id)}`, items: REASONS.map(r => ({ label: r.label, onSelect: () => { this.report(id, r.id); return 'close' as const; } })) }); return 'close'; } }); return out;
  }
  /** "/mute name": true if it was one of ours. */
  command(word: string, rest: string): boolean {
    if (word === 'people') { this.menu(); return true; } if (!['mute', 'unmute', 'show', 'report', 'remove'].includes(word)) return false; const { c, g } = this; if (!c) return true;
    const q = rest.trim().toLowerCase(), all = [...c.session.members.keys()].filter(id => id !== c.selfId), id = all.find(x => this.name(x).toLowerCase() === q) ?? (q ? all.find(x => this.name(x).toLowerCase().startsWith(q)) : undefined); if (!id) { g.ui.notify('Nobody here has that name.'); return true; } const n = this.name(id);
    if (word === 'mute' || word === 'unmute') { this.put(this.muted, id, word === 'mute'); g.ui.notify(word === 'mute' ? `${n} is muted.` : `${n} can be heard again.`); } else if (word === 'show') { this.put(this.hidden, id, false); c.refresh(); g.ui.notify(`${n} is visible again.`); } else if (word === 'report') this.report(id, 'annoying'); else if (word === 'remove') { if (c.session.isHost) c.session.remove(id); else g.ui.notify('Only the host can do that.'); } return true;
  }
}
