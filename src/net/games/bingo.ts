/** Photo bingo: everybody gets the same card of nine things to photograph. The first full row, column or diagonal wins. */
import type { Game } from '../../core/types';
import type { NetGame, NetGameCell } from '../api';
import { PHOTO, type Kit, type Play } from './kit';
import type { Referee, Rules } from './rules';

export const BINGO = { /** time to read the card and the rules */ ready: 10, time: 600, /** finds of one player at once, and seconds for each further one: a photo shows a few things, but not the whole card */ burst: 4, per: 3, near: 900, /** how good a photo of the subject has to be */ least: 20 };
export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
type Subject = { id: string; name: string; kind: string };
export const lineIn = (bits: number) => LINES.find(l => l.every(i => bits & (1 << i)));
const count = (bits: number) => { let n = 0; for (; bits; bits &= bits - 1) n++; return n; };
/** Does this subject fill this cell? A friend is a friend, also in mid-air. */
export const fits = (c: NetGameCell, s: { id: string; kind: string }) => c.id === s.id || (c.id === 'friend' && s.kind === 'friend');

/** Things one can find within ten minutes: landmarks nearby, vehicles that drive or stand around, people in a good mood, and in the middle a friend. */
export function makeCard(g: Pick<Game, 'vehicles' | 'landmarks'>, all: Subject[], at: { x: number; z: number }, rnd = Math.random): NetGameCell[] | null {
  const shuffled = <T>(l: T[]) => l.map(v => ({ v, k: rnd() })).sort((a, b) => a.k - b.k).map(o => o.v), spec = (id: string) => g.vehicles.specs[id.slice(8)], place = (id: string) => g.landmarks.places.find(p => 'place:' + p.id === id);
  const near = shuffled(all.filter(s => { const p = s.id.startsWith('place:') ? place(s.id) : null; return p && Math.hypot(p.x - at.x, p.z - at.z) < BINGO.near; })), cars = shuffled(all.filter(s => s.id.startsWith('vehicle:') && s.id !== 'vehicle:air' && (spec(s.id)?.traffic ?? 0) + (spec(s.id)?.parked ?? 0) >= 1)), folk = shuffled(all.filter(s => s.kind === 'person' && !/glide|kite/.test(s.id))), bold = shuffled(all.filter(s => s.id === 'vehicle:air' || s.id === 'friend:air'));
  const pick = [...near.slice(0, 3), ...cars.slice(0, 3), ...bold.slice(0, 1), ...folk.slice(0, 1)], rest = [...cars.slice(3), ...near.slice(3), ...folk.slice(1), ...bold.slice(1)]; while (pick.length < 8 && rest.length) pick.push(rest.shift()!); if (pick.length < 8 || !all.some(s => s.id === 'friend')) return null;
  const cells = shuffled(pick.slice(0, 8)).map(s => ({ kind: s.kind, id: s.id, label: s.name })); cells.splice(4, 0, { kind: 'friend', id: 'friend', label: 'A friend' }); return cells;
}

export const bingoRules: Rules = {
  title: 'Photo bingo', about: 'The same card for everybody. First to photograph a full row wins.', lobby: 20,
  setup(r, g, by) { const { g: game } = r.c, cells = makeCard(game, game.gadgets.photo?.list() ?? [], r.at(by) ?? game.player.pos); if (cells) g.cells = cells; return !!cells; },
  start(r, g) { r.phase(g, 'ready', BINGO.ready); },
  timeout(r, g) { if (g.phase === 'ready') r.phase(g, 'play', BINGO.time); else r.finish(g, 'Time is up'); },
  act(r, g, from, a) {
    // Only the photographer's own game knows what is in the picture. The pace limits what a dishonest one can claim.
    const p = g.players[from]; if (g.phase !== 'play' || a.what !== 'found' || a.n >= g.cells.length || p.step & (1 << a.n)) return; const k = `found/${from}`, level = Math.min(BINGO.burst, (r.memo.get(k) ?? BINGO.burst) + (r.now - (r.memo.get(k + '/at') ?? r.now)) / BINGO.per); if (level < 1) return; r.memo.set(k, level - 1); r.memo.set(k + '/at', r.now);
    p.step |= 1 << a.n; p.score = count(p.step); p.since = r.now; if (!lineIn(p.step)) return r.publish(g); p.finished = r.now; p.score += 3; r.finish(g, `${count(p.step)} photos and a full row`);
  },
};

