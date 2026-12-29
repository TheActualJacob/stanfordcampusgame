import type { SystemFactory } from './types';
/** Load order = factory/start/update order. Each id is one owner's module; a module that fails to load is skipped with an error. */
export const SYSTEMS: { id: string; load: () => Promise<{ default: SystemFactory }> }[] = [
  { id: 'env', load: () => import('../render/index') },
  { id: 'ground', load: () => import('../world/ground/index') },
  { id: 'landmarks', load: () => import('../world/landmarks/index') },
  { id: 'landmarks2', load: () => import('../world/landmarks2/index') },
  { id: 'buildings', load: () => import('../world/buildings/index') },
  { id: 'vegetation', load: () => import('../world/vegetation/index') },
  { id: 'props', load: () => import('../world/props/index') },
  { id: 'wildlife', load: () => import('../wildlife/index') },
  { id: 'fx', load: () => import('../fx/index') },
  { id: 'vehicles', load: () => import('../vehicles/index') },
  { id: 'characters', load: () => import('../characters/index') },
  { id: 'player', load: () => import('../player/index') },
  { id: 'gadgets', load: () => import('../gadgets/index') },
  { id: 'ai', load: () => import('../ai/index') },
  { id: 'gameplay', load: () => import('../gameplay/index') },
  { id: 'interiors', load: () => import('../interiors/index') },
  { id: 'net', load: () => import('../net/index') },
  { id: 'audio', load: () => import('../audio/index') },
  { id: 'ui', load: () => import('../ui/index') },
  { id: 'landing', load: () => import('../landing/index') },
];
