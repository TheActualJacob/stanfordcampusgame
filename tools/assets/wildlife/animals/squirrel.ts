/** Eastern fox squirrel, the one on every lawn: grizzled brown back, rust belly and feet, a tail as long as the rest. Metres. */
import { Body, Mesh, ball, noise, tube } from '../sculpt.ts';
import { BONE_NAMES, Q, W, both, claw, ear, eye, hex, leg, mix, smooth, tint, type Model, type V } from '../kit.ts';
const N = BONE_NAMES.quad;
export function squirrel(): Model {
  const J: Record<string, V> = {
    pelvis: [-.066, .071, 0], spine: [-.024, .083, 0], chest: [.026, .077, 0], neck: [.056, .08, 0], neck2: [.069, .086, 0], head: [.081, .091, 0], jaw: [.094, .087, 0], earL: [.086, .112, -.0135], earR: [.086, .112, .0135],
    tail1: [-.1, .074, 0], tail2: [-.146, .084, 0], tail3: [-.192, .102, 0], tail4: [-.234, .13, 0], tail5: [-.268, .165, 0],
    FRa: [.043, .064, .02], FRb: [.024, .035, .027], FRc: [.041, .0125, .0245], FRd: [.05, .0048, .025], HRa: [-.058, .062, .025], HRb: [-.016, .044, .041], HRc: [-.072, .0155, .037], HRd: [-.033, .0055, .039],
  };
  for (const k of Object.keys(J)) if (/^[FH]R/.test(k)) J[k[0] + 'L' + k[2]] = [J[k][0], J[k][1], -J[k][2]];
  const back = hex('#6a5e4f'), side = hex('#7d6a54'), rust = hex('#a87c56'), foot = hex('#957352'), dark = hex('#3a322b'), pale = hex('#b8997a'), face = hex('#746352'), tailTop = hex('#75593f'), tailEdge = hex('#ab8058');
  const b = new Body(N, (p, n, part, near) => {
    const g = noise(p[0] * 260, p[1] * 260, p[2] * 260), q = noise(p[0] * 60 + 9, p[1] * 60, p[2] * 60), tail = part.startsWith('tail'), x = p[0];
    if (tail) { const under = smooth(.2, -.7, n[1]), e = smooth(.45, .95, Math.abs(n[2])); return { c: tint(tint(tint(tailTop, dark, .38 * q + .2), tailEdge, .55 * e), rust, .5 * under), fur: mix(.012, .03, smooth(-.098, -.15, x)) }; }
    const legs = Math.min(near('fore'), near('fore2'), near('hind'), near('hind2')), limb = smooth(-.004, .012, Math.min(near('body'), near('neck')) - legs), low = smooth(.034, .016, p[1]) * smooth(-.002, .006, near('body') - Math.min(near('fore2'), near('fore3'), near('hind2'), near('hind3'), legs)), head = smooth(.066, .08, x + (p[1] - .09) * .4), belly = smooth(.05, -.62, n[1]) * (1 - .55 * limb);
    let c = tint(back, side, smooth(.8, .05, n[1])); c = tint(c, dark, .34 * g * smooth(-.2, .6, n[1])); c = tint(c, rust, belly); c = tint(c, foot, Math.max(low * .9, limb * .3 * smooth(.055, .03, p[1]))); c = tint(c, dark, low * .15 * g);
    let h = tint(face, back, smooth(.095, .105, p[1])); h = tint(h, dark, .26 * g); h = tint(h, pale, smooth(.093, .081, p[1]) * .85); const d = Math.hypot(x - .1015, p[1] - .099, Math.abs(p[2]) - .0165); h = tint(h, pale, smooth(.0096, .0068, d) * .85); h = tint(h, dark, smooth(.125, .131, x) * .6); c = tint(c, h, head);
    return { c, fur: mix(mix(mix(.0105, .008, belly), .0055, limb), .0045, head) * mix(1, .3, smooth(.095, .124, x)) * mix(1, .35, low) };
  }, .00125);
  b.cone('body', 'pelvis', J.pelvis, J.spine, .035, .037, .008, { bone2: 'spine', s: [1, 1, .94] }).cone('body', 'spine', J.spine, J.chest, .037, .032, .008, { bone2: 'chest', s: [1, 1, .94] }).cone('body', 'chest', J.chest, J.neck, .032, .025, .008, { s: [1, 1, .92] }).ball('body', 'pelvis', [-.088, .066, 0], .024, [1, 1, 1], .018);
  b.cone('neck', 'neck', J.neck, J.neck2, .025, .0225, .008, { bone2: 'neck2' }).cone('neck', 'neck2', J.neck2, J.head, .0225, .019, .006, { bone2: 'head' });
  b.ball('head', 'head', [.0905, .0965, 0], .0192, [1.12, .98, .97], .009).cone('head', 'head', [.106, .0925, 0], [.1245, .0868, 0], .0125, .0072, .01, { s: [1, 1, .88] }).ball('head', 'head', [.1, .0885, .0085], .0098, [1.1, .92, .9], .008, { pair: true }).cone('head', 'jaw', [.1, .0835, 0], [.1195, .0815, 0], .0072, .0042, .006);
  b.cone('tail', 'tail1', [-.088, .071, 0], J.tail2, .0125, .0165, .004, { bone2: 'tail2' }).cone('tail', 'tail2', J.tail2, J.tail3, .0165, .0195, .002, { bone2: 'tail3' }).cone('tail', 'tail3', J.tail3, J.tail4, .0195, .0195, .002, { bone2: 'tail4' }).cone('tail', 'tail4', J.tail4, J.tail5, .0195, .0165, .002, { bone2: 'tail5' }).cone('tail', 'tail5', J.tail5, [-.302, .208, 0], .0165, .006, .002);
  leg(b, 'hind', ['H*a', 'H*b', 'H*c', 'H*d'], [J.HRa, J.HRb, J.HRc, J.HRd, [-.017, .0042, .04]], [.026, .0155, .007, .0054, .0038], .012, { kTop: .02, squash: [1.12, 1.12, .78] }); b.ball('hind', 'H*a', [-.05, .053, .029], .0265, [1.2, 1.12, .7], .02, { pair: true });
  leg(b, 'fore', ['F*a', 'F*b', 'F*c', 'F*d'], [J.FRa, J.FRb, J.FRc, J.FRd, [.0585, .0036, .0253]], [.0165, .0105, .0062, .0048, .0034], .009, { kTop: .016, squash: [1.15, 1.1, .8] });
  for (let i = 0; i < 4; i++) { const z = (i - 1.5) * .0034; b.cone('fore4', 'F*d', [.053, .0042, .025 + z], [.0635 - Math.abs(i - 1.5) * .0022, .0026, .0253 + z * 1.55], .0023, .0016, .0022, { pair: true }); const q = (i - 1.5) * .0037; b.cone('hind4', 'H*d', [-.029, .0046, .0393 + q], [-.012 - Math.abs(i - 1.5) * .003, .0028, .0401 + q * 1.5], .0026, .0018, .0024, { pair: true }); }
  b.flow('body', [0, .078, 0], [-1, 0, 0], [0, -1, 0], .034).flow('neck', J.neck, [-1, -.25, 0], [0, -1, 0], .022).flow('head', J.head, [-1, .1, 0], [0, -1, 0], .017).flow('tail', J.tail1, [-1, .55, 0], [0, -1, 0], .017);
  const extras = (lod: number) => {
    const s = new Mesh(); s.append(eye(s, { c: [.1015, .0992, .0135], r: .0055, out: [.34, .22, 1], iris: hex('#1b0f08'), pupil: .8, ring: pale, lod, bone: Q.head }));
    ear(s, { at: [.0855, .1085, .0118], up: [-.2, 1, .45], front: [.8, 0, .75], l: .0215, w: .0175, cup: .85, point: .22, bone: Q.earR, lod, outer: hex('#94704f'), inner: hex('#b59476'), edge: hex('#7d5e43'), fur: .002 });
    if (!lod) { for (let i = 0; i < 4; i++) { const z = (i - 1.5) * .0033; claw(s, [.0635 - Math.abs(i - 1.5) * .0022, .0027, .0253 + z * 1.55], [1, .1, z * 60], [0, -1, 0], .0045, .0009, hex('#241b14'), Q.FRd, 0); const q = (i - 1.5) * .0036; claw(s, [-.012 - Math.abs(i - 1.5) * .003, .0029, .0401 + q * 1.5], [1, .1, q * 50], [0, -1, 0], .0048, .001, hex('#241b14'), Q.HRd, 0); }
      for (let i = 0; i < 5; i++) { const y = .0868 - i * .0014; tube(s, [[.121 - i * .0014, y, .0058], [.117, y - .001 + (i - 2) * -.002, .022], [.109, y + (2 - i) * .005 - .002, .037]], [.00022, .00016, .00006], 3, { mat: 'horn', c: hex('#17120e'), skin: W([Q.head, 1]), gloss: .4 });} }
    const m = new Mesh(); both(m, s, N); if (lod < 2) ball(m, [.1312, .0872, 0], .0036, [1, .25, 0], 1.6, lod ? 2 : 3, lod ? 6 : 9, { mat: 'skin', c: hex('#2a1d18'), gloss: .75, skin: W([Q.head, 1]), stretch: [.8, .8, 1.05] }); return m;
  };
  return { id: 'squirrel', kind: 'quad', joints: J, lods: [b.build(3000, { lift: .1 }).append(extras(0)), b.build(1050, { lift: .32 }).append(extras(1)), b.build(260, { lift: .42, color: .3, error: .3 }).append(extras(2))], shell: b.build(1300) };
}
