// Other players' vehicles, heard: the one you ride in plays its engine as yours would, and
// the nearest one driven by someone else joins the town's traffic for the nearby engine voice.
// See specs/31-multiplayer.md#how-others-are-drawn.
import { specs, type CarStyle, type ModelId, type PlaneSpec } from '../gameplay/vehicles';
import { aircraftVoice, type AircraftVoice, attenuate, boatRpm, engineOf, Gearbox, trafficRange, treadOf, type EngineProfile, type Tread } from './mix';
import type { SampleName } from './samples';
import type { FxWeapon } from '../net/outbox';

export interface RideSound {
  mode: 'car' | 'plane';
  speed: number;
  throttle: number;
  engine: EngineProfile;
  /** Its top speed, m/s, which its gears are cut for. */
  top: number;
  /** A boat: no gears, and its revs follow the throttle. */
  boat?: boolean;
  bike?: 'bicycle' | 'motorcycle';
  tread?: Tread;
  plane?: PlaneSpec['style'];
}

const topSpeeds = new Map<CarStyle, number>();
for (const spec of Object.values(specs)) if (spec.kind === 'car' && !topSpeeds.has(spec.style)) topSpeeds.set(spec.style, spec.topSpeed);
/** The top speed of a town car of this style, m/s. */
export const topSpeedOf = (style: CarStyle) => topSpeeds.get(style) ?? 45;

/** The revs of an engine someone else drives, from what's known of it: its speed and throttle. */
export class EngineRevs {
  private readonly box: Gearbox | null;
  constructor(private readonly of: Pick<RideSound, 'engine' | 'top' | 'boat'>) {
    this.box = of.boat ? null : new Gearbox(of.top, of.engine);
  }

  /** The RPM at this speed (m/s) and throttle (0–1), `dt` s on. */
  update(speed: number, throttle: number, dt: number) {
    if (this.box) return this.box.update(speed, throttle, dt);
    // A propeller loads its engine less the faster the boat runs.
    return boatRpm(this.of.engine, throttle * (0.65 + 0.35 * Math.min(1, Math.abs(speed) / this.of.top)));
  }

  /** Cut for a gear change now. */
  get shifting() {
    return (this.box?.shifting ?? 0) > 0;
  }
}

/**
 * How a vehicle someone else drives sounds from inside: its own engine, at the throttle its
 * driver sends (or, from an older device that doesn't, a guess from its speed).
 */
export function rideSound(model: string, speed: number, throttle: number | undefined): RideSound | null {
  const spec = specs[model as ModelId];
  if (!spec) return null;
  const s = Math.abs(speed);
  const th = Math.max(0, Math.min(1, throttle ?? (s > 1 ? 0.45 : 0)));
  if (spec.kind === 'car') {
    return { mode: 'car', speed: s, throttle: th, engine: engineOf(spec), top: spec.topSpeed, tread: treadOf(spec), ...(spec.bike ? { bike: spec.bike } : {}) };
  }
  if (spec.kind === 'boat') return { mode: 'car', speed: s, throttle: th, engine: engineOf(spec), top: spec.topSpeed, boat: true };
  return { mode: 'plane', speed: s, throttle: throttle === undefined ? (s > 1 ? 0.7 : 0.25) : th, engine: engineOf(spec), top: 0, plane: spec.style };
}

/** How another player's aircraft sounds from outside, from what they send: null if it isn't one, or nothing's turning. */
export function planeHeard(pose: { model: string; speed: number; th?: number; ro?: number; ab?: number }): AircraftVoice | null {
  const ride = rideSound(pose.model, pose.speed, pose.th);
  if (!ride?.plane) return null;
  // A helicopter's sound follows its rotor, which an older device doesn't send.
  const heli = ride.plane === 'md500' || ride.plane === 'apache';
  const voice = aircraftVoice(ride.plane, heli ? (pose.ro ?? 1) : ride.throttle, pose.ab);
  return voice && voice.gain > 0 ? voice : null;
}

/** The loudest here of the aircraft around `eye`, for the one voice they share. The one heard now (`heard`) stays until another is a third louder. */
export function loudestAircraft<T extends { key: string; x: number; y: number; z: number; voice: AircraftVoice }>(eye: { x: number; y: number; z: number }, planes: readonly T[], heard?: string): (T & { distance: number }) | null {
  let best: (T & { distance: number }) | null = null,
    top = 0;
  for (const plane of planes) {
    const distance = Math.hypot(plane.x - eye.x, plane.y - eye.y, plane.z - eye.z);
    const loud = plane.voice.gain * attenuate(distance, plane.voice.range) * (plane.key === heard ? 4 / 3 : 1);
    if (loud > top) [best, top] = [{ ...plane, distance }, loud];
  }
  return best;
}

export interface EngineSource {
  key: string;
  x: number;
  y: number;
  z: number;
  speed: number;
  throttle: number;
  engine: EngineProfile;
  top: number;
  boat?: boolean;
}

/**
 * The nearest of `sources` within `range` of `eye`, for the one nearby engine voice. The one
 * heard now (`heard`, its key) stays until another is under 75% of its distance, so two cars
 * about as near don't swap the voice back and forth.
 */
export function nearestEngine(eye: { x: number; z: number }, sources: EngineSource[], heard?: string, range = trafficRange): (EngineSource & { distance: number }) | null {
  let best: (EngineSource & { distance: number }) | null = null;
  let kept: (EngineSource & { distance: number }) | null = null;
  for (const s of sources) {
    const d = Math.hypot(s.x - eye.x, s.z - eye.z);
    if (d >= range) continue;
    if (s.key === heard) kept = { ...s, distance: d };
    if (!best || d < best.distance) best = { ...s, distance: d };
  }
  return kept && best && best.distance > kept.distance * 0.75 ? kept : best;
}

/** How far others' gunshots carry, m: heavy guns and cannon 500, the rest 250. */
const shotRange = { heavy: 500, light: 250 };

/**
 * Another player's gunshot, heard from `distance` away: which recording, how loud and at what
 * pitch; null beyond its range. See specs/31-multiplayer.md#what-everyone-sees-and-hears.
 */
export function shotHeard(weapon: FxWeapon, distance: number): { sample: SampleName; level: number; pitch: number } | null {
  const shot: Record<FxWeapon, { sample: SampleName; level: number; pitch?: number; heavy?: boolean }> = {
    pistol: { sample: 'pistol', level: 0.5 },
    shotgun: { sample: 'shotgun', level: 0.8 },
    rifle: { sample: 'rifle', level: 0.75 },
    guns: { sample: 'guns', level: 0.4, heavy: true },
    lmg: { sample: 'lmg', level: 0.75, heavy: true },
    chaingun: { sample: 'chaingun', level: 0.85, heavy: true },
    vulcan: { sample: 'chaingun', level: 0.6, pitch: 1.7, heavy: true },
    cannon: { sample: 'cannon', level: 1, heavy: true },
    rpg: { sample: 'launch', level: 0.9, heavy: true },
    rockets: { sample: 'launch', level: 0.6, pitch: 1.15, heavy: true },
    sidewinder: { sample: 'launch', level: 0.9, pitch: 1.1, heavy: true },
    blaster: { sample: 'guns', level: 0.3, pitch: 1.8 },
  };
  const s = shot[weapon];
  const level = attenuate(distance, s.heavy ? shotRange.heavy : shotRange.light);
  return level > 0 ? { sample: s.sample, level: s.level * level, pitch: s.pitch ?? 1 } : null;
}
