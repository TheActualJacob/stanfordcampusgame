/** The score table. What it says is worked out without a browser; the small panel that shows it exists only in one. */
import type { NetGame } from '../api';
import { TEAM } from './stage';

export interface Row { id: string; name: string; score: string; note: string; team: number; me: boolean }
export interface Table { title: string; lead: string; rows: Row[]; done: boolean }

const NOTES: Record<string, string> = { catcher: 'catching', seeker: 'seeking', hider: 'hiding', frozen: 'frozen', soaked: 'soaked', found: 'found' };
const points = (n: number) => String(Math.round(n * 10) / 10);
/** Best first. In team games the leading team comes first. */
export function table(g: NetGame, name: (id: string) => string, selfId: string): Table {
  const teams = Object.values(g.players).some(p => p.team >= 0), order = Object.entries(g.players).sort(([a, p], [b, q]) => (teams ? g.teams[q.team] - g.teams[p.team] || p.team - q.team : 0) || q.score - p.score || (a < b ? -1 : 1));
  const rows = order.map(([id, p]) => ({ id, name: name(id), score: points(p.score), note: g.state === 'done' ? '' : NOTES[p.state] ?? NOTES[p.role] ?? '', team: p.team, me: id === selfId }));
  return { title: g.title, lead: g.state === 'done' ? g.note || verdict(g, name, selfId).title : teams ? `${TEAM[0].name} ${g.teams[0]}, ${TEAM[1].name} ${g.teams[1]}` : g.rounds > 1 ? `Round ${g.round} of ${g.rounds}` : '', rows, done: g.state === 'done' };
}
/** Who won, for the big card at the end. */
export function verdict(g: NetGame, name: (id: string) => string, selfId: string): { title: string; mine: boolean } {
  const all = Object.entries(g.players); if (all.some(([, p]) => p.team >= 0)) { if (new Set(all.map(([, p]) => p.team)).size === 1 && g.kind === 'relay') return { title: g.note.startsWith('Delivered') ? 'Delivered' : 'Too late', mine: g.note.startsWith('Delivered') }; if (g.teams[0] === g.teams[1]) return { title: 'A draw', mine: false }; const t = +(g.teams[1] > g.teams[0]); return { title: `${TEAM[t].name} wins`, mine: g.players[selfId]?.team === t }; }
  const best = Math.max(0, ...all.map(([, p]) => p.score)), top = all.filter(([, p]) => p.score === best).map(([id]) => id).sort(); if (!best || !top.length) return { title: 'Nobody wins', mine: false };
  const names = top.map(id => (id === selfId ? 'you' : name(id))), line = names.length > 3 ? `${names.length} players` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0], mine = top.includes(selfId); return { title: `${line[0].toUpperCase()}${line.slice(1)} ${top.length > 1 || mine ? 'win' : 'wins'}`, mine };
}

const CSS = 'position:fixed;left:50%;top:9%;transform:translateX(-50%);min-width:min(330px,88vw);max-height:72vh;overflow:hidden;padding:14px 18px 12px;border-radius:8px;background:var(--panel);border:1px solid var(--line);color:var(--cream);font:400 16px/1.45 var(--sans);pointer-events:none;z-index:5';
/** Text goes in as text, never as markup: names come from other people. */
export class Board {
  private root: HTMLElement | null = null; private last = '';
  show(t: Table | null) {
    if (typeof document === 'undefined') return; if (!t) { this.root?.remove(); this.root = null; this.last = ''; return; } const key = JSON.stringify(t); if (key === this.last) return; this.last = key;
    const el = (tag: string, css: string, text = '') => { const e = document.createElement(tag); e.style.cssText = css; if (text) e.textContent = text; return e; };
    if (!this.root) { this.root = el('section', CSS); this.root.className = 'net-board'; this.root.setAttribute('role', 'status'); (document.getElementById('ui') ?? document.body).append(this.root); }
    const list = el('ol', 'margin:8px 0 0;padding:0;list-style:none'); for (const r of t.rows) {
      const li = el('li', `display:flex;gap:10px;align-items:baseline;padding:3px 0;border-top:1px solid var(--line)${r.me ? ';font-weight:650' : ''}`), dot = el('i', `flex:none;width:9px;height:9px;border-radius:50%;background:${TEAM[r.team]?.css ?? 'transparent'}`), note = el('small', 'opacity:.7', r.note), score = el('span', 'margin-left:auto;font-variant-numeric:tabular-nums', r.score); li.append(dot, el('span', 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap', r.me ? `${r.name} (you)` : r.name), note, score); list.append(li);
    }
    this.root.replaceChildren(el('h2', 'margin:0;font:650 20px/1.15 var(--serif)', t.title), el('p', 'margin:2px 0 0;opacity:.8', t.lead), list);
  }
}
