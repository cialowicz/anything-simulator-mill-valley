// The rally cars bark flames out of the exhaust when they change gear, as cars with anti-lag do
// (specs/86-rally-cars.md#flames-on-the-shift). What's drawn and what's heard both follow this.
import { engineOf, Gearbox } from '../audio/mix';
import { specs, type ModelId } from './vehicles';

/** Pops after a shift: when each goes off, s, and its size as a share of the biggest. */
type Pops = readonly (readonly [at: number, size: number])[];

/** The biggest flame, m; how long each pop's takes to die away, s; and the pops on an up and a downshift. */
export const flameRules = {
  grpb: { length: 1.3, fade: 0.1, up: [[0, 1], [0.1, 0.65], [0.19, 0.4]], down: [[0, 0.7], [0.12, 0.5]] },
  wrc: { length: 0.95, fade: 0.1, up: [[0, 1], [0.12, 0.55]], down: [[0, 0.6], [0.13, 0.4]] },
} as const satisfies Partial<Record<ModelId, { length: number; fade: number; up: Pops; down: Pops }>>;

export type FlameCar = keyof typeof flameRules;
export const throwsFlames = (model: ModelId): model is FlameCar => model in flameRules;

/** No pops on a downshift slower than this, m/s: rolling to a stop, there's nothing left to burn. */
const slowest = 8;

export class ShiftFlames {
  /** How far the flame reaches behind the tailpipe now, m. */
  flame = 0;
  /** The size, 0-1, of a pop that went off in the last update: its bang. */
  bark = 0;
  private readonly box: Gearbox;
  private ready = false;
  private pops: Pops = [];
  /** Seconds since the last shift. */
  private since = 0;

  constructor(private readonly model: FlameCar) {
    // The sound's own gearbox, so the flames come at the shifts you hear, sound on or off.
    this.box = new Gearbox(specs[model].topSpeed, engineOf(specs[model]));
  }

  reset() {
    this.ready = false;
    this.pops = [];
    this.flame = this.bark = 0;
    this.box.gear = 1;
  }

  update(dt: number, speed: number, throttle: number) {
    this.bark = 0;
    if (dt <= 0) return;
    if (dt > 0.5) this.reset();
    const { length, fade, up, down } = flameRules[this.model], { gear } = this.box;
    this.box.update(speed, throttle, dt);
    // Just before now, so a pop at 0 s is one that goes off in this update.
    let before = this.since;
    this.since += dt;
    const higher = this.box.gear > gear && speed > 0 && throttle >= 0.5, lower = this.box.gear < gear && speed > slowest;
    if (this.ready && (higher || lower)) {
      this.pops = higher ? up : down;
      this.since = 0;
      before = -1;
    }
    this.ready = true;
    this.flame = 0;
    for (const [at, size] of this.pops) {
      if (this.since < at) continue;
      if (before < at) this.bark = Math.max(this.bark, size);
      this.flame = Math.max(this.flame, length * size * (1 - (this.since - at) / fade));
    }
  }
}
