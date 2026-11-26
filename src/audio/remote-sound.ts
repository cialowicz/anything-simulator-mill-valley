// Other players' vehicles, heard: the one you ride in plays its engine as yours would, and
// the nearest one driven by someone else joins the town's traffic for the nearby engine voice.
// See specs/31-multiplayer.md#how-others-are-drawn.
import { specs, type ModelId } from '../gameplay/vehicles';
import { engineOf, type EngineProfile } from './mix';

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

/** The nearest of `sources` within `range` of `eye`, for the one nearby engine voice. */
export function nearestEngine(eye: { x: number; z: number }, sources: EngineSource[], range = 30): (EngineSource & { distance: number }) | null {
  let best: (EngineSource & { distance: number }) | null = null;
  for (const s of sources) {
    const d = Math.hypot(s.x - eye.x, s.z - eye.z);
    if (d < range && (!best || d < best.distance)) best = { ...s, distance: d };
  }
  return best;
}
