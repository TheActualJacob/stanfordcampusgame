/** Self-contained screens used until the in-game UI provides its own through g.ui.open(). Plain <dialog> elements, built with DOM calls only. */
import type { Game, Quality } from '../core/types';
import type { Prefs } from './prefs';
import { cleanCode, cleanName } from './state';

type Kid = Node | string | null | undefined | false;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener); else if (k in e && k !== 'list') (e as any)[k] = v; else e.setAttribute(k, String(v)); for (const k of kids) if (k) e.append(k); return e;
}
const btn = (label: string, onclick: () => void, kind = 'friends') => el('button', { type: 'button', className: `t-btn ${kind && 't-' + kind}`, onclick }, el('span', { className: 't-text' }, el('b', {}, label)));
const field = (label: string, input: HTMLElement, note?: string) => el('label', { className: 't-field' }, el('span', {}, label, note ? el('i', {}, ' ' + note) : null), input);

export interface SheetHost { root: HTMLElement; prefs: Prefs; game(): Game | null; whenReady(): Promise<Game>; start(): void; setName(n: string): void; onClosed(): void }
let open: HTMLDialogElement | null = null;
export const currentSheet = () => open;
export function closeSheet() { open?.close(); }
function sheet(host: SheetHost, title: string, ...body: Kid[]): HTMLDialogElement {
  closeSheet(); const from = document.activeElement as HTMLElement | null, id = 'sheet-title';
  const d = el('dialog', { className: 't-sheet', 'aria-labelledby': id }, el('div', { className: 't-sheet-head' }, el('h2', { id }, title), el('button', { type: 'button', className: 't-close', onclick: () => d.close() }, 'Close')), el('div', { className: 't-sheet-body' }, ...body));
  d.addEventListener('click', e => { if (e.target === d) d.close(); }); d.addEventListener('close', () => { d.remove(); if (open === d) open = null; from?.isConnected && from.focus({ preventScroll: true }); host.onClosed(); });
  host.root.append(d); d.showModal(); open = d; return d;
}

export function settingsSheet(host: SheetHost) {
  const p = host.prefs, vol = { ...p.get('volume', { master: .8, sfx: 1, music: .7, voice: 1 }) };
  const range = (v: number, min: number, max: number, step: number, set: (v: number) => void) => el('input', { type: 'range', min, max, step, value: v, oninput: (e: Event) => set(+(e.target as HTMLInputElement).value) });
  const check = (label: string, key: string, def: boolean) => el('label', { className: 't-check' }, el('input', { type: 'checkbox', checked: p.get(key, def) as boolean, onchange: (e: Event) => p.set(key, (e.target as HTMLInputElement).checked) }), el('span', {}, label));
  const quality = el('select', { onchange: (e: Event) => p.set('quality', (e.target as HTMLSelectElement).value as Quality) }, ...(['low', 'medium', 'high', 'ultra'] as Quality[]).map(q => el('option', { value: q, selected: p.get('quality', 'high') === q }, q[0].toUpperCase() + q.slice(1))));
  const volume = (k: keyof typeof vol) => range(vol[k], 0, 1, .05, v => { vol[k] = v; p.set('volume', { ...vol }); });
  sheet(host, 'Settings', el('div', { className: 't-grid' },
    field('Display name', el('input', { type: 'text', maxLength: 20, value: p.get('name', ''), autocomplete: 'nickname', spellcheck: false, onchange: (e: Event) => host.setName(cleanName((e.target as HTMLInputElement).value)) }), '(shown to friends)'), field('Graphics quality', quality),
    field('Overall volume', volume('master')), field('Music volume', volume('music')), field('Look sensitivity', range(p.get('mouseSensitivity', 1), .2, 3, .1, v => p.set('mouseSensitivity', v))), field('Field of view', range(p.get('fov', 62), 50, 90, 1, v => p.set('fov', v)))),
    el('div', { className: 't-checks' }, check('Shadows', 'shadows', true), check('Invert vertical look', 'invertY', false), check('Metric units', 'metric', false)));
}

