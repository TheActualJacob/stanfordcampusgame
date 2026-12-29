import { countPlay, countVisit } from './count';
import { createLanding } from './landing/app';
import { skipsTitle } from './landing/config';
import { unsupportedReason } from './landing/support';
import { applyReset } from './landing/visits';

const canvas = document.getElementById('game') as HTMLCanvasElement, params = new URLSearchParams(location.search);
try { applyReset(localStorage, sessionStorage); } catch { /* storage blocked */ }

/** The engine is a separate download so the title screen works long before it arrives. */
async function run() {
  if (skipsTitle(params)) {
    const box = document.getElementById('boot'), bar = box?.firstElementChild as HTMLElement | null; document.getElementById('landing')?.remove();
    try { const { boot } = await import('./core/engine'), g = await boot(canvas, f => { if (bar) bar.style.transform = `scaleX(${f})`; }); box?.remove(); g.events.on('state', ({ to }) => countPlay(to)); countPlay(g.state); } catch (e) { console.error(e); if (box) { box.className = 'failed'; box.textContent = 'Could not start: ' + ((e as Error)?.message ?? e); } } return;
  }
  const page = createLanding(document.getElementById('landing')!, params), reason = unsupportedReason(); if (reason) return page.unsupported(reason);
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); // let the drawing reach the screen first
  try { const { boot } = await import('./core/engine'); page.codeLoaded(); const g = await boot(canvas, (f, label) => page.progress(f, label)); g.events.on('state', ({ to }) => countPlay(to)); page.ready(g); } catch (e) { console.error(e); page.failed(e); }
}
countVisit(); void run();
