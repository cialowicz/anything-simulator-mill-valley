// Shapes returned by the low-poly model library. All meshes are in the model frame described
// in src/gameplay/vehicles.ts: meters, +x right, +y up, -z forward, origin on the ground.
import type { MeshData, Vec3 } from '../lowpoly';

export interface WheelMount {
  /** Wheel center at rest in the model frame. */
  position: Vec3;
  radius: number;
  /** True for wheels that turn with the steering. */
  steer: boolean;
}

export interface VehicleModel {
  /** Everything that moves with the chassis, excluding wheels and propeller. */
  body: MeshData;
  /** One wheel centered on the origin with its axle along x. Symmetric, so it fits either side. */
  wheel: MeshData;
  wheels: WheelMount[];
  /** Propeller or rotor blades centered on the origin, spinning about the z axis. */
  propeller?: { mesh: MeshData; hub: Vec3 };
}

export type PersonPart = 'torso' | 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';

export interface PersonModel {
  /**
   * Each limb is modeled hanging straight down with its pivot (shoulder or hip) at the
   * origin, so the renderer can swing it by rotating about x. Torso and head use their own
   * pivots too. `pivot` is where that origin sits in the person's frame (feet at y = 0,
   * facing -z).
   */
  parts: Record<PersonPart, { mesh: MeshData; pivot: Vec3 }>;
  height: number;
}

export interface PersonLook {
  skin: number;
  hair: number;
  shirt: number;
  pants: number;
  shoes: number;
  height: number;
  /** 0 = slim, 1 = broad. */
  build: number;
  hairStyle: 'short' | 'long' | 'bald' | 'cap';
}
