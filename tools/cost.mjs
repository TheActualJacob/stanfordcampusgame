/**
 * What a part of the picture costs, measured inside one running game by hiding and showing it every few frames. Other browsers slow both sides alike,
 * so this works on a busy Mac where tools/perf.mjs does not.
 *   PART="__veg.group" node tools/shot.mjs --q "auto=1&nohud=1&tod=17&q=high&cam=151,1.8,-760,104,3" --wait 6 --size 1512x860 --script tools/cost.mjs --out shots/cost.png --timeout 200
 * PART is an expression for an Object3D, or a name in the scene.
 */
export default async (page, { log }) => log(await page.evaluate(async part => {
  const g = __game, gl = g.renderer.getContext(), px = new Uint8Array(4), one = () => { const t = performance.now(); g.render(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; }, med = a => a.sort((x, y) => x - y)[a.length >> 1];
  let o; try { o = (0, eval)(part); } catch { /* a name */ } if (!o?.isObject3D) o = g.scene.getObjectByName(part); if (!o) return 'not found: ' + part + '; try ' + g.scene.children.map(c => c.name).filter(Boolean).join(', ');
  for (let i = 0; i < 10; i++) one(); const A = [], B = [], D = []; for (let r = 0; r < 12; r++) { const a = [], b = []; o.visible = true; one(); for (let i = 0; i < 4; i++) a.push(one()); o.visible = false; one(); for (let i = 0; i < 4; i++) b.push(one()); A.push(...a); B.push(...b); D.push(med(a) - med(b)); } o.visible = true;
  return `${part}: with ${med(A).toFixed(1)} ms, without ${med(B).toFixed(1)} ms, costs ${med(D).toFixed(1)} ms`; }, process.env.PART || '__veg.group'));
