/** Gameplay: missions, story, side work, shops, homes and money. Installs g.missions and g.economy. */
import type { Game, System, SystemFactory } from '../core/types';
import { Album } from './activities/album';
import { CampusLife } from './activities/campuslife';
import { Collections } from './activities/collections';
import { Daily } from './activities/daily';
import { deliveryShift, Network } from './activities/delivery';
import { birdCensus } from './activities/census';
import { discGolf } from './activities/discgolf';
import { Finds } from './activities/finds';
import { Flow } from './activities/flow';
import { Goals } from './economy/goal';
import { Shoes } from './economy/kit';
import { Footing } from './footing';
import { Regulars } from './activities/regulars';
import { gliderJobs } from './activities/glider';
import { fountainHop } from './activities/fountains';
import { foodTruck } from './activities/foodtruck';
import { fragileRun } from './activities/fragile';
import { lostAndFound } from './activities/lostfound';
import { prankFeed, prankHints, prankScripts } from './activities/pranks';
import { RACES, raceScript } from './activities/races';
import { west } from './activities/west';
import { Stunts } from './activities/stunts';
import { bikeRecovery } from './activities/theft';
import { tourGuide } from './activities/tour';
import { golfTaxi, LINES, shuttleRun } from './activities/transport';
import { Caught } from './caught';
import { Coop } from './coop';
import { Goodwill } from './economy/goodwill';
import { createWallet } from './economy/wallet';
import { PROPERTIES } from './economy/property';
import { Litter } from './engine/litter';
import { MissionEngine } from './engine/missions';
import { pickLook, type Kit } from './engine/scene';
import { Sight } from './engine/sight';
import { loadModels } from './engine/things';
import { Mail } from './mail';
import { installPhone } from './phone';
import { Places, type XZ } from './places';
import { Respawn } from './respawn';
import { Sites } from './sites';
import { State } from './state';
import { act1 } from './story/act1';
import { act2 } from './story/act2';
import { act3 } from './story/act3';
import { Givers } from './story/givers';
import { Garage } from './town/garage';
import { Homes } from './town/homes';
import { Inside, type RoomService } from './town/inside';
import { Lift } from './town/lift';
import { Shops } from './town/shops';
import { Tracker } from './tracker';
import { Voice } from './voice';

export interface Gameplay { kit: Kit; engine: MissionEngine; respawn: Respawn; caught: Caught; givers: Givers; sites: Sites; garage: Garage; homes: Homes; shops: Shops; daily: Daily; finds: Finds; coop: Coop; network: Network; goodwill: Goodwill; flow: Flow; album: Album; life: CampusLife; collections: Collections; inside: Inside; lift: Lift; goals: Goals; regulars: Regulars; /** for src/interiors */ service: RoomService }

