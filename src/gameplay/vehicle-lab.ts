// The drivable vehicle lab (specs/67-dynamics-lab.md#the-drivable-lab-lab): with ?lab, every
// wheeled vehicle in a row on Bolinas Mesa Air Base's apron, cones for a slalom, a lane change and a
// skidpad on its runway, and O toggling driving aids. Pure, so it's tested without a page.
import type { Airfield, Place } from '../world/map';
import { baseFrame } from '../world/military-base';
import { Car, defaultAids, type Aids } from '../physics/car';
import { gravity } from '../physics/rigid-body';
import { hitch, trailerRear } from '../physics/trailer';
import { elkLanes } from '../lab/maneuvers';
import type { ParkingSpot } from './fleet';
import { labVehicles } from '../lab/vehicles';
import { specs, type CarSpec, type ModelId } from './vehicles';

export const vehicleLabRules = {
  /** The place's name, in fast travel and for `?at=`. */
  place: 'Vehicle Lab',
  /** Where you start on foot, in the base's frame (t along the runway, s out toward the base). */
  start: { t: 385, s: 38 },
  /** The row: front bumpers on the line s, filling toward lower t from t (inside the fence up the apron's east end, at t 395), this far apart, m. */
  row: { s: 46, t: 392, gap: 1.8 },
  /** Cones down the centerline from t0, `spacing` apart. */
  slalom: { t0: 640, count: 10, spacing: 18 },
  /** The ISO 3888-2 lanes for a car `width` wide from t0, a cone every `every` m along their edges. */
  lane: { t0: 900, width: 1.9, every: 3 },
  /** A ring of cones round a circle of `radius` at t on the centerline, and one in the middle. */
  skidpad: { t: 1040, radius: 20, cones: 24 },
};

/** `?lab` in the address. */
export const wantsLab = (search: string) => new URLSearchParams(search).has('lab');

/** The address as the start-place picker reads it: `?lab` starts at the lab, unless `?at=` says otherwise. */
export function labSearch(search: string) {
  const params = new URLSearchParams(search);
  if (!params.has('lab') || params.has('at')) return search;
  params.set('at', vehicleLabRules.place);
  return '?' + params.toString();
}

/** Its place in the row: cars, the off-roaders, bikes, the snowmobile, then trucks and buses. */
function rank(spec: CarSpec) {
  if (spec.mass > 3000) return 4;
  if (spec.style === 'snowmobile') return 3;
  if (spec.bike) return 2;
  if (['offroad', 'pickup', 'suv', 'humvee'].includes(spec.style)) return 1;
  return 0;
}

/** Every wheeled vehicle but the tank (it steers its tracks), in row order. */
export function labModels(): ModelId[] {
  return labVehicles().sort(([, a], [, b]) => rank(a) - rank(b)).map(([id]) => id);
}

/** How far a vehicle reaches ahead of its center (to the front bumper) and behind it (its trailer's tail too), m. */
export function labDepth(spec: CarSpec) {
  const ahead = spec.wheelbase / 2 + spec.cgBehind + spec.frontOverhang;
  const behind = spec.style === 'transporter' ? hitch.z + trailerRear : spec.length - ahead;
  return { ahead, behind };
}

export interface VehicleLab {
  place: Place;
  vehicles: ParkingSpot[];
  cones: { x: number; z: number; yaw: number }[];
}

