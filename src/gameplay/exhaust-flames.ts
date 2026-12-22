// The rally cars and the Formula 88 bark flames out of the exhaust when they change gear or lift
// off at high revs (specs/86-rally-cars.md#flames-on-the-shift). What's drawn and what's heard
// both follow this.
import { engineOf, Gearbox } from '../audio/mix';
import { specs, type ModelId } from './vehicles';

/** Pops after a shift or a lift: when each goes off, s, and its size as a share of the biggest. */
type Pops = readonly (readonly [at: number, size: number])[];

/** The biggest flame, m; how long each pop's takes to die away, s; and the pops on an upshift, on a downshift, and on lifting off, one pattern after another. */
export const flameRules = {
  grpb: {
    length: 1.3, fade: 0.1, up: [[0, 1], [0.1, 0.65], [0.19, 0.4]], down: [[0, 0.7], [0.12, 0.5]],
    lift: [[[0.05, 0.8], [0.17, 0.5], [0.33, 0.7], [0.52, 0.35]], [[0.05, 0.6], [0.2, 0.9], [0.31, 0.45], [0.49, 0.55]], [[0.04, 0.9], [0.22, 0.55], [0.38, 0.4]]],
  },
  wrc: {
    length: 0.95, fade: 0.1, up: [[0, 1], [0.12, 0.55]], down: [[0, 0.6], [0.13, 0.4]],
    lift: [[[0.05, 0.75], [0.2, 0.45], [0.41, 0.55]], [[0.05, 0.6], [0.17, 0.7], [0.43, 0.35]], [[0.06, 0.7], [0.27, 0.45]]],
  },
  formula: {
    length: 1.1, fade: 0.08, up: [[0, 1], [0.09, 0.55]], down: [[0, 0.68], [0.1, 0.45]],
    lift: [
      [[0.04, 0.8], [0.12, 0.45], [0.21, 0.7], [0.34, 0.5], [0.47, 0.3]],
      [[0.04, 0.6], [0.13, 0.9], [0.23, 0.4], [0.31, 0.6], [0.45, 0.35]],
      [[0.04, 0.9], [0.16, 0.5], [0.24, 0.65], [0.39, 0.4]],
    ],
  },
} as const satisfies Partial<Record<ModelId, { length: number; fade: number; up: Pops; down: Pops; lift: readonly Pops[] }>>;

export type FlameCar = keyof typeof flameRules;
export const throwsFlames = (model: ModelId): model is FlameCar => model in flameRules;

/** No pops slower than this but on an upshift, m/s: rolling to a stop, there's nothing left to burn. */
const slowest = 8;
/** What counts as lifting off: this much gas for this long, s, then no more than `off` of it within `within` s, at this share of the redline. */
const lifting = { gas: 0.6, held: 0.3, off: 0.1, within: 0.4, revs: 0.65 };

export class ExhaustFlames {
  /** How far the flame reaches behind the tailpipe now, m. */
  flame = 0;
  /** The size, 0-1, of a pop that went off in the last update: its bang. */
  bark = 0;
  private readonly box: Gearbox;
  private ready = false;
  private pops: Pops = [];
  /** Seconds since the last shift or lift. */
  private since = 0;
  /** Seconds hard on the gas, then seconds coming off it. */
  private held = 0;
  private easing = 0;
  /** The pops are a lift's, so the gas stops them; and how many lifts there have been. */
  private lifted = false;
  private lifts = 0;

  constructor(private readonly model: FlameCar) {
    // The sound's own gearbox, so the flames come at the shifts you hear, sound on or off.
    this.box = new Gearbox(specs[model].topSpeed, engineOf(specs[model]));
  }

  reset() {
    this.ready = this.lifted = false;
    this.pops = [];
    this.flame = this.bark = this.held = this.easing = 0;
    this.box.gear = 1;
  }

  /** Whether the driver has just come right off the gas, after a spell hard on it. */
  private letGo(dt: number, throttle: number) {
    if (throttle >= lifting.gas) {
      this.held += dt;
      this.easing = 0;
      return false;
    }
    this.easing += dt;
    if (throttle > lifting.off) return false;
    const off = this.held >= lifting.held && this.easing <= lifting.within;
    this.held = 0;
    return off;
  }

  update(dt: number, speed: number, throttle: number) {
    this.bark = 0;
    if (dt <= 0) return;
    if (dt > 0.5) this.reset();
    const { length, fade, up, down, lift } = flameRules[this.model], { gear } = this.box;
    const revs = this.box.update(speed, throttle, dt) / this.box.engine.redline;
    // Just before now, so a pop at 0 s is one that goes off in this update.
    let before = this.since;
    this.since += dt;
    const start = (pops: Pops) => {
      this.pops = pops;
      this.since = 0;
      this.lifted = false;
      before = -1;
    };
    if (this.lifted && throttle >= lifting.gas) this.pops = [];
    const off = this.letGo(dt, throttle);
    if (this.ready) {
      if (this.box.gear > gear && speed > 0 && throttle >= 0.5) start(up);
      else if (this.box.gear < gear && speed > slowest) start(down);
      else if (off && speed > slowest && revs >= lifting.revs) {
        start(lift[this.lifts++ % lift.length]);
        this.lifted = true;
      }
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
