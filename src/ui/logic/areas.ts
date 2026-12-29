import type { MapData } from '../../core/mapdata';
import { QUIET_PLACES } from '../../core/quiet';
/**
 * The area of campus or town at a point: the quiet line under the street name. Never the university's own name (docs/PLAY.md, rule 9).
 * Quiet places come first, then parks and the golf course from their real outlines, then the ellipses below, placed on map features.
 */
type Region = [name: string, x: number, z: number, rx: number, rz: number];
const REGIONS: Region[] = [
  // campus core
  ['The Oval', 21, -283, 95, 150], ['Main Quad', -44, 17, 175, 125], ['Hoover Tower', 262, -20, 120, 80], ['Meyer Green', 195, 170, 120, 125], ['White Plaza', 35, 285, 130, 85], ['Tresidder', -115, 380, 110, 90],
  ['Engineering Quad', -370, -120, 160, 255], ['Museum Way', -150, -590, 190, 130], ['Concert Hall', 325, -520, 125, 100], ['Business School', 662, -64, 165, 135], ['Encina Hall', 445, 40, 85, 80], ['The Row', 60, 780, 350, 250],
  // around it
  ['The Arboretum', 250, -1020, 420, 395], ['The Stadium', 740, -760, 190, 180], ['Athletic Fields', 900, -400, 330, 270], ['East Campus', 500, 370, 320, 300], ['Escondido Village', 1330, 191, 490, 460], ['Bonair Siding', 1045, -90, 120, 95], ['Rains Houses', 993, 710, 270, 225],
  ['Lake Lagunita', -576, 561, 240, 240], ['West Campus', -780, 150, 440, 320], ['The Red Barn', -1306, 311, 150, 140], ['Golf Course', -1450, 480, 430, 650], ['Medical Center', -620, -760, 350, 370], ['Stock Farm', -1020, -390, 270, 220], ['San Juan District', 350, 1330, 700, 420],
  // hills
  ['The Dish', 700, 1960, 380, 330], ['The Foothills', -350, 2300, 1700, 1100], ['Coyote Hill', 1762, 2850, 480, 480], ['Linear Accelerator', -2350, 1200, 650, 480],
  // towns
  ['Shopping Center', -110, -1709, 340, 380], ['Town & Country', 942, -1226, 240, 150], ['Downtown Palo Alto', 740, -2000, 540, 575], ['Palo Alto High', 1190, -1010, 170, 170], ['Professorville', 1400, -1560, 330, 330], ['Crescent Park', 1850, -2480, 700, 380], ['Rinconada', 2350, -1750, 480, 480],
  ['Old Palo Alto', 1950, -1050, 600, 420], ['Southgate', 1470, -620, 330, 280], ['Evergreen Park', 1950, -260, 400, 280], ['California Avenue', 2260, 90, 420, 230], ['College Terrace', 1840, 480, 380, 300], ['Research Park', 1950, 1400, 620, 620], ['Barron Park', 2650, 1500, 420, 700],
  ['Menlo Park', -1450, -2100, 1200, 800], ['Sand Hill', -1650, -650, 550, 420], ['Sharon Heights', -2450, -100, 550, 700],
];
const RENAME: [RegExp, string][] = [[/golf course/i, 'Golf Course'], [/^stanford university$/i, '']];
const tidy = (s: string) => { const t = s.split(/[;:|]/)[0].replace(/\s*\([^)]*\)\s*/g, ' ').trim(); for (const [r, to] of RENAME) if (r.test(t)) return to; return t; };

export function areaName(map: Pick<MapData, 'areasAt'>, x: number, z: number): string {
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 6000 || Math.abs(z) > 6000) return '';
  for (const q of QUIET_PLACES) if (Math.hypot(x - q.x, z - q.z) < q.r) return q.name;
  for (const a of map.areasAt(x, z)) if (a.name && (a.kind === 'golf' || (a.kind === 'park' && Math.min(a.bbox[2] - a.bbox[0], a.bbox[3] - a.bbox[1]) > 130))) { const n = tidy(a.name); if (n) return n; }
  let inside = '', size = Infinity, near = '', best = Infinity;
  for (const [n, cx, cz, rx, rz] of REGIONS) {
    const d = Math.hypot((x - cx) / rx, (z - cz) / rz), s = rx * rz; if (d <= 1) { if (s < size) { inside = n; size = s; } continue; }
    // Between areas: the one whose edge is nearest in metres. Measured in radii, a big area would reach far beyond itself.
    const m = Math.hypot(x - cx, z - cz) * (1 - 1 / d); if (m < best) { best = m; near = n; }
  }
  return inside || near;
}
/** Holds a name steady: a new area counts only once it has been seen twice in a row, so walking a border does not flicker. */
export class SteadyName { value = ''; private next = ''; see(n: string) { if (!this.value || n === this.value) { this.value = n || this.value; this.next = ''; } else if (n === this.next) { this.value = n; this.next = ''; } else this.next = n; return this.value; } reset() { this.value = this.next = ''; } }
export const AREA_NAMES = REGIONS.map(r => r[0]);
