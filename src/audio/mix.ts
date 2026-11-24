// What the game should sound like right now, as plain numbers: the gearbox, each voice's
// pitch and loudness, and how town sounds fade and pan. The Web Audio graph in sound.ts
// follows these targets; keeping them pure makes them testable.
import type { Surface } from '../physics/world';
import type { CarStyle, VehicleSpec } from '../gameplay/vehicles';
import type { Vec } from './spatial';

/** What the engine model needs to know about an engine. */
export interface EngineProfile {
  name: string;
  cylinders: number;
  /** Crank angle in degrees (0–720, one four-stroke cycle) at which each cylinder fires, in firing order. */
  firing: number[];
  /** Which exhaust bank, 0 or 1, each of those firings feeds. */
  bank: number[];
  idle: number;
  redline: number;
  /** A CVT holds the revs with the gas instead of shifting gears. */
  cvt?: boolean;
  /** Length of each bank's exhaust in meters; its echoes color the note. */
  pipe: [number, number];
  /** Muffler cutoff in Hz with the gas down. */
  muffler: number;
  /** How much each cycle varies, 0–1. */
  rough: number;
  /** Chance of an exhaust pop at each firing when lifting off at high revs. */
  crackle: number;
  /** Intake roar with the gas down, 0–1. */
  intake: number;
  /** Overall loudness. */
  level: number;
}

const fourFiring = [0, 180, 360, 540];
const engine = (p: Partial<EngineProfile> & Pick<EngineProfile, 'name' | 'firing'>): EngineProfile => ({
  cylinders: p.firing.length,
  bank: p.firing.map(() => 0),
  idle: 900,
  redline: 6000,
  pipe: [1.8, 1.8],
  muffler: 1300,
  rough: 0.1,
  crackle: 0,
  intake: 0.4,
  level: 1,
  ...p,
});

export const engines = {
  none: engine({ name: 'none', firing: [], level: 0, intake: 0 }),
  twin: engine({ name: 'twin', firing: [0, 360], idle: 800, redline: 5500, pipe: [0.9, 0.9], muffler: 1800, rough: 0.35, intake: 0.5 }),
  four: engine({ name: 'four', firing: fourFiring, rough: 0.08 }),
  // Cross-plane firing order 1-8-4-3-6-5-7-2; odd cylinders feed the left bank.
  v8: engine({
    name: 'v8',
    firing: [0, 90, 180, 270, 360, 450, 540, 630],
    bank: [0, 1, 1, 0, 1, 0, 0, 1],
    idle: 800,
    pipe: [1.6, 1.75],
    muffler: 1100,
    rough: 0.12,
    crackle: 0.06,
    intake: 0.6,
    level: 1.1,
  }),
  scooter: engine({ name: 'scooter', firing: [0], idle: 1600, redline: 8000, cvt: true, pipe: [0.6, 0.6], muffler: 2600, rough: 0.2, intake: 0.3, level: 0.7 }),
  single: engine({ name: 'single', firing: [0], idle: 1400, redline: 10000, pipe: [1, 1], muffler: 2400, rough: 0.25, intake: 0.5, level: 0.9 }),
  bikeFour: engine({ name: 'bikeFour', firing: fourFiring, idle: 1200, redline: 12000, pipe: [1.2, 1.2], muffler: 3000, rough: 0.06, crackle: 0.05, intake: 0.6, level: 0.9 }),
  vTwin: engine({ name: 'vTwin', firing: [0, 405], idle: 800, redline: 5500, pipe: [1.4, 1.4], muffler: 1000, rough: 0.3, level: 1.1 }),
} satisfies Record<string, EngineProfile>;

/** The engine in a car, bike or NPC car of this style. */
export function engineForStyle(style: CarStyle): EngineProfile {
  switch (style) {
    case 'maluch':
      return engines.twin;
    case 'pickup':
    case 'offroad':
    case 'sport':
      return engines.v8;
    case 'scooter':
      return engines.scooter;
    case 'dirtBike':
      return engines.single;
    case 'sportBike':
      return engines.bikeFour;
    case 'cruiser':
      return engines.vTwin;
    case 'bmx':
    case 'roadBike':
    case 'mountainBike':
      return engines.none;
    default:
      return engines.four;
  }
}

export const engineOf = (spec: VehicleSpec) => (spec.kind === 'car' ? engineForStyle(spec.style) : engines.four);

