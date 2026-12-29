/**
 * CONTRACTS between systems. Every system codes against this file, never against another
 * system's internals. Additive changes (new optional members) are fine; never rename or
 * remove a member. See docs/ARCHITECTURE.md.
 *
 * Units: metres, seconds, radians, kg. World: +X east, +Y up, +Z south. Origin = Main Quad.
 * Heading h: forward = (cos h, 0, sin h); an object facing heading h has rotation.y = -h, i.e.
 * models are authored facing +X.
 */
import type * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { MapData } from './mapdata';
import type { Physics } from './physics';
import type { Input } from './input';
import type { Save } from './save';
import type { Assets } from './assets';
import type { EventBus } from './events';

export type Vec3 = THREE.Vector3;
export type Quat = THREE.Quaternion;

// ───────────────────────── engine ─────────────────────────
export type GameState = 'boot' | 'menu' | 'playing' | 'paused';
export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface System {
  id: string;
  /** Load assets / build. All systems' init() run concurrently, after every factory has run. */
  init?(): void | Promise<void>;
  /** After every init() resolved, in registry order. */
  start?(): void;
  /** 60 Hz, before the physics step. */
  fixed?(dt: number): void;
  /** 60 Hz, after the physics step. */
  postFixed?(dt: number): void;
  /** Once per rendered frame. g.time.alpha = interpolation factor between the last two fixed steps. */
  update?(dt: number): void;
  /** Once per frame after every update() (camera, HUD). */
  late?(dt: number): void;
  dispose?(): void;
}
/** Each system module default-exports one of these. It MUST synchronously install its API on g. */
export type SystemFactory = (g: Game) => System;

export interface Settings {
  quality: Quality; shadows: boolean; volume: { master: number; sfx: number; music: number; voice: number };
  mouseSensitivity: number; invertY: boolean; fov: number; metric: boolean; showFps: boolean; name: string;
  [k: string]: unknown;
}

export interface Game {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera;
  physics: Physics; map: MapData; input: Input; events: EventBus; save: Save; assets: Assets; settings: Settings;
  time: { dt: number; now: number; frame: number; alpha: number; scale: number };
  state: GameState; setState(s: GameState): void;
  /** Point the world streams around (usually the player). */
  focus: THREE.Vector3;
  params: URLSearchParams;
  loading: { report(id: string, frac: number, label?: string): void; frac: number; label: string };
  systems: Map<string, System>;
  /** Installed by the env system; defaults to renderer.render(scene, camera). */
  render(dt: number): void;
  // system APIs (safe no-op stubs exist until the owning system installs the real one)
  env: EnvApi; ground: GroundApi; fx: FxApi; vehicles: VehiclesApi; characters: CharactersApi; player: PlayerApi;
  wanted: WantedApi; ai: AiApi; gadgets: GadgetsApi; economy: EconomyApi; missions: MissionsApi; ui: UiApi; audio: AudioApi; net: NetApi;
  interact: InteractApi; interiors: InteriorsApi; landmarks: LandmarksApi; props: PropsApi;
}

// ───────────────────────── environment / rendering ─────────────────────────
export type Weather = 'clear' | 'cloudy' | 'fog' | 'rain';
export interface EnvApi {
  /** Hours 0..24. */ tod: number; setTod(h: number): void;
  /** Real seconds per in-game day. */ dayLength: number;
  /** Time after so many real seconds. It passes unevenly, so that the good hours last longer. */ advance?(tod: number, seconds: number): number; /** Days since the start; picks the kind of evening. */ day?: number;
  weather: Weather; setWeather(w: Weather, transitionSeconds?: number): void;
  /** 0 day → 1 full night. Use for lamps, windows, headlights. */ night: number;
  /** 0 dry → 1 soaked. */ wet: number;
  sunDir: THREE.Vector3;
  /** Shared uniform objects: reference them from custom shaders, never write to them. */
  uniforms: { uTime: { value: number }; uNight: { value: number }; uWet: { value: number }; uWind: { value: THREE.Vector3 }; uFocus: { value: THREE.Vector3 } };
  /** Screen grade: 'busted' | 'wasted' | 'phone' | 'boost' | null. */ setGrade(name: string | null): void;
  /** Hide sky/sun/fog and use interior lighting while the camera is inside. */ setInterior(on: boolean): void;
  envMap: THREE.Texture | null;
}

