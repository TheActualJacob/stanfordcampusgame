import { useEffect, useState } from 'preact/hooks';
import { loadCredits, type CreditGroup } from '../../core/credits';
import { BINDS, glyph, MOVE_KEYS } from '../logic/keys';
import { useEnv } from './host';
import { byName } from '../logic/format';
import { Icon, Page, Rows, stepTab, Tabs, useNav } from './kit';

const TABS = [{ id: 'foot', name: 'On foot' }, { id: 'vehicle', name: 'Driving' }, { id: 'both', name: 'Anywhere' }, { id: 'touch', name: 'Touch' }, { id: 'screen', name: 'On screen' }] as const;
type Tab = (typeof TABS)[number]['id'];
const TOUCH: [string, string][] = [['Left side of the screen', 'Drag to walk or steer. Push right to the edge to sprint.'], ['Right side of the screen', 'Drag to look around.'], ['Buttons, bottom right', 'They change with what you are doing: jump, wave and throw on foot, pedals and handbrake in a vehicle.'], ['A red prompt', 'Tap it to talk, order or open.'], ['Subtitles', 'Tap to skip a line.'], ['Map', 'Drag to move, pinch to zoom, tap to set a destination.']];

const SCREEN: [string, string, string][] = [['Cool', 'map', 'The left edge of the radar. When it runs out you sit down for a minute, then carry on.'], ['Stamina', 'run', 'The right edge of the radar. Sprinting uses it, walking brings it back.'], ['Trouble', 'clipboard', 'Up to five clipboards. Campus safety wants a word. Slip out of sight, or talk to them.'], ['Goodwill', 'sun', 'How much campus likes you, up to 100. Better tips, more help, fewer complaints.'], ['Flow', 'flow', 'Points for clean, quick driving. A bump, or someone jumping out of your way, ends the run.'], ['Refills', 'balloon', 'The number beside your gadget. Shops sell more.']];

