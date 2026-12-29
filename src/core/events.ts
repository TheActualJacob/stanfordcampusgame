import type * as THREE from 'three';
import type { Character, Vehicle, Weather, GameState, Crime } from './types';

/** Typed event bus. Add new events here (additive). */
export interface Events {
  state: { from: GameState; to: GameState };
  /** Physics impact above a threshold. a/b are entity tags (see physics.ts). */
  impact: { a: any; b: any; pos: THREE.Vector3; /** m/s-ish */ strength: number };
  vehicleEnter: { vehicle: Vehicle; char: Character; seat: number }; vehicleExit: { vehicle: Vehicle; char: Character; seat: number };
  vehicleDamage: { vehicle: Vehicle; amount: number; pos?: THREE.Vector3; by?: unknown }; vehicleWrecked: { vehicle: Vehicle; by?: unknown };
  vehicleSpawn: Vehicle; vehicleRemove: Vehicle; characterSpawn: Character; characterRemove: Character;
  knocked: { char: Character; by?: Character | Vehicle | null; vel: THREE.Vector3 }; hurt: { char: Character; amount: number; by?: Character | Vehicle | null }; ko: { char: Character; by?: Character | Vehicle | null };
  crime: { crime: Crime; pos: THREE.Vector3; heat: number }; wanted: { stars: number; prev: number }; busted: {}; wasted: { cause: string }; respawn: { x: number; z: number };
  cash: { cash: number; delta: number; reason?: string };
  missionStart: { id: string; name: string }; missionEnd: { id: string; name: string; passed: boolean; reward?: number }; checkpoint: { index: number; total: number };
  gadgetFired: { id: string; from: THREE.Vector3; dir: THREE.Vector3; by: Character }; gadgetHit: { id: string; pos: THREE.Vector3; target?: any; by: Character };
  footstep: { char: Character; surface: string; run: boolean }; jump: { char: Character }; land: { char: Character; speed: number };
  propHit: { kind: string; pos: THREE.Vector3; by?: unknown }; nearMiss: { vehicle: Vehicle }; airtime: { vehicle: Vehicle; seconds: number; distance: number }; drift: { vehicle: Vehicle; score: number };
  weather: { weather: Weather }; radio: { station: string | null; name: string }; zone: { name: string }; interior: { id: string | null }; collect: { kind: string; id: string; count: number; total: number };
  chat: { from: string; name: string; text: string }; playerJoin: { id: string; name: string }; playerLeave: { id: string; name: string };
  settings: { key: string };
  /** Someone jumped clear of a vehicle (docs/PLAY.md). */ dodged: { char: Character; vehicle: Vehicle; /** metres at the closest point */ gap: number }; goodwill: { value: number; delta: number; reason?: string };
  photo: { score: number; subjects: { kind: string; id: string; name: string; score: number }[]; pos: THREE.Vector3 }; /** a clean driving run ended */ flow: { vehicle: Vehicle; score: number; ended: 'banked' | 'crash' | 'scare' }; caught: { how: 'fine' | 'talk' | 'service' };
}
type Cb<T> = (e: T) => void;
export class EventBus {
  private m = new Map<string, Set<Cb<any>>>();
  on<K extends keyof Events>(k: K, cb: Cb<Events[K]>): () => void { let s = this.m.get(k); if (!s) this.m.set(k, (s = new Set())); s.add(cb); return () => s!.delete(cb); }
  emit<K extends keyof Events>(k: K, e: Events[K]): void { const s = this.m.get(k); if (s) for (const cb of [...s]) try { cb(e); } catch (err) { console.error(`[event ${k}]`, err); } }
}
