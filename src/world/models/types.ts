// Shapes returned by the low-poly model library. All meshes are in the model frame described
// in src/gameplay/vehicles.ts: meters, +x right, +y up, -z forward, origin on the ground.
import type { Sweep } from './blade-sweep';
import type { Pane } from '../../gameplay/damage';
import type { MeshData, Vec3 } from '../lowpoly';
import type { NavLight } from '../../gameplay/nav-lights';
import type { Fold } from '../../gameplay/gear';
import type { FlapHinge } from '../../gameplay/flaps';
import type { Cockpit } from './interior';

export interface WheelMount {
  /** Wheel center at rest in the model frame. */
  position: Vec3;
  radius: number;
  /** True for wheels that turn with the steering. */
  steer: boolean;
  /** Scale the shared wheel along its axle for different front and rear tread widths. */
  widthScale?: number;
  /**
   * How far the drawn wheel may rise above rest before its tread would poke up through the
   * body. The suspension may travel further; the drawn wheel stops here. Unlimited if absent.
   */
  bump?: number;
}

/** The everyday plate, where the bumper half hides it: its vertices, and how far it moves up and back to carry lettering in plain sight. */
export interface PlateBlank {
  start: number;
  end: number;
  dy: number;
  dz: number;
}

export interface VehicleModel {
  /** Everything that moves with the chassis, excluding wheels and propeller. */
  body: MeshData;
  /** A car's paint, which shines (specs/50-vehicle-silhouettes.md#paint-and-glass); unset, nothing on it does. */
  paint?: number;
  /** The rear license plate's face, for lettering of your own (specs/21-garage.md#wheels-stripes-plates-and-finishes). */
  plate?: { y: number; z: number; w: number; h: number; blank?: PlateBlank };
  /** A coupled body in the fifth wheel frame. */
  trailer?: VehicleModel;
  /** One wheel centered on the origin with its axle along x. Symmetric, so it fits either side. */
  wheel: MeshData;
  wheels: WheelMount[];
  /** Contact wheels are simulated but enclosed in the track and skis. */
  hiddenWheels?: boolean;
  /** Headlight and taillight faces that glow at night, just proud of the body. */
  lamps?: MeshData;
  /** Soft halos round the headlights and taillights, glowing at night (additive). */
  halos?: MeshData;
  /** Brake lamps over the taillights, glowing while the vehicle brakes or stands. */
  brakes?: MeshData;
  /** White lenses that light in reverse. Without them they're set into `brakes` (reverse-lamps.ts). */
  reversing?: MeshData;
  /** The body's panes of glass, by vertex, for breaking (specs/14-car-damage.md#broken-glass). */
  panes?: Pane[];
  /** The pool of headlight thrown on the road ahead at night, by cars and motorcycles. */
  beam?: MeshData;
  /** Propeller or rotor blades centered on the origin, spinning about the z axis. */
  propeller?: { mesh: MeshData; sweep: Sweep; hub: Vec3 };
  /** A police light bar's red and blue lenses, flashed in turn (glowing when lit). */
  beacons?: { red: MeshData; blue: MeshData };
  /**
   * An aircraft's lights, each lens glowing in its own color: the steady position lights,
   * the anti-collision beacons and the strobes, drawn separately so they can flash.
   */
  navLights?: { position: MeshData; beacon: MeshData; strobe: MeshData; lights: NavLight[] };
  /** A helicopter's main rotor, centered on its hub and turning about y. */
  rotor?: { mesh: MeshData; sweep: Sweep; hub: Vec3 };
  /** A helicopter's tail rotor, centered on its hub and turning about x. */
  tailRotor?: { mesh: MeshData; sweep: Sweep; hub: Vec3 };
  /** Several propellers alike, one at each hub. */
  propellers?: { mesh: MeshData; sweep: Sweep; hubs: Vec3[] };
  /**
   * A rear ramp, modeled lying along +z from its hinge, turned about the x axis by `closed`
   * radians when shut and `open` when lowered (positive tips its far end down).
   */
  ramp?: { mesh: MeshData; hinge: Vec3; closed: number; open: number };
  /**
   * Retractable gear: one leg per wheel, in the same order. Each leg's mesh is modeled with its
   * pivot at the origin, and the leg and its wheel fold about `axis` by `angle` when up.
   */
  gear?: (Fold & { mesh: MeshData })[];
  /**
   * Flaps (specs/05-flight.md#flaps): a panel under each wing's trailing edge, modeled about its
   * hinge, left then right; it turns down and slides as `FlapHinge` says, with the flaps.
   */
  flaps?: (FlapHinge & { mesh: MeshData })[];
  /**
   * A turret, modeled about its ring (it turns about y there), and its gun, modeled about its
   * pivot in the turret's frame (it pitches about x there), the barrel along -z.
   */
  turret?: { mesh: MeshData; ring: Vec3; gun: { mesh: MeshData; pivot: Vec3 } };
  /**
   * A sailboat's sails: the mainsail on its boom, modeled about the mast's foot, and the jib
   * about its tack; each swings about y there by the boom's angle (positive out to the right).
   */
  sails?: { main: { mesh: MeshData; pivot: Vec3 }; jib: { mesh: MeshData; pivot: Vec3 } };
  /**
   * What's seen only from the seat (specs/58-seat-view.md#interiors): a car's dash and wheel, an
   * airplane's panel and controls. Drawn only for the vehicle you're in, in first person.
   */
  cockpit?: Cockpit;
  /** Where a rider sits, on a bike's saddle or a boat's seat: the top of the seat, model frame. */
  seat?: Vec3;
  /**
   * Animals pulling it, each drawn on its own so it can gallop: Santa's reindeer. `body` is one
   * animal without its legs, standing at `deer` (each its hooves' middle, facing −z); `leg` is one
   * leg hanging from its hip at the origin, swung about x at each of `hips` (in the animal's
   * frame: left hind, right hind, left fore, right fore). They're hitched in a chain of `links`
   * that bends as the vehicle turns, each hitched at `hitch` to the one behind (the first to the
   * vehicle), carrying its `deer` (indices) and its stretch of the traces with their bulbs, lit at
   * night (`lamps`, `halos`). Their meshes and `hitch` are in the vehicle's frame, at rest.
   */
  team?: { body: MeshData; leg: MeshData; deer: Vec3[]; hips: Vec3[]; links: TeamLink[] };
}

