import { WORLD } from '../../../../core/mapdata';
/** Terrain height on the GPU, the same triangles as map.height(). Needs `uniform highp sampler2D gHeight`. */
export const HEIGHT_GLSL = /* glsl */`
float gGroundY(vec2 p) {
  vec2 q = clamp((p - vec2(${WORLD.x0.toFixed(1)}, ${WORLD.z0.toFixed(1)})) / ${WORLD.cell.toFixed(1)}, vec2(0.), vec2(${(WORLD.n - 1.001).toFixed(3)})); ivec2 i = ivec2(q); vec2 f = q - vec2(i);
  float b = texelFetch(gHeight, i + ivec2(1, 0), 0).r, c = texelFetch(gHeight, i + ivec2(0, 1), 0).r;
  if (f.x + f.y <= 1.) { float a = texelFetch(gHeight, i, 0).r; return a + (b - a) * f.x + (c - a) * f.y; }
  float d = texelFetch(gHeight, i + ivec2(1, 1), 0).r; return d + (c - d) * (1. - f.x) + (b - d) * (1. - f.y);
}`;
