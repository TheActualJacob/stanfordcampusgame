/** The list of party games: rules for the host, and our own side of each. */
import type { PartyKind } from '../api';
import { BallPlay, ballRules } from './ball';
import { BingoPlay, bingoRules } from './bingo';
import { FlagPlay, flagRules } from './flag';
import { RelayPlay, relayRules } from './relay';
import { FreezePlay, freezeRules } from './freeze';
import { HidePlay, hideRules } from './hide';
import type { PlayMaker } from './kit';
import type { Rules } from './rules';

export const RULES: Record<PartyKind, Rules> = { freeze: freezeRules, hide: hideRules, ball: ballRules, flag: flagRules, relay: relayRules, bingo: bingoRules };
export const PLAYS: Record<PartyKind, PlayMaker> = { freeze: k => new FreezePlay(k), hide: k => new HidePlay(k), ball: k => new BallPlay(k), flag: k => new FlagPlay(k), relay: k => new RelayPlay(k), bingo: k => new BingoPlay(k) };
export { Games } from './engine';
export { Party } from './party';
export { GamesView } from './view';
