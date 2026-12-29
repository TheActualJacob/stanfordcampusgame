/** Small objects to carry, find, place and tidy up. Built from a few shared shapes; no physics, no textures except optional lettering on signs. */
import * as THREE from 'three';
import type { Game } from '../../core/types';

type Shape = 'box' | 'can' | 'ball' | 'cone' | 'ring' | 'plate';
/** shape, colour, size x y z, position x y z, rotation x y z */
type Part = [Shape, number, [number, number, number], [number, number, number], [number, number, number]?];
const Q = Math.PI / 2, RED = 0xb83a4b, CREAM = 0xf4ead6, DARK = 0x2b2724, WOOD = 0x8a5a34, GREEN = 0x3f7d4e, YELLOW = 0xf2c53d, BLUE = 0x3e78b2, STEEL = 0xaab2b8, /** a lit screen */ GLOW = 0xdfe9f5;
const KINDS = {
  can: [['can', RED, [0.07, 0.13, 0.07], [0, 0.065, 0]], ['can', STEEL, [0.065, 0.01, 0.065], [0, 0.135, 0]]],
  bottle: [['can', GREEN, [0.08, 0.2, 0.08], [0, 0.1, 0]], ['can', GREEN, [0.03, 0.1, 0.03], [0, 0.25, 0]]],
  paper: [['ball', CREAM, [0.14, 0.11, 0.13], [0, 0.06, 0]]],
  peel: [['ball', YELLOW, [0.2, 0.05, 0.08], [0, 0.03, 0]], ['ball', YELLOW, [0.08, 0.05, 0.2], [0, 0.03, 0]]],
  cup: [['can', CREAM, [0.09, 0.12, 0.09], [0, 0.06, 0]], ['can', WOOD, [0.1, 0.02, 0.1], [0, 0.125, 0]]],
  bin: [['can', 0x46555c, [0.62, 0.95, 0.62], [0, 0.475, 0]], ['ring', 0x9fb4ba, [0.66, 0.66, 0.5], [0, 0.95, 0], [Q, 0, 0]]],
  scooter: [['box', DARK, [0.85, 0.05, 0.16], [0, 0.12, 0]], ['can', DARK, [0.2, 0.05, 0.2], [0.42, 0.1, 0], [Q, 0, 0]], ['can', DARK, [0.2, 0.05, 0.2], [-0.42, 0.1, 0], [Q, 0, 0]], ['can', STEEL, [0.045, 1, 0.045], [0.38, 0.6, 0], [0, 0, 0.12]], ['box', DARK, [0.04, 0.04, 0.46], [0.32, 1.1, 0]]],
  plant: [['can', WOOD, [0.34, 0.24, 0.34], [0, 0.12, 0]], ['ball', GREEN, [0.42, 0.34, 0.42], [0, 0.36, 0]]],
  flowers: [['can', WOOD, [0.34, 0.24, 0.34], [0, 0.12, 0]], ['ball', GREEN, [0.44, 0.38, 0.44], [0, 0.38, 0]], ['ball', RED, [0.14, 0.14, 0.14], [0.12, 0.6, 0.05]], ['ball', YELLOW, [0.14, 0.14, 0.14], [-0.1, 0.62, 0.1]], ['ball', CREAM, [0.14, 0.14, 0.14], [0, 0.64, -0.12]]],
  duck: [['ball', YELLOW, [0.22, 0.15, 0.17], [0, 0.07, 0]], ['ball', YELLOW, [0.12, 0.12, 0.12], [0.08, 0.19, 0]], ['cone', 0xe8842c, [0.06, 0.07, 0.06], [0.16, 0.18, 0], [0, 0, -Q]]],
  gnome: [['can', BLUE, [0.24, 0.28, 0.24], [0, 0.16, 0]], ['ball', 0xe6b48f, [0.17, 0.17, 0.17], [0, 0.38, 0]], ['ball', CREAM, [0.17, 0.2, 0.12], [0.05, 0.31, 0]], ['cone', RED, [0.2, 0.3, 0.2], [0, 0.58, 0]]],
  scarf: [['ring', RED, [0.5, 0.5, 0.9], [0, 0, 0], [Q, 0, 0]], ['box', RED, [0.1, 0.55, 0.16], [0.24, -0.26, 0.08]], ['box', CREAM, [0.11, 0.08, 0.17], [0.24, -0.46, 0.08]]],
  note: [['box', YELLOW, [0.012, 0.1, 0.1], [0, 0, 0]]],
  eyes: [['ball', 0xffffff, [0.08, 0.2, 0.2], [0, 0, 0.12]], ['ball', 0xffffff, [0.08, 0.2, 0.2], [0, 0, -0.12]], ['ball', DARK, [0.06, 0.09, 0.09], [0.035, -0.03, 0.12]], ['ball', DARK, [0.06, 0.09, 0.09], [0.035, 0.03, -0.12]]],
  flamingo: [['ball', 0xf08ba4, [0.42, 0.26, 0.22], [0, 0.72, 0]], ['can', 0xf08ba4, [0.05, 0.46, 0.05], [0.2, 0.96, 0], [0, 0, -0.25]], ['ball', 0xf08ba4, [0.12, 0.1, 0.09], [0.28, 1.2, 0]], ['cone', DARK, [0.05, 0.12, 0.05], [0.37, 1.17, 0], [0, 0, -2]], ['can', STEEL, [0.02, 0.6, 0.02], [0.05, 0.3, 0.04]], ['can', STEEL, [0.02, 0.6, 0.02], [-0.05, 0.3, -0.04]]],
  cone: [['cone', 0xe8702a, [0.34, 0.62, 0.34], [0, 0.34, 0]], ['can', CREAM, [0.23, 0.1, 0.23], [0, 0.36, 0]], ['box', DARK, [0.4, 0.04, 0.4], [0, 0.02, 0]]],
  mat: [['box', WOOD, [0.9, 0.03, 0.55], [0, 0.015, 0]]],
  box: [['box', 0xb98a55, [0.5, 0.4, 0.4], [0, 0.2, 0]], ['box', CREAM, [0.51, 0.02, 0.09], [0, 0.4, 0]]],
  bag: [['box', 0xb98a55, [0.3, 0.4, 0.2], [0, 0.2, 0]], ['ring', DARK, [0.14, 0.14, 0.3], [0, 0.44, 0]]],
  laptop: [['box', STEEL, [0.26, 0.02, 0.36], [0, 0.01, 0]], ['box', DARK, [0.02, 0.24, 0.36], [-0.15, 0.13, 0], [0, 0, 0.25]]],
  tuba: [['cone', 0xd9a63a, [0.62, 0.5, 0.62], [0, 0.98, 0], [Math.PI, 0, 0]], ['ring', 0xd9a63a, [0.5, 0.66, 1.2], [0, 0.42, 0]], ['can', 0xd9a63a, [0.12, 0.7, 0.12], [0, 0.5, 0]]],
  dog: [['box', 0xc08a4e, [0.56, 0.24, 0.24], [0, 0.42, 0]], ['box', 0xc08a4e, [0.24, 0.22, 0.2], [0.36, 0.6, 0]], ['box', 0x9a6a38, [0.12, 0.1, 0.12], [0.52, 0.56, 0]], ['box', 0x9a6a38, [0.06, 0.16, 0.04], [0.32, 0.66, 0.12]], ['box', 0x9a6a38, [0.06, 0.16, 0.04], [0.32, 0.66, -0.12]], ['box', 0xc08a4e, [0.08, 0.32, 0.08], [0.2, 0.16, 0.08]], ['box', 0xc08a4e, [0.08, 0.32, 0.08], [0.2, 0.16, -0.08]], ['box', 0xc08a4e, [0.08, 0.32, 0.08], [-0.2, 0.16, 0.08]], ['box', 0xc08a4e, [0.08, 0.32, 0.08], [-0.2, 0.16, -0.08]], ['can', 0xc08a4e, [0.05, 0.3, 0.05], [-0.34, 0.6, 0], [0, 0, 0.7]]],
  keys: [['ring', STEEL, [0.12, 0.12, 0.6], [0, 0.03, 0], [Q, 0, 0]], ['box', YELLOW, [0.13, 0.015, 0.04], [0.12, 0.03, 0]]],
  book: [['box', BLUE, [0.2, 0.05, 0.28], [0, 0.03, 0]], ['box', CREAM, [0.19, 0.035, 0.26], [0.01, 0.03, 0]]],
  sign: [['can', STEEL, [0.06, 1.5, 0.06], [0, 0.75, 0]], ['box', CREAM, [0.05, 0.6, 0.95], [0.04, 1.4, 0]]],
  plank: [['box', WOOD, [1, 0.03, 1], [0, -0.016, 0]]],
  board: [['can', WOOD, [0.09, 1.5, 0.09], [0, 0.75, -0.6]], ['can', WOOD, [0.09, 1.5, 0.09], [0, 0.75, 0.6]], ['box', CREAM, [0.06, 0.8, 1.5], [0, 1.35, 0]]],
  basket: [['can', STEEL, [0.07, 1.5, 0.07], [0, 0.75, 0]], ['ring', YELLOW, [0.66, 0.66, 0.8], [0, 1.45, 0], [Q, 0, 0]], ['can', STEEL, [0.62, 0.16, 0.62], [0, 0.68, 0]], ['ring', 0x8d979d, [0.42, 0.42, 0.25], [0, 1.1, 0], [Q, 0, 0]]],
  tee: [['box', 0x5d6b63, [2.6, 0.05, 1.5], [0, 0.025, 0]], ['can', WOOD, [0.12, 1.1, 0.12], [-1.1, 0.55, 0.9]], ['box', CREAM, [0.05, 0.36, 0.5], [-1.05, 1.05, 0.9]]],
  target: [['plate', CREAM, [16, 0.03, 16], [0, 0.03, 0]], ['plate', RED, [11, 0.03, 11], [0, 0.05, 0]], ['plate', CREAM, [6, 0.03, 6], [0, 0.07, 0]], ['plate', RED, [2, 0.03, 2], [0, 0.09, 0]]],
  stool: [['can', 0x44688f, [0.42, 0.4, 0.42], [0, 0.2, 0]], ['can', CREAM, [0.43, 0.04, 0.43], [0, 0.41, 0]]],
  table: [['box', WOOD, [1.6, 0.07, 0.8], [0, 0.76, 0]], ['box', DARK, [0.07, 0.74, 0.7], [-0.65, 0.37, 0]], ['box', DARK, [0.07, 0.74, 0.7], [0.65, 0.37, 0]]],
  stall: [['box', WOOD, [2.2, 0.08, 1.1], [0, 0.95, 0]], ['box', CREAM, [2.2, 0.9, 0.05], [0, 0.48, 0.52]], ['box', RED, [2.6, 0.08, 1.7], [0, 2.3, 0], [0.12, 0, 0]], ['can', WOOD, [0.07, 2.3, 0.07], [-1.1, 1.15, -0.6]], ['can', WOOD, [0.07, 2.3, 0.07], [1.1, 1.15, -0.6]], ['can', WOOD, [0.07, 2.2, 0.07], [-1.1, 1.1, 0.6]], ['can', WOOD, [0.07, 2.2, 0.07], [1.1, 1.1, 0.6]]],
  stage: [['box', DARK, [7, 0.7, 4.5], [0, 0.35, 0]], ['box', 0x44372f, [7.1, 0.06, 4.6], [0, 0.72, 0]], ['box', DARK, [0.9, 1.7, 0.8], [2.7, 1.6, -1.8]], ['box', DARK, [0.9, 1.7, 0.8], [2.7, 1.6, 1.8]]],
  screen: [['can', STEEL, [0.1, 5, 0.1], [0, 2.5, -3.2]], ['can', STEEL, [0.1, 5, 0.1], [0, 2.5, 3.2]], ['box', GLOW, [0.08, 3.4, 6.2], [0, 3.2, 0]]],
  rug: [['box', 0x44688f, [1.9, 0.03, 1.5], [0, 0.02, 0]], ...[-0.5, -0.25, 0, 0.25, 0.5].map((z, i): Part => ['box', i % 2 ? YELLOW : CREAM, [1.9, 0.034, i % 2 ? 0.05 : 0.1], [0, 0.02, z * 1.2]])],
  flag: [['can', STEEL, [0.025, 1.3, 0.025], [0, 0.5, 0]], ['box', RED, [0.02, 0.3, 0.44], [0, 0.98, 0.23]]],
  leaves: [['ball', 0x8a7a34, [0.8, 0.34, 0.62], [0, 0.1, 0]], ['ball', 0x7d8a3c, [0.52, 0.3, 0.5], [0.16, 0.24, 0.1]], ['ball', 0xa3702c, [0.46, 0.26, 0.42], [-0.2, 0.22, -0.12]], ['ball', 0x6b6a2c, [0.36, 0.22, 0.34], [-0.05, 0.36, 0.06]]],
  umbrella: [['can', STEEL, [0.04, 2.2, 0.04], [0, 1.1, 0]], ['cone', BLUE, [2.4, 0.6, 2.4], [0, 2.3, 0]]],
  balloon: [['ball', RED, [0.34, 0.42, 0.34], [0, 0, 0]], ['can', CREAM, [0.008, 0.7, 0.008], [0, -0.55, 0]]],
  bowl: [['can', CREAM, [0.3, 0.14, 0.3], [0, 0.07, 0]], ['can', 0xd9772b, [0.26, 0.02, 0.26], [0, 0.145, 0]]],
  cake: [['can', CREAM, [0.6, 0.22, 0.6], [0, 0.11, 0]], ['ring', 0xf0a6b6, [0.6, 0.6, 0.5], [0, 0.22, 0], [Q, 0, 0]]],
  fishbowl: [['ball', 0x9ed0dd, [0.42, 0.36, 0.42], [0, 0.2, 0]], ['ball', 0xe8702a, [0.13, 0.08, 0.05], [0.03, 0.2, 0]]],
  crate: [['box', WOOD, [0.45, 0.4, 0.45], [0, 0.2, 0]], ['box', CREAM, [0.46, 0.05, 0.46], [0, 0.3, 0]]],
} satisfies Record<string, Part[]>;
export type ThingKind = keyof typeof KINDS;
export const THINGS = Object.keys(KINDS) as ThingKind[];

