/** The NetApi: hosting, joining, leaving, and what stays the same whether or not a game is running. */
import type { Game, NetApi, NetPlayer, System } from '../core/types';
import type { PartyKind } from './api';
import { makePlayerId, makeRoomCode, parseRoomCode, shareLink } from './code';
import { RULES } from './games/index';
import { PARTY } from './games/model';
import { People } from './people';
import { Running } from './running';
import { SharedClock } from './timeline';
import { pickTransport } from './transport/index';
import type { Transport } from './transport/types';
import { cleanName } from './wire';

const ICONS: Record<PartyKind, string> = { ball: 'target', flag: 'flag', hide: 'mask', freeze: 'hourglass', relay: 'bag', bingo: 'camera' };
/** The phone app: one button that leads to the games, or to the multiplayer screen while nobody is there to play with. */
function playApp(g: Game, root: HTMLElement, open: () => void) {
  const online = g.net.active, text = document.createElement('p'), button = document.createElement('button'); text.style.margin = '4px 0 14px'; button.type = 'button'; button.style.cssText = 'width:100%;padding:12px 14px;border:1px solid var(--line);border-radius:8px;background:var(--cardinal);color:var(--cream);font:650 16px/1.2 var(--sans)';
  text.textContent = online ? 'Pick a game. Everybody in your session is asked to join.' : 'Freeze tag and other games for two to twelve players. Invite friends first.'; button.textContent = online ? 'Choose a game' : 'Invite friends'; button.addEventListener('click', open); root.append(text, button); return () => root.replaceChildren();
}

export interface NetOptions { /** Default: by URL and env, see transport/index.ts */ transport?: () => Transport; /** ms, monotonic. Default performance.now(); tests pass simulated time. */ clock?: () => number }

