import type { SystemFactory } from '../core/types';
import { Ai } from './ai';

/** Traffic and pedestrians. Installs g.ai and g.conduct. */
const factory: SystemFactory = g => new Ai(g);
export default factory;