const factory: SystemFactory = (g: Game): System & { gp: Gameplay } => {
  const state = new State(g), places = new Places(g.map), litter = new Litter(g), kit: Kit = { g, state, places, litter, asks: new Set(), loads: new Set(), sight: new Sight(g), footing: new Footing(g), mail: new Mail(g), voice: new Voice(g), titleT: 0, look: who => pickLook(g, who) }; let daily: Daily | null = null;
  g.economy = createWallet(g, state, (k, n) => daily?.bump(k, n));
  const engine = new MissionEngine(kit); g.missions = engine; kit.mail.job = () => !!engine.run || !!engine.hold;
  const sites = new Sites(g, () => { if (kit.mail.party) return true; for (const a of kit.asks) if (a.pos.distanceTo(g.player.pos) < a.r && (typeof a.label === 'string' || a.label())) return true; return false; }), garage = new Garage(g, state, places, litter), homes = new Homes(kit, engine, garage, sites), shops = new Shops(kit, garage, sites), finds = new Finds(kit, engine, sites), stunts = new Stunts(kit, engine), coop = new Coop(kit, engine), network = new Network(kit), tracker = new Tracker(g), goodwill = new Goodwill(kit), flow = new Flow(kit), album = new Album(kit), life = new CampusLife(kit), collections = new Collections(kit, finds); homes.collections = collections; const inside = new Inside(kit, engine, collections, sites, homes, shops); daily = new Daily(kit); shops.goodwill = goodwill;
  const prankDefs = prankScripts(kit, finds), regulars = new Regulars(kit, engine);
  engine.add(...act1(places), ...act2(places), ...act3(places), deliveryShift(kit, network, n => coop.paid(n), regulars), regulars.script(), ...LINES.map(l => shuttleRun(kit, l)), golfTaxi(kit), fragileRun(kit), foodTruck(kit), tourGuide(kit), bikeRecovery(kit), fountainHop(kit, finds), ...prankDefs, lostAndFound(kit), birdCensus(kit), ...west(kit, regulars), ...life.jobs(), discGolf(kit), ...gliderJobs(kit), stunts.script(), ...RACES.map(r => raceScript(kit, r, id => coop.open(id))));
  // The player module gives the button to the closest prompt, so no two starting points may share a spot. Story givers stay put.
  const taken: XZ[] = [...places.feet, ...sites.points()]; for (const d of engine.defs.values()) if (d.kind !== 'story' && !d.moves) { const spot = places.apart(d.at(), taken, 13, d.kind !== 'activity' && !d.id.startsWith('t-')); taken.push(spot); d.at = () => spot; }
  const respawn = new Respawn(kit, engine), caught = new Caught(kit, engine), lift = new Lift(kit, engine), goals = new Goals(kit, engine), shoes = new Shoes(g), givers = new Givers(kit, engine, lift), day = daily, dev = ['at', 'cam', 'fly', 'auto'].some(k => g.params.has(k)); let opening = -1;

  // A new game opens with the first mission. A saved one starts at the last home. Dev URLs start wherever they say.
  g.events.on('state', e => { if (e.to === 'playing' && !state.d.seenIntro && !dev) { opening = 1.2; } });
  return {
    id: 'gameplay', gp: { kit, engine, respawn, caught, givers, sites, garage, homes, shops, daily, finds, coop, network, goodwill, flow, album, life, collections, inside, lift, goals, regulars, service: inside.service },
    start() {
      void loadModels(g); if (typeof document !== 'undefined') void kit.sight.load(places.feet).catch(e => console.warn('[gameplay] no plants for the cameras', e));
      shops.restore(); finds.start(); flow.start(); album.start(); collections.start([...engine.defs.values()].filter(d => d.kind !== 'delivery' && !d.unlisted).map(d => ({ id: d.id, name: d.name }))); prankFeed(kit, prankDefs, d => engine.unlocked(d), prankHints(kit, finds)); coop.start(); kit.front = id => { const p = PROPERTIES.find(q => q.id === id); return p ? homes.front(p) : null; }; installPhone(kit, engine, garage, homes, day, finds, lift, goals, shops, regulars);
      if (!dev && g.player.char) { const home = PROPERTIES.find(p => p.id === state.d.home) ?? PROPERTIES[0], p = homes.front(home); void g.player.teleport(p.x, p.z, p.heading); }
    },
    fixed() { for (const l of kit.loads) l.fixed(); },
    postFixed() { for (const l of kit.loads) l.post(); },
    late(dt) { for (const l of kit.loads) l.draw(dt); },
    update(dt) {
      if (g.state !== 'playing' || !g.player.char || dt <= 0) return;
      kit.mail.update(dt); if (opening > 0 && !kit.mail.party && (opening -= dt) <= 0) { state.d.seenIntro = true; state.touch(); if (!engine.done('s01')) engine.start('s01'); }
      state.update(dt); respawn.update(dt); caught.update(dt); engine.update(dt); litter.update(dt); givers.update(dt); sites.update(dt); finds.update(dt); stunts.update(dt); goals.update(dt); regulars.update(dt); shoes.update(); kit.footing.update(); kit.titleT = Math.max(0, kit.titleT - dt); homes.update(dt); day.update(dt); tracker.update(dt); goodwill.update(dt); flow.update(dt); life.update(dt); collections.update(dt); inside.update(dt); coop.update();
    },
    dispose() { engine.abort(); life.stop(); regulars.dispose(); finds.dispose(); coop.dispose(); state.commit(); },
  };
};
export default factory;