export function Controls() {
  const { g } = useEnv(), [tab, setTab] = useState<Tab>(g.input.device === 'touch' ? 'touch' : g.player.vehicle ? 'vehicle' : 'foot');
  const ref = useNav<HTMLDivElement>(k => { const t = stepTab([...TABS], tab, k); if (t) { setTab(t); return true; } });
  const mv = tab === 'foot' || tab === 'vehicle' ? MOVE_KEYS[tab] : null, rows = BINDS.filter(b => b.where === tab);
  return <div ref={ref} class="fill"><Page title="Controls"><Tabs<Tab> list={[...TABS]} value={tab} onChange={setTab} />
    {tab === 'touch' ? <dl class="touchhelp">{TOUCH.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
      : tab === 'screen' ? <dl class="touchhelp">{SCREEN.map(([a, n, b]) => <div key={a}><dt><Icon n={n} />{a}</dt><dd>{b}</dd></div>)}</dl>
      : <table class="keys-table"><thead><tr><th scope="col">Action</th><th scope="col">Keyboard and mouse</th><th scope="col">Gamepad</th></tr></thead><tbody>
        {mv && <tr><td>{mv.label}</td><td>{mv.key.split(' ').map(k => <kbd class="cap" key={k}>{glyph(k, 'kbm')}</kbd>)}</td><td>{mv.pad}</td></tr>}
        {tab !== 'both' && <tr><td>Look around</td><td>Mouse</td><td>Right stick</td></tr>}
        {rows.map(b => <tr key={b.action}><td>{b.label}</td><td><kbd class="cap">{b.key === 'Esc' ? b.key : glyph(b.key, 'kbm')}</kbd></td><td>{b.pad || <span class="muted">Not mapped</span>}</td></tr>)}
      </tbody></table>}
  </Page></div>;
}

const CREDITS: [string, string, string][] = [
  ['Map data', '© OpenStreetMap contributors, available under the Open Database License (ODbL).', 'https://www.openstreetmap.org/copyright'],
  ['Building footprints and heights', 'Overture Maps Foundation, including USGS lidar and Microsoft ML Buildings.', 'https://overturemaps.org'],
  ['Elevation', 'U.S. Geological Survey, 3D Elevation Program (3DEP).', 'https://www.usgs.gov/3d-elevation-program'],
  ['Aerial imagery', 'U.S. Department of Agriculture, National Agriculture Imagery Program (NAIP).', 'https://naip-usdaonline.hub.arcgis.com'],
  ['Software', 'Three.js, Rapier, Preact, Trystero, postprocessing, n8ao, meshoptimizer. Typefaces: Source Serif 4 and Source Sans 3 by Adobe (SIL Open Font License).', ''],
];
/** File names of textures, made readable. */
const tidyName = (n: string) => { const t = n.replace(/^Texture: /, '').replace(/_/g, ' ').trim(); return t ? t[0].toUpperCase() + t.slice(1) : n; };
const tidyLicense = (l: string) => l.replace(/^CC0[- ]1\.0$/, 'CC0').replace(/^ODbL-1\.0$/, 'ODbL');
/** What a whole group has in common is said once, so every piece fits on one line. */
function Group({ g }: { g: CreditGroup }) {
  const one = <K extends 'author' | 'license' | 'changes'>(k: K) => { const v = tidyLicense(g.items[0][k] ?? ''); return g.items.length > 2 && g.items.every(c => tidyLicense(c[k] ?? '') === v) ? v : null; }, author = one('author'), license = one('license'), changes = one('changes'), terms = license !== null && changes !== null;
  const rows = g.items.map(c => ({ ...c, name: tidyName(c.name) })).sort((a, b) => byName(a.name, b.name)), all = [author ? `by ${author}` : '', terms ? license! : ''].filter(Boolean).join(', ');
  return <div><h3>{g.title} <small class="num">{g.items.length}</small></h3>{(all || (terms && changes)) && <p class="shared">{all && `All ${all}.`}{terms && changes && ` For this game: ${changes}.`}</p>}
    <Rows per={8} cls={author && terms ? 'names' : terms ? 'pairs' : ''}>{rows.map((c, i) => <li key={i}><span class="what">{c.url ? <a href={c.url} target="_blank" rel="noreferrer noopener">{c.name}</a> : c.name}</span>{!(author && terms) && <span class="who">{c.author}</span>}{!terms && <span class="how">{tidyLicense(c.license)}{c.changes ? `, ${c.changes}` : ''}</span>}</li>)}</Rows></div>;
}
/** The makers of every model and texture: one line each, grouped by what it is, in alphabetical order. */
function Makers() {
  const [made, setMade] = useState<CreditGroup[] | null>(null); useEffect(() => { let on = true; void loadCredits(import.meta.env.BASE_URL).then(l => { const m = new Map<string, CreditGroup>(); for (const g of l) { const o = m.get(g.title); if (o) o.items = [...o.items, ...g.items]; else m.set(g.title, { ...g }); } if (on) setMade([...m.values()]); }); return () => { on = false; }; }, []);
  if (!made) return <p class="muted">Looking up the makers.</p>; if (!made.length) return null;
  return <section class="makers"><h2>Models and textures</h2><p class="muted">{made.reduce((n, g) => n + g.items.length, 0)} pieces by other people. Thank you.</p>
    {made.map(g => <Group key={g.title} g={g} />)}</section>;
}
export function Credits() {
  return <Page title="Credits" kicker="Farm Run"><div class="credits"><p>An unofficial fan project. Not affiliated with or endorsed by Stanford University. Everyone in this game is invented; the buildings are real.</p>
    <dl>{CREDITS.map(([a, b, url]) => <div key={a}><dt>{a}</dt><dd>{b}{url && <a href={url} target="_blank" rel="noreferrer noopener">{url.replace(/^https:\/\/(www\.)?/, '')}</a>}</dd></div>)}</dl><Makers /></div></Page>;
}