const GEO: Record<Shape, THREE.BufferGeometry> = { box: new THREE.BoxGeometry(1, 1, 1), can: new THREE.CylinderGeometry(0.5, 0.5, 1, 14), ball: new THREE.SphereGeometry(0.5, 14, 10), cone: new THREE.ConeGeometry(0.5, 1, 14), ring: new THREE.TorusGeometry(0.5, 0.05, 8, 20), plate: new THREE.CylinderGeometry(0.5, 0.5, 1, 40) };
const mats = new Map<number, THREE.MeshStandardMaterial>();
const mat = (c: number) => { let m = mats.get(c); if (!m) mats.set(c, (m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, ...(c === GLOW ? { emissive: c, emissiveIntensity: 0.85 } : {}) }))); return m; };

/** A new object of this kind, standing on its origin, front along +X. `tint` recolours the first part. `text` letters signs and boards. */
let models: typeof import('./models') | null = null;
/** Fetch the good models once the game is running. Whatever is made before that has the simple shape. */
export async function loadModels(g: Game): Promise<void> { if (typeof document === 'undefined') return; try { const m = await import('./models'); m.prepare(g); models = m; } catch (e) { console.warn('[gameplay] no fine models', e); } }
export function makeThing(kind: ThingKind, o: { tint?: number; text?: string } = {}): THREE.Group {
  const root = new THREE.Group(); root.name = kind;
  const good = models?.fine(kind, o.tint); if (good) root.add(...good); else
  for (const [i, [shape, color, s, p, r]] of (KINDS[kind] as Part[]).entries()) { const m = new THREE.Mesh(GEO[shape], mat(i === 0 && o.tint !== undefined ? o.tint : color)); m.scale.set(...s); m.position.set(...p); if (r) m.rotation.set(...r); m.castShadow = s[0] * s[2] > 0.01; root.add(m); }
  const face = o.text && (kind === 'sign' || kind === 'board') ? lettering(o.text, kind === 'board' ? [1.4, 0.7] : [0.9, 0.55]) : null; if (face) { face.position.set(kind === 'board' ? 0.035 : 0.07, kind === 'board' ? 1.35 : 1.4, 0); face.rotation.y = Q; root.add(face); }
  return root;
}
/** Text on a small plate. Nothing where there is no canvas (tests). */
function lettering(text: string, [w, h]: [number, number]): THREE.Mesh | null {
  if (typeof document === 'undefined') return null; const c = document.createElement('canvas'), x = c.getContext('2d'); if (!x) return null; c.width = 512; c.height = Math.round((512 * h) / w);
  x.fillStyle = '#f4ead6'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#2b2724'; x.textAlign = 'center'; x.textBaseline = 'middle'; const lines = text.split('\n'); let px = Math.min(110, (c.height * 0.8) / lines.length); x.font = `600 ${px}px sans-serif`; const wide = Math.max(...lines.map(l => x.measureText(l).width)); if (wide > 470) { px *= 470 / wide; x.font = `600 ${px}px sans-serif`; }
  lines.forEach((l, i) => x.fillText(l, c.width / 2, c.height / 2 + (i - (lines.length - 1) / 2) * px * 1.15)); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 })); m.userData.own = true; return m;
}
/** Free what is not shared. */
export function dropThing(o: THREE.Object3D) { o.removeFromParent(); o.traverse(q => { if (q instanceof THREE.Mesh && q.userData.own) { q.geometry.dispose(); const m = q.material as THREE.MeshStandardMaterial; m.map?.dispose(); m.dispose(); } }); }
