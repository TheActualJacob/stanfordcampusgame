/** Safe no-op implementations so any subset of systems can run alone (?sys=...). The real system overwrites its slot on g. */
import * as THREE from 'three';
import type * as T from './types';
const nop = () => {}; const V = () => new THREE.Vector3();
export function installStubs(g: T.Game) {
  g.env = { tod: 14, setTod(h) { this.tod = h; }, dayLength: 2880, weather: 'clear', setWeather(w) { this.weather = w; }, night: 0, wet: 0, sunDir: new THREE.Vector3(.4, .8, .3).normalize(), uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uWind: { value: new THREE.Vector3(1, 0, .4) }, uFocus: { value: g.focus } }, setGrade: nop, setInterior: nop, envMap: null };
  g.ground = { height: (x, z) => g.map.height(x, z), normal: (x, z, o = V()) => { const h = g.map.height(x, z); return o.set(h - g.map.height(x + 1, z), 1, h - g.map.height(x, z + 1)).normalize(); }, surfaceAt: (x, z) => (g.map.onEdge(x, z) ? 'asphalt' : 'grass'), waterAt: () => null, ready: () => true };
  g.fx = { burst: nop, emitter: (_k, p) => ({ pos: p.clone(), dir: V(), rate: 1, stop: nop }), skid: nop, decal: nop, shake: nop };
  g.vehicles = { specs: {}, all: new Set(), spawn() { throw new Error('vehicles system not loaded'); }, remove: nop, byNetId: () => undefined, nearest: () => null, pick: () => 'sedan', preview: () => new THREE.Group() };
  g.characters = { all: new Set(), looks: [], spawn() { throw new Error('characters system not loaded'); }, remove: nop, byNetId: () => undefined, nearest: () => null, board: async () => false, alight: async () => false, preview: () => new THREE.Group() };
  g.player = { char: null as any, pos: g.focus, vehicle: null, lock: nop, unlock: nop, locked: false, camera: { mode: 'free', yaw: 0, pitch: 0, shot: nop }, respawn: nop, teleport: async (x, z) => { g.focus.set(x, g.map.height(x, z), z); } };
  g.interact = { add: () => nop };
  g.gadgets = { defs: [], owned: {}, current: 'fists', give: nop, select: nop, fireRemote: nop };
  g.wanted = { stars: 0, heat: 0, state: 'none', evade: 0, bust: 0, report: nop, set: nop, clear: nop, immune: nop };
  g.ai = { density: { traffic: 1, peds: 1 }, enabled: true, clearArea: nop, driveTo: () => ({ stop: nop }), walkTo: () => ({ stop: nop }), signal: () => 'green' };
  g.economy = { cash: 0, add(n) { this.cash += n; }, spend(n) { if (this.cash < n) return false; this.cash -= n; return true; }, owned: new Set(), own(id) { this.owned.add(id); }, stats: {}, stat(k, a = 0) { return (this.stats[k] = (this.stats[k] || 0) + a); } };
  g.missions = { list: () => [], active: null, start: nop, abort: nop, progress: 0 };
  g.ui = { notify: (t, o) => console.info('[notify]', o?.title ?? '', t), subtitle: async (s, t) => console.info(`[${s}]`, t), big: (t, s) => console.info('[big]', t, s ?? ''), help: nop, objective: t => t && console.info('[objective]', t), stat: nop, blip: () => ({ update: nop, remove: nop }), waypoint: null, setWaypoint(p) { this.waypoint = p; }, menu: () => ({ close: nop, refresh: nop }), choice: async () => 0, fade: async () => {}, hud: nop, letterbox: nop, captured: false, phoneApp: nop };
  g.audio = { play: () => ({ stop: nop, set: nop }), stations: [], station: null, setStation: nop, nextStation: nop, duck: nop, resume: nop };
  g.interiors = { register: nop, current: null, enter: async () => {}, exit: async () => {} };
  g.landmarks = { replaces: new Set(), places: [] }; g.props = { place: () => ({ remove: nop }) };
  g.net = { active: false, selfId: 'local', isHost: true, room: null, status: 'offline', players: new Map(), host: async () => '', join: async () => {}, leave: nop, now: () => performance.now() / 1000, send: nop, on: () => nop, chat: nop };
}
