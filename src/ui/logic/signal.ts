/** Smallest possible change notification for the menu views. */
export class Signal { private s = new Set<() => void>(); on(cb: () => void): () => void { this.s.add(cb); return () => { this.s.delete(cb); }; } emit() { for (const cb of [...this.s]) cb(); } }
