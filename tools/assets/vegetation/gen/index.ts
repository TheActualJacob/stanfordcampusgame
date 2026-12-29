/** All plants: name → meshes per level. */
import { SPECIES, UNDER } from '../../../../src/world/vegetation/species'; import { KINDS, lods } from './trees'; import { datepalm, fanpalm } from './palms'; import { under } from './under'; import { rng } from './util'; import type { Mesh } from './mesh';
export function tree(id: string, v: number): Mesh[] { const seed = SPECIES.findIndex(s => s.id === id) * 1000 + v * 37 + 11; return id === 'datepalm' ? datepalm(seed, v) : id === 'fanpalm' ? fanpalm(seed, v) : lods(KINDS[id](rng(seed), seed, v)); }
export const bush = (id: string, v: number): Mesh[] => under(id, UNDER.findIndex(s => s.id === id) * 1000 + v * 41 + 50021, v);
export { SPECIES, UNDER };
