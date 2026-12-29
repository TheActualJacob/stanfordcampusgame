import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { PartyGame } from '../api';
import type { Best } from '../logic/album';
import { clean, clock, distance } from '../logic/format';
import { count, golfTotals, notFree, partyFromNet, toPar } from '../logic/play';
import { useEnv, useSignal, useTick } from '../menus/host';
import { Btn, Icon, Rows, Tabs } from '../menus/kit';
import { Empty } from './apps';
import { Pictures } from './pictures';

/** Phone apps for things to do. Each appears only once some system provides its data (see api.ts). */
const Head = ({ n, of, children }: { n: number; of?: number; children: ComponentChildren }) => <p class="big num">{n}<small>{of ? `of ${of} ` : ''}{children}</small></p>;

function Picture({ id, alt }: { id: number; alt: string }) {
  const { core } = useEnv(), [url, set] = useState<string | null>(null); useSignal(core.changed);
  useEffect(() => { let on = true; void Pictures.url(id).then(u => on && set(u)); return () => { on = false; }; });
  return url ? <img src={url} alt={alt} draggable={false} /> : <i class="nopic"><Icon n="picture" /></i>;
}

type Subject = { id: string; name: string; hint?: string; kind?: string };
const KINDS: Record<string, string> = { landmark: 'Places', vehicle: 'Vehicles', animal: 'Animals', sky: 'Sky', person: 'People', friend: 'Friends', thing: 'Odds and ends' };
/** Missing subjects under a heading per kind, when the camera tells the kinds apart. */
function byKind(l: Subject[]): [string, Subject[]][] { const m = new Map<string, Subject[]>(); for (const s of l) { const k = s.kind ? KINDS[s.kind] ?? KINDS.thing : ''; m.get(k)?.push(s) ?? m.set(k, [s]); } return [...m]; }

export function AlbumApp() {
  const { g, core } = useEnv(), a = core.album, known = useMemo(() => g.gadgets.photo?.list() ?? [], []), all = core.feeds.get('album')?.subjects ?? known, [tab, setTab] = useState<'best' | 'missing' | 'all'>(Object.keys(a.best).length || all.length ? 'best' : 'all'), [open, setOpen] = useState<number | null>(null); useTick(2000); useSignal(core.changed);
  const best = Object.entries(a.best).sort((x, y) => y[1].score - x[1].score) as [string, Best][], missing = a.missing(all), shot = open === null ? null : a.shots.find(s => s.id === open);
  if (shot) {
    const save = async () => { const b = await Pictures.blob(shot.id); if (!b) return; const l = document.createElement('a'); l.href = URL.createObjectURL(b); l.download = `farm-run-${shot.id}.jpg`; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 4000); }, prized = best.some(([, b]) => b.shot === shot.id);
    return <div class="scroll album"><Btn first kind="row" icon="left" onClick={() => setOpen(null)}>All photos</Btn><figure class="onephoto"><Picture id={shot.id} alt={shot.names.join(', ') || 'Photo'} /><figcaption><strong>{shot.names.join(', ') || 'Campus'}</strong><small class="num">{[shot.score === undefined ? '' : `${Math.round(shot.score)} points`, clock(shot.tod)].filter(Boolean).join(', ')}</small></figcaption></figure>
      <div class="pair"><Btn onClick={() => void save()}>Save a copy</Btn>{!prized && <Btn onClick={() => { a.remove(shot.id); void Pictures.remove(shot.id); setOpen(null); core.changed.emit(); }}>Delete</Btn>}</div>{prized && <p class="muted pad">Your best photo of this, so it stays.</p>}</div>;
  }
  const tabs = [...(all.length || best.length ? [{ id: 'best' as const, name: 'Best' }] : []), ...(all.length ? [{ id: 'missing' as const, name: 'Missing' }] : []), { id: 'all' as const, name: 'All photos' }];
  const tile = (key: string | number, id: number, name: string, score?: number) => <button type="button" class="photo-tile" key={key} aria-label={`${name}${score === undefined ? '' : `, ${Math.round(score)} points`}`} onClick={() => a.shots.some(s => s.id === id) && setOpen(id)}><Picture id={id} alt="" /><span>{name}</span>{score !== undefined && <b class="num">{Math.round(score)}</b>}</button>;
  return <div class="scroll album">{(all.length > 0 || best.length > 0) && <Head n={best.length} of={all.length || undefined}>subjects found</Head>}{tabs.length > 1 && <Tabs<'best' | 'missing' | 'all'> list={tabs} value={tab} onChange={v => setTab(v)} />}
    {tab === 'best' && (best.length ? <Rows of="div" cls="photos" per={4}>{best.map(([k, b]) => tile(k, b.shot, b.name, b.score))}</Rows> : <Empty icon="camera">Nothing yet. Point the camera at something worth keeping.</Empty>)}
    {tab === 'missing' && (missing.length ? <Rows cls="ticks">{byKind(missing).flatMap(([k, l]) => [...(k ? [<li class="head" key={'h' + k}><h3>{k}</h3></li>] : []), ...l.map(s => <li key={s.id}><i /><div><strong>{clean(s.name, 60)}</strong>{s.hint && <small>{clean(s.hint, 120)}</small>}</div></li>)])}</Rows> : <Empty icon="trophy">You have photographed everything. Go outside, or stay in, you have earned it.</Empty>)}
    {tab === 'all' && (a.shots.length ? <Rows of="div" cls="photos" per={4}>{a.shots.map(s => tile(s.id, s.id, s.names[0] ?? clock(s.tod), s.score))}</Rows> : <Empty icon="camera">No photos yet.</Empty>)}</div>;
}

