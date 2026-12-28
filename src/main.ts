import { boot } from './core/engine';
const canvas = document.getElementById('game') as HTMLCanvasElement, bar = document.getElementById('boot-bar'), label = document.getElementById('boot-label'), root = document.getElementById('boot');
boot(canvas, (f, l) => { if (bar) bar.style.transform = `scaleX(${f})`; if (label && l) label.textContent = l; })
  .then(() => { root?.classList.add('done'); setTimeout(() => root?.remove(), 900); })
  .catch(e => { console.error(e); if (label) label.textContent = 'Could not start: ' + (e?.message ?? e); });