/** One link of a team's chain (see `VehicleModel.team`). */
export interface TeamLink {
  hitch: Vec3;
  deer: number[];
  traces: MeshData;
  lamps: MeshData;
  halos: MeshData;
}

export type PersonPart =
  | 'torso'
  | 'chest'
  | 'head'
  | 'leftUpperArm'
  | 'leftForearm'
  | 'rightUpperArm'
  | 'rightForearm'
  | 'leftThigh'
  | 'leftShin'
  | 'rightThigh'
  | 'rightShin';

/** The eleven joints, in the order the animation and the skin count them. */
export const personJoints = [
  'torso',
  'chest',
  'head',
  'leftUpperArm',
  'leftForearm',
  'rightUpperArm',
  'rightForearm',
  'leftThigh',
  'leftShin',
  'rightThigh',
  'rightShin',
] as const satisfies readonly PersonPart[];

/**
 * The joints that bend far, each with a hidden half-turn bone in the skin (bones 11–18, in
 * this order): it sits on the joint and turns half as far, and the joint's ring of the shell
 * rides it, so a bent elbow stays round instead of pinching (specs/07-low-poly-look.md#people).
 */
export const halfJoints = ['leftUpperArm', 'leftForearm', 'rightUpperArm', 'rightForearm', 'leftThigh', 'leftShin', 'rightThigh', 'rightShin'] as const satisfies readonly PersonPart[];

/** How many bones the skin has: the joints, then their half-turn bones. */
export const skinBoneCount = personJoints.length + halfJoints.length;

/**
 * The body's one skinned shell (torso, neck, arms and legs), in the person's frame at rest
 * (feet at y = 0, facing -z, arms hanging). Each vertex follows two skin bones (indices into
 * `personJoints` then `halfJoints`) with weights summing to 1.
 */
export interface PersonShell {
  mesh: MeshData;
  joints: number[];
  weights: number[];
  /** For checks: the vertex rings where each limb's tube (and the neck) starts, buried in the body or the head. */
  roots: { name: string; inside: 'body' | 'head'; ring: number[] }[];
  /** For checks: one ring of vertices at each joint. */
  rings: { name: string; ring: number[] }[];
  /** The body's closed loft (torso and neck) is vertices [start, end). */
  body: [number, number];
}

