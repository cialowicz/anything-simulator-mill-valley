// Other players' vehicles, heard: the one you ride in plays its engine as yours would, and
// the nearest one driven by someone else joins the town's traffic for the nearby engine voice.
// See specs/31-multiplayer.md#how-others-are-drawn.
import { specs, type ModelId } from '../gameplay/vehicles';
import { attenuate, engineOf, trafficRange, type EngineProfile } from './mix';
import type { SampleName } from './samples';
import type { FxWeapon } from '../net/outbox';

export interface RideSound {
  mode: 'car' | 'plane';
  speed: number;
  throttle: number;
  engine: EngineProfile;
  bike?: 'bicycle' | 'motorcycle';
  plane?: string;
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
    return { mode: 'car', speed: s, throttle: th, engine: engineOf(spec), ...(spec.bike ? { bike: spec.bike } : {}) };
  }
  if (spec.kind === 'boat') return { mode: 'car', speed: s, throttle: th, engine: engineOf(spec) };
  return { mode: 'plane', speed: s, throttle: throttle === undefined ? (s > 1 ? 0.7 : 0.25) : th, engine: engineOf(spec), plane: spec.style };
}

export interface EngineSource {
  key: string;
  x: number;
  y: number;
  z: number;
  speed: number;
  throttle: number;
  engine: EngineProfile;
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