export type Surface = 'asphalt' | 'concrete' | 'brick' | 'grass' | 'dirt' | 'sand' | 'gravel' | 'turf' | 'water' | 'wood' | 'metal';
export interface GroundApi {
  /** Terrain height (no bridges). Same triangulation as physics. */ height(x: number, z: number): number;
  normal(x: number, z: number, out?: THREE.Vector3): THREE.Vector3;
  /** `y` tells the two levels of an underpass apart. */ surfaceAt(x: number, z: number, y?: number): Surface;
  /** Water surface at a point (lake, pool, fountain) or null. */ waterAt(x: number, z: number): { y: number; depth: number } | null;
  /** True once visuals + colliders within r of the point are streamed in. */ ready(x: number, z: number, r?: number): boolean;
}

export type FxKind = 'dust' | 'smoke' | 'tireSmoke' | 'sparks' | 'fire' | 'steam' | 'splash' | 'glass' | 'debris' | 'leaves' | 'confetti' | 'foam' | 'water' | 'stars' | 'explosion' | 'paint' | 'money';
export interface FxApi {
  burst(kind: FxKind, pos: THREE.Vector3, o?: { dir?: THREE.Vector3; count?: number; scale?: number; color?: number }): void;
  /** Continuous emitter; move it via handle.pos, end with stop(). */
  emitter(kind: FxKind, pos: THREE.Vector3, o?: { rate?: number; scale?: number; dir?: THREE.Vector3; color?: number }): { pos: THREE.Vector3; dir: THREE.Vector3; rate: number; stop(): void };
  /** Skid mark segment; call per wheel per fixed step with a stable key while sliding. */
  skid(key: string, pos: THREE.Vector3, normal: THREE.Vector3, width: number, strength: number): void;
  decal(kind: 'paint' | 'scorch' | 'crack' | 'puddle', pos: THREE.Vector3, normal: THREE.Vector3, size: number, color?: number): void;
  /** Camera trauma 0..1, attenuated by distance if pos given. */ shake(amount: number, pos?: THREE.Vector3): void;
}

// ───────────────────────── vehicles ─────────────────────────
export type VehicleClass = 'compact' | 'sedan' | 'sports' | 'suv' | 'pickup' | 'van' | 'truck' | 'bus' | 'cart' | 'police' | 'fire' | 'bicycle' | 'ebike' | 'scooter' | 'skateboard' | 'motorcycle';
export interface VehicleSpec {
  id: string; name: string; cls: VehicleClass;
  /** length (x), height (y), width (z) */ size: [number, number, number];
  mass: number; /** m/s */ topSpeed: number; /** 0..10 UI ratings */ stats: { speed: number; accel: number; handling: number; mass: number };
  /** Hip positions in vehicle space (origin = ground contact centre, +X forward), seat 0 = driver. side: door side, -1 = left (-Z), 1 = right (+Z) */
  seats: { pos: [number, number, number]; side: -1 | 1; pose: 'car' | 'bike' | 'moto' | 'stand' | 'cart' }[];
  colors: number[]; price: number; /** weight in ambient traffic / parking; 0 = never */ traffic: number; parked: number; tags: string[];
}
export interface VehicleControls { throttle: number; /** 0..1 brake, becomes reverse when stopped */ brake: number; /** -1 left .. 1 right */ steer: number; handbrake: boolean; horn: boolean; boost: boolean }
export type VehicleRole = 'player' | 'traffic' | 'parked' | 'police' | 'mission' | 'remote';
export interface VehicleNetState { p: [number, number, number]; q: [number, number, number, number]; v: [number, number, number]; w: [number, number, number]; s: number; t: number; b: number; f: number; h: number }
export interface Vehicle {
  id: number; netId: string; spec: VehicleSpec; color: number; role: VehicleRole;
  /** Interpolated render root (origin = ground contact centre). Attach things here. */ object: THREE.Object3D;
  body: RAPIER.RigidBody;
  /** Physics-step transform (not interpolated). */ pos: THREE.Vector3; quat: THREE.Quaternion; vel: THREE.Vector3;
  heading: number; /** signed forward speed m/s */ speed: number; grounded: boolean; /** 0..1 lateral slip */ slip: number;
  /** 0..1 */ rpm: number; gear: number; throttle: number;
  controls: VehicleControls; occupants: (Character | null)[]; driver: Character | null;
  /** 1 pristine → 0 wrecked */ health: number; wrecked: boolean; siren: boolean; headlights: 'auto' | 'on' | 'off'; locked: boolean; upgraded: Record<string, number>;
  /** Simulated elsewhere: body is kinematic and driven by applyNet(). */ remote: boolean; setRemote(r: boolean): void;
  getNet(): VehicleNetState; applyNet(s: VehicleNetState, /** snap instead of smooth */ snap?: boolean): void;
  setColor(c: number): void; damage(amount: number, at?: THREE.Vector3, by?: unknown): void; repair(): void; flip(): void;
  teleport(pos: THREE.Vector3, heading: number): void;
  /** World position of a point beside the seat's door where a character can stand. */ doorPoint(seat: number, out?: THREE.Vector3): THREE.Vector3;
  /** Free data for AI/missions. */ data: Record<string, any>;
}
export interface VehiclesApi {
  specs: Record<string, VehicleSpec>; all: Set<Vehicle>;
  spawn(specId: string, pos: { x: number; y?: number; z: number }, heading: number, o?: { role?: VehicleRole; color?: number; netId?: string; remote?: boolean; locked?: boolean }): Vehicle;
  remove(v: Vehicle): void; byNetId(id: string): Vehicle | undefined;
  nearest(pos: THREE.Vector3, r: number, filter?: (v: Vehicle) => boolean): Vehicle | null;
  /** Pick a spec id by weight. */ pick(kind: 'traffic' | 'parked', rnd?: () => number): string;
  /** Turntable preview model for shops/menus (not in physics). */ preview(specId: string, color?: number): THREE.Object3D;
}

