import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { known, SURFACES } from '../src/vehicles/tyres';

const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []));
describe('surfaces under a wheel', () => {
  it('takes concrete for anything it does not know', () => { for (const s of ['stone', '', undefined, null, 3, 'toString', 'constructor']) expect(known(s)).toBe('concrete'); for (const s of Object.keys(SURFACES)) expect(known(s)).toBe(s); });
  it('every surface a collider is tagged with is in the table', () => {
    const odd: string[] = []; let n = 0; for (const f of files('src')) for (const m of readFileSync(f, 'utf8').matchAll(/\bsurface: ?'([a-z_]+)'/g)) { n++; if (!Object.hasOwn(SURFACES, m[1])) odd.push(`${f}: ${m[1]}`); }
    expect(n).toBeGreaterThan(4); expect(odd).toEqual([]);
  });
});
