/** Every one-shot and loop id, plus the lenient lookup used by g.audio.play(). */
import { HORNS } from './horns';
import { IMPACTS } from './impacts';
import { INTERFACE } from './interface';
import { PEOPLE } from './people';
import type { SoundBank, SoundDef } from './types';
import { WORLD } from './world';

export const SOUNDS: SoundBank = { ...IMPACTS, ...HORNS, ...PEOPLE, ...WORLD, ...INTERFACE };
export const SOUND_IDS = Object.keys(SOUNDS);

/** Baked sample rate per sound. Dark or band-limited sounds are stored at a lower rate, which halves the memory of the bank. */
const RATES: [RegExp, number][] = [[/^(plane|thunder|train\.pass|amb\.city|amb\.wind|amb\.room|car\.stop|sting\.wasted)$/, 16000], [/^(voice|crowd|bell|police|car\.start|dog|amb\.leafblower|explosion|car\.wreck|horn\.(bus|truck|fire|train))/, 24000], [/^(glass|ui|cash|bike\.bell|hit\.metal|hit\.sign|gadget\.airhorn)/, 44100]];
export const rateOf = (id: string): number => RATES.find(([re]) => re.test(id))?.[1] ?? 32000;

/** Names other systems are likely to use. Keys are normalised (lower case, letters and digits only). */
const ALIASES: Record<string, string> = {
  // ui
  click: 'ui.click', button: 'ui.click', press: 'ui.click', uiclick: 'ui.click', hover: 'ui.hover', focus: 'ui.hover', move: 'ui.hover', navigate: 'ui.hover', nav: 'ui.hover', select: 'ui.select', confirm: 'ui.select', accept: 'ui.select', ok: 'ui.select', toggle: 'ui.click', slider: 'ui.tick', uimove: 'ui.hover', uiok: 'ui.select', uiconfirm: 'ui.select', uiaccept: 'ui.select', uitoggle: 'ui.click', uinav: 'ui.hover', uifocus: 'ui.hover', uitab: 'ui.click', tab: 'ui.click',
  back: 'ui.back', cancel: 'ui.back', uicancel: 'ui.back', open: 'ui.open', close: 'ui.close', menuopen: 'ui.open', menuclose: 'ui.close', uipause: 'ui.open', pause: 'ui.open', resume: 'ui.close', error: 'ui.error', deny: 'ui.error', denied: 'ui.error', invalid: 'ui.error', uideny: 'ui.error', uidenied: 'ui.error', nofunds: 'ui.error', notify: 'ui.notify', notification: 'ui.notify', uinotification: 'ui.notify', alert: 'ui.notify', objective: 'ui.notify', uiobjective: 'ui.notify', hint: 'ui.notify', message: 'ui.message', chat: 'ui.message', uichat: 'ui.message', text: 'ui.message', sms: 'ui.message', phonemessage: 'ui.message', type: 'ui.type', key: 'ui.type', keypress: 'ui.type', tick: 'ui.tick', scroll: 'ui.tick', wheel: 'ui.tick', map: 'ui.map', waypoint: 'ui.waypoint', camera: 'ui.camera', shutter: 'ui.camera', photo: 'ui.camera', snapshot: 'ui.camera',
  phone: 'phone.vibrate', ring: 'phone.ring', ringtone: 'phone.ring', phonecall: 'phone.ring', call: 'phone.ring', phoneopen: 'ui.open', phoneclose: 'ui.close', phonebuzz: 'phone.vibrate', vibrate: 'phone.vibrate', dial: 'phone.dial', hangup: 'phone.hangup',
  // money, progress
  cash: 'cash.gain', money: 'cash.gain', coin: 'cash.gain', coins: 'cash.gain', earn: 'cash.gain', reward: 'cash.gain', tip: 'cash.gain', income: 'cash.gain', buy: 'cash.spend', purchase: 'cash.spend', register: 'cash.spend', shop: 'cash.spend', pay: 'cash.spend', sell: 'cash.gain', uibuy: 'cash.spend', uipurchase: 'cash.spend', uicash: 'cash.gain',
  success: 'sting.passed', win: 'sting.passed', victory: 'sting.passed', missionpassed: 'sting.passed', missionpass: 'sting.passed', missioncomplete: 'sting.passed', missionsuccess: 'sting.passed', passed: 'sting.passed', pass: 'sting.passed', complete: 'sting.passed', fail: 'sting.failed', failed: 'sting.failed', lose: 'sting.failed', missionfailed: 'sting.failed', missionfail: 'sting.failed', missionstart: 'sting.start', start: 'sting.start', busted: 'sting.busted', wasted: 'sting.wasted', death: 'sting.wasted', star: 'star.1', wanted: 'star.1', starup: 'star.1', starsclear: 'star.clear', wantedclear: 'star.clear', evaded: 'star.clear',
  checkpointhit: 'checkpoint', gate: 'checkpoint', lap: 'checkpoint', beep: 'countdown', racecountdown: 'countdown', go: 'countdown.go', racestart: 'countdown.go', timer: 'timer.warn', warning: 'timer.warn', item: 'pickup', pickupitem: 'pickup', grab: 'pickup', collectible: 'collect', collected: 'collect', levelup: 'unlock', achievement: 'unlock', medal: 'unlock', health: 'heal', save: 'heal', sleep: 'heal',
  // vehicles
  door: 'car.door.close', cardoor: 'car.door.close', dooropen: 'car.door.open', doorclose: 'car.door.close', cardooropen: 'car.door.open', cardoorclose: 'car.door.close', engine: 'car.start', enginestart: 'car.start', ignition: 'car.start', starter: 'car.start', engineoff: 'car.stop', enginestop: 'car.stop', horn: 'horn.sedan', honk: 'horn.sedan', carhorn: 'horn.sedan', truckhorn: 'horn.truck', bushorn: 'horn.bus', trainhorn: 'horn.train', train: 'train.pass', siren: 'siren.wail', policesiren: 'siren.wail', firesiren: 'siren.fire', alarm: 'alarm.car', caralarm: 'alarm.car', lock: 'car.unlock', unlockcar: 'car.unlock', locked: 'car.locked', doorlocked: 'car.locked', backfire: 'car.backfire', gear: 'car.gear', gearshift: 'car.gear', shift: 'car.gear', nitro: 'car.nitro', boost: 'car.nitro', bell: 'bike.bell', bikebell: 'bike.bell', bicyclebell: 'bike.bell', airbrake: 'car.brake.air', puncture: 'tyre.burst', tireburst: 'tyre.burst', reverse: 'truck.reverse',
  crash: 'crash.medium', collision: 'crash.medium', impact: 'crash.small', crashsmall: 'crash.small', crashlarge: 'crash.big', crashheavy: 'crash.big', crashlight: 'crash.small', scrape: 'crash.scrape', glass: 'glass.break', glassbreak: 'glass.break', glasssmash: 'glass.break', window: 'glass.break', bottle: 'glass.bottle', shatter: 'glass.break', wreck: 'car.wreck', explode: 'explosion', boom: 'explosion', blast: 'explosion',
  // people
  punch: 'hit.punch', hit: 'hit.punch', kick: 'hit.kick', slap: 'hit.soft', thud: 'hit.body', fall: 'hit.body', knock: 'hit.wood', doorknock: 'hit.wood', wood: 'hit.wood', metal: 'hit.metal', clang: 'hit.metal', bin: 'hit.plastic', trash: 'hit.plastic', foliage: 'hit.foliage', bush: 'hit.foliage', hydrant: 'hit.hydrant', sign: 'hit.sign', oof: 'voice.oof', hurt: 'voice.oof', pain: 'voice.oof', grunt: 'voice.grunt', yell: 'voice.hey', shout: 'voice.hey', hey: 'voice.hey', scream: 'voice.scream', panic: 'voice.scream', yelp: 'voice.yelp', laugh: 'voice.laugh', talk: 'voice.talk', speak: 'voice.talk', dialogue: 'voice.talk', mumble: 'voice.talk', angry: 'voice.angry', complain: 'voice.angry', cheer: 'crowd.cheer', crowd: 'crowd.murmur', applause: 'crowd.applause', clap: 'crowd.applause', gasp: 'crowd.gasp', dispatch: 'police.radio', policeradio: 'police.radio', scanner: 'police.radio',
  footstep: 'step.concrete', step: 'step.concrete', footsteps: 'step.concrete', landing: 'land', water: 'splash', waterbig: 'splash.big', swimming: 'swim', dive: 'splash.big',
  // world
  rain: 'amb.rain', wind: 'amb.wind', crickets: 'amb.crickets', fountain: 'amb.fountain', city: 'amb.city', stream: 'amb.stream', leafblower: 'amb.leafblower', sprinkler: 'amb.sprinkler', bird: 'bird.finch', birds: 'bird.finch', crow: 'bird.crow', owl: 'bird.owl', dog: 'dog.bark', bark: 'dog.bark', towerbell: 'bell.hour', bells: 'bell.chime', deliver: 'cash.gain', delivery: 'cash.gain', dropoff: 'cash.gain', delivered: 'cash.gain', order: 'ui.message', neworder: 'ui.message', orderready: 'bell.small', orderup: 'bell.small', kitchen: 'bell.small', clocktower: 'bell.hour', churchbell: 'bell.chime', chime: 'bell.chime', dooropenwood: 'door.wood.open', doorenter: 'door.wood.open', enter: 'door.wood.open', exit: 'door.wood.close', doorauto: 'door.auto', slidingdoor: 'door.auto',
  // gadgets
  swish: 'whoosh', swoosh: 'whoosh', swing: 'whoosh', miss: 'whoosh.fast', toss: 'throw', empty: 'gadget.empty', dryfire: 'gadget.empty', noammo: 'gadget.empty', reload: 'gadget.empty', cannon: 'gadget.cannon', tshirt: 'gadget.cannon', tshirtcannon: 'gadget.cannon', balloon: 'gadget.balloon', waterballoon: 'gadget.balloon', foam: 'gadget.foam', paint: 'gadget.paint', paintball: 'gadget.paint', splat: 'gadget.paint.hit', firework: 'gadget.firework', fireworks: 'gadget.firework', airhorn: 'gadget.airhorn', zap: 'gadget.zap', taser: 'gadget.zap', bubble: 'gadget.bubble', sticky: 'gadget.sticky', pop: 'gadget.pop', whistle: 'gadget.whistle', ollie: 'gadget.skateboard',
  food: 'eat', snack: 'eat', bite: 'eat', sip: 'drink', espresso: 'coffee', fix: 'repair', mechanic: 'repair', wrench: 'repair', spraypaint: 'spray', respray: 'spray',
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const BY_NORM = new Map([...SOUND_IDS.map(id => [norm(id), id] as const), ...SOUND_IDS.filter(id => id.startsWith('step.')).map(id => ['foot' + norm(id), id] as const)]);
const cache = new Map<string, string | null>();
/** Words that carry meaning on their own, longest first, for ids like "vehicle/door_close_heavy". */
const WORDS = [...new Set([...Object.keys(ALIASES), ...BY_NORM.keys()])].filter(w => w.length >= 4).sort((a, b) => b.length - a.length);

/** Exact id → normalised id → alias → id without its namespace → best contained keyword → null. Never throws. */
export function resolveSound(id: unknown): string | null {
  if (typeof id !== 'string' || !id) return null;
  if (SOUNDS[id] && Object.hasOwn(SOUNDS, id)) return id;
  const hit = cache.get(id); if (hit !== undefined) return hit;
  const n = norm(id), look = (k: string) => BY_NORM.get(k) ?? (Object.hasOwn(ALIASES, k) ? ALIASES[k] : undefined);
  let r = look(n) ?? null;
  if (!r) { const parts = id.split(/[^a-zA-Z0-9]+/).filter(Boolean); for (let i = 1; i < parts.length && !r; i++) r = look(norm(parts.slice(i).join(''))) ?? null; for (let i = parts.length - 1; i > 0 && !r; i--) r = look(norm(parts.slice(0, i).join(''))) ?? null; }
  if (!r) { const w = WORDS.find(k => n.includes(k)); if (w) r = look(w) ?? null; }
  if (cache.size < 2000) cache.set(id, r); return r;
}
export const soundDef = (id: string): SoundDef => SOUNDS[id];
