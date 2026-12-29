/** The list of party games: rules for the host, and our own side of each. */
import type { PartyKind } from '../api';
import { FreezePlay, freezeRules } from './freeze';
import { HidePlay, hideRules } from './hide';
import type { PlayMaker } from './kit';
import type { Rules } from './rules';

export const RULES: Record<PartyKind, Rules> = { freeze: freezeRules, hide: hideRules };
export const PLAYS: Record<PartyKind, PlayMaker> = { freeze: k => new FreezePlay(k), hide: k => new HidePlay(k) };
export { Games } from './engine';
export { Party } from './party';
export { GamesView } from './view';
