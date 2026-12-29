import { describe, expect, it } from 'vitest';
import { hash } from '../src/core/rng';
import { PORCH_ON, porchDoors, porchGeometry, porchLit } from '../src/world/buildings/porchlights';
import type { Door } from '../src/world/buildings/types';

describe('lamps beside front doors', () => {
  it('burn at the share of homes the wall shader uses, and only at main doors of homes', () => {
    let on = 0; for (let i = 0; i < 4000; i++) { const id = 'w' + (230000000 + i * 37), lit = porchLit(id), x = ((hash(id) & 255) * .618) % 1; expect(lit).toBe(x < PORCH_ON); on += +lit; } expect(on / 4000).toBeGreaterThan(PORCH_ON - .05); expect(on / 4000).toBeLessThan(PORCH_ON + .05);
    const lit = [...Array(50).keys()].map(i => 'w' + i).find(porchLit)!, door = (kind: Door['kind'], building = lit): Door => ({ building, x: 10, y: 5, z: 20, heading: 0, width: 1, kind });
    expect(porchDoors([door('main'), door('side'), door('garage')], () => ({ use: 'house' }))).toHaveLength(1); expect(porchDoors([door('main')], () => ({ use: 'office' }))).toHaveLength(0); expect(porchDoors([door('main')], () => undefined)).toHaveLength(0);
  });
  it('light what is in front of the door, never the room behind it', () => {
    const g = porchGeometry([{ building: 'w1', x: 100, y: 5, z: 200, heading: 0, width: 1, kind: 'main' }], () => 4.6, 90, 190)!, p = g.getAttribute('position').array as Float32Array; expect(p.length).toBeGreaterThan(60);
    for (let i = 0; i < p.length; i += 3) { expect(Number.isFinite(p[i] + p[i + 1] + p[i + 2])).toBe(true); expect(p[i] + 90).toBeGreaterThan(100); expect(p[i + 1]).toBeGreaterThan(4.3); } expect(porchGeometry([], () => 0, 0, 0)).toBeNull();
  });
});
