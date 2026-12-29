import { useEffect, useRef, useState } from 'preact/hooks';
import type { MenuItem } from '../../core/types';
import type { MenuSpec } from '../core';
import { cash } from '../logic/format';
import { useEnv, useTick } from './host';
import { Btn, Icon, useNav } from './kit';

/** The list behind ui.menu(): shops, garages, anything another system offers. */
export function ListMenu({ o, tick }: { o: MenuSpec; tick: number }) {
  const { g, close } = useEnv(), [sel, setSel] = useState(0), [, bump] = useState(0), hovered = useRef(-1); useTick(700);
  const items: MenuItem[] = typeof o.items === 'function' ? o.items() : o.items, cur = items[Math.min(sel, items.length - 1)];
  const hover = (i: number) => { setSel(i); if (hovered.current !== i) { hovered.current = i; items[i]?.onHover?.(); } };
  const pick = (it: MenuItem) => { if (it.disabled) return; const r = it.onSelect?.(); if (r === 'close') close(); else bump(n => n + 1); };
  void tick;
  return <div class="listmenu panel"><header><button type="button" class="back" aria-label="Close" onClick={close} tabIndex={-1}><Icon n="left" /></button><div><h2>{o.title}</h2>{o.subtitle && <p>{o.subtitle}</p>}</div><span class="purse num">{cash(g.economy.cash)}</span></header>
    <ul>{items.map((it, i) => <li key={i}><button type="button" class={`btn row ${it.disabled ? 'off' : ''}`} aria-disabled={it.disabled} {...(i === 0 ? { 'data-first': '' } : {})} onFocus={() => hover(i)} onMouseEnter={() => hover(i)} onClick={() => pick(it)}>{it.icon && <Icon n={it.icon} />}<span class="lab"><span>{it.label}</span></span>{it.right !== undefined && <span class="right num">{it.right}</span>}</button></li>)}{!items.length && <li class="empty">Nothing here right now.</li>}</ul>
    <footer>{cur?.desc ?? ''}</footer></div>;
}

export function ChoiceBox({ prompt, options, pick }: { prompt: string; options: string[]; pick(i: number): void }) {
  const ref = useNav<HTMLDivElement>(k => { const m = /^digit(\d)$/.exec(k); if (m) { const i = +m[1] - 1; if (options[i] !== undefined) pick(i); return true; } });
  return <div ref={ref} class="choicebox panel"><p>{prompt}</p><div>{options.map((o, i) => <button type="button" class="btn row" key={i} {...(i === 0 ? { 'data-first': '' } : {})} onClick={() => pick(i)}><kbd class="cap">{i + 1}</kbd><span class="lab"><span>{o}</span></span></button>)}</div></div>;
}

export function ChatBox({ send }: { send(t: string): void }) {
  const { close } = useEnv(), [v, setV] = useState(''), ref = useRef<HTMLInputElement>(null); useEffect(() => ref.current?.focus(), []);
  const go = () => { const t = v.trim(); if (t) send(t.slice(0, 200)); close(); };
  return <form class="chatbox panel" onSubmit={e => { e.preventDefault(); go(); }}><input ref={ref} data-first="" class="field" type="text" value={v} maxLength={200} aria-label="Chat message" placeholder="Say something" autocomplete="off" enterkeyhint="send" onInput={e => setV((e.currentTarget as HTMLInputElement).value)} /><Btn kind="primary" onClick={go}>Send</Btn></form>;
}