const CONTROLS: [string, [string, string, string][]][] = [
  ['On foot', [['Move', 'W A S D', 'Left stick'], ['Look', 'Mouse', 'Right stick'], ['Sprint', 'Shift', 'RB'], ['Jump', 'Space', 'A'], ['Get in or out', 'F', 'Y'], ['Talk or use', 'E', 'B'], ['Use gadget', 'Left mouse', 'RT'], ['Aim', 'Right mouse', 'LT'], ['Gadget wheel', 'Tab', 'LB']]],
  ['Driving', [['Accelerate', 'W', 'RT'], ['Brake or reverse', 'S', 'LT'], ['Steer', 'A D', 'Left stick'], ['Handbrake', 'Space', 'A'], ['Horn', 'E', 'Left stick press'], ['Radio', 'Q', 'D-pad left'], ['Look back', 'C', 'Right stick press']]],
  ['Any time', [['Map', 'M', 'View'], ['Phone', 'P', 'D-pad up'], ['Camera', 'V', 'D-pad down'], ['Pause', 'Esc', 'Menu']]],
];
export function controlsSheet(host: SheetHost) {
  sheet(host, 'Controls', ...CONTROLS.map(([name, rows]) => el('table', {}, el('caption', {}, name), el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Action'), el('th', { scope: 'col' }, 'Keyboard'), el('th', { scope: 'col' }, 'Gamepad'))), el('tbody', {}, ...rows.map(([a, k, g]) => el('tr', {}, el('th', { scope: 'row' }, a), el('td', {}, k), el('td', {}, g)))))), el('p', { className: 't-quiet' }, 'On a phone or tablet, on-screen controls appear when you start playing.'));
}

export function creditsSheet(host: SheetHost) {
  const link = (t: string, href: string) => el('a', { href, target: '_blank', rel: 'noopener' }, t), item = (h: string, ...k: Kid[]) => el('div', { className: 't-credit' }, el('h3', {}, h), el('p', {}, ...k));
  const made = el('div', { className: 't-made' }); // models and textures, from the lists that ship with them
  void import('../core/credits').then(async ({ creditLine, loadCredits }) => { const l = await loadCredits(import.meta.env.BASE_URL); for (const g of l) made.append(item(g.title, ...g.items.flatMap((c, i): Kid[] => [i ? '. ' : '', c.url ? link(c.name, c.url) : c.name, ` ${creditLine(c)}`]), '.')); });
  sheet(host, 'Credits',
    item('An unofficial student fan project', 'Farm Run is made by fans of the campus. It is not affiliated with, sponsored by or endorsed by Stanford University. The story and its characters are invented.'),
    item('Map', 'Map data © ', link('OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'), ', available under the Open Database License. Building heights from ', link('Overture Maps', 'https://overturemaps.org/'), ' (USGS lidar, Microsoft ML Buildings). Elevation from the USGS 3D Elevation Program. Aerial imagery from the USDA National Agriculture Imagery Program.'),
    item('Software', 'Three.js, Rapier, Preact, postprocessing, N8AO and Trystero, all open source.'), item('Type', 'Source Serif 4 and Source Sans 3 by Adobe, under the SIL Open Font License.'), item('Title illustration', 'Drawn in code for this project.'), made);
}

export function friendsSheet(host: SheetHost, code: string | null) {
  const status = el('p', { className: 't-message', role: 'status' }), say = (t: string) => { status.textContent = t; }, name = el('input', { type: 'text', maxLength: 20, value: host.prefs.get('name', ''), autocomplete: 'nickname', spellcheck: false, onchange: () => host.setName(cleanName(name.value)) });
  const input = el('input', { type: 'text', maxLength: 24, value: code ?? '', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, className: 't-code', placeholder: 'Room code', 'aria-label': 'Room code', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); void join(); } } });
  let busy = false; const connect = async (work: (g: Game) => Promise<void>) => {
    if (busy) return; busy = true; host.setName(cleanName(name.value)); try { if (!host.game()) say('This will continue as soon as the campus has loaded.'); const g = await host.whenReady(); say('Connecting'); await work(g); } catch (e) { say(reasonFor(e)); } finally { busy = false; }
  };
  const lobby = el('div', { className: 't-lobby' }), join = () => { const c = cleanCode(input.value); if (!c) { say('Type the code your friend shared with you.'); input.focus(); return Promise.resolve(); } return connect(async g => { await g.net.join(c); if (!online(g)) throw new Error('offline'); d.close(); host.start(); }); };
  const hostRoom = () => connect(async g => {
    const room = await g.net.host({ name: host.prefs.get('name', '') || undefined }); if (!room || !online(g)) throw new Error('offline'); say(''); const url = (g.net as { link?: () => string | null }).link?.() ?? shareLink(room), out = el('output', { className: 't-room' }, room), copied = btn('Copy invite link', async () => { try { await navigator.clipboard.writeText(url); copied.querySelector('b')!.textContent = 'Link copied'; } catch { say(url); } });
    lobby.classList.add('t-open'); lobby.replaceChildren(el('p', {}, 'Your room is open. Share this code or the link.'), out, el('div', { className: 't-buttons' }, btn('Start playing', () => { d.close(); host.start(); }, 'play'), copied)); (lobby.querySelector('button') as HTMLElement).focus();
  });
  lobby.append(el('section', {}, el('h3', {}, 'Join a room'), el('div', { className: 't-inline' }, input, btn('Join', () => void join(), 'play'))), el('section', {}, el('h3', {}, 'Start a new room'), el('p', {}, 'You get a code to share. Friends can come and go while you play.'), btn('Host a room', () => void hostRoom())));
  const d = sheet(host, 'Play with friends', field('Your name', name, '(optional, shown to friends)'), lobby, status); (code ? name : input).focus({ preventScroll: true });
}
export function confirmSheet(host: SheetHost, title: string, text: string, yes: string, act: () => void) { const d = sheet(host, title, el('p', {}, text), el('div', { className: 't-buttons' }, btn('Keep my progress', () => d.close()), btn(yes, () => { d.close(); act(); }, 'play'))); (d.querySelector('.t-sheet-body button') as HTMLElement).focus(); }

export const online = (g: Game) => g.net.active || g.net.status === 'online';
export const shareLink = (room: string) => { const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('join', room); return u.href; };
/** Player-facing text for a failed connection. */
export function reasonFor(e: unknown): string { const t = String((e as any)?.message ?? e); if (/offline/.test(t)) return 'Multiplayer is not available right now. You can still play alone.'; if (/not found|no such|unknown room|timeout|timed out/i.test(t)) return 'No room answered to that code. Check it with your friend and try again.'; if (/full/i.test(t)) return 'That room is full.'; if (/valid room code/i.test(t)) return 'That is not a room code. Check it with your friend and try again.'; if (/version/i.test(t)) return 'That room runs another version of the game. Reload both pages and try again.'; return 'The connection did not work. Check the code and your network, then try again.'; }
