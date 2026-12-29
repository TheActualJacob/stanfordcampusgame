import { useState } from 'preact/hooks';
import { BINDS, MOVE_KEYS } from '../logic/keys';
import { useEnv } from './host';
import { Page, stepTab, Tabs, useNav } from './kit';

const TABS = [{ id: 'foot', name: 'On foot' }, { id: 'vehicle', name: 'Driving' }, { id: 'both', name: 'Anywhere' }, { id: 'touch', name: 'Touch' }] as const;
type Tab = (typeof TABS)[number]['id'];
const TOUCH: [string, string][] = [['Left side of the screen', 'Drag to walk or steer. Push right to the edge to sprint.'], ['Right side of the screen', 'Drag to look around.'], ['Buttons, bottom right', 'They change with what you are doing: jump and throw on foot, pedals and handbrake in a vehicle.'], ['A prompt with "Tap"', 'Tap the prompt itself to talk, order or open.'], ['Subtitles', 'Tap to skip a line.'], ['Map', 'Drag to move, pinch to zoom, tap to set a destination.']];

export function Controls() {
  const { g } = useEnv(), [tab, setTab] = useState<Tab>(g.input.device === 'touch' ? 'touch' : g.player.vehicle ? 'vehicle' : 'foot');
  const ref = useNav<HTMLDivElement>(k => { const t = stepTab([...TABS], tab, k); if (t) { setTab(t); return true; } });
  const mv = tab === 'foot' || tab === 'vehicle' ? MOVE_KEYS[tab] : null, rows = BINDS.filter(b => b.where === tab);
  return <div ref={ref} class="fill"><Page title="Controls"><Tabs<Tab> list={[...TABS]} value={tab} onChange={setTab} />
    {tab === 'touch' ? <dl class="touchhelp">{TOUCH.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
      : <table class="keys-table"><thead><tr><th scope="col">Action</th><th scope="col">Keyboard and mouse</th><th scope="col">Gamepad</th></tr></thead><tbody>
        {mv && <tr><td>{mv.label}</td><td>{mv.key.split(' ').map(k => <kbd class="cap" key={k}>{k}</kbd>)}</td><td>{mv.pad}</td></tr>}
        {tab !== 'both' && <tr><td>Look around</td><td>Mouse</td><td>Right stick</td></tr>}
        {rows.map(b => <tr key={b.action}><td>{b.label}</td><td><kbd class="cap">{b.key}</kbd></td><td>{b.pad || <span class="muted">Not mapped</span>}</td></tr>)}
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
export function Credits() {
  return <Page title="Credits" kicker="Farm Run"><div class="credits"><p>An unofficial fan project. Not affiliated with or endorsed by Stanford University. Everyone in this game is invented; the buildings are real.</p>
    <dl>{CREDITS.map(([a, b, url]) => <div key={a}><dt>{a}</dt><dd>{b}{url && <a href={url} target="_blank" rel="noreferrer noopener">{url.replace(/^https:\/\/(www\.)?/, '')}</a>}</dd></div>)}</dl></div></Page>;
}
