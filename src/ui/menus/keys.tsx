import { useEffect, useState } from 'preact/hooks';
import { bindings, canBind, SLOTS, type Slot } from '../logic/bindings';
import { setSetting } from '../logic/settings';
import { useEnv } from './host';
import { Btn } from './kit';

const GROUPS: [Slot['group'], string][] = [['move', 'Moving'], ['act', 'Doing'], ['open', 'Looking and screens']];
/** Change keys: pick a row, press a key. A key that is already in use swaps places, so nothing is left without one. */
export function KeySettings() {
  const { g, host } = useEnv(), [wait, setWait] = useState<string | null>(null), [note, setNote] = useState('');
  useEffect(() => () => { host.nav.grab = null; }, []);
  const store = () => setSetting(g, 'keys', bindings.save());
  const ask = (s: Slot) => { setNote(''); setWait(s.code); host.nav.grab = code => { setWait(null); if (!code) return; if (!canBind(code)) { setNote(`${bindings.name(code)} cannot be used. Escape, Enter, the arrows and the number row are taken.`); return; } const other = bindings.set(s.code, code); store(); setNote(other ? `Swapped with ${other.label.toLowerCase()}, now on ${bindings.name(bindings.key(other.code))}.` : ''); }; };
  return <section class="keyset" aria-label="Keys"><div class="keyhead"><div><h2>Keys</h2><p class="muted">Pick one, then press the new key or mouse button. Escape cancels.</p></div>{bindings.changed && <Btn onClick={() => { bindings.reset(); store(); setNote('All keys are back to normal.'); }}>Reset keys</Btn>}</div>
    <p class="keynote" role="status">{note}</p>
    {GROUPS.map(([id, name]) => <div key={id}><h3>{name}</h3><ul>{SLOTS.filter(s => s.group === id).map(s => <li key={s.code}><button type="button" class={wait === s.code ? 'wait' : ''} aria-label={`${s.label}: ${bindings.name(bindings.key(s.code))}. Change`} onClick={() => ask(s)}><span>{s.label}</span>{wait === s.code ? <em>Press a key</em> : <kbd class="cap">{bindings.name(bindings.key(s.code))}</kbd>}</button></li>)}</ul></div>)}
    <p class="muted">The arrow keys always steer too, Escape always pauses, and gamepad buttons stay as they are.</p></section>;
}
