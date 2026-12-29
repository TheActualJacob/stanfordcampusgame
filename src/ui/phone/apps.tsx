import { useEffect, useRef, useState } from 'preact/hooks';
import type { MissionInfo } from '../../core/types';
import type { PhoneApp } from '../core';
import { cash, clock, distance, duration, humanise, initials } from '../logic/format';
import { statName } from '../logic/words';
import { useEnv, useSignal, useTick } from '../menus/host';
import { Btn, Icon, Slider } from '../menus/kit';
import { setSetting } from '../logic/settings';

const KIND: Record<MissionInfo['kind'], { name: string; icon: string }> = { story: { name: 'Story', icon: 'star' }, side: { name: 'Favours', icon: 'star' }, race: { name: 'Races', icon: 'flag' }, delivery: { name: 'Deliveries', icon: 'box' }, activity: { name: 'Activities', icon: 'ticket' } };
const away = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
function useRoute() { const { core, host } = useEnv(); return (p: { x: number; z: number }, name: string) => { core.setWaypoint(p); core.notices.push(`Route set to ${name}`, { icon: 'pin' }); core.sound('ui_waypoint'); host.core.changed.emit(); }; }

function JobRow({ m }: { m: MissionInfo }) {
  const { g } = useEnv(), route = useRoute(), on = g.missions.active?.id === m.id, isTime = m.kind === 'race';
  return <li class={`job ${on ? 'active' : ''} ${m.done ? 'done' : ''}`}><div><strong>{m.name}</strong><small>{[m.giver, m.done ? 'Done' : '', m.best ? `Best ${isTime ? duration(m.best) : cash(m.best)}` : ''].filter(Boolean).join(', ')}</small></div>
    {on ? <div class="pair"><Btn onClick={() => g.missions.abort('Called off')}>Call it off</Btn></div> : <div class="pair"><Btn icon="pin" onClick={() => route(m.pos, m.name)}>{distance(away(m.pos, g.player.pos), g.settings.metric)}</Btn></div>}</li>;
}
function Active() { const { g, core } = useEnv(), m = g.missions.active; if (!m) return null; return <div class="activejob"><small>Doing now</small><strong>{m.name}</strong>{core.objective && <p>{core.objective}</p>}<i class="meter" style={{ '--v': Math.max(0, Math.min(1, g.missions.progress || 0)) }} /></div>; }

export function Jobs() {
  const { g } = useEnv(); useTick(1000); const all = g.missions.list().filter(m => m.kind !== 'delivery' && (m.available || m.done || g.missions.active?.id === m.id)), kinds = (['story', 'side', 'race', 'activity'] as const).filter(k => all.some(m => m.kind === k));
  return <div class="scroll"><Active />{kinds.map(k => <section key={k}><h3>{KIND[k].name}</h3><ul class="jobs">{all.filter(m => m.kind === k).sort((a, b) => +a.done - +b.done || away(a.pos, g.player.pos) - away(b.pos, g.player.pos)).map(m => <JobRow key={m.id} m={m} />)}</ul></section>)}{!all.length && <Empty icon="star">No jobs yet. People will text you when they need something.</Empty>}</div>;
}
export function Deliveries() {
  const { g } = useEnv(); useTick(1000); const all = g.missions.list().filter(m => m.kind === 'delivery' && (m.available || m.done)), n = g.economy.stats.deliveries;
  return <div class="scroll"><Active />{n ? <p class="big num">{n}<small>{n === 1 ? 'delivery made' : 'deliveries made'}</small></p> : null}<ul class="jobs">{all.sort((a, b) => away(a.pos, g.player.pos) - away(b.pos, g.player.pos)).map(m => <JobRow key={m.id} m={m} />)}</ul>{!all.length && <Empty icon="box">No orders waiting. Check back around lunch.</Empty>}</div>;
}

export function Contacts() {
  const { g, core } = useEnv(), route = useRoute(), [who, setWho] = useState<string | null>(null); useTick(1500);
  const list = g.missions.list(), names = [...new Set([...list.filter(m => m.available || m.done).map(m => m.giver), ...core.messages.threads().map(t => t.from)])].filter(Boolean).sort((a, b) => a.localeCompare(b));
  if (who) { const open = list.filter(m => m.giver === who && m.available && !m.done), t = core.messages.threads().find(q => q.from === who); return <div class="scroll"><div class="person"><i class="face">{initials(who)}</i><strong>{who}</strong></div><Btn first kind="row" icon="left" onClick={() => setWho(null)}>All contacts</Btn>{open.map(m => <Btn key={m.id} kind="row" icon="pin" desc={m.name} right={distance(away(m.pos, g.player.pos), g.settings.metric)} onClick={() => route(m.pos, who)}>Meet</Btn>)}{!open.length && <p class="muted pad">Nothing to do for them right now.</p>}{t && <section><h3>Last message</h3><p class="bubble">{t.items[t.items.length - 1].text}</p></section>}</div>; }
  return <div class="scroll">{names.map((n, i) => <Btn key={n} first={i === 0} kind="row" onClick={() => setWho(n)} right={<Icon n="right" />}><i class="face">{initials(n)}</i>{n}</Btn>)}{!names.length && <Empty icon="person">You do not know anyone here yet.</Empty>}</div>;
}

