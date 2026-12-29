import type { Game, SystemFactory } from '../core/types';
import { UiCore } from './core';
import { mount } from './shell';
/** HUD, radar, map, phone, menus and touch controls. Without a DOM (Node tests) only the logic runs. */
const factory: SystemFactory = (g: Game) => {
  const core = new UiCore(g); g.ui = core.api();
  const shell = typeof document === 'undefined' ? null : mount(g, core);
  return {
    id: 'ui',
    init: () => shell?.init(),
    start() { core.start(); shell?.start(); },
    update(dt) { if (shell) shell.update(); else core.update(dt); },
    late() { shell?.late(); },
  };
};
export default factory;