/** Engine cylinders by vehicle; bicycles have no engine (0). */
export const cylindersOf = (spec: VehicleSpec) => engineOf(spec).cylinders;

/** Top speed of each gear as a share of the top speed (with 5% to spare). */
const ratios = [0.28, 0.45, 0.63, 0.82, 1.05];
/** Seconds the engine cuts at an upshift. */
export const shiftCut = 0.15;

export class Gearbox {
  gear = 1;
  /** Seconds left of the cut at the last upshift. */
  shifting = 0;
  private readonly up: number;
  private readonly down: number;
  constructor(
    private readonly topSpeed: number,
    private readonly engine: EngineProfile = engines.four,
  ) {
    this.up = (engine.redline * 52) / 60;
    this.down = (engine.redline * 22) / 60;
  }

  private rpmIn(gear: number, speed: number) {
    const top = this.topSpeed * ratios[gear - 1];
    const { idle, redline } = this.engine;
    return Math.min(redline, Math.max(idle, (Math.abs(speed) / top) * redline));
  }

  /** Shifts as needed and returns the engine RPM at this road speed and throttle (0–1). */
  update(speed: number, throttle = 0, dt = 0) {
    const { idle, redline } = this.engine;
    const gas = Math.min(1, Math.max(0, throttle));
    this.shifting = Math.max(0, this.shifting - dt);
    if (this.engine.cvt) {
      const share = Math.min(0.95, gas * 0.65 + (Math.abs(speed) / this.topSpeed) * 0.3);
      return idle + (redline - idle) * share;
    }
    let rpm = this.rpmIn(this.gear, speed);
    while (rpm > this.up && this.gear < ratios.length) {
      rpm = this.rpmIn(++this.gear, speed);
      this.shifting = shiftCut;
    }
    while (rpm < this.down && this.gear > 1 && this.rpmIn(this.gear - 1, speed) < this.up) rpm = this.rpmIn(--this.gear, speed);
    // Pulling away, the clutch slips and lets the revs rise with the gas.
    if (this.gear === 1) rpm = Math.max(rpm, idle + gas * 0.35 * (redline - idle));
    return rpm;
  }
}

/** Four-stroke firing rate in Hz: each cylinder fires every other turn. */
export const firingRate = (rpm: number, cylinders: number) => (rpm / 60) * (cylinders / 2);

export interface SoundState {
  paused: boolean;
  volume: number;
  mode: 'foot' | 'car' | 'plane';
  /** Ground or air speed, m/s. */
  speed: number;
  throttle: number;
  rpm: number;
  engine: EngineProfile;
  /** The engine is cut for a gear change. */
  shift: boolean;
  /** 0–1 how hard the tires slide. */
  skid: number;
  surface: Surface;
  plane: 'cessna' | 'a37' | 'cargo';
  /** Falling or tumbling speed on foot, m/s. */
  fall: number;
  /** 0–1: how deep into a bush you are (leaves brushing past). */
  brush?: number;
  /** The nearest NPC car: distance (m), speed (m/s), its engine, Doppler factor and world position. */
  traffic: { distance: number; speed: number; rpm: number; engine: EngineProfile; doppler: number; at: Vec } | null;
  /** The nearest NPC airplane: distance (m), Doppler factor and world position. */
  aircraft: { distance: number; doppler: number; at: Vec } | null;
}

export const silentState: SoundState = {
  paused: false,
  volume: 1,
  mode: 'foot',
  speed: 0,
  throttle: 0,
  rpm: engines.four.idle,
  engine: engines.four,
  shift: false,
  skid: 0,
  surface: 'pavement',
  plane: 'cessna',
  fall: 0,
  traffic: null,
  aircraft: null,
};

/** An engine voice: its firing rate (Hz), RPM, load (0–1), loudness, and tone for the simple fallback. */
export interface EngineVoice {
  profile: EngineProfile;
  freq: number;
  rpm: number;
  load: number;
  gain: number;
  brightness: number;
}

export interface Mix {
  engine: EngineVoice;
  squeal: number;
  crunch: number;
  wind: number;
  /** Leaves brushing past in a bush. */
  rustle: number;
  prop: { freq: number; gain: number };
  jet: { freq: number; gain: number };
  traffic: EngineVoice & { at: Vec };
  aircraft: { freq: number; gain: number; at: Vec };
}

