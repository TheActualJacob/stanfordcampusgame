/** Phone apps: jobs and missions, today's challenges, and the garage valet. Plain DOM, text only, restyled freely by the UI. */
import type { Goals } from './economy/goal';
import { KIT } from './economy/kit';
import { money } from './economy/model';
import type { Kit } from './engine/scene';
import { MEDALS, type MissionEngine } from './engine/missions';
import type { ScriptDef } from './engine/types';
import type { Daily } from './activities/daily';
import type { Finds } from './activities/finds';
import { VALET_FEE, type Garage } from './town/garage';
import type { Homes } from './town/homes';
import type { Shops } from './town/shops';
import { dist, PLACES } from './places';
import type { Regulars } from './activities/regulars';
import { REGULARS } from './story/regulars';
import { LIFT, type Lift } from './town/lift';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string, ...kids: Node[]) => { const e = document.createElement(tag); e.className = cls; if (text !== undefined) e.textContent = text; e.append(...kids); return e; };
const row = (title: string, sub: string, right: string, use?: () => void) => { const e = el(use ? 'button' : 'div', 'gp-row', undefined, el('span', 'gp-row-title', title), el('span', 'gp-row-right', right), el('small', 'gp-row-sub', sub)); Object.assign(e.style, { display: 'grid', gridTemplateColumns: '1fr auto', gap: '2px 10px', width: '100%', textAlign: 'left', padding: '10px 4px', font: 'inherit', color: 'inherit', background: 'none', border: '0', borderBottom: '1px solid var(--line, rgb(255 255 255 / .16))', cursor: use ? 'pointer' : 'default' }); (e.children[2] as HTMLElement).style.cssText = 'grid-column:1/-1;opacity:.75'; if (use) e.addEventListener('click', use); return e; };
const KIND: Record<ScriptDef['kind'], string> = { story: 'Story', delivery: 'Deliveries', side: 'Jobs', race: 'Races and trials', activity: 'Things to do' };