// ───────────────────────── characters ─────────────────────────
export type CharacterKind = 'player' | 'ped' | 'cop' | 'npc' | 'remote';
/** Looping locomotion is automatic from velocity; these are one-shot or held actions layered on top. */
export type CharacterAction = 'punch' | 'kick' | 'throw' | 'aim' | 'shoot' | 'wave' | 'talk' | 'phone' | 'cheer' | 'dance' | 'sit' | 'scared' | 'point' | 'pickup' | 'handsup' | 'drink' | 'yell' | 'enterCar' | 'exitCar' | 'clap' | 'laugh' | 'idleLook'
  /* docs/PLAY.md */ | 'dive' | 'tumble' | 'highfive' | 'annoyed' | 'photo' | 'study' | 'carry' | 'glide' | 'kite' | 'bow' | 'shrug';
export interface CharacterNetState { p: [number, number, number]; h: number; v: [number, number, number]; /** flags bitfield */ f: number; a: string; /** action sequence */ n: number; hp: number; /** aim pitch */ ap: number }
export interface Character {
  id: number; netId: string; kind: CharacterKind; /** appearance id, see CharactersApi.looks */ look: string; name: string;
  object: THREE.Object3D; /** feet, physics-step */ pos: THREE.Vector3; heading: number; vel: THREE.Vector3; grounded: boolean;
  health: number; /** 0..1 stamina */ stamina: number;
  /** Knocked down / ragdolling; gets back up automatically unless health is 0. */ down: boolean; dead: boolean;
  vehicle: Vehicle | null; seat: number; swimming: boolean;
  /** Desired horizontal velocity in world space for this step (walk≈1.5, jog≈3.6, sprint≈6.5). Persisted until changed. */ move(vx: number, vz: number): void;
  /** Turn to face (radians/world heading); by default faces the movement direction. */ face(h: number | null): void;
  jump(): void; crouch(on: boolean): void;
  play(a: CharacterAction, o?: { hold?: boolean; speed?: number }): void; stopAction(): void; action: CharacterAction | null;
  /** Aim pitch radians, for upper body. */ aimPitch: number;
  /** Look target for head IK, null = forward. */ lookAt(p: THREE.Vector3 | null): void;
  /** Knock down into a ragdoll with an impulse (m/s velocity change). */ knock(vel: THREE.Vector3, seconds?: number): void;
  /** Jump clear of something, in a world direction. False if it cannot (in the air, seated, already down). */ dodge?(dir: THREE.Vector3, how?: 'step' | 'dive'): boolean;
  hurt(amount: number, by?: Character | Vehicle | null, dir?: THREE.Vector3): void;
  teleport(pos: THREE.Vector3, heading?: number): void;
  /** World position of a bone: attach gadgets, name tags. */ bone(name: 'head' | 'handR' | 'handL' | 'hips' | 'spine'): THREE.Object3D;
  remote: boolean; setRemote(r: boolean): void; getNet(): CharacterNetState; applyNet(s: CharacterNetState, snap?: boolean): void;
  setLook(look: string): void; data: Record<string, any>;
}
export interface CharactersApi {
  all: Set<Character>; /** Available appearances. */ looks: { id: string; name: string; tags: string[]; price?: number }[];
  spawn(o: { kind: CharacterKind; pos: { x: number; y?: number; z: number }; heading?: number; look?: string; name?: string; netId?: string; remote?: boolean }): Character;
  remove(c: Character): void; byNetId(id: string): Character | undefined;
  nearest(pos: THREE.Vector3, r: number, filter?: (c: Character) => boolean): Character | null;
  /** Walk to the door, play the animation, sit. Resolves true if seated. Evicts an occupant if force. */
  board(c: Character, v: Vehicle, seat: number, o?: { instant?: boolean; force?: boolean }): Promise<boolean>;
  alight(c: Character, o?: { instant?: boolean; /** bail out at speed → ragdoll */ bail?: boolean }): Promise<boolean>;
  /** Preview model for menus (animated by the characters system while in a scene). */ preview(look: string): THREE.Object3D;
}

