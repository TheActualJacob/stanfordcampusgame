import { parsePrompt, type Prompt } from './keys';
import { readMs } from './format';
/** Timed things on screen: help, subtitles, cards, notices. Driven by update(dt) so they pause with the game. No DOM. */

/**
 * ui.help() is shared: the player controller streams a prompt (or null) every frame while missions post one-off tips.
 * Prompts ("E: Order a latte") and tips get separate slots, and a null that arrives as part of a per-frame stream
 * only clears the prompt. A null on top of that stream, or without one, clears the tip as well.
 */
export class HelpSlots {
  prompt: Prompt | null = null; tip: string | null = null; private left = Infinity;
  private nulls = 0; private streamed = 0; private calls = 0;
  set(text: string | null, ms?: number) {
    if (!text) { this.nulls++; this.calls++; this.next = null; this.touched = true; return; }
    const p = parsePrompt(text);
    if (p.key && ms === undefined) { this.calls++; this.next = p; this.touched = true; } else { this.tip = p.key ? `[${p.key}] ${p.text}` : text; this.left = ms ?? Infinity; this.fresh = true; }
  }
  private next: Prompt | null = null; private touched = false; private fresh = false;
  update(dt: number) {
    if (this.touched && (this.prompt?.text !== this.next?.text || this.prompt?.key !== this.next?.key)) this.prompt = this.next;
    const streaming = this.streamed >= 2 ? 1 : 0;
    if (this.nulls > streaming && !this.fresh) this.tip = null;
    this.streamed = this.calls ? Math.min(3, this.streamed + 1) : 0; this.calls = this.nulls = 0; this.touched = this.fresh = false;
    if (this.tip && (this.left -= dt * 1000) <= 0) this.tip = null;
  }
}

export interface Subtitle { speaker: string; text: string; ms: number; age: number; done(): void }
export class SubtitleQueue {
  current: Subtitle | null = null; private q: Subtitle[] = [];
  push(speaker: string, text: string, ms?: number): Promise<void> { return new Promise(done => { this.q.push({ speaker, text, ms: ms && ms > 0 ? ms : readMs(text), age: 0, done }); if (!this.current) this.advance(); }); }
  private advance() { this.current = this.q.shift() ?? null; }
  /** Ends the current line. A line must have been up briefly, so one key press cannot eat two. */
  skip(): boolean { const c = this.current; if (!c || c.age < .15) return false; this.finish(); return true; }
  private finish() { const c = this.current; this.advance(); c?.done(); }
  update(dt: number) { const c = this.current; if (c && (c.age += dt) * 1000 >= c.ms) this.finish(); }
  clear() { const all = [this.current, ...this.q]; this.current = null; this.q = []; for (const s of all) s?.done(); }
}

export type CardStyle = 'pass' | 'fail' | 'busted' | 'wasted' | 'info';
export interface Card { title: string; sub?: string; style: CardStyle; age: number; ms: number; id: number }
export class CardQueue {
  current: Card | null = null; private q: Card[] = []; private ids = 1; private last: Partial<Record<CardStyle, number>> = {}; private now = 0;
  push(title: string, sub?: string, style: CardStyle = 'info') {
    if ((style === 'busted' || style === 'wasted') && this.recent(style, 2.5)) { const c = this.current; if (c?.style === style && sub) { c.title = title; c.sub = sub; c.id = this.ids++; } return; }
    this.last[style] = this.now; const c: Card = { title, sub, style, age: 0, ms: style === 'info' ? 3200 : 4600, id: this.ids++ };
    if (style === 'busted' || style === 'wasted') { this.q = []; this.current = c; } else if (this.current) { this.q.push(c); if (this.q.length > 3) this.q.shift(); } else this.current = c;
  }
  /** Was a card of this style shown in the last `s` seconds? */
  recent(style: CardStyle, s: number) { return this.now - (this.last[style] ?? -1e9) < s; }
  update(dt: number) { this.now += dt; const c = this.current; if (c && (c.age += dt) * 1000 >= (this.q.length ? Math.min(c.ms, 2600) : c.ms)) this.current = this.q.shift() ?? null; }
}

export interface Notice { id: number; text: string; title?: string; icon?: string; ms: number; age: number; count: number }
/**
 * Notes at the edge of the screen. While `hush` is on (a card has the floor, or the game has only just begun) new ones wait, and then come
 * one after the other, so nobody has to read two things at once.
 */
export class NoticeFeed {
  list: Notice[] = []; version = 0; hush = false; private waiting: Notice[] = []; private ids = 1; private gap = 0;
  /** `max`: how many are up at the same time. */
  constructor(private max = 2) {}
  get idle() { return !this.list.length && !this.waiting.length; }
  push(text: string, o: { icon?: string; title?: string; ms?: number } = {}) {
    const same = [...this.list, ...this.waiting].find(n => n.text === text && n.title === o.title);
    if (same) { same.count++; same.age = 0; this.version++; return; }
    const n: Notice = { id: this.ids++, text, title: o.title, icon: o.icon, ms: o.ms ?? Math.max(4200, readMs(text)), age: 0, count: 1 };
    if (this.hush || this.waiting.length || this.list.length >= this.max) { this.waiting.push(n); if (this.waiting.length > 5) this.waiting.shift(); } else this.show(n);
  }
  private show(n: Notice) { this.list.push(n); this.version++; }
  update(dt: number) {
    let gone = false; for (const n of this.list) if ((n.age += dt) * 1000 >= n.ms) gone = true; if (gone) { this.list = this.list.filter(n => n.age * 1000 < n.ms); this.version++; }
    this.gap = Math.max(0, this.gap - dt); if (!this.hush && this.waiting.length && this.gap <= 0 && this.list.length < this.max) { this.show(this.waiting.shift()!); this.gap = 1.6; }
  }
}

export interface Counter { label: string; value: string; bar?: number; warn?: boolean }
export class Counters {
  map = new Map<string, Counter>(); version = 0;
  set(id: string, v: Counter | null) {
    const o = this.map.get(id);
    if (!v) { if (this.map.delete(id)) this.version++; return; }
    if (o && o.label === v.label && o.value === v.value && o.bar === v.bar && !!o.warn === !!v.warn) return;
    if (o) { o.label = v.label; o.value = v.value; o.bar = v.bar; o.warn = v.warn; } else this.map.set(id, { ...v }); this.version++;
  }
}
/** Eased number for the cash readout. */
export class Rolling {
  shown: number; constructor(public target: number) { this.shown = target; }
  set(n: number) { this.target = n; } snap(n: number) { this.shown = this.target = n; }
  update(dt: number) { const d = this.target - this.shown; if (!d) return this.shown; const step = d * (1 - Math.exp(-7 * dt)); this.shown = Math.abs(d) < 1 ? this.target : this.shown + (Math.abs(step) < 1 ? Math.sign(d) * Math.min(1, Math.abs(d)) : step); return this.shown; }
}
