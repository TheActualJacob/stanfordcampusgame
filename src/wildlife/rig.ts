/**
 * Bones of the two kinds of body every animal is made of. Shared by the sculptor (tools/assets/wildlife, plain erasable TypeScript that Node
 * imports directly) and the runtime. Rest pose: standing, facing +X, up +Y, right +Z, all bone axes parallel to the world, so a bone's rest
 * matrix is only its joint position. L is -Z, R is +Z.
 */
const quad = [
  'pelvis', 'spine', 'chest', 'neck', 'neck2', 'head', 'jaw', 'earL', 'earR', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5',
  'FLa', 'FLb', 'FLc', 'FLd', 'FRa', 'FRb', 'FRc', 'FRd', 'HLa', 'HLb', 'HLc', 'HLd', 'HRa', 'HRb', 'HRc', 'HRd', /* something held in the paws or the mouth */ 'held',
] as const;
const bird = [
  'body', 'neck1', 'neck2', 'neck3', 'head', 'jaw', 'tail', 'tailL', 'tailR', 'LLa', 'LLb', 'LLc', 'LRa', 'LRb', 'LRc', 'foldL', 'foldR',
  'WLa', 'WLb', 'WLc', 'WLd', 'WRa', 'WRb', 'WRc', 'WRd',
] as const;
export type QuadBone = (typeof quad)[number]; export type BirdBone = (typeof bird)[number];
/** a dog's lead: points along a line */ const rope = Array.from({ length: 13 }, (_, i) => 'r' + i);
export type Kind = 'quad' | 'bird' | 'rope';
export const BONE_NAMES: Record<Kind, readonly string[]> = { quad, bird, rope };
const QP: Record<QuadBone, QuadBone | null> = {
  pelvis: null, spine: 'pelvis', chest: 'spine', neck: 'chest', neck2: 'neck', head: 'neck2', jaw: 'head', earL: 'head', earR: 'head',
  tail1: 'pelvis', tail2: 'tail1', tail3: 'tail2', tail4: 'tail3', tail5: 'tail4',
  FLa: 'chest', FLb: 'FLa', FLc: 'FLb', FLd: 'FLc', FRa: 'chest', FRb: 'FRa', FRc: 'FRb', FRd: 'FRc',
  HLa: 'pelvis', HLb: 'HLa', HLc: 'HLb', HLd: 'HLc', HRa: 'pelvis', HRb: 'HRa', HRc: 'HRb', HRd: 'HRc', held: 'head',
};
const BP: Record<BirdBone, BirdBone | null> = {
  body: null, neck1: 'body', neck2: 'neck1', neck3: 'neck2', head: 'neck3', jaw: 'head', tail: 'body', tailL: 'tail', tailR: 'tail',
  LLa: 'body', LLb: 'LLa', LLc: 'LLb', LRa: 'body', LRb: 'LRa', LRc: 'LRb', foldL: 'body', foldR: 'body',
  WLa: 'body', WLb: 'WLa', WLc: 'WLb', WLd: 'WLc', WRa: 'body', WRb: 'WRa', WRc: 'WRb', WRd: 'WRc',
};
export const PARENTS: Record<Kind, Int8Array> = { quad: Int8Array.from(quad, b => (QP[b] ? quad.indexOf(QP[b]!) : -1)), bird: Int8Array.from(bird, b => (BP[b] ? bird.indexOf(BP[b]!) : -1)), rope: new Int8Array(13).fill(-1) };
export const Q = Object.fromEntries(quad.map((b, i) => [b, i])) as Record<QuadBone, number>;
export const B = Object.fromEntries(bird.map((b, i) => [b, i])) as Record<BirdBone, number>;
/** Rows of the bone texture are this many bones wide. */
export const MAX_BONES = 32;
/** What a surface is made of; stored per vertex, read by the shader. */
export const MAT = { fur: 0, feather: 1, flight: 2, horn: 3, skin: 4, eye: 5, hoof: 6, wing: 7 } as const;
export type Mat = keyof typeof MAT;
