/** The list of party games: rules for the host, and our own side of each. */
import type { PartyKind } from '../api';
import { FreezePlay, freezeRules } from './freeze';
import type { PlayMaker } from './kit';
import type { Rules } from './rules';

export const RULES: Record<PartyKind, Rules> = { freeze: freezeRules };
export const PLAYS: Record<PartyKind, PlayMaker> = { freeze: k => new FreezePlay(k) };
export { Games } from './engine';
export { Party } from './party';
export { GamesView } from './view';
