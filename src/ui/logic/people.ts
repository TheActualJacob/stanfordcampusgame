import type { MenuItem, NetApi } from '../../core/types';
import type { ReportReason } from '../../net/api';
import { clean } from './format';
/** What one can do about another player. The rules live in net (`g.net.people`); this is one small menu per player, in words. */
const WHY: Record<ReportReason, string> = { rude: 'Rude or hateful', name: 'Offensive name', spam: 'Spam', cheating: 'Cheating', annoying: 'Spoils the game on purpose' };
export const nameOf = (net: NetApi, id: string) => clean(net.players.get(id)?.name, 24) || 'Player';
/** Whom we reported from this page, so the list can say that it worked. */
const reported = new Set<string>();
/** A word behind the name in the list, or nothing. */
export function standing(net: NetApi, id: string): string {
  const p = net.people; if (!p || id === net.selfId) return ''; return reported.has(id) ? 'Reported' : p.hidden(id) ? 'Hidden' : p.muted(id) ? 'Muted' : net.isHost && p.reports().some(r => r.who === id) ? 'Reported' : '';
}
/** `ask` opens a second list on top: the reason for a report, or "are you sure". */
export function personMenu(net: NetApi, id: string, ask: (title: string, items: MenuItem[]) => void): MenuItem[] {
  const p = net.people, name = nameOf(net, id); if (!p || !net.players.has(id)) return [{ label: 'They have left', disabled: true }];
  const hidden = p.hidden(id), muted = p.muted(id), out: MenuItem[] = net.isHost ? p.reports().filter(r => r.who === id).map(r => ({ label: `Reported by ${nameOf(net, r.by)}`, desc: WHY[r.why], icon: 'warning', disabled: true })) : [];
  // Hiding mutes as well, so there is nothing to unmute until they are shown again.
  out.push({ label: muted && !hidden ? 'Unmute' : 'Mute', desc: hidden ? 'Hidden players are muted too.' : muted ? 'Show what they write again.' : 'You will not see what they write.', icon: 'chat', disabled: hidden, onSelect: () => { p.mute(id, !muted); return 'refresh'; } });
  out.push({ label: hidden ? 'Show again' : 'Hide', desc: hidden ? 'You will see and read them again.' : 'You will not see or read them, except in a game you play together.', icon: 'eye', onSelect: () => { p.hide(id, !hidden); return 'refresh'; } });
  if (net.isHost) out.push({ label: 'Remove', desc: 'They have to leave, and cannot come back while you are hosting.', icon: 'door', onSelect: () => { ask(`Remove ${name}?`, [{ label: 'Keep them', onSelect: () => 'close' }, { label: 'Remove', desc: 'They cannot come back while you are hosting.', icon: 'door', onSelect: () => { p.remove(id); return 'close'; } }]); return 'close'; } });
  else out.push(reported.has(id) ? { label: 'Reported', desc: 'The host knows. You can also hide them, or leave the session.', icon: 'flag', disabled: true } : { label: 'Report', desc: 'The host is told why and can remove them. You will not see what they write.', icon: 'flag', onSelect: () => { ask(`Report ${name}`, (Object.keys(WHY) as ReportReason[]).map(k => ({ label: WHY[k], onSelect: () => { p.report(id, k); reported.add(id); return 'close' as const; } }))); return 'close'; } });
  return out;
}