export function installPhone(kit: Kit, engine: MissionEngine, garage: Garage, homes: Homes, daily: Daily, finds: Finds, lift: Lift, goals: Goals, shops: Shops, regulars: Regulars) {
  const { g, state } = kit, far = (d: ScriptDef) => { const m = dist(g.player.pos, d.at()); return m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`; };
  const app = (id: string, name: string, icon: string, draw: (root: HTMLElement, again: () => void) => void) => g.ui.phoneApp({ id, name, icon, render(root) { const again = () => { root.replaceChildren(); draw(root, again); }; again(); return () => root.replaceChildren(); } });
  app('gp-jobs', 'Farm Run', 'delivery', (root, again) => {
    const run = engine.run; if (run) root.append(row(`Stop ${run.def.name}`, 'You can start it again later', '', () => { engine.abort('You called it off'); again(); })); else if (engine.canRetry) root.append(row('Retry the last mission', 'From the checkpoint', '', () => { engine.retry(); again(); }));
    if (!run) for (const d of lift.places) root.append(row(`Lift to ${d.kind === 'story' ? d.giver : d.name}`, lift.no ?? 'Lorraine goes past there anyway', money(LIFT.fare), () => { void lift.ride(d).then(ok => { if (ok) again(); }); }));
    for (const kind of ['story', 'delivery', 'side', 'activity', 'race'] as const) {
      const all = [...engine.defs.values()].filter(d => d.kind === kind && !d.unlisted && !d.group && engine.unlocked(d)), open = all.filter(d => kind !== 'story' || !engine.done(d.id)), old = kind === 'story' ? all.filter(d => engine.done(d.id)) : []; if (!all.length) continue; root.append(el('h3', 'gp-head', KIND[kind]));
      for (const d of open) { const rec = state.d.done[d.id]; root.append(row(d.name, d.blurb, rec?.medal ? MEDALS[rec.medal] : far(d), () => { const p = d.at(); g.ui.setWaypoint({ x: p.x, z: p.z }); g.ui.notify(`Waypoint set: ${d.name}`, { icon: 'map' }); })); }
      for (const d of old) { const rec = state.d.done[d.id]; root.append(row(d.name, 'Play again for a better medal', rec?.medal ? MEDALS[rec.medal] : 'Done', () => { if (!engine.run) void g.player.teleport(d.at().x, d.at().z).then(() => engine.start(d.id)); })); }
    }
  });
  // The first thing one looks for: what am I saving for, and how far is it?
  app('gp-goal', 'Savings', 'cash', (root, again) => {
    const q = goals.now, c = g.economy.cash, thumb = (pic: string | undefined, big: boolean) => { const i = el('img', 'gp-pic') as HTMLImageElement; Object.assign(i.style, { width: big ? '100%' : '64px', aspectRatio: big ? '16/9' : '4/3', objectFit: 'cover', borderRadius: big ? '14px' : '8px', display: 'block', background: 'rgb(247 241 227 / .08)' }); i.alt = ''; i.loading = 'lazy'; if (pic) i.src = g.assets.url(`assets/gameplay/goals/${pic}.webp`); i.onerror = () => i.remove(); return i; };
    if (q) { const bar = el('div', 'gp-bar'), fill = el('i', ''); Object.assign(bar.style, { height: '12px', borderRadius: '6px', background: 'rgb(247 241 227 / .14)', overflow: 'hidden', margin: '10px 0 6px' }); Object.assign(fill.style, { display: 'block', height: '100%', width: `${Math.round(goals.share * 100)}%`, background: 'var(--gold)', borderRadius: '6px' }); bar.append(fill); if (q.pic) root.append(thumb(q.pic, true));
      root.append(el('h3', 'gp-head', q.name), bar, el('p', 'gp-note', c >= q.price ? `You can afford it. It is at ${q.shop}.` : `${money(c)} of ${money(q.price)}. ${money(q.price - c)} to go.`)); if (q.at) root.append(row(`Show me the way to ${q.shop}`, c >= q.price ? 'They are open' : 'Looking is free', '', () => { goals.route(); again(); })); }
    else root.append(el('p', 'gp-note', 'You are not saving for anything. That is allowed.'));
    const l = goals.suggest(); if (l.length) root.append(el('h3', 'gp-head', q ? 'Save for something else' : 'Worth saving for')); for (const w of l) root.append(row(w.name, `At ${w.shop}. Any price tag in a shop can be your goal`, money(w.price), () => { goals.set(w.id); again(); }));
    root.append(el('h3', 'gp-head', 'Courier kit')); for (const k of KIT) { const mine = g.economy.owned.has('kit:' + k.id); root.append(row(k.name, k.desc, mine ? 'Yours' : money(k.price), mine ? undefined : () => { if (c < k.price) g.ui.notify(`${money(k.price - c)} short`, { icon: 'cash' }); else shops.buyKit(k.id); again(); })); }
  });
  app('gp-people', 'Regulars', 'person', root => {
    const n = regulars.now, mine = REGULARS.filter(r => regulars.known(r.id)); if (n) { root.append(el('h3', 'gp-head', `${n.r.name} is waiting`), el('p', 'gp-note', `"${n.b.ask}"`), row(`Fetch ${n.b.item}`, `At ${PLACES[n.b.from].name}`, far(engine.defs.get('regular')!), () => { const p = engine.defs.get('regular')!.at(); g.ui.setWaypoint({ x: p.x, z: p.z }); g.ui.notify(`Waypoint set: ${n.b.item}`, { icon: 'map' }); })); }
    root.append(el('h3', 'gp-head', 'People who know your name')); if (!mine.length) root.append(el('p', 'gp-note', 'Nobody yet. Deliver something to somebody twice.'));
    for (const r of mine) { const k = regulars.count(r.id), w = regulars.whereabouts(r); root.append(row(r.name, `${r.what}${w.haunt ? `. Now at ${PLACES[w.haunt.at].name}` : ''}`, regulars.finished(r) ? 'A friend' : `${k} of ${r.beats.length}`, () => { g.ui.setWaypoint({ x: w.at.x, z: w.at.z }); g.ui.notify(`Waypoint set: ${r.name}`, { icon: 'map' }); })); }
    const left = REGULARS.length - mine.length; if (left) root.append(el('p', 'gp-note', left === 1 ? 'One more person you have not met.' : `${left} more people you have not met. Somebody will send you to them.`));
  });
  app('gp-today', 'Today', 'daily', root => {
    root.append(el('h3', 'gp-head', `Challenges, streak ${daily.state.streak}`)); daily.list.forEach((c, i) => root.append(row(c.text, daily.state.claimed[i] ? 'Done' : `${Math.floor(daily.state.progress[i])} of ${c.goal}`, money(c.cash)))); root.append(el('h3', 'gp-head', 'Found so far'));
    for (const [k, label, n] of [['acorn', 'Golden acorns', finds.acorns.length], ['photo', 'Photo spots', finds.photos.length], ['fountain', 'Fountains hopped', finds.fountains.length]] as const) root.append(row(label, '', `${state.found(k).length} of ${n}`)); const next = finds.acorns.find(a => !state.found('acorn').includes(a.id)); if (next) root.append(row('Acorn rumour', `Fen saw something near ${next.hint}`, ''));
    root.append(el('h3', 'gp-head', 'Books'), row('Courier rating', 'Good orders raise it, ruined ones lower it', state.d.rating.toFixed(1)), row('Rent and takings', 'Paid four times a day', `${money(homes.perDay)} a day`), row('Progress', '', `${Math.round(engine.progress * 100)}%`));
  });
  app('gp-garage', 'Valet', 'vehicle', (root, again) => { root.append(el('p', 'gp-note', `Gus brings your vehicle to the nearest kerb for ${money(VALET_FEE)}. He does not explain how.`)); if (!garage.list.length) root.append(row('Nothing stored', 'Buy or store a vehicle at a home first', '')); for (const q of garage.list) { const fix = garage.recovery(q); root.append(row(g.vehicles.specs[q.spec]?.name ?? q.spec, fix ? 'Broken down. Includes the tow and repair' : `Condition ${Math.round(q.health * 100)}%`, money(VALET_FEE + fix), () => { g.ui.notify(engine.run?.def.kind === 'story' ? 'Not during a mission' : garage.order(q.uid, VALET_FEE), { icon: 'vehicle' }); again(); })); } });
}
