/** Says in plain words why this browser cannot run the game, or null if it can. */
export function unsupportedReason(w: any = globalThis, makeCanvas: () => any = () => document.createElement('canvas')): string | null {
  if (typeof w.WebAssembly !== 'object' || typeof w.DecompressionStream !== 'function') return 'It is missing features the game needs. A current version of Chrome, Edge, Firefox or Safari will work.';
  let gl: any = null; try { gl = makeCanvas().getContext('webgl2'); } catch { /* handled below */ }
  if (!gl) return 'The game draws in 3D with WebGL 2, which is switched off or missing here. First quit your browser completely and open it again: that often fixes it, above all when an update is waiting. If not, turn on hardware acceleration in the browser settings, or try a current version of Chrome, Edge, Firefox or Safari.';
  gl.getExtension?.('WEBGL_lose_context')?.loseContext(); return null;
}
/** Short, readable version of a loading error. */
export function explain(e: unknown): string { const t = String((e as any)?.message ?? e); if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'This device is offline.'; if (/fetch|import|network|load/i.test(t)) return 'Part of the download did not arrive.'; if (/webgl|context/i.test(t)) return 'The browser could not start 3D graphics.'; return 'Something went wrong while starting the game.'; }
