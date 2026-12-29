/**
 * Keeps the page alive while a lot of small work arrives at once (pictures to unpack, meshes to build): `await turn()` before each piece. Pieces run one after
 * another; when they have used 20 ms, the next one waits until the browser has had a moment for frames and input.
 */
let line: Promise<void> = Promise.resolve(), from = 0, used = 0;
/** Lets the browser do something else for a moment. */
export const breathe = () => new Promise<void>(f => { if (typeof MessageChannel === 'undefined') { setTimeout(f, 0); return; } const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); f(); }; c.port2.postMessage(0); });
export function turn(slice = 20): Promise<void> {
  return (line = line.then(async () => { const now = performance.now(); if (from && now - from < 100) used += now - from; else used = 0; if (used > slice) { await breathe(); used = 0; } from = performance.now(); }));
}
