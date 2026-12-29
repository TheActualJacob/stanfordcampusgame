/**
 * Looks, and only looks. The rest of the system talks to `VehicleModel`; `buildModel` hands out the real models once their files are in (src/vehicles/models/),
 * and plain boxes in tests or if loading fails.
 *
 * Authoring rules: metres, faces +X, right side is +Z, origin on the ground at the middle of the wheelbase rectangle.
 * `update` gets everything needed every frame: wheels (suspension, steer, roll), lights, parts (dents, glass, lamps, smoke), lean, doors.
 */
import type * as THREE from 'three';
import type { VehicleSpec } from '../core/types';
import type { VehicleLights, VehicleParts, WheelView } from './contract';
import type { Rig } from './tuning';
import { FleetVehicle, modelsReady, usable } from './models';
import { simpleModel } from './models/simple';

export interface ModelInput { wheels: WheelView[]; lights: VehicleLights; parts: VehicleParts; wrecked: boolean; steerAngle: number; focusDist: number; /** 0..1 pedal turn */ stride?: number; asleep?: boolean; remote?: boolean; driver?: unknown }
export interface VehicleModel {
  /** Interpolated by the vehicle; characters and gadgets attach here. */ root: THREE.Object3D;
  /** Whole painted body; dents deform or tilt this. */ body: THREE.Object3D;
  /** Same order as Vehicle.wheels: hub (suspension travel and steer) with a spinning child. */ wheels: { hub: THREE.Object3D; spin: THREE.Object3D }[];
  /** One hinge per seat, or null for open vehicles. */ doors: (THREE.Object3D | null)[];
  /** Steering wheel, handlebar or null. */ steering: THREE.Object3D | null;
  setColor(c: number): void; setDoor(seat: number, open: number): void; update(v: ModelInput, dt: number): void; dispose(): void;
}

/** Resolves when the real models can be drawn (or never will be). Await it before the first picture to avoid a flash of empty road. */
export { modelsReady };
export const buildModel = (spec: VehicleSpec, rig: Rig, color: number): VehicleModel => (usable() ? new FleetVehicle(spec, rig, color) : simpleModel(spec, rig, color));
