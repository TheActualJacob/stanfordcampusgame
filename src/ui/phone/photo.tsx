import * as THREE from 'three';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Game } from '../../core/types';
import { useEnv } from '../menus/host';
import { Btn, Icon, useNav } from '../menus/kit';
import type { Nav } from '../nav';
import { Pictures } from './pictures';

const LOOKS = [{ id: 'none', name: 'Natural', css: 'none' }, { id: 'golden', name: 'Golden hour', css: 'sepia(.35) saturate(1.35) contrast(1.05) hue-rotate(-8deg)' }, { id: 'postcard', name: 'Postcard', css: 'saturate(1.5) contrast(1.12) brightness(1.05)' }, { id: 'archive', name: 'Archive', css: 'grayscale(1) contrast(1.15)' }, { id: 'faded', name: 'Faded', css: 'saturate(.65) contrast(.9) brightness(1.1) sepia(.15)' }];
/** Free camera on a leash around the player. It drives g.camera after the player controller has run. */
export class PhotoCam {
  pos = new THREE.Vector3(); yaw = 0; pitch = 0; fov = 55; private look = new THREE.Vector3(); private home = new THREE.Vector3(); private wasFov: number; drag = { x: 0, y: 0 }; move = { x: 0, y: 0, up: 0 };
  constructor(private g: Game) { const c = g.camera, d = c.getWorldDirection(new THREE.Vector3()); this.pos.copy(c.position); this.home.copy(g.player.pos); this.yaw = Math.atan2(d.z, d.x); this.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)); this.wasFov = c.fov; this.fov = c.fov; }
  update(dt: number, nav: Nav) {
    const k = nav.keys, on = (c: string) => (k.has(c) ? 1 : 0), p = nav.pad, f = on('KeyW') + on('ArrowUp') - on('KeyS') - on('ArrowDown') - p.ly + this.move.y, r = on('KeyD') + on('ArrowRight') - on('KeyA') - on('ArrowLeft') + p.lx + this.move.x, u = on('KeyE') - on('KeyQ') + p.rt - p.lt + this.move.up, sp = 7 * dt * (k.has('ShiftLeft') ? 2.5 : 1);
    this.yaw += this.drag.x * .0035 * (this.fov / 60) + p.rx * 1.8 * dt; this.pitch = THREE.MathUtils.clamp(this.pitch - this.drag.y * .0035 * (this.fov / 60) - p.ry * 1.4 * dt, -1.45, 1.45); this.drag.x = this.drag.y = 0;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), n = this.pos.clone(); n.x += (cy * f - sy * r) * sp; n.z += (sy * f + cy * r) * sp; n.y += u * sp;
    const off = n.clone().sub(this.home), max = 45; if (off.length() > max) n.copy(this.home).add(off.setLength(max)); n.y = Math.max(n.y, this.g.map.height(n.x, n.z) + .3); const d = n.clone().sub(this.pos), len = d.length(); if (len > 1e-4) { const hit = this.g.physics.spherecast?.(this.pos, d.normalize(), .25, len); if (hit == null || hit >= len) this.pos.copy(n); }
    const c = this.g.camera, q = Math.cos(this.pitch); this.look.set(this.pos.x + cy * q, this.pos.y + Math.sin(this.pitch), this.pos.z + sy * q); this.g.player.camera.shot({ pos: this.pos, look: this.look, fov: this.fov, blend: 0 }); c.position.copy(this.pos); c.lookAt(this.look); if (c.fov !== this.fov) { c.fov = this.fov; c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }
  end() { this.g.player.camera.shot(null); this.g.camera.fov = this.wasFov; this.g.camera.updateProjectionMatrix(); }
}

/** Renders a frame and reads it back in the same task, so the drawing buffer is still there. */
export async function shoot(g: Game, css: string, maxWidth = Infinity): Promise<Blob | null> {
  g.render(0); const src = g.renderer.domElement, cv = document.createElement('canvas'), k = Math.min(1, maxWidth / src.width); cv.width = Math.round(src.width * k); cv.height = Math.round(src.height * k); const c = cv.getContext('2d')!; if (css !== 'none') c.filter = css; c.drawImage(src, 0, 0, cv.width, cv.height); return new Promise(r => cv.toBlob(b => r(b), 'image/jpeg', .92));
}