export function GolfApp() {
  const { g, core } = useEnv(), route = (p: { x: number; z: number }, n: string) => { core.setWaypoint(p); core.notices.push(`Route set to ${n}`, { icon: 'pin' }); core.sound('ui_waypoint'); }; useTick(700); const c = core.feeds.get('golf');
  if (!c?.holes?.length) return <Empty icon="disc">No round to show.</Empty>; const t = golfTotals(c), next = c.holes[c.hole];
  return <div class="scroll golf"><div class="activejob"><small>{clean(c.course, 40)}</small><strong>{next ? `Hole ${c.hole + 1}, par ${next.par}` : 'Between rounds'}</strong>{(next?.metres || c.wind) && <p>{[next?.metres ? distance(next.metres, g.settings.metric) : '', c.wind ? clean(c.wind, 40) : ''].filter(Boolean).join(', ')}</p>}{next?.pos && <Btn icon="pin" onClick={() => route(next.pos!, `hole ${c.hole + 1}`)}>Show the way</Btn>}</div>
    <div class="cardwrap"><table class="golfcard"><thead><tr><th scope="col">Hole</th><th scope="col">Par</th>{c.players.map((p, i) => <th scope="col" key={i}>{clean(p.name, 10) || 'Player'}</th>)}</tr></thead><tbody>
      {c.holes.map((h, i) => <tr key={i} class={i === c.hole ? 'now' : ''}><th scope="row">{i + 1}</th><td>{h.par}</td>{c.players.map((p, k) => { const n = p.throws[i]; return <td key={k} class={typeof n === 'number' ? (n < h.par ? 'birdie' : n > h.par ? 'bogey' : '') : ''}>{typeof n === 'number' ? n : ''}</td>; })}</tr>)}
    </tbody><tfoot><tr><th scope="row">Total</th><td>{t.par}</td>{t.players.map((p, i) => <td key={i}>{p.throws || ''}{p.throws ? <small> {toPar(p.diff)}</small> : null}</td>)}</tr></tfoot></table></div>{c.best ? <p class="muted pad">Best round so far: {c.best}</p> : null}</div>;
}

export function PranksApp() {
  const { g, core } = useEnv(); useTick(1000); const items = core.feeds.get('pranks')?.items ?? [], done = items.filter(i => i.done).length;
  return <div class="scroll"><Head n={done} of={items.length}>done</Head><p class="muted pad">Nobody hurt, nothing broken. Tidy up afterwards for the bonus.</p><Rows cls="ticks">{items.map(i => <li key={i.id} class={i.done ? 'done' : ''}><i>{i.done && <Icon n="check" />}</i><div><strong>{clean(i.name, 60)}</strong><small>{i.done ? (i.tidied ? 'Done and tidied up' : 'Done, but not tidied up yet') : clean(i.hint, 120)}</small></div>{i.pos && !(i.done && i.tidied) && <Btn icon="pin" label={`Route to ${clean(i.name, 60)}`} onClick={() => { core.setWaypoint(i.pos!); core.sound('ui_waypoint'); }}>{distance(Math.hypot(i.pos.x - g.player.pos.x, i.pos.z - g.player.pos.z), g.settings.metric)}</Btn>}</li>)}</Rows></div>;
}

