import { toChildArray, type ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { iconDef } from '../icons';
import type { NavKey } from '../nav';
import { useEnv } from './host';

export function Icon({ n, cls = '' }: { n: string; cls?: string }) { const [m, d] = iconDef(n); return <svg class={`ic ic-${m} ${cls}`} viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>; }

/** Handles navigation keys sent to this element or anything inside it. Return true to consume. */
export function useNav<T extends HTMLElement>(fn: (k: NavKey) => boolean | void) {
  const ref = useRef<T>(null), cb = useRef(fn); cb.current = fn;
  useLayoutEffect(() => { const e = ref.current!, h = (ev: Event) => { if (cb.current((ev as CustomEvent<NavKey>).detail)) { ev.preventDefault(); ev.stopPropagation(); } }; e.addEventListener('uinav', h); return () => e.removeEventListener('uinav', h); }, []);
  return ref;
}

/** How much of a long list to show: a few more rows every frame, so opening one never takes a whole frame from the game. */
export function useGrow(total: number, per: number, first = per) {
  const [n, set] = useState(first), last = useRef(0); if (!last.current) last.current = performance.now();
  // Follows time, not frames: at 15 frames a second each step is bigger, so the list is there just as soon.
  useEffect(() => { if (n >= total) return; const id = requestAnimationFrame(() => { const t = performance.now(), steps = Math.max(1, Math.min(6, Math.round((t - last.current) / 34))); last.current = t; set(v => v + per * steps); }); return () => cancelAnimationFrame(id); }, [n, total]); return Math.min(n, total);
}
/** A list that grows that way. */
export function Rows({ children, cls, per = 3, of: Tag = 'ul' }: { children: ComponentChildren; cls?: string; per?: number; of?: 'ul' | 'div' }) { const all = toChildArray(children), n = useGrow(all.length, per, Math.min(per, 3)); return <Tag class={cls}>{n < all.length ? all.slice(0, n) : all}</Tag>; }

export interface BtnProps { onClick?(): void; icon?: string; right?: ComponentChildren; desc?: string; disabled?: boolean; first?: boolean; kind?: 'plain' | 'primary' | 'row' | 'danger' | 'chip'; on?: boolean; label?: string; children?: ComponentChildren; onFocus?(): void }
export function Btn(p: BtnProps) {
  const { core } = useEnv(), data = p.first ? { 'data-first': '' } : {};
  return <button type="button" class={`btn ${p.kind ?? 'plain'} ${p.on ? 'on' : ''}`} disabled={p.disabled} aria-pressed={p.kind === 'chip' ? !!p.on : undefined} aria-label={p.label} {...data} onFocus={p.onFocus} onMouseEnter={p.onFocus} onClick={() => { core.sound('ui_ok'); p.onClick?.(); }}>
    {p.icon && <Icon n={p.icon} />}{(p.children || p.desc) && <span class="lab"><span>{p.children}</span>{p.desc && <small>{p.desc}</small>}</span>}{p.right !== undefined && <span class="right">{p.right}</span>}
  </button>;
}

/** Full-height page with a heading, used by settings, credits and so on. */
export function Page({ title, kicker, children, foot, wide }: { title: string; kicker?: string; children?: ComponentChildren; foot?: ComponentChildren; wide?: boolean }) {
  const { close } = useEnv();
  return <div class={`page ${wide ? 'wide' : ''}`}><header><button type="button" class="back" aria-label="Back" onClick={close}><Icon n="left" /></button><div>{kicker && <small>{kicker}</small>}<h1>{title}</h1></div></header><div class="body">{children}</div>{foot && <footer>{foot}</footer>}</div>;
}

export function Tabs<T extends string>({ list, value, onChange }: { list: { id: T; name: string }[]; value: T; onChange(v: T): void }) {
  return <div class="tabs" role="tablist">{list.map(t => <button type="button" role="tab" key={t.id} aria-selected={t.id === value} class={t.id === value ? 'on' : ''} onClick={() => onChange(t.id)}>{t.name}</button>)}</div>;
}
/** Q / R and the shoulder buttons step through tabs. */
export const stepTab = <T extends string>(list: { id: T }[], v: T, k: NavKey): T | null => { if (k !== 'prev' && k !== 'next') return null; const i = list.findIndex(t => t.id === v); return list[(i + (k === 'next' ? 1 : -1) + list.length) % list.length].id; };

function Row({ label, desc, children, id }: { label: string; desc?: string; id?: string; children: ComponentChildren }) { return <div class="set"><span class="lab" id={id}><span>{label}</span>{desc && <small>{desc}</small>}</span>{children}</div>; }

export function Slider({ label, desc, value, min, max, step, format, onChange, first }: { label: string; desc?: string; value: number; min: number; max: number; step: number; format?(v: number): string; onChange(v: number): void; first?: boolean }) {
  const snap = (v: number) => +Math.min(max, Math.max(min, Math.round(v / step) * step)).toFixed(4), text = format ? format(value) : String(value), data = first ? { 'data-first': '' } : {};
  const ref = useNav<HTMLDivElement>(k => { if (k === 'left' || k === 'right') { onChange(snap(value + (k === 'right' ? step : -step))); return true; } return k === 'ok'; });
  const at = (e: PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); onChange(snap(min + Math.max(0, Math.min(1, (e.clientX - r.left - 10) / (r.width - 20))) * (max - min))); };
  return <Row label={label} desc={desc}><div ref={ref} class="slider" role="slider" tabIndex={0} {...data} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={text} onPointerDown={e => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); at(e); }} onPointerMove={e => { if (e.buttons & 1) at(e); }}><i style={{ '--v': (value - min) / (max - min) }} /><b class="num">{text}</b></div></Row>;
}
export function Toggle({ label, desc, value, onChange, first }: { label: string; desc?: string; value: boolean; onChange(v: boolean): void; first?: boolean }) {
  const data = first ? { 'data-first': '' } : {}, ref = useNav<HTMLButtonElement>(k => { if (k === 'left' || k === 'right') { if ((k === 'right') !== value) onChange(!value); return true; } });
  return <Row label={label} desc={desc}><button ref={ref} type="button" class="toggle" role="switch" aria-checked={value} aria-label={label} {...data} onClick={() => onChange(!value)}><i /><b>{value ? 'On' : 'Off'}</b></button></Row>;
}
export function Choice<T extends string>({ label, desc, value, options, onChange, first }: { label: string; desc?: string; value: T; options: { id: T; name: string }[]; onChange(v: T): void; first?: boolean }) {
  const i = Math.max(0, options.findIndex(o => o.id === value)), go = (d: number) => onChange(options[(i + d + options.length) % options.length].id), data = first ? { 'data-first': '' } : {};
  const ref = useNav<HTMLDivElement>(k => { if (k === 'left' || k === 'right' || k === 'ok') { go(k === 'left' ? -1 : 1); return true; } });
  return <Row label={label} desc={desc}><div ref={ref} class="choice" role="spinbutton" tabIndex={0} {...data} aria-label={label} aria-valuenow={i} aria-valuetext={options[i].name}><button type="button" tabIndex={-1} aria-label="Previous" onClick={() => go(-1)}><Icon n="left" /></button><b>{options[i].name}</b><button type="button" tabIndex={-1} aria-label="Next" onClick={() => go(1)}><Icon n="right" /></button></div></Row>;
}
export function Field({ label, desc, value, max, placeholder, onInput, onEnter, first, mono, upper }: { label: string; desc?: string; value: string; max: number; placeholder?: string; onInput(v: string): void; onEnter?(): void; first?: boolean; mono?: boolean; upper?: boolean }) {
  const data = first ? { 'data-first': '' } : {};
  return <Row label={label} desc={desc}><input class={`field ${mono ? 'mono' : ''}`} type="text" value={value} maxLength={max} placeholder={placeholder} aria-label={label} autocomplete="off" autocapitalize={upper ? 'characters' : 'words'} spellcheck={false} enterkeyhint="done" {...data} onInput={e => onInput((e.currentTarget as HTMLInputElement).value)} onKeyDown={e => { if (e.key === 'Enter' && !e.isComposing) onEnter?.(); }} /></Row>;
}
export { Row };
