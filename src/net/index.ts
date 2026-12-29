import type { SystemFactory } from '../core/types';
import { createNet } from './net';

/** Optional peer-to-peer multiplayer. Idle (and without any network traffic) until the player hosts or joins. */
const factory: SystemFactory = g => createNet(g);
export default factory;