export type CameraMode = 'follow' | 'first' | 'cinematic' | 'free' | 'fixed';
export interface PlayerApi {
  char: Character; /** Focus position: character or their vehicle. */ pos: THREE.Vector3; vehicle: Vehicle | null;
  /** Ignore player input (cutscenes, menus, phone). Counted: lock/unlock with the same key. */ lock(key: string): void; unlock(key: string): void; locked: boolean;
  camera: { mode: CameraMode; yaw: number; pitch: number; /** Scripted shot; null returns control. */ shot(s: { pos: THREE.Vector3; look: THREE.Vector3; fov?: number; blend?: number } | null): void };
  respawn(at?: { x: number; z: number; heading?: number }): void; teleport(x: number, z: number, heading?: number): Promise<void>;
}
export interface InteractApi {
  /** Proximity prompt ("E — Order a latte"). Returns a remover. */
  add(o: { pos: THREE.Vector3; r: number; label: string | (() => string | null); use(): void; /** 'foot' (default), 'vehicle' or 'any' */ when?: 'foot' | 'vehicle' | 'any'; priority?: number }): () => void;
}
export interface GadgetDef { id: string; name: string; icon: string; desc: string; price: number; ammoPrice: number; ammoPack: number; maxAmmo: number }
export interface GadgetsApi {
  defs: GadgetDef[]; owned: Record<string, number>; current: string; give(id: string, ammo?: number): void; select(id: string): void;
  /** Show another player's shot. */ fireRemote(id: string, from: THREE.Vector3, dir: THREE.Vector3, by: Character): void;
}

// ───────────────────────── AI ─────────────────────────
export type Crime = 'hitPed' | 'hitCop' | 'ramCop' | 'stealCar' | 'recklessDriving' | 'pathDriving' | 'assault' | 'propDamage' | 'trespass' | 'evade' | 'gadgetPed' | 'redLight' | 'wreckVehicle';
export interface WantedApi {
  /** 0..5 */ stars: number; heat: number; state: 'none' | 'pursuit' | 'search'; /** 0..1 cooldown progress in search */ evade: number; /** 0..1 */ bust: number;
  report(crime: Crime, pos: THREE.Vector3, scale?: number): void; set(stars: number): void; clear(): void;
  /** While >0 crimes are ignored. */ immune(seconds: number): void;
}
export interface AiApi {
  density: { traffic: number; peds: number }; enabled: boolean;
  /** Remove ambient entities around a point (missions, cutscenes). */ clearArea(pos: THREE.Vector3, r: number): void;
  /** Drive an AI vehicle to a destination along roads. */ driveTo(v: Vehicle, dest: { x: number; z: number } | (() => { x: number; z: number }), o?: { speed?: number; aggressive?: boolean; onArrive?(): void }): { stop(): void };
  walkTo(c: Character, dest: { x: number; z: number }, o?: { run?: boolean; onArrive?(): void }): { stop(): void };
  /** Signal phase for a junction node: seconds since it went that way. */ signal(node: number, edge: number): 'green' | 'yellow' | 'red';
}

// ───────────────────────── gameplay ─────────────────────────
export interface EconomyApi { cash: number; add(n: number, reason?: string): void; spend(n: number, reason?: string): boolean; owned: Set<string>; own(id: string): void; stats: Record<string, number>; stat(k: string, add?: number): number; /** 0..100, how much campus likes you (docs/PLAY.md) */ goodwill?: number; addGoodwill?(amount: number, reason?: string): void }
export interface MissionInfo { id: string; name: string; giver: string; kind: 'story' | 'side' | 'race' | 'delivery' | 'activity'; done: boolean; available: boolean; best?: number; pos: { x: number; z: number } }
export interface MissionsApi { list(): MissionInfo[]; active: MissionInfo | null; start(id: string): void; abort(reason?: string): void; progress: number }

