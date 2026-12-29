/**
 * Copy of the scene depth for soft particles. Taken once per frame from whatever is bound when the first fx mesh draws (after the opaque
 * scene), so it works with any post-processing chain, multisampled or not. If the driver refuses, particles simply lose their soft edge.
 * Everybody shares one copy, `sceneDepth()`: it has the size of the whole picture, and taking it interrupts the pass.
 */
import * as THREE from 'three';

export class SceneDepth {
  readonly uniforms = { uDepth: { value: null as THREE.Texture | null }, uDepthOn: { value: 0 }, uProj: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2(1, 1) } };
  private tex: THREE.Texture | null = null; private raw: WebGLTexture | null = null; private fbo: WebGLFramebuffer | null = null; private w = 0; private h = 0; private fmt = 0; private frame = -1; private bad = 0; private blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  constructor() { this.blank.needsUpdate = true; this.uniforms.uDepth.value = this.blank; }
  /** Call from onBeforeRender. Does its work once for every picture that is drawn. */
  capture(r: THREE.WebGLRenderer, cam: THREE.Camera) {
    const frame = r.info.render.frame;
    const P = cam.projectionMatrix.elements; this.uniforms.uProj.value.set(P[10], P[14]); if (frame === this.frame || this.bad > 3) return; this.frame = frame;
    const gl = r.getContext() as WebGL2RenderingContext, cur = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null, rt = r.getRenderTarget(), size = r.getDrawingBufferSize(this.uniforms.uRes.value); let w = size.x, h = size.y; if (rt) { w = rt.width; h = rt.height; size.set(w, h); }
    if (!w || !h) return; const fmt = this.format(gl, cur); if (!fmt) { this.off(); return; }
    if (w !== this.w || h !== this.h || fmt !== this.fmt) this.make(r, gl, w, h, fmt);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, cur); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, cur);
    if (this.check > 0) { this.check--; const e = gl.getError(); if (e) { this.bad++; this.off(); return; } } this.uniforms.uDepth.value = this.tex; this.uniforms.uDepthOn.value = 1;
  }
  private check = 0;
  private off() { this.uniforms.uDepth.value = this.blank; this.uniforms.uDepthOn.value = 0; }
  private format(gl: WebGL2RenderingContext, cur: WebGLFramebuffer | null): number {
    const at = cur ? gl.DEPTH_ATTACHMENT : gl.DEPTH, q = (p: number) => gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER, at, p); if (this.known === cur && this.fmt) return this.fmt; if (q(gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE) === gl.NONE) return 0; this.known = cur;
    const bits = q(gl.FRAMEBUFFER_ATTACHMENT_DEPTH_SIZE), float = q(gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE) === gl.FLOAT; let stencil = 0; try { const s = cur ? gl.STENCIL_ATTACHMENT : gl.STENCIL; if (gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER, s, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE) !== gl.NONE) stencil = gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER, s, gl.FRAMEBUFFER_ATTACHMENT_STENCIL_SIZE); } catch { /* no stencil */ }
    return stencil ? (float ? gl.DEPTH32F_STENCIL8 : gl.DEPTH24_STENCIL8) : float ? gl.DEPTH_COMPONENT32F : bits === 16 ? gl.DEPTH_COMPONENT16 : gl.DEPTH_COMPONENT24;
  }
  private known: WebGLFramebuffer | null | undefined;
  private make(r: THREE.WebGLRenderer, gl: WebGL2RenderingContext, w: number, h: number, fmt: number) {
    if (this.raw) gl.deleteTexture(this.raw); if (this.fbo) gl.deleteFramebuffer(this.fbo); this.w = w; this.h = h; this.fmt = fmt; const st = fmt === gl.DEPTH24_STENCIL8 || fmt === gl.DEPTH32F_STENCIL8;
    this.raw = gl.createTexture(); r.state.activeTexture(gl.TEXTURE0); r.state.bindTexture(gl.TEXTURE_2D, this.raw); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const prev = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING); this.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, st ? gl.DEPTH_STENCIL_ATTACHMENT : gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.raw, 0); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, prev);
    this.tex = new THREE.ExternalTexture(this.raw); gl.getError(); this.check = 3;
  }
}
let one: SceneDepth | null = null;
export const sceneDepth = () => (one ??= new SceneDepth());