export interface PersonModel {
  /** Eye center and half-open vertex spans on the head, excluding brows and eyewear. */
  eyes?: { y: number; spans: [number, number][]; brows: [number, number][]; lift: number };
  /**
   * A jointed body. Each part is modeled with its joint (hip, waist, shoulder, elbow, knee,
   * neck) at the origin, and limbs hang straight down so the renderer can bend them about x.
   * `pivot` places that joint in its parent part's frame, or in the person's frame (feet at
   * y = 0, facing -z) for parts without a parent. Legs hang from the hips, the chest rides
   * on the hips (the torso part) at the waist, the head and arms ride on the chest, and
   * forearms and shins hang from the elbows and knees.
   */
  parts: Record<PersonPart, { mesh: MeshData; pivot: Vec3; parent: PersonPart | null }>;
  /** The skinned body the parts' pieces (head, hands, shoes, clothes' details, gear) ride on. */
  shell: PersonShell;
  /** The head's mesh starts with its closed skull: this many vertices. */
  skull: number;
  height: number;
  /** Arm lengths for reaching: shoulder to elbow, and elbow to the middle of the palm. */
  arm: { upper: number; lower: number };
  /** How far a senior stoops forward, in degrees (0 for everyone else). */
  stoop: number;
}

export interface PersonLook {
  /** Formula selections travel with the look, including the last livery for outside wear. */
  raceHelmet?: number;
  raceSuit?: number;
  wearHelmet?: boolean;
  wearSuit?: boolean;
  racePaint?: number;
  skin: number;
  hair: number;
  shirt: number;
  pants: number;
  shoes: number;
  height: number;
  /** 0 = slim, 1 = broad. */
  build: number;
  hairStyle: 'short' | 'long' | 'buzz' | 'curly' | 'ponytail' | 'mohawk' | 'bald' | 'cap' | 'beanie' | 'sunhat';
  beard?: 'none' | 'stubble' | 'mustache' | 'full';
  glasses?: 'none' | 'round' | 'square' | 'sunglasses';
  /** Hat color (cap, beanie or sun hat); a darker shirt color when unset. */
  cap?: number;
  /** Top: a T-shirt (the default), long sleeves, a tank top, a hoodie, or an open jacket over the shirt. */
  top?: 'tee' | 'long' | 'tank' | 'hoodie' | 'jacket';
  /** The jacket's color, when wearing one. */
  jacket?: number;
  /** Bottoms in the pants color: pants (the default), shorts or a skirt. */
  bottom?: 'pants' | 'shorts' | 'skirt';
  bag?: 'none' | 'backpack';
  /** Army gear (specs/16-character.md#army-gear). Camouflage replaces the clothes' colors. */
  camo?: 'none' | 'woodland' | 'desert' | 'snow';
  /** Shoes (none), army boots, or snowshoes strapped under the shoes. */
  boots?: 'none' | 'army' | 'snowshoes';
  belt?: 'none' | 'army';
  /** The army's, or the yellow one Fire Season's crew gives you (specs/63-fire-season.md#the-story). */
  helmet?: 'none' | 'army' | 'crew';
  /** Night vision goggles; `nvgDown` while they're over the eyes (set as you play, not saved). */
  nvg?: 'none' | 'goggles';
  nvgDown?: boolean;
  /** Halloween costume layered over clothes (specs/52-autumn.md#costumes). */
  costume?: 'none' | 'ghost' | 'pumpkin' | 'skeleton' | 'witch' | 'cat' | 'vampire' | 'superhero';
  /** Which of the costume's three colorways, 0-2 (specs/52-autumn.md#r4--halloween-night); 0 when unset. */
  colorway?: number;
  /** Only the costume's hat: a witch's hat or a cat's ears over everyday clothes (a parent out with the kids). */
  hatOnly?: boolean;
  /** Trick-or-treat candy bag carried in hand (specs/52-autumn.md#costumes). */
  candyBag?: 'none' | 'bucket' | 'pillowcase' | 'paper';
  /** A monster's face in place of a person's (specs/19-monsters.md#looks-and-sounds). */
  monster?: 'zombie' | 'runner' | 'brute';
  /** Older: gray or white hair and a slight stoop. */
  senior?: boolean;
  /**
   * A uniform's extras: a police officer's gold badge and belt; a firefighter's helmet (in `cap`'s color),
   * banded coat and radio; a loadmaster's hi-vis vest, headset and coiled strap.
   */
  uniform?: 'police' | 'fire' | 'cargo';
  /** Playing as a superhero: his suit replaces the clothes and hair (specs/37-superheroes.md). */
  suit?: SuitId;
  /** The suit's three paints, each Classic or a shared color: 'red,navy,classic' (specs/56-suit-station.md). */
  paint?: string;
  /** The neck's color where a suit's cowl covers it (built from the suit, not saved); bare skin otherwise. */
  neck?: number;
}

/** The superheroes' suits. */
export type SuitId = 'webshot' | 'wolfclaw' | 'eyeblast' | 'steelsuit' | 'billionaire' | 'hangreen';