/** Distance fade: full up close, silent at `range` (120 m for sounds around town). */
export const attenuate = (distance: number, range = 120) => Math.max(0, 1 - distance / range) ** 2;

/** Airplanes carry farther than the town's sounds. */
export const aircraftRange = 600;
/** An NPC airplane's propeller: two blades at 2400 RPM. */
const aircraftProp = (2400 / 60) * 2;

const paved = (s: Surface) => s === 'pavement';

export function mixFor(s: SoundState): Mix {
  const v = s.paused ? 0 : s.volume;
  const mix: Mix = {
    engine: { profile: engines.none, freq: 30, rpm: 0, load: 0, gain: 0, brightness: 400 },
    squeal: 0,
    crunch: 0,
    wind: 0,
    rustle: 0,
    prop: { freq: 30, gain: 0 },
    jet: { freq: 2000, gain: 0 },
    traffic: { profile: engines.none, freq: 30, rpm: 0, load: 0, gain: 0, brightness: 260, at: { x: 0, y: 0, z: 0 } },
    aircraft: { freq: aircraftProp, gain: 0, at: { x: 0, y: 0, z: 0 } },
  };
  if (v === 0) return mix;
  const wind = Math.min(0.5, (Math.max(s.speed, s.fall) / 45) ** 2);
  if (s.mode === 'car') {
    const e = s.engine;
    if (e.cylinders > 0) {
      const load = s.shift ? 0 : Math.min(1, Math.max(0, s.throttle));
      mix.engine = {
        profile: e,
        freq: firingRate(s.rpm, e.cylinders),
        rpm: s.rpm,
        load,
        gain: v * e.level * (0.16 + 0.2 * load),
        brightness: 500 + 2500 * load + (s.rpm / e.redline) * 1200,
      };
    }
    const slide = Math.min(1, s.skid);
    if (paved(s.surface)) mix.squeal = v * 0.35 * slide;
    else mix.crunch = v * 0.4 * Math.min(1, slide + s.speed / 30);
    mix.wind = v * wind;
  } else if (s.mode === 'plane') {
    if (s.plane === 'cessna') {
      const rpm = 700 + 2000 * s.throttle;
      // Two blades pass per turn.
      mix.prop = { freq: (rpm / 60) * 2, gain: v * (0.12 + 0.22 * s.throttle) };
    } else if (s.plane === 'cargo') {
      // Four turboprops: a deep, steady drone of four-bladed propellers, and a turbine whine.
      const rpm = 1000 + 20 * s.throttle;
      mix.prop = { freq: (rpm / 60) * 4 * (0.9 + 0.2 * s.throttle), gain: v * (0.2 + 0.24 * s.throttle) };
      mix.jet = { freq: 1400 + 900 * s.throttle, gain: v * 0.03 * (0.5 + s.throttle) };
    } else mix.jet = { freq: 2000 + 4000 * s.throttle, gain: v * (0.05 + 0.12 * s.throttle) };
    mix.wind = v * wind;
  } else if (s.fall > 3) mix.wind = v * wind;
  // Pushing through a bush: silent below 0.5 m/s, loudest by 10 m/s, a third as loud on foot.
  if (s.mode !== 'plane' && s.brush) {
    const pace = Math.max(0, Math.min(1, (s.speed - 0.5) / 9.5));
    mix.rustle = v * 0.4 * Math.min(1, s.brush) * Math.sqrt(pace) * (s.mode === 'foot' ? 1 / 3 : 1);
  }
  if (s.traffic) {
    const t = s.traffic;
    const near = t.distance < 30 ? attenuate(t.distance) : 0;
    if (t.engine.cylinders > 0)
      mix.traffic = {
        profile: t.engine,
        freq: firingRate(t.rpm, t.engine.cylinders) * t.doppler,
        rpm: t.rpm * t.doppler,
        load: Math.min(1, 0.2 + t.speed / 25),
        gain: v * 0.12 * t.engine.level * near * Math.min(1, 0.3 + t.speed / 12),
        brightness: 260,
        at: t.at,
      };
  }
  if (s.aircraft) {
    const a = s.aircraft;
    mix.aircraft = { freq: aircraftProp * a.doppler, gain: v * 0.2 * attenuate(a.distance, aircraftRange), at: a.at };
  }
  return mix;
}
