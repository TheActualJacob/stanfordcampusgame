import type { SystemFactory } from '../core/types';
import { Ai } from './ai';

/** Traffic, pedestrians and campus safety. Installs g.ai and g.wanted. */
const factory: SystemFactory = g => new Ai(g);
export default factory;
