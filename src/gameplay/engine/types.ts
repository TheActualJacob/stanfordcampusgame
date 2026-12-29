import type { MissionInfo } from '../../core/types';
import type { XZ } from '../places';
import type { Mission } from './pursuit';

export interface StageDef { name: string; run(m: Mission): Promise<void> }
/** What a script reports when it ends well. Story missions leave it empty; activities fill it in. */
export interface Result { title?: string; sub?: string; reward?: number; medal?: number; best?: number; /** lower is better (times) or higher (scores) */ better?: 'low' | 'high'; /** false: finished but not won, no pass credit */ won?: boolean }
export interface ScriptDef {
  id: string; name: string; giver: string; kind: MissionInfo['kind']; /** One line for lists. */ blurb: string; act?: number;
  /** Where it starts. */ at(): XZ; /** Scripts that must be done first. */ needs?: string[]; /** Extra condition. */ when?(): boolean;
  /** Marker on the map, if not the usual one for its kind. */ icon?: string; /** Phone section, if not the usual one for its kind. */ group?: string;
  reward?: number; /** Seconds for a gold medal. */ gold?: number; stages: StageDef[];
  /** Called once per finished run, before the card. */ onPass?(m: Mission): void;
  /** Called when it fails or is cancelled. */ onFail?(m: Mission): void;
  /** Its place changes from time to time, so nobody may fix it. */ moves?: boolean;
  /** Shown in lists but not started from a marker by the generic marker code. */ unlisted?: boolean;
}
export const stage = (name: string, run: StageDef['run']): StageDef => ({ name, run });