export function createNet(g: Game, o: NetOptions = {}): System & { running(): Running | null } {
  const local = o.clock ?? (() => performance.now()), selfId = makePlayerId(), clock = new SharedClock(local), handlers = new Map<string, Set<(d: unknown, from: string) => void>>(), players = new Map<string, NetPlayer>(), guest = `Player ${10 + Math.floor(Math.random() * 90)}`;
  let run: Running | null = null, joining: { code: string; promise: Promise<void> } | null = null, givenName = '', lastFrame = local(), hiddenAt = 0, timer: ReturnType<typeof setInterval> | null = null;
  const name = () => cleanName(givenName || g.settings.name, guest), people = new People(g, id => players.get(id)?.name ?? 'Somebody');

  const api: NetApi = {
    active: false, selfId, isHost: true, room: null, status: 'offline', players, error: null,
    now: () => clock.now(),
    async host(opt = {}) { api.leave(); givenName = opt.name ?? ''; const code = parseRoomCode(g.params.get('host')) ?? makeRoomCode(); await open(code, true); return code; },
    join(code) {
      const c = parseRoomCode(code); if (!c) { api.error = 'That is not a valid room code.'; return Promise.reject(new Error(api.error)); }
      if (joining?.code === c && run) return joining.promise; // the lobby and a share link may both ask
      api.leave(); const promise = open(c, false); joining = { code: c, promise }; return promise;
    },
    leave() { if (run) shut(null); },
    send(type, data, to) { run?.sendApp(type, data, to); },
    on(type, cb) { let s = handlers.get(type); if (!s) handlers.set(type, (s = new Set())); s.add(cb); return () => { s.delete(cb); }; },
    chat(text) { if (run && api.active) run.chat(String(text)); },
    link: () => (api.room ? shareLink(api.room, g.params) : null),
    people: people.api(),
    get inParty() { return !!run && api.active && run.party.playing; },
    get games() { return run && api.active ? run.gamesApi : undefined; }, get traffic() { return run?.traffic; },
  };
  g.net = api;

  function open(code: string, hosting: boolean): Promise<void> {
    api.status = 'connecting'; api.error = null; api.room = code;
    return new Promise((resolve, reject) => {
      const fail = (message: string) => { if (run !== r) return; const playing = api.active; shut(message); if (playing) g.ui.notify(message, { title: 'Multiplayer' }); reject(new Error(message)); };
      let transport: Transport; try { transport = (o.transport ?? (() => pickTransport(g.params)))(); } catch (e) { api.status = 'error'; api.error = text(e); return reject(new Error(api.error)); }
      const r: Running = new Running(g, code, transport, selfId, local, clock, name, players, people, {
        online() { api.active = true; api.status = 'online'; resolve(); },
        failed: fail, host(id) { api.isHost = id === selfId; },
        app(type, data, from) { for (const cb of [...(handlers.get(type) ?? [])]) try { cb(data, from); } catch (e) { console.error(`[net ${type}]`, e); } },
      });
      run = r; aborted = () => reject(new Error('Cancelled.')); let warned = -1e9;
      transport.onProblem = (m, fatal) => { if (run !== r) return; if (fatal) return fail(m); api.error = m; if (api.active && players.size < 2 && local() - warned > 60_000) { warned = local(); g.ui.notify(m); } };
      if (!hosting) r.session.startJoining(); // before opening: the host may answer while open() is still settling
      transport.open(code).then(() => { if (run === r && hosting) r.session.startHosting(); }, e => fail(text(e)));
    });
  }
  let aborted: (() => void) | null = null;
  function shut(problem: string | null) {
    const r = run!; run = null; joining = null; r.stop(); clock.reset(); if (!problem && !api.active) aborted?.(); aborted = null;
    Object.assign(api, { active: false, isHost: true, room: null, status: problem ? 'error' : 'offline', error: problem });
  }
  const text = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Could not connect.');

  // A hidden tab gets no animation frames. A slow timer keeps the connection alive and tells the others we are away.
  const background = () => { const t = local(); if (document.hidden) hiddenAt ||= t; else hiddenAt = 0; if (!run) return; if (hiddenAt && t - hiddenAt > 900) run.sleep(true); if (t - lastFrame > 700) { clock.tick(); run.update(); } };
  const visible = () => { if (!document.hidden) { hiddenAt = 0; run?.sleep(false); } };
  const leaving = () => api.leave();

  return {
    id: 'net', running: () => run,
    start() {
      if (typeof document !== 'undefined') { timer = setInterval(background, 500); document.addEventListener('visibilitychange', visible); addEventListener('pagehide', leaving); }
      const code = g.params.get('join'), announce = (p: Promise<unknown>, done: string) => void p.then(() => g.ui.notify(done), e => g.ui.notify(text(e), { title: 'Multiplayer' }));
      if (code) announce(api.join(code), 'You joined the game.'); else if (g.params.has('host')) announce(api.host(), 'Your game is open.');
      // The ui has a page for party games that lists what others offer. Running games it finds in `g.net.games` by itself.
      const list = PARTY.map(k => ({ id: k, name: RULES[k].title, desc: RULES[k].about, icon: ICONS[k], min: 2, max: 12, state: 'idle' as const })), offer = { games: list, start: (id: string) => api.chat('/' + id), join: (id: string) => api.games?.join(id), leave: (id: string) => api.games?.quit(id) }, none = { ...offer, games: [] };
      const feed = (g.ui as { feed?(id: 'party', read: () => unknown): () => void }).feed; if (feed) feed('party', () => (run?.games.party ? none : offer)); else g.ui.phoneApp({ id: 'net-play', name: 'Play together', icon: 'flag', render: root => playApp(g, root, () => { if (run && api.active) run.gamesApi.menu?.(); else g.ui.open?.('multiplayer'); }) });
      g.events.on('playerJoin', e => g.ui.notify(`${e.name} joined.`)); g.events.on('playerLeave', e => g.ui.notify(`${e.name} left.`));
    },
    fixed(dt) { run?.fixed(dt); },
    update() { lastFrame = local(); if (!run) return; clock.tick(); run.update(); },
    late(dt) { run?.late(dt); },
    dispose() { api.leave(); if (timer) clearInterval(timer); if (typeof document !== 'undefined') { document.removeEventListener('visibilitychange', visible); removeEventListener('pagehide', leaving); } },
  };
}
