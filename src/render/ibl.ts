import * as THREE from 'three';
/** Keeps one filtered environment cube in step with the sky. The capture is spread over seven frames, so a refresh never shows as a hitch. */
export class SkyLight {
  private src: THREE.WebGLCubeRenderTarget; private cam: THREE.CubeCamera; /** shared, so its programs are built once */ readonly pmrem: THREE.PMREMGenerator; private out: THREE.WebGLCubeRenderTarget | null = null; private step = -1; private again = false;
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene) {
    this.src = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.cam = new THREE.CubeCamera(.1, 10, this.src); this.cam.coordinateSystem = r.coordinateSystem; this.cam.updateCoordinateSystem(); this.cam.updateMatrixWorld(true); this.pmrem = new THREE.PMREMGenerator(r);
  }
  get texture(): THREE.Texture | null { return this.out?.texture ?? null; }
  /** Ask for a refresh. Requests during a capture queue one more. */
  request() { if (this.step < 0) this.step = 0; else this.again = true; }
  /** Advance the capture; `now` finishes it in this frame. Returns true when a new map is ready. */
  tick(now = false): boolean {
    if (this.step < 0) return false; const old = this.r.getRenderTarget(), ac = this.r.autoClear; this.r.autoClear = true; let ready = false;
    do { if (this.step < 6) { this.r.setRenderTarget(this.src, this.step); this.r.render(this.scene, this.cam.children[this.step] as THREE.Camera); this.step++; } else { this.out = this.pmrem.fromCubemap(this.src.texture as unknown as THREE.CubeTexture, this.out as any) as unknown as THREE.WebGLCubeRenderTarget; this.step = this.again ? 0 : -1; this.again = false; ready = true; } } while (now && !ready);
    this.r.autoClear = ac; this.r.setRenderTarget(old); return ready;
  }
}
