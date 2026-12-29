import { useEffect, useRef, useState } from 'preact/hooks';
import { clean } from '../logic/format';
import { joinError, parseCode, shareLink } from '../logic/lobby';
import { setSetting } from '../logic/settings';
import { safeColour } from '../hud/radar';
import { useEnv, useTick } from './host';
import { Btn, Field, Icon, Page } from './kit';

/** Host or join a session, share the link, see who is here. */
export function Lobby({ code: given }: { code?: string }) {
  const { g, core, close } = useEnv(), n = g.net; useTick(400);
  const [code, setCode] = useState(parseCode(given ?? '')), [busy, setBusy] = useState<null | 'host' | 'join'>(null), [err, setErr] = useState(''), [copied, setCopied] = useState(''), [open, setOpen] = useState(false), alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const run = async (what: 'host' | 'join', f: () => Promise<unknown>) => { setErr(''); setBusy(what); try { await f(); if (n.status === 'error') throw new Error('connect'); if (what === 'join' && alive.current && !n.active) throw new Error('not found'); } catch (e) { if (alive.current) setErr(joinError(e)); } finally { if (alive.current) setBusy(null); } };
  const host = () => run('host', async () => { const c = await n.host({ name: g.settings.name || 'Player', public: open }); if (!c && !n.room) throw new Error('unavailable'); });
  const join = () => { const c = parseCode(code); if (c.length < 3) { setErr('Enter the code the host gave you.'); return; } void run('join', () => n.join(c)); };
  const link = n.room ? shareLink(location.href, n.room) : '';
  const copy = async (what: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); } catch { setCopied('failed'); } setTimeout(() => alive.current && setCopied(''), 1800); };
  const list = [...n.players.values()];

  if (n.active && n.room) return <Page title="Multiplayer" kicker={n.isHost ? 'You are hosting' : 'You have joined'}><div class="lobby">
    <section class="share"><small>Room code</small><strong class="code" aria-label={`Room code ${n.room.split('').join(' ')}`}>{n.room}</strong><p class="link">{link}</p>
      <div class="pair"><Btn first kind="primary" icon="link" onClick={() => { if (navigator.share && g.input.device === 'touch') void navigator.share({ title: 'Farm Run', text: `Join me in Farm Run. Code ${n.room}`, url: link }).catch(() => {}); else void copy('link', link); }}>{copied === 'link' ? 'Link copied' : 'Share link'}</Btn><Btn icon="copy" onClick={() => void copy('code', n.room!)}>{copied === 'code' ? 'Code copied' : 'Copy code'}</Btn></div>{copied === 'failed' && <p class="err" role="alert">The browser would not copy. Read out the code instead.</p>}</section>
    <section><h2>Here now</h2><ul class="players">{(list.length ? list : [{ id: n.selfId, name: g.settings.name, color: '#f7f1e3', ping: 0, stars: 0 }]).map(p => <li key={p.id}><i style={{ background: safeColour(p.color) }} /><span>{clean(p.name, 24) || 'Player'}{p.id === n.selfId && <em>You</em>}</span>{p.id !== n.selfId && <small class="num">{Number.isFinite(p.ping) ? `${Math.round(p.ping)} ms` : ''}</small>}</li>)}</ul>{list.length < 2 && <p class="muted">Waiting for others. Everything works on your own in the meantime.</p>}</section>
    <div class="pair"><Btn kind="primary" onClick={close}>Done</Btn><Btn onClick={() => { n.leave(); core.changed.emit(); }}>Leave session</Btn></div>
  </div></Page>;

  return <Page title="Multiplayer" kicker="Optional, up to 12 players"><div class="lobby">
    <Field label="Your name" value={g.settings.name} max={20} placeholder="Player" onInput={v => setSetting(g, 'name', clean(v, 20))} />
    <section><h2>Join a friend</h2><Field first label="Room code or link" value={code} max={200} placeholder="ABCDE" mono upper onInput={setCode} onEnter={join} /><Btn kind="primary" disabled={!!busy} onClick={join}>{busy === 'join' ? 'Joining' : 'Join'}</Btn></section>
    <section><h2>Host a session</h2><p class="muted">You get a code and a link to send. Your saved game stays yours.</p><label class="check"><input type="checkbox" checked={open} onChange={e => setOpen((e.currentTarget as HTMLInputElement).checked)} /><span>List it publicly, so strangers can join</span></label><Btn icon="people" disabled={!!busy} onClick={host}>{busy === 'host' ? 'Opening the session' : 'Host'}</Btn></section>
    <div class="status" role="status">{busy && <span class="wait"><Icon n="hourglass" />Connecting. This can take up to 20 seconds.</span>}</div>{err && <p class="err" role="alert">{err}</p>}
  </div></Page>;
}
