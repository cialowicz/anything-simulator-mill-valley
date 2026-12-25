// How each vehicle's engine starts and stops (specs/10-sound.md#starting-up), as plain numbers.
import type { VehicleSpec } from '../gameplay/vehicles';
import { propStartPitch } from './mix';

/** A turbine winding up as you sit down and down as you leave. */
export interface Spool {
  /** Its whine at idle, Hz. */
  hz: number;
  /** How long it takes to get there, s. */
  seconds: number;
  level: number;
}

export interface Starter {
  /** Kicked (a single), cranked (a car's starter), a propeller's own recording, or a turbine's spool-up. */
  how: 'kick' | 'crank' | 'prop' | 'spool';
  /** The recording's pitch: a diesel's slower and deeper than a car's, a race engine's quicker. */
  pitch: number;
  spool?: Spool;
}

const crank = (pitch: number): Starter => ({ how: 'crank', pitch });
const spool = (hz: number, seconds: number, level: number): Starter => ({ how: 'spool', pitch: 1, spool: { hz, seconds, level } });

const diesels = ['humvee', 'fireEngine', 'wildland', 'bus', 'transporter', 'schoolBus', 'plow', 'tractor'];

/** How a vehicle starts: null with no engine to start (a bicycle, a glider, a boat under sail). */
export function starterOf(spec: VehicleSpec): Starter | null {
  if (spec.kind === 'car') {
    if (spec.bike === 'bicycle') return null;
    if (spec.style === 'dirtBike' || spec.style === 'snowmobile') return { how: 'kick', pitch: 1 };
    if (spec.style === 'tank') return spool(1100, 3.5, 0.9);
    if (spec.formula) return crank(1.45);
    if (diesels.includes(spec.style)) return crank(0.72);
    if (spec.style === 'wagon') return crank(0.84);
    if (spec.style === 'maluch' || spec.style === 'scooter') return crank(1.15);
    return crank(1);
  }
  if (spec.kind === 'boat') return spec.drive === 'sail' ? null : crank(spec.style === 'jetski' ? 1.25 : spec.drive === 'outboard' ? 1.1 : 0.82);
  const prop = propStartPitch[spec.style];
  if (prop) return { how: 'prop', pitch: prop };
  switch (spec.style) {
    case 'f16':
      return spool(1500, 4, 1);
    case 'iskra':
      return spool(1900, 3.5, 0.8);
    case 'cargo':
      return spool(1250, 4.5, 1);
    case 'md500':
      return spool(2100, 3, 0.7);
    case 'apache':
      return spool(1600, 3.5, 0.9);
    default:
      return null;
  }
}

/**
 * What a spool-up sounds like at the top: a whine at `hz`, and a dull rush of air in a band, its
 * highs cut twice over so it doesn't hiss. The whine and the band climb together.
 */
export const spoolVoice = (s: Spool) => ({ hz: s.hz, whine: 0.032 * s.level, rush: 0.3 * s.level, band: 0.3 * s.hz, q: 0.9, top: 0.55 * s.hz });

/** How far up its climb a turbine is `since` s after it began to turn, 0–1, and how loud: it swells over the first 60%. */
export function spoolReached(since: number, s: Spool) {
  const far = Math.min(1, Math.max(0, since / s.seconds));
  return { far, loud: 10 ** (-4 * (1 - Math.min(1, far / 0.6))) };
}

/** How long a turbine takes to wind down, s, from as `far` up its climb as it got: longer than it takes to come up. */
export const windDown = (s: Spool, far = 1) => s.seconds * (0.3 + 1.2 * far);

/** How much of its running sound is left `since` s after it was shut down, 0–1, from as `far` up as it got. */
export const spoolDown = (since: number, s: Spool, far = 1) => spoolUp(far * s.seconds, s) * Math.max(0, 1 - Math.max(0, since) / windDown(s, far)) ** 1.5;

/** How far a turbine has come up `since` s after its starter turned: its running loops come in over the last of the whine. */
export const spoolUp = (since: number, s: Spool) => Math.min(1, Math.max(0, (since - 0.35 * s.seconds) / (0.65 * s.seconds)));
