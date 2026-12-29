import type { ComponentType } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { clock } from '../logic/format';
import type { Screens } from '../menus/screens';
import { useEnv, useSignal, useTick } from '../menus/host';
import { Icon, useGrow } from '../menus/kit';
import { AlbumApp, CollectionsApp, GolfApp, PartyApp, PranksApp } from './play';
import type { FeedId } from '../api';
import { Active, Contacts, Deliveries, External, Garage, Jobs, LastVehicle, MessagesApp, Radio, Stats } from './apps';

interface Built { id: string; name: string; icon: string; tint: string; view?: ComponentType; go?: 'photo' | 'multiplayer' | 'settings' | 'map'; /** Hidden until this feed has something to show. */ needs?: FeedId }
const APPS: Built[] = [
  { id: 'contacts', name: 'Contacts', icon: 'person', tint: '#8c1515', view: Contacts }, { id: 'messages', name: 'Messages', icon: 'chat', tint: '#175e54', view: MessagesApp }, { id: 'jobs', name: 'Jobs', icon: 'star', tint: '#a8721c', view: Jobs },
  { id: 'deliveries', name: 'Deliveries', icon: 'box', tint: '#5d6b2c', view: Deliveries }, { id: 'map', name: 'Map', icon: 'map', tint: '#2f5a6b', go: 'map' }, { id: 'camera', name: 'Camera', icon: 'camera', tint: '#4b4038', go: 'photo' },
  { id: 'radio', name: 'Radio', icon: 'radio', tint: '#b5523b', view: Radio }, { id: 'garage', name: 'Garage', icon: 'garage', tint: '#5e4a7a', view: Garage }, { id: 'multiplayer', name: 'Friends', icon: 'people', tint: '#2b6b78', go: 'multiplayer' },
  { id: 'album', name: 'Album', icon: 'picture', tint: '#8a5a2b', view: AlbumApp, needs: 'album' }, { id: 'golf', name: 'Disc golf', icon: 'disc', tint: '#3f6b3a', view: GolfApp, needs: 'golf' }, { id: 'pranks', name: 'Pranks', icon: 'duck', tint: '#b08a1e', view: PranksApp, needs: 'pranks' },
  { id: 'collections', name: 'Collections', icon: 'grid', tint: '#6a4a6f', view: CollectionsApp, needs: 'collections' }, { id: 'party', name: 'Party games', icon: 'party', tint: '#a34466', needs: 'party' },
  { id: 'stats', name: 'Stats', icon: 'stats', tint: '#7a5a2e', view: Stats }, { id: 'settings', name: 'Settings', icon: 'gear', tint: '#4b4038', go: 'settings' },
];
/** Gameplay brings its own jobs and garage. They take the place of the built-in ones, under the built-in name, instead of standing beside them. */
const TAKES: Record<string, string> = { 'gp-jobs': 'jobs', 'gp-garage': 'garage' };
/** Net's own app is a button that leads to its menu. The party screen here shows the same games, with who is in and when they start. */
const DOOR = 'net-play';
export interface PhoneNav { back(): boolean }

export function Phone({ s, start, nav }: { s: Screens; start?: string; nav: PhoneNav }) {
  const { g, core, host, close } = useEnv(), [app, setApp] = useState<string | null>(start ?? null), body = useRef<HTMLDivElement>(null), last = useRef<string | null>(null); useTick(1000); useSignal(core.changed); useSignal(core.messages.changed);
  nav.back = () => { if (!app || app === start) return false; setApp(null); return true; };
  /* Opens empty, then fills over the next frames. */ const extras = core.apps.size, shown = useGrow(APPS.length + extras, 3, 0), filled = shown > 0;
  // The header changes at once, the app's own screen comes a frame later: two small steps instead of one big one.
  const [live, setLive] = useState<string | null>(null); useEffect(() => { if (live === app) return; if (!app) { setLive(null); return; } const id = requestAnimationFrame(() => setLive(app)); return () => cancelAnimationFrame(id); }, [app, live]);
  useEffect(() => { if (!filled || live !== app) return; const el = body.current!; if (app) { last.current = app; host.nav.first(el); if (!el.contains(document.activeElement)) (el.closest('.phone')!.querySelector('.bar button') as HTMLElement | null)?.focus(); } else ((last.current && el.querySelector<HTMLElement>(`[data-app="${CSS.escape(last.current)}"]`)) || el.querySelector<HTMLElement>('.home button'))?.focus({ preventScroll: true }); }, [app, filled, live]);
  const taken = new Map([...core.apps.values()].filter(a => TAKES[a.id]).map(a => [TAKES[a.id], a])), extra = [...core.apps.values()].filter(a => !TAKES[a.id] && a.id !== DOOR), there = (f: FeedId) => !!core.feeds.get(f) || (f === 'album' && (core.album.shots.length > 0 || !!g.gadgets.photo)) || (f === 'party' && (!!g.net.games || core.apps.has(DOOR))), built = APPS.filter(a => !core.apps.has(a.id) && (!a.needs || there(a.needs)) && !(a.id === 'deliveries' && taken.has('jobs'))), home = [...built.map(a => ({ id: a.id, name: a.name, icon: a.icon, tint: a.tint })), ...extra.map(a => ({ id: a.id, name: a.name, icon: a.icon, tint: APPS.find(b => b.id === a.id)?.tint ?? '#6b4a3a' }))];
  const open = (id: string) => { core.sound('ui_ok'); const b = built.find(q => q.id === id); if (b?.go) { if (b.go === 'photo') { close(); s.open('photo'); } else if (b.go === 'map') { close(); s.open('map'); } else s.open(b.go); return; } setApp(id); };
  const cur = home.find(a => a.id === app), ext = live && live === app ? core.apps.get(live) ?? taken.get(live) : undefined, over = ext && taken.get(live!) === ext ? { jobs: <Active />, garage: <LastVehicle /> }[live!] : null, View = live === app ? built.find(a => a.id === live)?.view : undefined, unread = core.messages.unread;
  return <div class="phone"><div class="screen"><div class="status"><span class="num">{clock(g.env.tod)}</span><span>{core.zone}</span></div>
    {cur && <div class="bar"><button type="button" aria-label="Home" onClick={() => setApp(null)}><Icon n="left" /></button><h2>{cur.name}</h2></div>}
    <div class="view" ref={body}>{ext ? <External key={ext.id} app={ext} head={over} /> : live === 'party' && cur ? <PartyApp toLobby={() => s.open('multiplayer')}/> : View ? <View key={app!} /> : null}
      {/* Stays in place behind an open app, so going back costs nothing. */}<div class="home" hidden={!!cur}><h1>{g.settings.name ? `Hello, ${g.settings.name}` : 'Hello'}</h1><div class="grid">{home.slice(0, shown).map(a => <button type="button" class="app" key={a.id} data-app={a.id} onClick={() => open(a.id)}><i style={{ background: a.tint }}><Icon n={a.icon} />{a.id === 'messages' && unread > 0 && <b class="badge num">{unread}</b>}</i><span>{a.name}</span></button>)}</div></div></div>
    <button type="button" class="homebar" aria-label="Put the phone away" onClick={() => (app ? setApp(null) : close())}><i /></button></div></div>;
}
