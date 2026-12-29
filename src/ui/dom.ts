import { iconEl } from './icons';
/** Tiny DOM helpers for the HUD. Text always goes through textContent. */
type Kid = Node | string | null | undefined | false;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of kids) if (k) e.append(k); return e; }
/** Writes to the DOM only when the value changed. */
export class Txt { private v: string | null = null; constructor(readonly el: HTMLElement) {} set(s: string) { if (s !== this.v) { this.v = s; this.el.textContent = s; } } }
export class Cls { private v: boolean | null = null; constructor(readonly el: Element, private c: string) {} set(on: boolean) { if (on !== this.v) { this.v = on; this.el.classList.toggle(this.c, on); } } }
export class Prop { private v: string | null = null; constructor(readonly el: HTMLElement | SVGElement, private p: string) {} set(s: string) { if (s !== this.v) { this.v = s; this.el.style.setProperty(this.p, s); } } }
export class Attr { private v: string | null = null; constructor(readonly el: Element, private a: string) {} set(s: string) { if (s !== this.v) { this.v = s; this.el.setAttribute(this.a, s); } } }
export const cap = (k: string) => el('kbd', 'cap', k);
export { iconEl };
