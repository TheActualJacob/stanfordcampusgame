import { useState } from 'preact/hooks';
import { cash, clock, humanise } from '../logic/format';
import type { Screens } from './screens';
import { useEnv, useTick } from './host';
import { Btn, Icon } from './kit';

export function Pause({ s }: { s: Screens }) {
  const { g, core, close } = useEnv(), [ask, setAsk] = useState<null | 'quit' | 'unstuck'>(null); useTick(500);
  const m = g.missions.active, online = g.net.active;
  if (ask) return <div class="pause"><div class="panel confirm"><h2>{ask === 'quit' ? 'Quit to the title screen?' : 'Move to the nearest road?'}</h2><p>{ask === 'quit' ? (online ? 'You will leave the shared session. Progress is saved.' : m ? 'Progress is saved, but the current job will be lost.' : 'Progress is saved.') : 'Use this if you are stuck somewhere you cannot leave.'}</p><div class="pair"><Btn first kind="plain" onClick={() => setAsk(null)}>Stay</Btn><Btn kind="primary" onClick={() => { if (ask === 'quit') s.quit(); else { close(); s.unstuck(); } }}>{ask === 'quit' ? 'Quit' : 'Move me'}</Btn></div></div></div>;
  return <div class="pause"><nav class="panel" aria-label="Pause menu">
    <header><small>{core.zone || core.street || 'Farm Run'}</small><h1>Paused</h1>{online && <p class="muted">The world keeps running while you are online.</p>}</header>
    <Btn first kind="row" icon="play" onClick={close}>Resume</Btn>
    <Btn kind="row" icon="map" onClick={() => s.open('map')}>Map</Btn>
    <Btn kind="row" icon="star" onClick={() => s.open('phone', undefined, 'jobs')} right={m ? 'Active' : undefined}>Jobs</Btn>
    <Btn kind="row" icon="people" onClick={() => s.open('multiplayer')} right={online ? `${g.net.players.size || 1} here` : undefined}>Multiplayer</Btn>
    <Btn kind="row" icon="camera" onClick={() => { close(); s.open('photo'); }}>Photo mode</Btn>
    <Btn kind="row" icon="gear" onClick={() => s.open('settings')}>Settings</Btn>
    <Btn kind="row" icon="info" onClick={() => s.open('controls')}>Controls</Btn>
    <Btn kind="row" icon="heart" onClick={() => s.open('credits')}>Credits</Btn>
    <div class="pair foot"><Btn icon="target" onClick={() => setAsk('unstuck')}>I am stuck</Btn><Btn icon="door" onClick={() => setAsk('quit')}>Quit</Btn></div>
  </nav>
    <aside class="panel facts"><dl>
      <dt>Time</dt><dd class="num">{clock(g.env.tod)}</dd><dt>Weather</dt><dd>{humanise(g.env.weather)}</dd><dt>Cash</dt><dd class="num">{cash(g.economy.cash)}</dd>{core.goodwill !== null && <><dt>Goodwill</dt><dd class="num">{Math.round(core.goodwill)}</dd></>}
      {g.wanted.stars > 0 && <><dt>Trouble</dt><dd class="starline">{Array.from({ length: g.wanted.stars }, (_, i) => <Icon key={i} n="clipboard" />)}</dd></>}
    </dl>{m && <div class="job"><small>Current job</small><strong>{m.name}</strong>{core.objective && <p>{core.objective}</p>}<Btn onClick={() => { close(); g.missions.abort('Called off'); }}>Call it off</Btn></div>}</aside>
  </div>;
}