export class BingoPlay implements Play {
  private off: (() => void) | null = null; private card: HTMLElement | null = null; private had: { owned: boolean; current: string } | null = null; private shown = ''; private best = new Map<string, number>();
  constructor(private k: Kit) {}
  begin() { if (this.k.me) this.arm(); this.off = this.k.g.events.on('photo', e => this.photo(e)); }
  mine(joined: boolean) { if (joined) this.arm(); else { this.disarm(); this.draw(); } }
  phase() { const { k } = this; if (!k.me) return; if (k.game.phase === 'play') { k.g.audio.play('countdown.go'); k.g.ui.big('Go'); } else if (k.game.phase === 'ready') k.g.ui.big('Photo bingo', 'Have a look at the card', 'info'); }
  rule() { return `Fill a row of the card with photos. ${PHOTO}`; }
  /** The camera is lent for the game to those who have none. */
  private arm() { const g = this.k.g.gadgets; if (!this.had) this.had = { owned: g.owned.camera !== undefined, current: g.current }; if (!this.had.owned) g.give('camera'); g.select('camera'); }
  private disarm() { const h = this.had, g = this.k.g.gadgets; if (!h) return; this.had = null; g.select(h.current === 'camera' && !h.owned ? 'fists' : h.current); if (!h.owned) delete g.owned.camera; }
  private photo(e: { subjects: { kind: string; id: string; name: string; score: number }[] }) {
    const { k } = this, me = k.me, g = k.game; if (!me || g.phase !== 'play') return; let hit = false; g.cells.forEach((c, i) => { if (me.step & (1 << i) || !e.subjects.some(s => s.score >= BINGO.least && fits(c, s))) return; hit = true; k.act('found', '', i); }); if (hit) k.g.audio.play('collect');
  }
  tick() {
    const { k } = this, me = k.me, g = k.game; if (!me) return; const n = count(me.step), lead = Math.max(0, ...k.others(() => true).map(id => count(g.players[id].step))); k.stat(g.phase === 'ready' ? 'Get ready' : `${n} of ${g.cells.length} found${lead ? `, best rival ${lead}` : ''}`, k.clock(), n / g.cells.length, g.phase === 'play' && k.left < 60);
    for (const id of k.others(() => true)) { const c = count(g.players[id].step), was = this.best.get(id) ?? 0; this.best.set(id, c); if (c > was && lineSoon(g.players[id].step) && !this.warned.has(id)) { this.warned.add(id); k.g.ui.notify(`${k.name(id)} needs only one more photo.`); } } this.draw();
  }
  private warned = new Set<string>();
  /** The card itself, in a browser. */
  private draw() {
    if (typeof document === 'undefined') return; const { k } = this, me = k.me, g: NetGame = k.game; if (!me) { this.card?.remove(); this.card = null; this.shown = ''; return; } const key = `${g.id}${me.step}`; if (key === this.shown) return; this.shown = key;
    const el = (tag: string, css: string, text = '') => { const e = document.createElement(tag); e.style.cssText = css; e.textContent = text; return e; }; if (!this.card) { this.card = el('section', 'position:fixed;right:16px;top:36%;width:clamp(180px,23vw,270px);padding:8px;border-radius:8px;background:var(--panel);border:1px solid var(--line);color:var(--cream);font:500 12.5px/1.2 var(--sans);display:grid;grid-template-columns:repeat(3,1fr);gap:4px;pointer-events:none;z-index:3'); this.card.className = 'net-card'; this.card.setAttribute('aria-label', 'Bingo card'); (document.getElementById('ui') ?? document.body).append(this.card); }
    this.card.replaceChildren(...g.cells.map((c, i) => { const got = !!(me.step & (1 << i)), e = el('span', `display:grid;place-items:center;text-align:center;min-height:46px;padding:4px;border-radius:5px;overflow:hidden;${got ? 'background:var(--gold);color:var(--ink)' : 'background:rgb(247 241 227/.09)'}`, c.label); e.setAttribute('aria-label', `${c.label}, ${got ? 'found' : 'missing'}`); return e; }));
  }
  end() { this.off?.(); this.disarm(); this.card?.remove(); this.card = null; }
}
/** One cell short of a line. */
export const lineSoon = (bits: number) => LINES.some(l => l.filter(i => bits & (1 << i)).length === 2);
