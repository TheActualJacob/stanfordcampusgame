import type { SystemFactory } from '../core/types';
import { getLanding } from './app';
import { Cinema } from './cinema';
import { KEY, parseVisit, snapshot } from './visits';

/** The in-engine half of the title screen: saves how far the player has come, rests the renderer behind the drawing, and films the campus in 'world' mode. */
const factory: SystemFactory = g => {
  let played = 0, cinema: Cinema | null = null, warm = 0; const canvas = g.renderer.domElement;
  const store = () => { if (played < 1) return; g.save.set(KEY, snapshot(g, parseVisit(g.save.get(KEY, null)), played)); played = 0; };
  return {
    id: 'landing',
    /** The invitation is this page's to accept: without this, `net` would join it in the background before the visitor has typed a name or chosen to play alone. */
    init() { if (getLanding()) g.params.delete('join'); },
    start() {
      g.events.on('state', ({ to }) => { if (to !== 'playing') store(); }); const page = getLanding(); if (!page) return; if (page.mode === 'world') cinema = new Cinema(g);
      // Nothing of the 3D view shows through the drawing: warm the shaders up, then draw one frame in thirty until play starts.
      const draw = g.render; g.render = dt => { if (page.covering && warm >= 20 && g.time.frame % 30) return; warm++; draw.call(g, dt); };
    },
    update(dt) { if (g.state === 'playing') { played += dt; if (played >= 10) store(); } },
    late(dt) {
      const page = getLanding(); if (!cinema || !page) return; if (!page.filming) { cinema.stop(); if (canvas.style.opacity) canvas.style.opacity = ''; return; }
      const arch = page.root.querySelector<HTMLElement>('.t-arch-mark')?.getBoundingClientRect(), w = innerWidth, h = innerHeight; if (arch) g.camera.setViewOffset(w, h, w / 2 - arch.x, h / 2 - arch.y, w, h); // centre the picture on the arch
      cinema.update(dt, matchMedia('(prefers-reduced-motion: reduce)').matches); canvas.style.opacity = String(1 - cinema.veil);
    },
  };
};
export default factory;
