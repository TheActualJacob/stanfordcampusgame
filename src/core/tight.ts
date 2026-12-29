import type * as THREE from 'three';
/**
 * Two things that cost memory for nothing.
 *
 * Render targets: Safari's graphics layer keeps room for all smaller copies (mipmaps) of a texture until it is told that there will be none, a third on top of
 * every picture-sized buffer. A target that is read without mipmaps therefore gets a highest level of 0. Switching such a texture to a mipmap filter later
 * lifts the limit again.
 *
 * Shader texts: a linked program holds on to the shaders it was made from, and those to their text (100 to 200 KB each). See `forgetSource`.
 */
export function tighten(r: THREE.WebGLRenderer) {
  // The filter is remembered instead of asked for: three sets it right before it makes the storage, and any question to the graphics chip makes Safari wait for all queued work.
  const gl = r.getContext() as WebGL2RenderingContext, image = gl.texImage2D as (...a: unknown[]) => void, param = gl.texParameteri, MIN = gl.TEXTURE_MIN_FILTER, MAX = gl.TEXTURE_MAX_LEVEL, plain = (f: number) => f === gl.LINEAR || f === gl.NEAREST; let filter = 0;
  (gl as { texImage2D: unknown }).texImage2D = function (...a: unknown[]) { if (a.length === 9 && a[1] === 0 && a[8] === null && a[0] === gl.TEXTURE_2D && plain(filter)) param.call(gl, gl.TEXTURE_2D, MAX, 0); return image.apply(gl, a); };
  gl.texParameteri = function (target: number, name: number, value: number) { param.call(gl, target, name, value); if (name !== MIN || target !== gl.TEXTURE_2D) return; if (!plain(value)) param.call(gl, target, MAX, 1000); filter = value; };
}
/** Call when a program is linked and in use. It keeps working without its shaders. */
export function forgetSource(gl: WebGLRenderingContextBase, p: WebGLProgram) { for (const s of gl.getAttachedShaders(p) ?? []) { gl.detachShader(p, s); gl.deleteShader(s); } }