export function Photo({ cam }: { cam: PhotoCam }) {
  const { g, core, close, host } = useEnv(), [look, setLook] = useState(0), [shot, setShot] = useState<{ url: string; blob: Blob } | null>(null), [flash, setFlash] = useState(0), [bad, setBad] = useState(false), view = useRef<HTMLDivElement>(null), busy = useRef(false);
  useEffect(() => { const cv = g.renderer.domElement; cv.style.filter = LOOKS[look].css; return () => { cv.style.filter = ''; }; }, [look]); useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);
  const snap = async () => { if (busy.current) return; busy.current = true; setBad(false); core.sound('ui_shutter'); setFlash(n => n + 1); try { const b = await shoot(g, LOOKS[look].css), small = await shoot(g, LOOKS[look].css, 480); if (b) { setShot({ url: URL.createObjectURL(b), blob: b }); g.economy.stat('photos', 1); const r = core.album.add({ subjects: [] }, g.env.tod); for (const d of r.dropped) void Pictures.remove(d); if (small) await Pictures.put(r.id, small); core.changed.emit(); } else setBad(true); } catch { setBad(true); } finally { busy.current = false; } };
  const save = () => { if (!shot) return; const name = `farm-run-${Math.round(g.time.now)}.jpg`, f = new File([shot.blob], name, { type: 'image/jpeg' }); if (g.input.device === 'touch' && navigator.canShare?.({ files: [f] })) { void navigator.share({ files: [f] }).catch(() => {}); return; } const a = document.createElement('a'); a.href = shot.url; a.download = name; a.click(); };
  const step = (d: number) => setLook(i => (i + d + LOOKS.length) % LOOKS.length), zoom = (d: number) => { cam.fov = Math.max(14, Math.min(90, cam.fov + d)); };
  const ref = useNav<HTMLDivElement>(k => { if (shot) return false; if (k === 'ok') { if (host.nav.keys.has('KeyE')) return true; if (document.activeElement?.closest('.tools')) return false; void snap(); return true; } if (k === 'prev' || k === 'next') { if (host.nav.keys.has('KeyQ')) return true; step(k === 'next' ? 1 : -1); return true; } if (k === 'alt') { step(1); return true; } return k !== 'back' && !document.activeElement?.closest('.tools'); });
  useEffect(() => {
    const el = view.current!, pts = new Map<number, { x: number; y: number }>(); const down = (e: PointerEvent) => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); (document.activeElement as HTMLElement | null)?.blur(); }, up = (e: PointerEvent) => { pts.delete(e.pointerId); };
    const move = (e: PointerEvent) => { const o = pts.get(e.pointerId); if (!o) return; if (pts.size === 1) { cam.drag.x += e.clientX - o.x; cam.drag.y += e.clientY - o.y; } else { const [a, b] = [...pts.values()], d0 = Math.hypot(a.x - b.x, a.y - b.y); o.x = e.clientX; o.y = e.clientY; const [c, d] = [...pts.values()]; zoom((d0 - Math.hypot(c.x - d.x, c.y - d.y)) * .12); } o.x = e.clientX; o.y = e.clientY; }, wheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.sign(e.deltaY) * 3); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('wheel', wheel, { passive: false });
  }, []);
  const hold = (ax: 'x' | 'y' | 'up', v: number) => ({ onPointerDown: (e: PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); cam.move[ax] = v; }, onPointerUp: () => { cam.move[ax] = 0; }, onPointerCancel: () => { cam.move[ax] = 0; } });
  const touch = g.input.device === 'touch';
  return <div ref={ref} class="photo" data-stick=""><div class="finder" ref={view}><i /><i /><i /><i /></div>{flash > 0 && !core.still && <div class="flash" key={flash} />}
    {shot ? <div class="print panel"><img src={shot.url} alt="Your photo" /><div class="pair"><Btn first kind="primary" onClick={save}>Save photo</Btn><Btn onClick={() => setShot(null)}>Take another</Btn></div></div>
      : <div class="tools"><Btn icon="cross" label="Leave photo mode" onClick={close} /><button type="button" class="btn plain lookname" aria-label={`Look: ${LOOKS[look].name}`} onClick={() => step(1)}><Icon n="layers" /><span>{LOOKS[look].name}</span></button><button type="button" class="shutter" aria-label="Take photo" onClick={() => void snap()} /><Btn icon="minus" label="Zoom out" onClick={() => zoom(8)} /><Btn icon="plus" label="Zoom in" onClick={() => zoom(-8)} /></div>}
    {touch && !shot && <div class="pmove">{([['up', 'y', 1, 'Forward'], ['left', 'x', -1, 'Left'], ['down', 'y', -1, 'Back'], ['right', 'x', 1, 'Right']] as const).map(([n, a, v, l]) => <button type="button" key={n} class={`round ${n}`} aria-label={l} {...hold(a, v)}><Icon n={n} /></button>)}</div>}
    {!touch && !shot && <p class="hint">{g.input.device === 'pad' ? 'Sticks move and look, triggers rise and sink, A takes the photo' : 'WASD moves, Q and E sink and rise, drag to look, scroll to zoom, Enter takes the photo'}</p>}{bad && <p class="err" role="alert">The photo did not come out. Try again.</p>}</div>;
}
