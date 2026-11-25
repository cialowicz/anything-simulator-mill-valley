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
  /** Headlight and taillight faces that glow at night, just proud of the body. */
  lamps?: MeshData;
  /** Propeller or rotor blades centered on the origin, spinning about the z axis. */
  propeller?: { mesh: MeshData; hub: Vec3 };
  /** A police light bar's red and blue lenses, flashed in turn (glowing when lit). */
  beacons?: { red: MeshData; blue: MeshData };
  /** Several propellers alike, one at each hub. */
  propellers?: { mesh: MeshData; hubs: Vec3[] };
  /**
   * A rear ramp, modeled lying along +z from its hinge, turned about the x axis by `closed`
   * radians when shut and `open` when lowered (positive tips its far end down).
   */
  ramp?: { mesh: MeshData; hinge: Vec3; closed: number; open: number };
}

export type PersonPart =
  | 'torso'
  | 'head'
  | 'leftUpperArm'
  | 'leftForearm'
  | 'rightUpperArm'
  | 'rightForearm'
  | 'leftThigh'
  | 'leftShin'
  | 'rightThigh'
  | 'rightShin';

export interface PersonModel {
  /**
   * A jointed body. Each part is modeled with its joint (hip, shoulder, elbow, knee, neck)
   * at the origin, and limbs hang straight down so the renderer can bend them about x.
   * `pivot` places that joint in its parent part's frame, or in the person's frame (feet at
   * y = 0, facing -z) for parts without a parent. Legs hang from the hips, the head and
   * arms ride on the torso, and forearms and shins hang from the elbows and knees.
   */
  parts: Record<PersonPart, { mesh: MeshData; pivot: Vec3; parent: PersonPart | null }>;
  height: number;
  /** Arm lengths for reaching: shoulder to elbow, and elbow to the middle of the palm. */
  arm: { upper: number; lower: number };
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
  hairStyle: 'short' | 'long' | 'buzz' | 'curly' | 'ponytail' | 'mohawk' | 'bald' | 'cap';
  beard?: 'none' | 'stubble' | 'mustache' | 'full';
  glasses?: 'none' | 'round' | 'square' | 'sunglasses';
  /** Cap color; a darker shirt color when unset. */
  cap?: number;
  /** A uniform's extras: a police officer's gold badge and belt. */
  uniform?: 'police';
}
