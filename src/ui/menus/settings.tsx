import { useState } from 'preact/hooks';
import type { Quality } from '../../core/types';
import { clean } from '../logic/format';
import { readUi, setSetting, type UiSettings } from '../logic/settings';
import { useEnv } from './host';
import { KeySettings } from './keys';
import { bindings } from '../logic/bindings';
import { Btn, Choice, Field, Page, Row, Slider, stepTab, Tabs, Toggle, useNav } from './kit';

const TABS = [{ id: 'display', name: 'Display' }, { id: 'audio', name: 'Audio' }, { id: 'controls', name: 'Controls' }, { id: 'access', name: 'Accessibility' }, { id: 'game', name: 'Game' }] as const;
type Tab = (typeof TABS)[number]['id'];
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function Settings() {
  const { g, core, close } = useEnv(), [tab, setTab] = useState<Tab>('display'), [, bump] = useState(0), [erase, setErase] = useState(false);
  const s = g.settings, u = readUi(s), set = (k: string, v: unknown) => { setSetting(g, k, v); bump(n => n + 1); }, ui = <K extends keyof UiSettings>(k: K) => (v: UiSettings[K]) => set(k, v);
  const ref = useNav<HTMLDivElement>(k => { const t = stepTab([...TABS], tab, k); if (t) { setTab(t); return true; } });
  const vol = (k: keyof typeof s.volume, label: string, first = false) => <Slider first={first} label={label} value={s.volume[k]} min={0} max={1} step={.05} format={pct} onChange={v => set(`volume.${k}`, v)} />;
  const fs = !!document.fullscreenEnabled, full = !!document.fullscreenElement;
  return <div ref={ref} class="fill"><Page title="Settings"><Tabs<Tab> list={[...TABS]} value={tab} onChange={setTab} /><div class="rows" key={tab}>
    {tab === 'display' && <>
      <Choice<Quality> first label="Quality" desc="Reload the page to apply every change" value={s.quality} options={[{ id: 'low', name: 'Low' }, { id: 'medium', name: 'Medium' }, { id: 'high', name: 'High' }, { id: 'ultra', name: 'Ultra' }]} onChange={v => set('quality', v)} />
      <Toggle label="Shadows" value={s.shadows} onChange={v => set('shadows', v)} />
      <Slider label="Field of view" value={s.fov} min={45} max={100} step={1} format={v => `${v}°`} onChange={v => set('fov', v)} />
      {fs && <Toggle label="Full screen" value={full} onChange={v => { void (v ? document.documentElement.requestFullscreen() : document.exitFullscreen()).catch(() => {}).then(() => bump(n => n + 1)); }} />}
      <Slider label="HUD size" value={u.hudSize} min={.7} max={1.5} step={.05} format={pct} onChange={ui('hudSize')} />
      <Toggle label="Keep north up on the radar" value={u.radarNorth} onChange={ui('radarNorth')} />
      <Toggle label="Show frame rate" value={s.showFps} onChange={v => set('showFps', v)} />
    </>}
    {tab === 'audio' && <>{vol('master', 'Master volume', true)}{vol('music', 'Radio and music')}{vol('sfx', 'Effects')}{vol('voice', 'Voices')}</>}
    {tab === 'controls' && <>
      <Slider first label="Look sensitivity" value={s.mouseSensitivity} min={.2} max={3} step={.1} format={v => v.toFixed(1)} onChange={v => set('mouseSensitivity', v)} />
      <Toggle label="Invert vertical look" value={s.invertY} onChange={v => set('invertY', v)} />
      <Slider label="Touch button size" value={u.touchSize} min={.7} max={1.5} step={.05} format={pct} onChange={ui('touchSize')} />
      {(g.input.device !== 'touch' || bindings.changed) && <KeySettings />}
    </>}
    {tab === 'access' && <>
      <Slider first label="Text size" value={u.textSize} min={.85} max={1.6} step={.05} format={pct} onChange={ui('textSize')} />
      <Choice label="Map and radar colours" desc="Shapes stay the same in every palette" value={u.blipColours} options={[{ id: 'standard', name: 'Standard' }, { id: 'redgreen', name: 'Red-green safe' }, { id: 'blueyellow', name: 'Blue-yellow safe' }]} onChange={ui('blipColours')} />
      <Choice label="Motion" desc="Reduced turns off slides, zooms and flashes in menus and the HUD" value={u.motion} options={[{ id: 'auto', name: 'Follow system' }, { id: 'full', name: 'Full' }, { id: 'reduced', name: 'Reduced' }]} onChange={ui('motion')} />
      <Toggle label="Subtitles" value={u.subtitles} onChange={ui('subtitles')} />
      <Toggle label="Dark box behind subtitles" value={u.subtitleBox} onChange={ui('subtitleBox')} />
    </>}
    {tab === 'game' && <>
      <Toggle first label="Calm mode" desc="Nobody follows you on a job, and chases are slower" value={u.calm} onChange={ui('calm')} />
      <Toggle label="Hints" desc="A short tip the first time something comes up" value={u.hints} onChange={ui('hints')} />
      {u.hints && core.hints.seen.size > 0 && <Row label="Hints already seen" desc={`${core.hints.seen.size} so far`}><Btn onClick={() => { core.hints.forget(); bump(n => n + 1); }}>Show them again</Btn></Row>}
      <Field label="Your name" desc="Shown to other players" value={s.name} max={20} placeholder="Player" onInput={v => set('name', clean(v, 20))} />
      <Choice label="Units" value={s.metric ? 'metric' : 'imperial'} options={[{ id: 'imperial', name: 'Miles and feet' }, { id: 'metric', name: 'Kilometres and metres' }]} onChange={v => set('metric', v === 'metric')} />
      <Row label={erase ? 'Erase everything for good?' : 'Saved game'} desc={erase ? 'Jobs, cash, vehicles and messages will be gone. Settings stay.' : 'Start again from the first day'}>{erase ? <div class="pair"><Btn onClick={() => setErase(false)}>Keep it</Btn><Btn kind="danger" onClick={() => { g.save.clear(['settings']); location.reload(); }}>Erase</Btn></div> : <Btn onClick={() => setErase(true)}>Erase save</Btn>}</Row>
    </>}
  </div><div class="done"><Btn kind="primary" onClick={close}>Done</Btn></div></Page></div>;
}