export function CollectionsApp() {
  const { core } = useEnv(), [open, setOpen] = useState<string | null>(null); useTick(1500); const sets = core.feeds.get('collections')?.sets ?? [], s = sets.find(q => q.id === open);
  if (s) return <div class="scroll"><Btn first kind="row" icon="left" onClick={() => setOpen(null)}>All collections</Btn><Head n={count(s)} of={s.items.length}>{clean(s.name, 30).toLowerCase()}</Head><Rows cls="ticks">{s.items.map(i => <li key={i.id} class={i.got ? 'done' : ''}><i>{i.got && <Icon n="check" />}</i><div><strong>{i.got || !i.hint ? clean(i.name, 60) : 'Not found yet'}</strong>{!i.got && i.hint && <small>{clean(i.hint, 120)}</small>}</div></li>)}</Rows></div>;
  return <div class="scroll">{sets.map((q, i) => <Btn key={q.id} first={i === 0} kind="row" icon={q.icon ?? 'grid'} right={<span class="num">{count(q)} of {q.items.length}</span>} onClick={() => setOpen(q.id)}>{clean(q.name, 40)}</Btn>)}</div>;
}

export function PartyApp({ toLobby, close }: { toLobby(): void; close(): void }) {
  const { g, core } = useEnv(), n = g.net, feed = core.feeds.get('party'); useTick(500);
  const own = partyFromNet(n, id => clean(n.players.get(id)?.name, 20) || 'Player'), games: PartyGame[] = [...(feed?.games ?? []), ...own.games], live = games.filter(q => q.state !== 'idle'), idle = games.filter(q => q.state === 'idle'), here = Math.max(1, n.players.size), from = (q: PartyGame) => (own.games.includes(q) ? own : feed!), why = notFree(g);
  // The game takes over the player when it begins: put the phone away.
  const playing = live.some(q => q.party && q.joined && q.state === 'running'), was = useRef(playing); useEffect(() => { if (playing && !was.current) close(); was.current = playing; }, [playing]);
  if (!n.active) return <div class="scroll"><div class="emptybox"><Icon n="party" /><p>Party games are for two or more. Open a session and send a friend the code.</p><Btn first kind="primary" onClick={toLobby}>Play with friends</Btn></div>{idle.length > 0 && <ul class="party">{idle.map(q => <li key={q.id}><Icon n={q.icon ?? 'party'} /><div><strong>{clean(q.name, 40)}</strong>{q.desc && <small>{clean(q.desc, 140)}</small>}</div></li>)}</ul>}</div>;
  const now = (q: PartyGame) => <li key={q.id} class="live"><Icon n={q.icon ?? 'party'} /><div><strong>{clean(q.name, 40)}</strong><small>{q.state === 'lobby' ? (q.startsIn !== undefined ? `Starts in ${q.startsIn} s` : 'Starting soon') : 'Playing now'}{q.players?.length ? `. ${q.players.map(p => clean(p, 16)).slice(0, 6).join(', ')}${q.players.length > 6 ? ` and ${q.players.length - 6} more` : ''}` : ''}</small>
    <div class="pair">{q.joined ? <Btn onClick={() => from(q).leave(q.id)}>Leave</Btn> : <Btn kind="primary" disabled={!!q.party && !!why} onClick={() => from(q).join(q.id)}>Join</Btn>}{q.boss && q.state === 'lobby' && (q.players?.length ?? 0) > 1 && from(q).go && <Btn kind="primary" onClick={() => from(q).go!(q.id)}>Start now</Btn>}{q.boss && from(q).cancel && <Btn onClick={() => from(q).cancel!(q.id)}>Call it off</Btn>}</div></div></li>;
  const later = (q: PartyGame) => { const short = Math.max(0, (q.min ?? 2) - here), no = short ? `Needs ${short} more` : q.party && why ? why : ''; return <li key={q.id}><Icon n={q.icon ?? 'party'} /><div><strong>{clean(q.name, 40)}</strong><small>{no || clean(q.desc, 140)}</small></div><Btn disabled={!!no} onClick={() => from(q).start(q.id)}>Open</Btn></li>; };
  return <div class="scroll">{live.length > 0 && <section><h3>Going on now</h3><ul class="party">{live.map(now)}</ul></section>}{idle.length > 0 && <section><h3>Open a game</h3><ul class="party">{idle.map(later)}</ul></section>}<p class="muted pad">{here === 1 ? 'You are the only one here so far.' : `${here} of you are here.`} Everybody joins by choice.</p></div>;
}