export function MessagesApp() {
  const { core } = useEnv(), [from, setFrom] = useState<string | null>(null), end = useRef<HTMLDivElement>(null); useSignal(core.messages.changed); const threads = core.messages.threads(), t = threads.find(q => q.from === from);
  useEffect(() => { if (from) { core.messages.markRead(from); const s = end.current?.parentElement; if (s) s.scrollTop = s.scrollHeight; } }, [from, t?.items.length]);
  if (t) return <div class="scroll thread"><Btn first kind="row" icon="left" onClick={() => setFrom(null)}>{t.from}</Btn>{t.items.map((m, i) => <div class="msg" key={i}><p class="bubble">{m.text}</p><time>{clock(m.tod)}</time></div>)}<div ref={end} /></div>;
  return <div class="scroll">{threads.map((q, i) => <Btn key={q.from} first={i === 0} kind="row" onClick={() => setFrom(q.from)} desc={q.items[q.items.length - 1].text} right={q.unread ? <b class="badge num">{q.unread}</b> : <Icon n="right" />}><i class="face">{initials(q.from)}</i>{q.from}</Btn>)}{!threads.length && <Empty icon="chat">No messages.</Empty>}</div>;
}

export function Radio() {
  const { g } = useEnv(), a = g.audio; useTick(500); const set = (id: string | null) => { a.resume(); a.setStation(id); };
  return <div class="scroll">{a.stations.map((s, i) => <Btn key={s.id} first={i === 0} kind="row" icon={a.station === s.id ? 'sound' : 'radio'} on={a.station === s.id} desc={s.tagline} onClick={() => set(s.id)}>{s.name}</Btn>)}{a.stations.length > 0 ? <Btn kind="row" icon="cross" onClick={() => set(null)}>Radio off</Btn> : <Empty icon="radio">No stations in range.</Empty>}<Slider label="Volume" value={g.settings.volume.music} min={0} max={1} step={.05} format={v => `${Math.round(v * 100)}%`} onChange={v => setSetting(g, 'volume.music', v)} /></div>;
}

export function Garage() {
  const { g, core } = useEnv(), route = useRoute(); useTick(1500); const v = g.player.vehicle, last = core.lastVehicle, owned = [...g.economy.owned].map(id => g.vehicles.specs[id.replace(/^(vehicle|car|veh)[:_-]/, '')]).filter(Boolean);
  const Bars = ({ s }: { s: (typeof owned)[number] }) => <dl class="ratings">{(['speed', 'accel', 'handling'] as const).map(k => <div key={k}><dt>{{ speed: 'Speed', accel: 'Pull', handling: 'Handling' }[k]}</dt><dd><i class="meter" style={{ '--v': Math.max(0, Math.min(1, s.stats[k] / 10)) }} /></dd></div>)}</dl>;
  return <div class="scroll">{v ? <section><h3>Driving</h3><div class="carcard"><strong>{v.spec.name}</strong><small>Condition {Math.round(v.health * 100)}%</small><Bars s={v.spec} /></div></section> : last ? <section><h3>Last vehicle</h3><Btn first kind="row" icon="car" desc={distance(away(last, g.player.pos), g.settings.metric) + ' away'} right={<Icon n="pin" />} onClick={() => route(last, last.name)}>{last.name}</Btn></section> : null}
    {owned.length > 0 && <section><h3>Yours</h3>{owned.map(s => <div class="carcard" key={s.id}><strong>{s.name}</strong><small>{humanise(s.cls)}</small><Bars s={s} /></div>)}</section>}{!v && !last && !owned.length && <Empty icon="garage">You own no vehicles. Many are parked with great trust.</Empty>}</div>;
}

export function Stats() {
  const { g, core } = useEnv(); useTick(1000); const s = g.economy.stats, list = g.missions.list(), done = list.filter(m => m.done).length;
  const fmt = (k: string, v: number) => (/cash|money|earned|spent|income|tips/i.test(k) ? cash(v) : /dist|metres|meters|driven|walked/i.test(k) ? distance(v, g.settings.metric) : /time|seconds|played/i.test(k) ? duration(v) : Number.isInteger(v) ? v.toLocaleString('en-US') : v.toFixed(1));
  const rows: [string, string][] = [['Cash', cash(g.economy.cash)], ...(core.goodwill === null ? [] : [['Goodwill', `${Math.round(core.goodwill)} of 100`] as [string, string]]), ...(list.length ? [['Jobs done', `${done} of ${list.length}`] as [string, string]] : []), ...Object.entries(s).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)).flatMap(([k, v]) => { const n = statName(k); return n ? [[n, fmt(k, v)] as [string, string]] : []; }).sort(([a], [b]) => a.localeCompare(b))];
  return <div class="scroll"><dl class="stats">{rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd class="num">{b}</dd></div>)}</dl></div>;
}

/** An app supplied by another system. It draws plain DOM into its own root and may return a cleanup. */
export function External({ app }: { app: PhoneApp }) {
  const ref = useRef<HTMLDivElement>(null), [bad, setBad] = useState(false);
  useEffect(() => { const root = ref.current!; let stop: void | (() => void); try { stop = app.render(root); } catch (e) { console.error(`[ui] phone app ${app.id}`, e); setBad(true); } return () => { try { if (typeof stop === 'function') stop(); } catch (e) { console.error(`[ui] phone app ${app.id}`, e); } root.replaceChildren(); }; }, [app]);
  return <div class="scroll ext">{bad && <Empty icon="warning">This app is not working.</Empty>}<div ref={ref} /></div>;
}
export function Empty({ icon, children }: { icon: string; children: string }) { return <div class="emptybox"><Icon n={icon} /><p>{children}</p></div>; }