/** The lab at a military airfield: where you start, the row of vehicles and the cones. */
export function vehicleLabLayout(base: Airfield): VehicleLab {
  const frame = baseFrame(base);
  const { start, row, slalom, lane, skidpad } = vehicleLabRules;
  let t = row.t;
  const vehicles = labModels().map((model): ParkingSpot => {
    const spec = specs[model] as CarSpec;
    const center = t - spec.width / 2;
    t -= spec.width + row.gap;
    return { id: `lab-${model}`, model, ...frame.world(center, row.s + labDepth(spec).ahead), yaw: frame.facing };
  });
  const at = (t: number, s: number) => ({ ...frame.world(t, s), yaw: frame.facing });
  const cones = [...Array.from({ length: slalom.count }, (_, i) => at(slalom.t0 + i * slalom.spacing, 0))];
  for (const [from, to, right, left] of elkLanes(lane.width))
    for (let x = from; x <= to + 1e-6; x += lane.every) cones.push(at(lane.t0 + x, right), at(lane.t0 + x, left));
  for (let i = 0; i < skidpad.cones; i++) {
    const a = (i / skidpad.cones) * 2 * Math.PI;
    cones.push(at(skidpad.t + skidpad.radius * Math.cos(a), skidpad.radius * Math.sin(a)));
  }
  cones.push(at(skidpad.t, 0));
  return { place: { ...frame.world(start.t, start.s), yaw: frame.facing + Math.PI }, vehicles, cones };
}

/** What O cycles through. */
export const labSetups = [
  { id: 'physical', label: 'Physical', aids: true },
  { id: 'bare', label: 'Physical, no aids', aids: false },
] as const satisfies readonly { id: string; label: string; aids: boolean }[];
export type LabSetupId = (typeof labSetups)[number]['id'];

export const labSetup = (id: LabSetupId) => labSetups.find((s) => s.id === id)!;
export function nextLabSetup(id: LabSetupId): LabSetupId {
  const i = labSetups.findIndex((s) => s.id === id);
  return labSetups[(i + 1) % labSetups.length].id;
}

/** Puts a car on a setup; true if that changed anything. */
export function applyLabSetup(car: Car, id: LabSetupId) {
  if (car.spec.tracks) return false;
  const setup = labSetup(id);
  const aids = defaultAids(setup.aids);
  const same = (Object.keys(aids) as (keyof Aids)[]).every((k) => car.aids[k] === aids[k]);
  if (same) return false;
  car.aids = aids;
  return true;
}

export interface LabReading {
  kmh: number;
  /** Sideways acceleration, g, smoothed. */
  g: number;
  /** Sideslip, degrees, the tail out of the turn positive. */
  slide: number;
  /** Which axle's tires are past their peak slip, if any. */
  sliding: 'front' | 'rear' | 'both' | null;
}

/** The readout's numbers for the car you drive, step by step. */
export class LabGauge {
  private last: { x: number; y: number; z: number } | null = null;
  private g = 0;
  /** Seconds the lateral g is smoothed over. */
  static smooth = 0.25;

  update(car: Car, dt: number): LabReading {
    const { body } = car;
    const v = body.velocity;
    const right = body.right,
      forward = body.forward;
    if (this.last && dt > 0) {
      const ay = ((v.x - this.last.x) * right.x + (v.y - this.last.y) * right.y + (v.z - this.last.z) * right.z) / dt;
      this.g += (Math.abs(ay) / gravity - this.g) * (1 - Math.exp(-dt / LabGauge.smooth));
    }
    this.last = { x: v.x, y: v.y, z: v.z };
    // Positive to the left, like the yaw rate, so tail out of the turn is the opposite sign.
    const along = v.x * forward.x + v.y * forward.y + v.z * forward.z;
    const left = -(v.x * right.x + v.y * right.y + v.z * right.z);
    const moving = Math.hypot(along, left) > 2;
    const beta = moving ? Math.atan2(left, Math.abs(along)) : 0;
    const yaw = body.angular.dot(body.up);
    const slide = (-beta * Math.sign(yaw || 1) * 180) / Math.PI;
    // Each tire's slip against its peak: the patch the tire fills in as it steps.
    const past = (front: boolean) => {
      const down = car.wheels.filter((w) => w.front === front && w.contact);
      for (const w of down) w.patch ??= { slip: 0, longitudinal: 0, lateral: 0, limit: 0 };
      if (!down.length || !moving) return false;
      const slip = down.reduce((sum, w) => sum + Math.abs(w.patch!.slip), 0) / down.length;
      return slip > car.axlePeak(front);
    };
    const f = past(true),
      r = past(false);
    return { kmh: Math.abs(car.speed) * 3.6, g: this.g, slide, sliding: f && r ? 'both' : f ? 'front' : r ? 'rear' : null };
  }
}
