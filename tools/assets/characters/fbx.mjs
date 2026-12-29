/** three's FBXLoader in Node: images are never loaded, only names kept. */
import fs from 'node:fs';
globalThis.window ??= globalThis; globalThis.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(v) {} }) };
const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
export function loadFbx(file) { const b = fs.readFileSync(file), w = console.warn; console.warn = () => {}; try { return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); } finally { console.warn = w; } }
