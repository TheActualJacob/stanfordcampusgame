/** Audio system: mixer, synthesised effects, vehicles, ambience and radio. Silent and harmless where WebAudio is missing. */
import type { SystemFactory } from '../core/types';
import { AudioSystem } from './system';

const factory: SystemFactory = g => new AudioSystem(g);
export default factory;
