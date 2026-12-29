/** Gameplay: missions, story, side work, shops, homes and money. Installs g.missions and g.economy. */
import type { Game, System, SystemFactory } from '../core/types';
import { createWallet } from './economy/wallet';
import { Litter } from './engine/litter';
import { MissionEngine } from './engine/missions';
import { pickLook, type Kit } from './engine/scene';
import { Places } from './places';
import { Respawn } from './respawn';
import { State } from './state';
import { act1 } from './story/act1';
import { act2 } from './story/act2';
import { act3 } from './story/act3';
import { Givers } from './story/givers';

export interface Gameplay { kit: Kit; engine: MissionEngine; respawn: Respawn; givers: Givers }

const factory: SystemFactory = (g: Game): System & { gp: Gameplay } => {
  const state = new State(g), places = new Places(g.map), litter = new Litter(g), kit: Kit = { g, state, places, litter, look: who => pickLook(g, who) };
  g.economy = createWallet(g, state);
  const engine = new MissionEngine(kit); g.missions = engine; engine.add(...act1(places), ...act2(places), ...act3(places));
  const respawn = new Respawn(kit, engine), givers = new Givers(kit, engine);
  return {
    id: 'gameplay', gp: { kit, engine, respawn, givers },
    update(dt) { if (g.state !== 'playing' || !g.player.char) return; state.update(dt); respawn.update(dt); engine.update(dt); litter.update(dt); givers.update(dt); },
    dispose() { engine.abort(); state.commit(); },
  };
};
export default factory;
