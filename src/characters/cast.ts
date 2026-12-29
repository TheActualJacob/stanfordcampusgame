/** Shared context of the characters system: who exists, who is drawn how, and the pieces every person leans on. */
import type { Game } from '../core/types';
import type { Boarding } from './boarding';
import type { Motor } from './body/motor';
import type { Person } from './person';
import type { Rest } from './rig/skeleton';

export interface Cast {
  g: Game; people: Set<Person>; motor: Motor; boarding: Boarding;
  /** Skeleton of a base model: exact once its file is loaded, the generic one until then. */ restOf(base: string): Rest;
  /** Free a ragdoll if the limit is reached. */ roomForDoll(): void; /** outfit changed */ dressed(p: Person): void;
}
export const WOMEN = new Set(['f01', 'f03', 'f08', 'f12', 'prof_f', 'suit_f', 'jog_f', 'chef', 'medic', 'guard_f']);