export interface Blip { id: string; pos: { x: number; z: number }; icon: string; color?: string; label?: string; /** Always clamp to radar edge */ edge?: boolean; route?: boolean; hidden?: boolean; heading?: number; scale?: number }
export interface MenuItem { label: string; desc?: string; right?: string; disabled?: boolean; icon?: string; onSelect?(): void | 'close' | 'refresh'; onHover?(): void }
export interface UiApi {
  notify(text: string, o?: { icon?: string; title?: string; ms?: number }): void;
  subtitle(speaker: string, text: string, ms?: number): Promise<void>;
  /** Large centre card, e.g. 'mission passed'. */ big(title: string, sub?: string, style?: 'pass' | 'fail' | 'busted' | 'wasted' | 'info'): void;
  help(text: string | null, ms?: number): void; objective(text: string | null): void;
  /** Top-right counters: timers, checkpoints, bars. */ stat(id: string, v: { label: string; value: string; bar?: number; warn?: boolean } | null): void;
  blip(b: Blip): { update(p: Partial<Blip>): void; remove(): void };
  waypoint: { x: number; z: number } | null; setWaypoint(p: { x: number; z: number } | null): void;
  menu(o: { title: string; subtitle?: string; items: MenuItem[] | (() => MenuItem[]); onClose?(): void }): { close(): void; refresh(): void };
  choice(prompt: string, options: string[]): Promise<number>;
  fade(to: 0 | 1, ms?: number): Promise<void>; /** Hide HUD (cutscenes). */ hud(visible: boolean): void; letterbox(on: boolean): void;
  /** True while a menu/map/phone/chat captures input. */ captured: boolean;
  /** Open a full screen (used by the landing page). onClose fires when the player leaves it. */ open?(screen: 'settings' | 'multiplayer' | 'credits' | 'controls' | 'map', onClose?: () => void): void;
  phoneApp(a: { id: string; name: string; icon: string; render(root: HTMLElement): void | (() => void) }): void;
}

export type SfxBus = 'sfx' | 'music' | 'voice' | 'ui' | 'ambience';
export interface AudioApi {
  play(id: string, o?: { pos?: THREE.Vector3 | THREE.Object3D; volume?: number; rate?: number; loop?: boolean; bus?: SfxBus }): { stop(fade?: number): void; set(o: { volume?: number; rate?: number }): void };
  stations: { id: string; name: string; tagline: string }[]; station: string | null; setStation(id: string | null): void; nextStation(d?: 1 | -1): void;
  duck(amount: number, seconds: number): void; resume(): void;
}

// ───────────────────────── world extras ─────────────────────────
export interface InteriorDef { id: string; name: string; door: { x: number; z: number; heading: number }; /** Build once, lazily, around local origin; returned group is placed far below the world. */ build(): Promise<{ object: THREE.Object3D; colliders: { verts: Float32Array; indices: Uint32Array }; spawn: THREE.Vector3; heading: number; exit: THREE.Vector3; onEnter?(): void; onExit?(): void; update?(dt: number): void }> }
export interface InteriorsApi { register(d: InteriorDef): void; current: string | null; enter(id: string): Promise<void>; exit(): Promise<void> }
export interface LandmarksApi { /** Building ids (e.g. 'w232805688') drawn by landmarks; the generic building system must skip them. */ replaces: Set<string>; places: { id: string; name: string; x: number; z: number; heading?: number }[] }
export interface PropsApi { /** Register an instanced prop placement at runtime (missions, races). */ place(kind: string, x: number, z: number, heading?: number): { remove(): void } }

// ───────────────────────── multiplayer ─────────────────────────
export interface NetPlayer { id: string; name: string; color: string; char: Character | null; ping: number; cash?: number; stars?: number; inVehicle?: string | null }
export interface NetApi {
  active: boolean; selfId: string; isHost: boolean; room: string | null; status: 'offline' | 'connecting' | 'online' | 'error'; players: Map<string, NetPlayer>;
  host(o?: { name?: string; public?: boolean }): Promise<string>; join(code: string): Promise<void>; leave(): void;
  /** Shared clock in seconds (local clock when offline). */ now(): number;
  send(type: string, data: unknown, to?: string | null): void; on(type: string, cb: (data: any, from: string) => void): () => void;
  chat(text: string): void;
}
