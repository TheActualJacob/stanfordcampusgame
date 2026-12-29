import type { Game } from '../core/types';
import { clamp, smooth } from './geom';

export type Zone = 'campus' | 'downtown' | 'residential' | 'school' | 'hospital' | 'industrial' | 'open';

/** Where and when things are busy. Zone lookups are cached on a 64 m grid. */
export class Zones {
  private cache = new Map<number, Zone>();
  constructor(private g: Game) {}

  at(x: number, z: number): Zone {
    const i = Math.floor(x / 64), j = Math.floor(z / 64), k = (i + 512) * 1024 + (j + 512);
    let v = this.cache.get(k);
    if (!v) this.cache.set(k, (v = this.lookup(i * 64 + 32, j * 64 + 32)));
    return v;
  }
  private lookup(x: number, z: number): Zone {
    const kinds = new Set(this.g.map.areasAt(x, z).map(a => a.kind));
    if (kinds.has('zone_retail') || kinds.has('zone_commercial')) return 'downtown';
    if (kinds.has('zone_hospital')) return 'hospital';
    if (kinds.has('zone_school')) return 'school';
    if (kinds.has('zone_university')) { let built = 0; for (const b of this.g.map.buildingGrid.query(x - 90, z - 90, x + 90, z + 90)) if (!b.part) built += b.area; return built > 2500 ? 'campus' : 'open'; }
    if (kinds.has('zone_residential')) return 'residential';
    if (kinds.has('zone_industrial')) return 'industrial';
    const m = this.g.map.nearestEdge(x, z, undefined, 90);
    return m ? (m.edge.cls === 5 ? 'residential' : 'open') : 'open';
  }

  /** 0..1.2 road traffic by hour: commuter peaks, quiet nights. */
  traffic(): number {
    const h = this.g.env.tod, bump = (c: number, w: number) => Math.exp(-(((h - c + 36) % 24 - 12) ** 2) / (2 * w * w));
    return clamp(0.12 + 0.62 * smooth((h - 5.5) / 2.5) * smooth((24 - h) / 4) + 0.4 * bump(8.6, 1) + 0.45 * bump(17.5, 1.4), 0.12, 1.15);
  }
  /** 0..1.3 people on foot by zone and hour, with a rush each time classes change. */
  people(zone: Zone): number {
    const h = this.g.env.tod, day = smooth((h - 6.5) / 2) * smooth((23.5 - h) / 3), minute = (h % 1) * 60;
    const rain = this.g.env.weather === 'rain' ? 0.55 : 1;
    let k: number;
    if (zone === 'campus') { const rush = h > 8 && h < 17.5 && (minute > 48 || minute < 8) ? 0.55 : 0; k = 0.08 + day * (h < 18.5 ? 0.75 : 0.45) + rush; }
    else if (zone === 'downtown') k = 0.1 + day * (0.95 + (h > 11.3 && h < 13.7 ? 0.35 : 0) + (h > 17.5 && h < 21.5 ? 0.35 : 0));
    else if (zone === 'residential') k = 0.03 + day * 0.24;
    else if (zone === 'open') k = 0.02 + day * 0.3;
    else k = 0.05 + day * 0.4;
    return k * rain;
  }
}
