export * from './lib.mjs'; import { normals } from './lib.mjs'; import { fixWinding } from './wheels.mjs';
/** Smooth normals for a code-made surface; winding decides which way is out, so open shells keep the side they were given. */
export const fixNormals = (p, crease = 45) => normals(fixWinding(p), crease);
