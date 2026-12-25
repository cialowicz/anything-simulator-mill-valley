// What the game should sound like right now, as plain numbers: the gearbox, each voice's
// pitch and loudness, and how town sounds fade and pan. The Web Audio graph in sound.ts
// follows these targets; keeping them pure makes them testable.
import type { Snow, Surface } from '../physics/world';
import type { TiresHeard } from '../gameplay/tire-effects';
import { type SirenKind, sirens as sirenKinds } from './horns';
import { quietTires, type TireInput } from './tire-dsp';
import type { BoatStyle, CarSpec, CarStyle, PlaneSpec, VehicleSpec } from '../gameplay/vehicles';
import type { Vec } from './spatial';
import type { AmbienceName, LoopName } from './samples';

/** The RPM the recorded big-cam V8 (the speedboat's idle) was loping at: its 166.7 ms cycle is two turns. */
export const v8IdleRpm = 720;
/** The recorded idle's loudness, per engine: loud, so the lope carries (twice the level it first had). */
export const recordedIdleGain = 0.52;
/** The recorded idle fades out as it's played from this much to this much faster than recorded. */
export const recordedIdleFade = [1.15, 1.5] as const;

/** The share of a single's sound the recording carries (the model keeps the rest). */
export const recordedSingle = 0.75;
/** The RPM the recorded diesel (the Humvee's) was idling at: its 187.6 ms cycle is two turns. */
export const dieselLoopRpm = 640;

/** What the engine model needs to know about an engine. */
/** What you hear of a turbo. Its shaft speed, 0-1, chases the gas and the revs. */
export interface TurboSound {
  /** How quickly the shaft spools up and runs down, per second. */
  up: number;
  down: number;
  /** Over 1, a big turbo that needs revs before it does much. */
  lag: number;
  /** The whistle's pitch at rest, Hz, and how much higher it is at full speed. */
  pitch: [number, number];
  whistle: number;
  /** The hiss as the pressure lets go on lifting off. */
  hiss: number;
  /** The rush of air at full boost, and its chatter back through the compressor on lifting off. */
  rush: number;
  flutter: number;
}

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
  /** Valve-train and chain clatter ticking along with the firings, 0–1. */
  clatter: number;
  /** How quickly the revs follow, s: light motorcycle engines spin up faster than cars'. */
  response: number;
  /** A big, lumpy cam, 0–1: at idle the firings vary widely and the revs hunt; it smooths out with the revs. */
  lope?: number;
  /** Two engines side by side, the second a touch faster, beating against each other. */
  twin?: boolean;
  /** How much louder the revs make it, beyond the gas: an open, roaring exhaust. */
  roar?: number;
  /** Exhaust rasp, 0–: broadband turbulence riding on each pulse, rising with the gas and the revs. */
  rasp?: number;
  /** How much longer each cylinder's exhaust runner is than the shortest, m: their pulses arrive unevenly, which growls. */
  runners?: number[];
  /** The shortest a firing's pulse gets as the revs rise, s; 0.6 ms if not given. Shorter keeps a high-revving engine sharp. */
  crisp?: number;
  /** Blips the gas on each downshift off the gas, as a race engine does. */
  blip?: boolean;
  /** How hard the note is overdriven, for a hard edge; 2.2 if not given. */
  drive?: number;
  turbo?: TurboSound;
  /** Idles on the recorded big-cam V8, fading into the model as the revs rise. */
  recordedIdle?: boolean;
}

const fourFiring = [0, 180, 360, 540];
const fiveFiring = [0, 144, 288, 432, 576];
const sixFiring = [0, 120, 240, 360, 480, 600];
// A cross-plane V8's order, 1-8-4-3-6-5-7-2; odd cylinders feed the left bank.
const vEightFiring = [0, 90, 180, 270, 360, 450, 540, 630];
const vEightBanks = [0, 1, 1, 0, 1, 0, 0, 1];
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
  clatter: 0.05,
  response: 0.035,
  ...p,
});

// The Formula 88's V12 (specs/10-sound.md#your-vehicle): six cylinders into each of two open pipes,
// firing in turn. One side's longer runners let the lower note growl through under the scream.
const formulaEngine = engine({
  name: 'formula',
  firing: Array.from({ length: 12 }, (_, i) => i * 60),
  bank: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
  idle: 3600,
  redline: 14500,
  pipe: [0.64, 0.74],
  muffler: 8000,
  rough: 0.13,
  crackle: 0.03,
  intake: 0.8,
  level: 0.74,
  clatter: 0.1,
  response: 0.014,
  roar: 0.4,
  rasp: 0.5,
  runners: [0, 0.08, 0.05, 0.13, 0.015, 0.09, 0.07, 0.15, 0.02, 0.1, 0.06, 0.115],
  crisp: 0.00022,
  blip: true,
  drive: 1.9,
});

export const engines = {
  formula: formulaEngine,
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
  // A coupe that lives at the top of its revs: a hard-edged four with a bright intake.
  fourHigh: engine({ name: 'fourHigh', firing: fourFiring, idle: 950, redline: 8000, pipe: [1.45, 1.45], muffler: 2300, rough: 0.09, crackle: 0.04, intake: 0.75, level: 1.15, clatter: 0.08, response: 0.026, rasp: 0.25 }),
  // A warm hatchback's: a deeper four with a short, raspy pipe.
  fourWarm: engine({ name: 'fourWarm', firing: fourFiring, idle: 850, redline: 7000, pipe: [2.2, 2.2], muffler: 1650, rough: 0.14, crackle: 0.03, intake: 0.55, level: 0.95, clatter: 0.08, response: 0.03, runners: [0, 0.09, 0.09, 0] }),
  // A straight six fires every 120° down one pipe: smooth and creamy.
  six: engine({ name: 'six', firing: sixFiring, idle: 750, redline: 6500, pipe: [2, 2], muffler: 1250, rough: 0.05, intake: 0.45, level: 0.95, clatter: 0.04 }),
  // The family movers' V6: three cylinders a side into uneven pipes, which gives it a gruff edge.
  v6: engine({ name: 'v6', firing: sixFiring, bank: [0, 1, 0, 1, 0, 1], idle: 700, redline: 6000, pipe: [1.7, 2.05], muffler: 1000, rough: 0.1, intake: 0.4, level: 1, clatter: 0.05, response: 0.042 }),
  // The old wagon's five-cylinder diesel: slow, clattering, off the beat.
  dieselFive: engine({ name: 'dieselFive', firing: fiveFiring, idle: 720, redline: 4600, pipe: [2, 2], muffler: 850, rough: 0.2, intake: 0.25, level: 1.05, clatter: 0.42, response: 0.055 }),
  // The trail pickup's big V8 through a leaky truck exhaust, and the off-roader's soft old one.
  truckV8: engine({ name: 'truckV8', firing: vEightFiring, bank: vEightBanks, idle: 650, redline: 5200, pipe: [2.2, 2.5], muffler: 950, rough: 0.18, lope: 0.25, crackle: 0.06, intake: 0.6, level: 1.12, clatter: 0.06, response: 0.045 }),
  trailV8: engine({ name: 'trailV8', firing: vEightFiring, bank: vEightBanks, idle: 720, redline: 5000, pipe: [1.9, 1.95], muffler: 800, rough: 0.14, crackle: 0.03, intake: 0.35, level: 1.15, clatter: 0.12, response: 0.05 }),
  // The mid-engined sports car's flat six: a hollow howl right behind the seats.
  flatSix: engine({ name: 'flatSix', firing: sixFiring, bank: [0, 1, 0, 1, 0, 1], idle: 850, redline: 8000, pipe: [1.05, 1.25], muffler: 2700, rough: 0.1, crackle: 0.07, intake: 0.95, level: 0.95, clatter: 0.14, response: 0.024, rasp: 0.3, runners: [0, 0.04, 0.08, 0.02, 0.06, 0.1] }),
  // The RS Wagon's twin-turbo V8: deep and tight, a hush of boost over it, banging off the gas.
  turboV8: engine({
    name: 'turboV8', firing: vEightFiring, bank: vEightBanks, idle: 700, redline: 6800, pipe: [1.35, 1.5], muffler: 1250, rough: 0.1, crackle: 0.12, intake: 0.45, level: 1.4, clatter: 0.04, response: 0.03,
    turbo: { up: 5, down: 2.5, lag: 1, pitch: [2400, 6200], whistle: 0.035, hiss: 0.14, rush: 0.35, flutter: 0 },
  }),
  // The Nightcar's supercharged big-block: a lumpy cam under a blower's whine.
  blownV8: engine({
    name: 'blownV8', firing: vEightFiring, bank: vEightBanks, idle: 750, redline: 6400, pipe: [1.1, 1.25], muffler: 1500, rough: 0.16, lope: 0.45, crackle: 0.09, intake: 0.7, level: 1.35, clatter: 0.08, response: 0.03, rasp: 0.6,
    turbo: { up: 12, down: 9, lag: 0.6, pitch: [420, 1900], whistle: 0.1, hiss: 0, rush: 0.2, flutter: 0 },
  }),
  // The Webcar's: a dune buggy's air-cooled flat four, chuffing through a stub of an exhaust.
  buggyFour: engine({ name: 'buggyFour', firing: fourFiring, bank: [0, 0, 1, 1], idle: 850, redline: 5600, pipe: [0.6, 0.85], muffler: 2300, rough: 0.26, crackle: 0.05, intake: 0.5, level: 0.98, clatter: 0.34, response: 0.028 }),
  // The rally cars' (specs/86-rally-cars.md). The GRP-B's turbocharged five: its firings fall 144°
  // apart, never in step with the crank's turns, for the off-beat warble that rises to a howl.
  // Unequal runners growl under it, and the big turbo spools late, whistles and flutters.
  five: engine({
    name: 'five',
    firing: [0, 144, 288, 432, 576],
    idle: 1300,
    redline: 8000,
    pipe: [1.1, 1.1],
    muffler: 5200,
    rough: 0.16,
    crackle: 0.12,
    intake: 1,
    level: 1.42,
    clatter: 0.12,
    response: 0.022,
    roar: 0.05,
    rasp: 0.55,
    runners: [0, 0.18, 0.05, 0.24, 0.1],
    drive: 3,
    turbo: { up: 2.4, down: 1.4, lag: 1.5, pitch: [1400, 4800], whistle: 0.17, hiss: 0.3, rush: 1.2, flutter: 26 },
  }),
  // The WR-C's flat four: each side's pair of firings comes round together down its own pipe, one
  // much longer than the other, so every other beat lags: the burble.
  boxer: engine({
    name: 'boxer',
    firing: fourFiring,
    bank: [0, 0, 1, 1],
    idle: 1000,
    redline: 7200,
    pipe: [1.15, 1.95],
    muffler: 1900,
    rough: 0.18,
    crackle: 0.08,
    intake: 0.65,
    level: 1.1,
    clatter: 0.15,
    response: 0.026,
  }),
  // Motorcycles: short, open pipes, the engine right under you, and light flywheels that rev quickly.
  scooter: engine({ name: 'scooter', firing: [0], idle: 1600, redline: 8000, cvt: true, pipe: [0.55, 0.55], muffler: 3200, rough: 0.22, intake: 0.4, level: 0.8, clatter: 0.3, response: 0.025 }),
  // The dirt bike's "braap": a rough, loud single that crackles off the gas.
  single: engine({ name: 'single', firing: [0], idle: 1400, redline: 10000, pipe: [0.85, 0.85], muffler: 3400, rough: 0.35, crackle: 0.08, intake: 0.7, level: 1.15, clatter: 0.45, response: 0.015 }),
  // The sport bike shrieks: an airbox howl and an exhaust that opens up high in the revs.
  bikeFour: engine({ name: 'bikeFour', firing: fourFiring, idle: 1200, redline: 12000, pipe: [0.95, 0.95], muffler: 4600, rough: 0.07, crackle: 0.07, intake: 0.9, level: 1.1, clatter: 0.25, response: 0.018 }),
  // Military (specs/39-military-vehicles.md): under recordings that carry the sound, the
  // Humvee's 6.5 L V8 diesel, slow-revving and clattering, and the tank's gas turbine, whose
  // drivetrain only rumbles under its whine.
  diesel: engine({
    name: 'diesel',
    firing: [0, 90, 180, 270, 360, 450, 540, 630],
    bank: [0, 1, 1, 0, 1, 0, 0, 1],
    idle: dieselLoopRpm,
    redline: 3400,
    pipe: [1.9, 2.0],
    muffler: 700,
    rough: 0.2,
    intake: 0.3,
    level: 0.5,
    clatter: 0.5,
    response: 0.06,
  }),
  turbine: engine({ name: 'turbine', firing: fourFiring, idle: 1000, redline: 3000, muffler: 350, rough: 0.05, intake: 0.2, level: 0.35, clatter: 0, response: 0.08 }),
  // The cruiser's deep, loping V-twin through long straight pipes.
  vTwin: engine({ name: 'vTwin', firing: [0, 405], bank: [0, 1], idle: 800, redline: 5500, pipe: [1.5, 1.62], muffler: 900, rough: 0.4, crackle: 0.04, intake: 0.5, level: 1.3, clatter: 0.35, response: 0.03 }),
  // Boats (specs/40-watercraft.md#sounds). The bowrider's 150 hp V6 four-stroke outboard, its
  // exhaust out through the propeller's hub under the water: a muffled, even burble.
  outboard: engine({ name: 'outboard', firing: [0, 120, 240, 360, 480, 600], bank: [0, 1, 0, 1, 0, 1], idle: 700, redline: 5800, pipe: [0.7, 0.7], muffler: 650, rough: 0.12, intake: 0.55, level: 1.0, clatter: 0.12, response: 0.05 }),
  // The speedboat's twin 750 hp big-block V8s on sterndrives, with big cams and short exhausts
  // out through the transom: a lumpy, loping burble at idle, the two beating against each
  // other, and a roar flat out.
  marineV8: engine({
    name: 'marineV8',
    firing: [0, 90, 180, 270, 360, 450, 540, 630],
    bank: [0, 1, 1, 0, 1, 0, 0, 1],
    idle: 800,
    redline: 5400,
    pipe: [1.0, 1.15],
    muffler: 1300,
    rough: 0.15,
    lope: 0.8,
    twin: true,
    roar: 0.18,
    // Matched to recordings of a big-cammed V8 revving: about a sixth of the sound above 1 kHz.
    rasp: 2.5,
    recordedIdle: true,
    crackle: 0.06,
    intake: 0.6,
    level: 0.95,
    clatter: 0.12,
    response: 0.05,
  }),
  // The jet ski's high-revving triple, in a hull with a short wet exhaust.
  triple: engine({ name: 'triple', firing: [0, 240, 480], idle: 1600, redline: 8000, pipe: [0.6, 0.6], muffler: 1500, rough: 0.16, crackle: 0.03, intake: 0.75, level: 1.05, clatter: 0.2, response: 0.025 }),
  // The cruiser's twin diesels, thrumming low through wet exhausts at the transom.
  marineDiesel: engine({
    name: 'marineDiesel',
    firing: [0, 90, 180, 270, 360, 450, 540, 630],
    bank: [0, 1, 1, 0, 1, 0, 0, 1],
    idle: 650,
    redline: 2400,
    pipe: [3.2, 3.4],
    muffler: 420,
    rough: 0.18,
    intake: 0.35,
    level: 0.9,
    clatter: 0.45,
    response: 0.09,
  }),
  // The sailboat's little 6 hp outboard: a buzzy single.
  smallOutboard: engine({ name: 'smallOutboard', firing: [0], idle: 1200, redline: 5500, pipe: [0.4, 0.4], muffler: 2200, rough: 0.3, intake: 0.5, level: 0.7, clatter: 0.35, response: 0.02 }),
} satisfies Record<string, EngineProfile>;

/** The engine in each boat. */
export function engineForBoat(style: BoatStyle): EngineProfile {
  if (style === 'speedboat') return engines.marineV8;
  return style === 'runabout' ? engines.outboard : style === 'jetski' ? engines.triple : style === 'yacht' ? engines.marineDiesel : engines.smallOutboard;
}

/** A propeller is sized to hold its engine flat out at its rated revs, this share of the redline, below the rev limiter. */
export const boatRated = 0.93;

/**
 * A boat engine's RPM at `revs` (0 idle, 1 flat out): its propeller loads it, so it follows the
 * throttle more than the speed, and holds it at its rated revs flat out.
 */
export const boatRpm = (engine: EngineProfile, revs: number) => engine.idle + (engine.redline * boatRated - engine.idle) * Math.max(0, Math.min(1, revs));

/** The engine in a car, bike or NPC car of this style. */
export function engineForStyle(style: CarStyle): EngineProfile {
  switch (style) {
    case 'maluch':
      return engines.twin;
    // The big trucks all run diesels, and share the Humvee's recording.
    case 'humvee':
    case 'fireEngine':
    case 'wildland':
    case 'bus':
    case 'transporter':
    case 'schoolBus':
    case 'plow':
    case 'tractor':
      return engines.diesel;
    case 'tank':
      return engines.turbine;
    case 'coupe':
      return engines.fourHigh;
    case 'hatchback':
      return engines.fourWarm;
    case 'sedan':
      return engines.six;
    case 'minivan':
    case 'suv':
      return engines.v6;
    case 'wagon':
      return engines.dieselFive;
    case 'pickup':
      return engines.truckV8;
    case 'offroad':
      return engines.trailV8;
    case 'sport':
      return engines.flatSix;
    case 'rs6':
      return engines.turboV8;
    case 'nightcar':
      return engines.blownV8;
    case 'webcar':
      return engines.buggyFour;
    case 'police':
    // Electric, really, but it sounds the part with the V8 (specs/51-rs-tron.md).
    case 'rstron':
      return engines.v8;
    case 'grpb':
      return engines.five;
    case 'wrc':
      return engines.boxer;
    case 'scooter':
      return engines.scooter;
    // The snowmobile's two-stroke shares the dirt bike's single and its recording.
    case 'dirtBike':
    case 'snowmobile':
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

export const engineOf = (spec: VehicleSpec) => (spec.kind === 'car' ? spec.formula ? formulaEngine : engineForStyle(spec.style) : spec.kind === 'boat' ? engineForBoat(spec.style) : engines.four);

/** Whether rain drums on a roof over you: seated in first person in anything but a bike. */
export const underRoof = (firstPerson: boolean, spec: VehicleSpec | undefined) => firstPerson && !!spec && !(spec.kind === 'car' && spec.bike);

/** Engine cylinders by vehicle; bicycles have no engine (0). */
export const cylindersOf = (spec: VehicleSpec) => engineOf(spec).cylinders;

/** Top speed of each gear as a share of the top speed (with 5% to spare). */
const ratios = [0.28, 0.45, 0.63, 0.82, 1.05];
/** Seconds the engine cuts at an upshift. */
export const shiftCut = 0.15;
/** A race engine's blip on a downshift: how long, s, and how much gas. */
export const blipRules = { time: 0.12, gas: 0.75 };

export class Gearbox {
  gear = 1;
  /** Seconds left of the cut at the last upshift. */
  shifting = 0;
  /** Seconds left of a race engine's blip on a downshift. */
  blipping = 0;
  private readonly up: number;
  private readonly down: number;
  constructor(
    private readonly topSpeed: number,
    readonly engine: EngineProfile = engines.four,
  ) {
    this.up = (engine.redline * 52) / 60;
    this.down = (engine.redline * 22) / 60;
  }

  private rpmIn(gear: number, speed: number) {
    const top = this.topSpeed * ratios[gear - 1];
    return (Math.abs(speed) / top) * this.engine.redline;
  }

  /** Shifts as needed and returns the engine RPM at this road speed and throttle (0–1). */
  update(speed: number, throttle = 0, dt = 0) {
    const { idle, redline } = this.engine;
    const gas = Math.min(1, Math.max(0, throttle));
    this.shifting = Math.max(0, this.shifting - dt);
    this.blipping = Math.max(0, this.blipping - dt);
    if (this.engine.cvt) {
      const share = Math.min(0.95, gas * 0.65 + (Math.abs(speed) / this.topSpeed) * 0.3);
      return idle + (redline - idle) * share;
    }
    let rpm = this.rpmIn(this.gear, speed);
    while (rpm > this.up && this.gear < ratios.length) {
      rpm = this.rpmIn(++this.gear, speed);
      this.shifting = shiftCut;
    }
    while (rpm < this.down && this.gear > 1 && this.rpmIn(this.gear - 1, speed) < this.up) {
      rpm = this.rpmIn(--this.gear, speed);
      if (this.engine.blip && gas < 0.5) this.blipping = blipRules.time;
    }
    const coasting = Math.min(redline, Math.max(idle, rpm));
    // Use wheel RPM even below idle so the pitch rises with the first turn of the wheels.
    // At full throttle the revs climb from launch RPM until the clutch fully engages.
    const engaged = redline * 0.65;
    if (this.gear === 1 && rpm < engaged) {
      const launch = idle + 0.27 * (redline - idle);
      const accelerating = launch + (engaged - launch) * (rpm / engaged);
      return coasting + gas * (accelerating - coasting);
    }
    return coasting;
  }
}

/** The recordings that carry an engine, or some of it, wherever it's heard. */
export type EngineLoop = 'diesel' | 'turbine' | 'dirtBike' | 'v8idle';
export const engineLoopNames: readonly EngineLoop[] = ['diesel', 'turbine', 'dirtBike', 'v8idle'];

/** An engine's recording: how fast and how loud it plays from the driver's seat, and how much of the model it stands in for. */
export interface EngineRecording {
  loop: EngineLoop;
  rate: number;
  gain: number;
  share: number;
}

/** What an engine's recording plays at these revs and this much gas (0–1), if it has one that sounds there. */
export function recordingOf(e: EngineProfile, rpm: number, load: number): EngineRecording | null {
  const revs = Math.max(0, Math.min(1, (rpm - e.idle) / (e.redline - e.idle)));
  // A big-cam V8's recorded idle stands in for the model at idle, fading out as the revs rise
  // before it's sped up enough to turn muddy. A twin plays it once per engine.
  if (e.recordedIdle) {
    const rate = rpm / v8IdleRpm;
    const [from, to] = recordedIdleFade;
    const q = Math.max(0, Math.min(1, (rate - from) / (to - from)));
    const share = 1 - q * q * (3 - 2 * q);
    return { loop: 'v8idle', rate, gain: share > 0 ? recordedIdleGain * share : 0, share };
  }
  // The dirt bike's recorded single (the snowmobile's too) carries most of it, sped up from
  // three quarters of as recorded at idle to half again at the redline, louder with the gas;
  // the model stays under it at a quarter, keeping the pitch exact.
  if (e.name === 'single') return { loop: 'dirtBike', rate: 0.75 + 0.75 * revs, gain: 0.3 + 0.35 * load + 0.1 * revs, share: recordedSingle };
  // The Humvee's and the tank's recordings: from as recorded at idle, up to nearly twice as
  // fast at the redline, and louder with the gas down. The turbine's whine climbs less.
  if (e.name === 'diesel') return { loop: 'diesel', rate: 1 + 0.85 * revs, gain: 0.42 + 0.3 * load, share: 0 };
  if (e.name === 'turbine') return { loop: 'turbine', rate: 1 + 0.45 * revs + 0.1 * load, gain: 0.36 + 0.28 * load + 0.1 * revs, share: 0 };
  return null;
}

/** How a vehicle's tires sound (specs/10-sound.md#tires). */
export interface Tread {
  /** The pitch they squeal at, Hz. */
  pitch: number;
  /** How loud they rumble on the road, a family car's being 1. */
  road: number;
  /** The tread's growl: how far apart its blocks (or a track's pads) are, m, and how loud, 0–1. */
  block: number;
  hum: number;
  /** Steel, which clanks rather than hums. */
  steel: boolean;
}

/** Road tires hardly hum; a trail tire's blocks do, and a knobby's most. */
const treadsHeard: Partial<Record<NonNullable<CarSpec['tread']>, Pick<Tread, 'road' | 'block' | 'hum'>>> = {
  slick: { road: 0.8, block: 0.1, hum: 0 },
  performance: { road: 1.1, block: 0.05, hum: 0.05 },
  touring: { road: 0.85, block: 0.04, hum: 0.05 },
  crossover: { road: 1.1, block: 0.06, hum: 0.2 },
  trail: { road: 1.2, block: 0.075, hum: 0.6 },
  knobby: { road: 1.3, block: 0.09, hum: 1 },
};

/** The tires of a car, truck or bike: a heavier vehicle's squeal deeper (a family car's near 900 Hz), and two wheels rumble less than four. */
export function treadOf(spec: Pick<CarSpec, 'mass' | 'tread' | 'bike' | 'tracks'>): Tread {
  const pitch = Math.max(480, Math.min(1150, 900 * (1400 / spec.mass) ** 0.28));
  if (spec.tracks) return { pitch: 480, road: 1.2, block: 0.194, hum: 1, steel: true };
  const t = { road: 1, block: 0.05, hum: 0, ...(spec.tread && treadsHeard[spec.tread]) };
  return { ...t, pitch, road: t.road * (spec.bike ? 0.5 : 1), hum: t.hum * (spec.bike ? 0.5 : 1), steel: false };
}
/** A family car's, for a vehicle whose own aren't known. */
export const roadTread: Tread = { pitch: 900, road: 1, block: 0.05, hum: 0, steel: false };

/** How loud the tires sound at 30 m/s: the road's rumble, a wet road's spray, a knobby tread's growl; and how loud they squeal at most. */
export const tireLevels = { road: 0.3, spray: 0.16, hum: 0.05, squeal: 0.35 };

/** The tires' sound at `speed` (m/s). A bicycle's are its recordings (specs/52-autumn.md#sound). */
export function tiresMix(t: TiresHeard, tread: Tread, speed: number): TireInput {
  const pace = Math.min(1.6, speed / 30);
  // Tire noise climbs faster than the speed, and brightens a little with it, but stays a rumble.
  const road = tread.road * pace ** 1.25 * t.rolling;
  return {
    front: tireLevels.squeal * t.front.amount,
    frontSlip: t.front.slip,
    rear: tireLevels.squeal * t.rear.amount,
    rearSlip: t.rear.slip,
    pitch: tread.pitch,
    road: tireLevels.road * road,
    tone: 270 + 120 * pace,
    hiss: tireLevels.spray * t.wet * pace ** 1.5,
    lug: tireLevels.hum * tread.hum * Math.min(1, pace * 1.6) * t.rolling,
    lugRate: speed / tread.block,
    steel: tread.steel ? 1 : 0,
  };
}

/** Four-stroke firing rate in Hz: each cylinder fires every other turn. */
export const firingRate = (rpm: number, cylinders: number) => (rpm / 60) * (cylinders / 2);

export interface SoundState {
  burner?: number;
  buffet?: number;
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
  /** 0–1 crunch from loaded loose-surface tires, when skid is measured per wheel. */
  tireCrunch?: number;
  /** Each axle's slip, and how much of the car rolls on pavement, when they're measured per wheel; and what its tires are. */
  tires?: TiresHeard;
  tread?: Tread;
  surface: Surface;
  plane: PlaneSpec['style'];
  /** On two wheels: a bicycle freewheels and whirs its chain, and riders feel more wind. */
  bike?: 'bicycle' | 'motorcycle';
  /** Falling or tumbling speed on foot, m/s. */
  fall: number;
  /** 0–1: how deep into a bush you are (leaves brushing past). */
  brush?: number;
  /** The nearest NPC car: distance (m), speed (m/s), its engine, Doppler factor and world position. */
  traffic: { distance: number; speed: number; rpm: number; engine: EngineProfile; doppler: number; at: Vec } | null;
  /** The nearest NPC airplane: distance (m), Doppler factor and world position. */
  aircraft: { distance: number; doppler: number; at: Vec; voice?: AircraftVoice } | null;
  /** An airplane, helicopter or tank you just started: how far its engine has come up (`engineUp`, `spoolUp`); none, running. */
  starting?: number;
  /** A turbine aircraft you just got out of: its throttle as you did, how much of its sound is left (`spoolDown`), and how far off it is (m). */
  stopping?: { plane: PlaneSpec['style']; throttle: number; up: number; distance: number };
  /** Your siren, if it's on: a police cruiser's or a fire engine's. */
  siren?: SirenKind | null;
  /** Your turret's motor, and how fast it's slewing as a share of its full rate (specs/39-military-vehicles.md#sounds). */
  turret?: { motor: 'hydraulic' | 'electric'; speed: number };
  /** Flying the hang glider: how fast it climbs, m/s, for the variometer (specs/43-flight-challenges.md). */
  vario?: number;
  /** On foot wearing the jet pack: how hard it burns, 0–1 of full thrust (specs/43-flight-challenges.md#the-jet-pack). */
  jetpack?: number;
  /** Flying in Steelsuit's armor (specs/37-superheroes.md#flying): how fast (m/s), how fast he climbs (m/s, down negative), and boosting. */
  armor?: { speed: number; climb: number; boost: boolean };
  /** Riding a Canopy Line zip line: how fast, m/s (specs/55-muir-woods.md#riding). */
  zip?: number;
  /** Your F-16's Vulcan is firing, and what its Sidewinders' seeker is doing. */
  vulcan?: boolean;
  seeker?: 'off' | 'search' | 'locking' | 'locked';
  /** Others' sirens: distance (m), Doppler factor, world position, and a cruiser's unless it says. */
  sirens?: { distance: number; doppler: number; at: Vec; kind?: SirenKind }[];
  /**
   * In a boat: how fast the hull slaps over the waves (m/s), and how hard its sails luff (0–1).
   * The water hisses past by `speed`.
   */
  boat?: { slap: number; luff: number };
  /** Where you are, for the ambience (see `ambienceFor`); none, no ambience. */
  surroundings?: Surroundings;
  /** The nearest fire (a burning vehicle or a patch of burning ground): distance (m), heat 0–1, and where. */
  fire?: { distance: number; heat: number; at: Vec };
  /**
   * Winter (specs/48-seasons.md#sound): on skis or skates and how fast (m/s), the snow under
   * your vehicle, how much the plow's blade is clearing (0–1), and how near a crowd is (0–1).
   */
  winter?: { stance?: { gear: 'skis' | 'skates'; speed: number; scrub: number }; snow?: Snow | null; plowing?: number; crowd?: number; reindeer?: number };
}

/** Winter's loops and ambience: playback rate and loudness of each that sounds now. */
export type WinterVoices = Partial<Record<'tiresSnow' | 'plowScrape' | 'skiGlide' | 'skateGlide' | 'bellsRun' | 'bellsTrot' | 'crowdMurmur', LoopVoice>>;

/** What winter's recorded loops play for the moment `s` (none in summer). */
export function winterMix(s: SoundState): WinterVoices {
  const v = s.paused ? 0 : s.volume;
  const out: WinterVoices = {};
  const w = s.winter;
  const st = s.mode === 'foot' ? w?.stance : undefined;
  if (st && st.speed > 0.5) {
    const k = Math.min(1, st.speed / 15);
    const voice = { rate: 0.8 + 0.5 * k, gain: v * (0.06 + 0.22 * k + Math.min(0.15, st.scrub * 0.01)) };
    if (st.gear === 'skis') out.skiGlide = voice;
    else out.skateGlide = voice;
  }
  if (s.mode === 'car' && w?.snow && w.snow.condition !== 'ice' && w.snow.depth > 0.01 && s.speed > 1) {
    const k = Math.min(1, s.speed / 25);
    out.tiresSnow = { rate: 0.8 + 0.5 * k, gain: v * (0.08 + 0.25 * k) * (w.snow.condition === 'powder' ? 0.8 : 1) };
  }
  if (s.mode === 'car' && (w?.plowing ?? 0) > 0) out.plowScrape = { rate: 0.9 + 0.2 * Math.min(1, s.speed / 15), gain: v * 0.3 * Math.min(1, w!.plowing!) };
  if (s.mode === 'plane' && s.plane === 'sleigh') out.bellsRun = { rate: 0.75 + 0.6 * s.throttle, gain: v * (0.12 + 0.18 * s.throttle) };
  // Reindeer trotting after you: how many and how fast, 0–1.
  if ((w?.reindeer ?? 0) > 0) out.bellsTrot = { rate: 0.9 + 0.2 * Math.min(1, w!.reindeer!), gain: v * (0.08 + 0.2 * Math.min(1, w!.reindeer!)) };
  if ((w?.crowd ?? 0) > 0) out.crowdMurmur = { rate: 1, gain: v * 0.35 * Math.min(1, w!.crowd!) };
  return out;
}

/** What the ambience hears of where you are (specs/10-sound.md#ambience). */
export interface Surroundings {
  /** 0 (night) to 1 (day). */
  daylight: number;
  /** 0–1 how hard it rains. */
  rain: number;
  /** 0–1 how busy the town is around you. */
  town: number;
  /** 0–1 how near open, breaking sea is. */
  coast: number;
  /** What the vehicle you're in lets through (see `cabinOf`). */
  cabin: Cabin;
  /** How high you hear from over the ground or the water below (m). */
  height: number;
  underwater: boolean;
  /** How deep the snow lies around you (cm): it hushes the world (specs/48-seasons.md#sound). None in summer. */
  snow?: number;
}

/** Snow's hush: how far the ambience's low-pass falls (Hz at 40 cm and deeper), and how much of the echo it soaks up there. */
export const snowHush = { cutoff: 3500, deep: 40, echo: 0.6 };
/** How much snow `cm` deep hushes, 0–1. */
export const hushOf = (cm = 0) => Math.max(0, Math.min(1, cm / snowHush.deep));

/** How much a vehicle's body lets through: a share of the loudness, and a low-pass (Hz). */
export interface Muffle {
  gain: number;
  cutoff: number;
}

/** Nothing in the way. */
export const unmuffled: Muffle = { gain: 1, cutoff: 20000 };

/**
 * What the body of the vehicle you sit in lets through (specs/10-sound.md#cabin), from its seat
 * (see `cabinHeard`): of the ambience (`gain` and `cutoff`), of the world's sounds (`world`: shots, crashes,
 * sirens, traffic, voices, and their echoes) and of your own vehicle (`own`: its engine and
 * exhaust, its airplane loops, the wind past it).
 */
export interface Cabin extends Muffle {
  world: Muffle;
  own: Muffle;
}

/** Out in the open: all of it. */
export const openAir: Cabin = { ...unmuffled, world: unmuffled, own: unmuffled };

/**
 * What the vehicle you're in lets through, from its seat (specs/10-sound.md#cabin): bikes, boats,
 * the hang glider and the gyrocopter are open (the gyrocopter's engine and rotor right beside you,
 * louder than from behind it); the open car nearly so; the Humvee's thin body some; a closed car,
 * SUV or bus little; an airplane's or helicopter's cabin hardly any; the tank none. The world's
 * sounds come through more than the ambience (they're loud, and a game must let you hear them),
 * and your own engine most of all: it's under the floor and behind the firewall, not out there.
 */
export function cabinOf(spec: VehicleSpec | undefined): Cabin {
  if (!spec || spec.kind === 'boat') return openAir;
  if (spec.kind === 'plane') {
    if (spec.gyro) return { ...openAir, own: { gain: 1.25, cutoff: 20000 } };
    return spec.feet ? openAir : { gain: 0.05, cutoff: 600, world: { gain: 0.2, cutoff: 700 }, own: { gain: 0.55, cutoff: 1100 } };
  }
  if (spec.bike) return openAir;
  if (spec.open) return { gain: 0.85, cutoff: 12000, world: { gain: 0.85, cutoff: 12000 }, own: unmuffled };
  if (spec.style === 'tank') return { gain: 0.02, cutoff: 300, world: { gain: 0.15, cutoff: 400 }, own: { gain: 0.6, cutoff: 700 } };
  if (spec.style === 'humvee') return { gain: 0.3, cutoff: 1500, world: { gain: 0.4, cutoff: 1500 }, own: { gain: 0.7, cutoff: 2000 } };
  return { gain: 0.15, cutoff: 900, world: { gain: 0.28, cutoff: 1000 }, own: { gain: 0.55, cutoff: 1200 } };
}

/**
 * A cargo plane's hold with its ramp all the way down (specs/10-sound.md#cabin): the open back lets
 * in much of the outside and the engines' roar, though you're still inside it.
 */
export const rampDown: Cabin = { gain: 0.4, cutoff: 5000, world: { gain: 0.75, cutoff: 8000 }, own: { gain: 1.1, cutoff: 8000 } };

/** `a` eased toward `b` by `k` (0–1): the loudness evenly, the low-pass by octaves. */
const toward = (a: Muffle, b: Muffle, k: number): Muffle => ({ gain: a.gain + (b.gain - a.gain) * k, cutoff: a.cutoff * (b.cutoff / a.cutoff) ** k });

/**
 * What you hear the world through (specs/10-sound.md#cabin): the body of the vehicle you sit in from
 * its seat (`firstPerson`), or nothing from a chase camera, which hears it from outside. A cargo
 * plane's ramp, `ramp` open (0 shut, 1 down), lets more of it in.
 */
export function cabinHeard(firstPerson: boolean, spec: VehicleSpec | undefined, ramp = 0): Cabin {
  if (!firstPerson) return openAir;
  const shut = cabinOf(spec);
  const k = spec?.kind === 'plane' && spec.ramp ? Math.max(0, Math.min(1, ramp)) : 0;
  if (k === 0) return shut;
  return { ...toward(shut, rampDown, k), world: toward(shut.world, rampDown.world, k), own: toward(shut.own, rampDown.own, k) };
}

/** How far up each of the ambience's sounds carries from the ground (m), by the distance model (specs/10-sound.md#height). */
export const ambienceRange = { birds: 200, crickets: 120, town: 1000, surf: 600 };

/**
 * The ambience's loops by where you are: birds by day and crickets by night (fewer of both in
 * the rain, and fewer birds in a busy town), the town's hum where it's busy, and surf near open
 * sea. A vehicle's body lets through only some of it, and it fades with height above the ground;
 * under water it gives way to the deep's murmur.
 */
export function ambienceFor(s: Surroundings): Record<AmbienceName, number> {
  if (s.underwater) return { birds: 0, crickets: 0, town: 0, surf: 0, underwater: 0.3 };
  const day = Math.max(0, Math.min(1, s.daylight));
  const dry = 1 - 0.75 * Math.max(0, Math.min(1, s.rain));
  const town = Math.max(0, Math.min(1, s.town));
  const shut = s.cabin.gain;
  const up = (range: number) => shut * attenuate(Math.max(0, s.height), range);
  const h = ambienceRange;
  // Birds wake through the morning's first light; crickets come out as it goes. In snow there
  // are fewer birds, and no crickets at all.
  const winter = s.snow ? 1 - 0.6 * hushOf(s.snow) : 1;
  const birds = day < 0.15 ? 0 : 0.2 * ((day - 0.15) / 0.85) * dry * (1 - 0.6 * town) * winter;
  const crickets = s.snow ? 0 : day >= 0.6 ? 0 : 0.16 * ((0.6 - day) / 0.6) ** 1.5 * dry * (1 - 0.7 * town);
  return { birds: birds * up(h.birds), crickets: crickets * up(h.crickets), town: (0.03 + 0.15 * town) * up(h.town), surf: 0.32 * Math.max(0, Math.min(1, s.coast)) * up(h.surf), underwater: 0 };
}

/** The ambience's low-pass (Hz): the cabin's, or the air's over your height, whichever cuts more. */
export function ambienceCutoff(s: Surroundings) {
  if (s.underwater) return 20000;
  const cut = Math.min(s.cabin.cutoff, airCutoff(Math.max(1, s.height)));
  return s.snow ? Math.min(cut, 20000 * (snowHush.cutoff / 20000) ** hushOf(s.snow)) : cut;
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
  /** How much of it a recording stands in for, 0–1: the modeled engine plays the rest, if that recording loaded. */
  recorded?: number;
}

/** A recorded loop: its playback rate (1 = as recorded) and loudness, and what it's filtered to (Hz), if anything. */
export interface LoopVoice {
  rate: number;
  gain: number;
  /** A low-pass's cutoff, and a high-pass's. */
  cutoff?: number;
  highpass?: number;
}

/**
 * A rocket burning on your back or under your boots: the jet pack, Steelsuit's armor
 * (specs/10-sound.md#your-vehicle). The recorded fire's deep roar is its body and the recorded
 * jet, slowed, its rush, both through one low-pass (`cutoff`, Hz) that keeps the jet's whine and
 * hiss out; under them, a fluttering rumble.
 */
export interface Thruster {
  roar: LoopVoice;
  rush: LoopVoice;
  cutoff: number;
  rumble: number;
  /** Where the rumble's highs end, Hz: 140 unless it says. */
  rumbleTop?: number;
}

/** A thruster burning at `burn` (0–1), at full level; `boost` (0–1) brightens it as it opens up. */
export function thrusterVoice(burn: number, boost = 0): Thruster {
  const b = Math.max(0, Math.min(1, burn));
  if (b <= 0) return { roar: { rate: 0.75, gain: 0 }, rush: { rate: 0.6, gain: 0 }, cutoff: 1200, rumble: 0 };
  // Measured rendered (A-weighted) as loud as the airplane jet it replaced at the same thrust,
  // its energy centered near 350 Hz at a quarter burn and 950 Hz at full, not 1.8–2.3 kHz.
  return {
    roar: { rate: 0.75 + 0.25 * b, gain: 0.8 * b ** 0.7 },
    rush: { rate: 0.6 + 0.3 * b, gain: 0.42 * b },
    cutoff: 1200 + 2800 * b ** 1.5 + 1500 * Math.max(0, Math.min(1, boost)),
    rumble: 0.35 * b,
  };
}

/**
 * How hard Steelsuit's burners burn (specs/37-superheroes.md#flying), 0–1: softest coming down,
 * then hovering, cruising and climbing; boosting, near full and full by top speed.
 */
export function armorBurn(a: { speed: number; climb: number; boost: boolean }) {
  if (a.boost) return 0.8 + 0.2 * Math.min(1, a.speed / 60);
  const climb = Math.max(-1, Math.min(1, a.climb / 9));
  return Math.max(0.15, Math.min(0.85, 0.4 + 0.12 * Math.min(1, a.speed / 14) + (climb > 0 ? 0.3 : 0.2) * climb));
}

export interface Mix {
  engine: EngineVoice;
  /** The squeal and crunch as noise, which the modeled tires stand in for on pavement once they load. */
  squeal: number;
  crunch: number;
  tires: TireInput;
  wind: number;
  /** Leaves brushing past in a bush. */
  rustle: number;
  prop: { freq: number; gain: number };
  jet: { freq: number; gain: number };
  /** Recorded airplane engines; the synthesized prop and jet stand in until they load. */
  loops: Record<LoopName, LoopVoice>;
  /** Your jet pack's or armor's burners. */
  thruster: Thruster;
  ambience: Record<AmbienceName, number>;
  /** The ambience's low-pass (Hz), through a vehicle's body and the air below you. */
  ambienceCutoff: number;
  /** The world's sounds, and your own vehicle's, through the body of the vehicle you sit in (see `cabinOf`). */
  world: Muffle;
  own: Muffle;
  /** The nearest fire's roar and crackle, and where it is. */
  fire: { gain: number; at: Vec };
  /** A coasting bicycle's freewheel: ticks per second and loudness. */
  freewheel: { rate: number; gain: number };
  /** A pedaled bicycle's chain whirring over the sprockets. */
  chain: number;
  /** How hard a bicycle's tires slide off pavement, 0–1: its recorded skids (specs/52-autumn.md#sound). */
  bikeSkid: number;
  traffic: EngineVoice & { at: Vec; recording: { loop: EngineLoop; rate: number; gain: number } | null };
  /** `rate` plays the recorded piston engine; `freq` is the synthesized stand-in's. */
  aircraft: { freq: number; rate: number; gain: number; at: Vec; loop: AircraftLoop; loopGain: number; cutoff: number };
  /** Your siren, and whose it is. */
  siren: number;
  sirenKind: SirenKind;
  /** Your turret's motor whirring as it turns: its pitch and loudness. */
  turret: { freq: number; gain: number };
  /** The Vulcan's buzz, and the seeker's growl or tone. */
  vulcan: { freq: number; gain: number };
  seeker: { freq: number; gain: number };
  /** The hang glider's variometer: its beep's pitch (Hz), beeps per second, and loudness. */
  vario: { freq: number; rate: number; gain: number };
  /** The two nearest NPC sirens, nearest first: loudness, Doppler factor and position. */
  sirens: { gain: number; rate: number; at: Vec; kind: SirenKind }[];
  /** A boat: water hissing past the hull (its band's center, Hz), the hull slapping, and the sails flapping. */
  wash: { freq: number; gain: number };
  slap: number;
  luff: number;
}

/**
 * How loud a sound is at `distance` m when it carries `range` m (120 for sounds around town):
 * as real sound spreads, then fading out at its edge (specs/10-sound.md#distance).
 */
export const attenuate = (distance: number, range = 120) => {
  if (!(distance < range)) return 0;
  // Spreading: full strength out to a tenth of its range, then inverse distance (−6 dB a doubling).
  const near = range / 10;
  const spread = distance <= near ? 1 : near / distance;
  // Over the last quarter, eased to nothing, so a sound never cuts off at its edge.
  const t = Math.max(0, (distance - 0.75 * range) / (0.25 * range));
  return spread * (1 - t * t * (3 - 2 * t));
};

/**
 * The air's soaking up of highs over `distance` m, as a low-pass cutoff (Hz): absorption grows
 * with the square of the frequency (about 0.1 dB/m at 8 kHz), so the cutoff where it takes
 * 3 dB falls with the square root of the distance.
 */
export const airCutoff = (distance: number) => Math.min(20000, 43000 / Math.sqrt(Math.max(1, distance)));
/** Above this cutoff, the air takes nothing worth a filter. */
export const airFloor = 18000;

/** Airplanes carry farther than the town's sounds. */
export const aircraftRange = 600;
/** How far an aircraft winding down carries, m. */
export const stoppingRange = 300;

/** The recordings another's aircraft may play. */
export const aircraftLoopNames = ['piston', 'radial', 'turboprop', 'jet', 'heli', 'rotor'] as const;
export type AircraftLoop = (typeof aircraftLoopNames)[number];

/** Someone else's aircraft: which recording, how fast and loud up close, how far it carries (m), and where its highs end (Hz). */
export interface AircraftVoice {
  loop: AircraftLoop;
  rate: number;
  gain: number;
  range: number;
  cutoff: number;
}
/** The airplanes in the pattern. */
export const patternPlane: AircraftVoice = { loop: 'piston', rate: 1, gain: 0.3, range: aircraftRange, cutoff: 20000 };

/**
 * How another player's aircraft sounds where it flies (specs/10-sound.md#other-aircraft): the
 * recording you'd hear flying it yourself, at `throttle` (a helicopter's rotor speed) and
 * `burner` (0–1). Null for one with no engine.
 */
export function aircraftVoice(style: PlaneSpec['style'], throttle: number, burner = 0): AircraftVoice | null {
  const t = Math.max(0, Math.min(1, throttle));
  switch (style) {
    case 'glider':
    case 'sleigh':
      return null;
    case 'f16':
      return { loop: 'jet', rate: 0.6 + 0.3 * t, gain: 0.3 + 0.4 * t + 0.3 * burner, range: 1200, cutoff: 1500 + 4500 * t ** 1.5 };
    case 'iskra':
      return { loop: 'jet', rate: 0.7 + 0.3 * t, gain: 0.25 + 0.35 * t, range: 1000, cutoff: 1800 + 4200 * t ** 2 };
    case 'cargo':
      return { loop: 'turboprop', rate: 0.66 + 0.04 * t, gain: 0.4 + 0.3 * t, range: 1000, cutoff: 20000 };
    case 'apache':
      return { loop: 'rotor', rate: Math.max(0.5, t), gain: 0.65 * Math.min(1, t * 1.5), range: 1000, cutoff: 20000 };
    case 'md500':
      return { loop: 'heli', rate: Math.max(0.5, 1.15 * t), gain: 0.45 * Math.min(1, t * 1.5), range: 800, cutoff: 20000 };
    case 'beaver':
      return { ...patternPlane, loop: 'radial', rate: 0.75 + 0.5 * t, gain: 0.2 + 0.15 * t };
    default:
      return { ...patternPlane, rate: (style === 'gyro' ? 1.15 : style === 'cub' ? 1.06 : 1) * (0.65 + 0.4 * t), gain: 0.18 + 0.14 * t };
  }
}
/** An NPC airplane's propeller: two blades at 2400 RPM. */
const aircraftProp = (2400 / 60) * 2;
/** The RPM the recorded piston engine was turning: a Cessna 172S cruising. */
export const pistonLoopRpm = 2250;
/** The RPM of the Cessna taxiing and idling: 30 Hz, its strongest partial at twice that. */
export const pistonTaxiRpm = 900;
/** The Focke-Wulf 190's BMW radial taxiing, the Beaver's low throttle: taken as this RPM. */
export const radialLoopRpm = 1000;
/** The Cessna 414's twin engines heard from its cabin: firing at 117 Hz, about this RPM. */
export const cabinLoopRpm = 2350;

/**
 * Crossfading from a low-throttle recording to a high one between `from` and `to` RPM: each's
 * share, their squares summing to one, so the loudness stays even through it.
 */
export function blend(rpm: number, from: number, to: number) {
  if (rpm <= from) return { low: 1, high: 0 };
  if (rpm >= to) return { low: 0, high: 1 };
  const w = ((rpm - from) / (to - from)) * (Math.PI / 2);
  return { low: Math.cos(w), high: Math.sin(w) };
}

/** A recording played at `rpm` against the RPM it was recorded at: never below half (mud) nor above 1.6. */
const atRpm = (rpm: number, recorded: number) => Math.min(1.6, Math.max(0.5, rpm / recorded));

/**
 * The piston airplanes, and the pitch their start-up and shutdown play at: the Beaver's radial
 * deeper, the gyrocopter's small four higher (specs/10-sound.md#your-vehicle).
 */
export const propStartPitch: Partial<Record<PlaneSpec['style'], number>> = { cessna: 1, cub: 1, beaver: 0.85, gyro: 1.1 };

/** How far a piston airplane's engine is running `since` s after you sat down: silent while it cranks, up as it catches. */
export const engineUp = (since: number) => Math.min(1, Math.max(0, (since - 2) / 1.5));

/**
 * The C-130's four turboprops, left wing to right: each plays the same recording from its own
 * point in the loop (a share of its length) and a touch off speed, so they beat like a real one.
 */
export const turboprops = [
  { detune: 0.988, offset: 0, pan: -0.8 },
  { detune: 1.004, offset: 0.31, pan: -0.3 },
  { detune: 0.996, offset: 0.57, pan: 0.3 },
  { detune: 1.012, offset: 0.83, pan: 0.8 },
] as const;

/** The speedboat's twin V8s' recorded idle: each engine from its own point in the loop, 0.6% apart, a little left and right. */
export const recordedTwins = [
  { detune: 1, offset: 0, pan: -0.3 },
  { detune: 1.006, offset: 0.43, pan: 0.3 },
] as const;

/** A siren carries this far, m. */
export const sirenRange = 400;
/** How far the nearest car's engine is heard, m: fading in smoothly from here (specs/10-sound.md#the-town). */
export const trafficRange = 60;
/** A passing engine's recording against the same one from its driver's seat, as its model is quieter there too. */
const trafficRecorded = 0.4;
/** A freewheel's pawls click this many times per turn of the wheel. */
export const pawls = 24;
/** A bicycle wheel's circumference, m. */
export const wheelCircumference = 2.1;
/** The recorded freewheel's pawls tick this many times a second as recorded (specs/52-autumn.md#sound). */
export const freewheelLoopTicks = 58;

const paved = (s: Surface) => s === 'pavement';

/**
 * A piston airplane (specs/10-sound.md#your-vehicle): at low throttle a recording of its own
 * taxiing (the Beaver a radial's), crossfading into the Cessna cruising as the revs rise, with a
 * cabin's drone under the cruise where there's a closed cabin. Each recording plays at the
 * engine's RPM against its own. Silent while it cranks, coming in as it catches.
 */
function pistonMix(mix: Mix, s: SoundState, v: number) {
  const up = s.starting ?? 1;
  // Idle and flat-out RPM, propeller blades, how fast and loud each plays against the
  // Cessna, and whether there's a cabin to hear from.
  const engine = {
    // The Super Cub's four turns a little faster and sounds a little lighter than the Cessna's.
    cessna: { idle: 700, full: 2700, blades: 2, tone: 1, level: 1, cabin: true },
    cub: { idle: 750, full: 2700, blades: 2, tone: 1.06, level: 0.9, cabin: true },
    // The gyrocopter's small four, higher and quicker than the Super Cub's, through a
    // three-bladed pusher propeller, in the open (specs/43-flight-challenges.md#the-gyrocopter).
    gyro: { idle: 900, full: 3200, blades: 3, tone: 1.12, level: 0.92, cabin: false },
    // A big nine-cylinder radial: slower and deeper, with a three-bladed propeller.
    beaver: { idle: 650, full: 2200, blades: 3, tone: 0.82, level: 1.16, cabin: true },
  }[s.plane as 'cessna' | 'cub' | 'gyro' | 'beaver'];
  const rpm = engine.idle + (engine.full - engine.idle) * s.throttle;
  const radial = s.plane === 'beaver';
  mix.prop = { freq: (rpm / 60) * engine.blades, gain: up * v * (radial ? 0.14 + 0.24 * s.throttle : s.plane === 'gyro' ? 0.1 + 0.2 * s.throttle : 0.12 + 0.22 * s.throttle) };
  const gain = up * v * (0.22 + 0.3 * s.throttle) * engine.level;
  // The taxi gives way to the cruise between these RPM (the Beaver's radial a little lower).
  const share = radial ? blend(rpm, 950, 1400) : blend(rpm, 1000, 1450);
  if (share.high > 0) mix.loops.piston = { rate: atRpm(rpm * engine.tone, pistonLoopRpm), gain: gain * share.high };
  if (share.low > 0) {
    if (radial) mix.loops.radial = { rate: atRpm(rpm, radialLoopRpm), gain: gain * share.low * radialLevel };
    else mix.loops.taxi = { rate: atRpm(rpm * engine.tone, pistonTaxiRpm), gain: gain * share.low * taxiLevel };
  }
  if (engine.cabin && share.high > 0) mix.loops.cabin = { rate: atRpm(rpm, cabinLoopRpm), gain: gain * share.high * cabinLevel };
}

/**
 * Each low-throttle recording's gain against the cruise's, so they're about as loud at the same
 * gain: their masters are leveled by peak, and the radial's crackle is spiky, 8 dB under the
 * cruise by RMS and 4 dB above 150 Hz; the taxi is 1 dB under.
 */
const taxiLevel = 1.1,
  radialLevel = 1.8;
/** The cabin's drone under the cruise: heard, but the Cessna's own engine stays on top. */
const cabinLevel = 0.35;

/**
 * A turbine aircraft running: a helicopter, the C-130 or a jet, at `throttle` (a helicopter's rotor
 * speed), its engines `up` as far as they are (0–1) as they start or wind down.
 */
function turbineMix(mix: Mix, plane: PlaneSpec['style'], throttle: number, burning: number, up: number, v: number) {
  if (plane === 'md500' || plane === 'apache') {
    // A turbine helicopter: five blades at 8.2 turns a second, a fast slapping buzz that
    // rises with the rotor's speed, over the turbine's whine. Its throttle is the rotor speed.
    // The Apache's four big blades turn at 4.8 a second: a slower, deeper beat.
    const rotor = throttle;
    const apache = plane === 'apache';
    mix.prop = { freq: (apache ? 19 : 41) * Math.max(0.15, rotor), gain: v * up * (apache ? 0.3 : 0.22) * rotor };
    mix.jet = { freq: (apache ? 1500 : 1800) + 3200 * rotor, gain: v * up * 0.06 * rotor };
    // The recording, winding up and down with the rotor: for the MD 500 a Bell 206's turbine
    // and rotor, a touch quicker for its smaller, faster rotor; for the Apache a Huey's big
    // blades booming. The synthesized blade buzz stays on top.
    const spun = Math.min(1, rotor * 1.5);
    if (apache) mix.loops.rotor = { rate: Math.max(0.5, rotor), gain: v * up * 0.6 * spun };
    else mix.loops.heli = { rate: Math.max(0.5, 1.15 * rotor), gain: v * up * 0.4 * spun };
  } else if (plane === 'cargo') {
    // Four turboprops: a deep, steady drone of four-bladed propellers, and a turbine whine.
    const rpm = 1000 + 20 * throttle;
    mix.prop = { freq: (rpm / 60) * 4 * (0.9 + 0.2 * throttle) * (0.4 + 0.6 * up), gain: v * up * (0.2 + 0.24 * throttle) };
    // Constant-speed propellers barely change pitch; the turbines spool up a little. The
    // recording's six blades beat at 103 Hz, the C-130's four at 68 Hz: two-thirds as fast.
    mix.loops.turboprop = { rate: (0.66 + 0.04 * throttle) * (0.5 + 0.5 * up), gain: v * up * (0.3 + 0.25 * throttle) };
    // The T56's whine over them: the recorded jet, slowed, between 800 Hz and 3.5 kHz.
    mix.loops.jet = { rate: (0.75 + 0.15 * throttle) * (0.5 + 0.5 * up), gain: v * up * 0.15 * (0.4 + 0.6 * throttle), cutoff: 3500, highpass: 800 };
  } else {
    // The Iskra's and the F-16's jet (the F-16 deeper and heavier), slowed, its whine and hiss
    // low-passed out until the throttle opens it up; a rumble under it, and the F-16's
    // separately selected afterburner.
    const f16 = plane === 'f16';
    const t = throttle;
    mix.loops.jet = f16 ? { rate: (0.6 + 0.3 * t) * (0.5 + 0.5 * up), gain: v * up * (0.18 + 0.32 * t), cutoff: 1200 + 3800 * t ** 1.5 } : { rate: (0.7 + 0.3 * t) * (0.5 + 0.5 * up), gain: v * up * (0.15 + 0.3 * t), cutoff: 1500 + 4000 * t ** 2 };
    const afterburner = f16 ? burning : 0;
    const burner = thrusterVoice(afterburner);
    mix.thruster = { ...burner, roar: { ...burner.roar, gain: v * burner.roar.gain }, rush: { ...burner.rush, gain: v * burner.rush.gain }, rumble: v * (up * ((f16 ? 0.45 : 0.32) + (f16 ? 0.5 : 0.4) * t) + 0.5 * burner.rumble), rumbleTop: 200 };
  }
}

export function mixFor(s: SoundState): Mix {
  const v = s.paused ? 0 : s.volume;
  const mix: Mix = {
    engine: { profile: engines.none, freq: 30, rpm: 0, load: 0, gain: 0, brightness: 400, recorded: 0 },
    squeal: 0,
    crunch: 0,
    tires: quietTires,
    wind: 0,
    rustle: 0,
    prop: { freq: 30, gain: 0 },
    jet: { freq: 2000, gain: 0 },
    loops: { piston: { rate: 1, gain: 0 }, taxi: { rate: 1, gain: 0 }, radial: { rate: 1, gain: 0 }, cabin: { rate: 1, gain: 0 }, turboprop: { rate: 1, gain: 0 }, jet: { rate: 1, gain: 0 }, heli: { rate: 1, gain: 0 }, rotor: { rate: 1, gain: 0 }, vulcan: { rate: 1, gain: 0 }, diesel: { rate: 1, gain: 0 }, turbine: { rate: 1, gain: 0 }, v8idle: { rate: 1, gain: 0 }, dirtBike: { rate: 1, gain: 0 }, mtbRoll: { rate: 1, gain: 0 }, mtbFreewheel: { rate: 1, gain: 0 } },
    freewheel: { rate: 0, gain: 0 },
    chain: 0,
    bikeSkid: 0,
    traffic: { profile: engines.none, freq: 30, rpm: 0, load: 0, gain: 0, brightness: 260, at: { x: 0, y: 0, z: 0 }, recording: null },
    aircraft: { freq: aircraftProp, rate: 1, gain: 0, at: { x: 0, y: 0, z: 0 }, loop: 'piston', loopGain: 0, cutoff: 20000 },
    siren: 0,
    sirenKind: s.siren ?? 'police',
    turret: { freq: 100, gain: 0 },
    vulcan: { freq: 100, gain: 0 },
    seeker: { freq: 400, gain: 0 },
    vario: { freq: 700, rate: 2, gain: 0 },
    sirens: [0, 1].map(() => ({ gain: 0, rate: 1, at: { x: 0, y: 0, z: 0 }, kind: 'police' as const })),
    wash: { freq: 400, gain: 0 },
    slap: 0,
    luff: 0,
    ambience: { birds: 0, crickets: 0, town: 0, surf: 0, underwater: 0 },
    ambienceCutoff: 20000,
    world: s.surroundings?.cabin.world ?? unmuffled,
    own: s.surroundings?.cabin.own ?? unmuffled,
    fire: { gain: 0, at: { x: 0, y: 0, z: 0 } },
    thruster: thrusterVoice(0),
  };
  if (v === 0) return mix;
  // A fire roars and crackles where it burns, hotter louder, out to 90 m.
  if (s.fire) mix.fire = { gain: v * 0.6 * Math.max(0, Math.min(1, s.fire.heat)) * attenuate(s.fire.distance, 90), at: s.fire.at };
  if (s.surroundings) {
    const a = ambienceFor(s.surroundings);
    mix.ambience = { birds: a.birds * v, crickets: a.crickets * v, town: a.town * v, surf: a.surf * v, underwater: a.underwater * v };
    mix.ambienceCutoff = ambienceCutoff(s.surroundings);
  }
  // The F-16 (specs/39-military-vehicles.md#sounds): the Vulcan's six barrels buzz at 100 rounds
  // a second, and the seeker growls low while it locks and sings high once it has.
  if (s.vulcan) {
    // The recorded M61 burst, with the synthesized buzz kept under it until it loads.
    mix.vulcan = { freq: 100, gain: v * 0.5 };
    mix.loops.vulcan = { rate: 1, gain: v * 0.75 };
  }
  if (s.seeker === 'locking') mix.seeker = { freq: 400, gain: v * 0.07 };
  else if (s.seeker === 'locked') mix.seeker = { freq: 1600, gain: v * 0.06 };
  // A turret's motor: the tank's hydraulics hum low, the Apache's electric drive whines; both
  // rise and swell as the turret swings faster.
  const t = s.turret;
  if (t && t.speed > 0.02) {
    const speed = Math.min(1, t.speed);
    const hydraulic = t.motor === 'hydraulic';
    mix.turret = { freq: (hydraulic ? 120 : 420) * (0.75 + 0.45 * speed), gain: v * (hydraulic ? 0.2 : 0.12) * Math.min(1, 0.35 + speed) };
  }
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
        // An open exhaust roars louder with the revs, too.
        gain: v * e.level * (0.16 + 0.2 * load + (e.roar ?? 0) * Math.max(0, Math.min(1, (s.rpm - e.idle) / (e.redline - e.idle)))),
        brightness: 500 + 2500 * load + (s.rpm / e.redline) * 1200,
        recorded: 0,
      };
      const r = recordingOf(e, s.rpm, load);
      if (r) {
        mix.engine.recorded = r.share;
        mix.loops[r.loop] = { rate: r.rate, gain: v * r.gain };
      }
    }
    const slide = Math.min(1, s.skid);
    if (s.boat) {
      // Water: a low swish when slow, a bright hiss of spray on the plane; the hull slapping
      // down over the waves; the sails flapping when they luff.
      const pace = Math.min(1, s.speed / 20);
      mix.wash = { freq: 350 + 2200 * pace, gain: v * (0.04 + 0.3 * Math.sqrt(pace)) * Math.min(1, s.speed / 0.8) };
      mix.slap = v * 0.35 * Math.min(1, s.boat.slap / 1.2);
      mix.luff = v * 0.22 * Math.min(1, s.boat.luff);
    } else if (s.tireCrunch !== undefined) {
      mix.squeal = v * tireLevels.squeal * slide;
      mix.crunch = v * 0.4 * s.tireCrunch;
    } else if (paved(s.surface)) mix.squeal = v * 0.35 * slide;
    else mix.crunch = v * 0.4 * Math.min(1, slide + s.speed / 30);
    if (s.tires && s.bike !== 'bicycle') {
      const t = tiresMix(s.tires, s.tread ?? roadTread, s.speed);
      mix.tires = { ...t, front: v * t.front, rear: v * t.rear, road: v * t.road, hiss: v * t.hiss, lug: v * t.lug };
    }
    // The tank's turbine comes up behind its starter's whine.
    if (s.starting !== undefined) {
      mix.engine.gain *= s.starting;
      mix.loops.turbine.gain *= s.starting;
    }
    // Out in the open on two wheels, the wind roars more.
    mix.wind = v * (s.bike ? Math.min(0.75, wind * 1.5) : wind);
    if (s.bike === 'bicycle') {
      const pace = Math.min(1, s.speed / 10);
      if (s.throttle > 0.05) mix.chain = v * 0.06 * pace;
      else if (s.speed > 0.5) mix.freewheel = { rate: (s.speed / wheelCircumference) * pawls, gain: v * (0.05 + 0.07 * pace) };
      // The recordings (specs/52-autumn.md#sound), standing in once loaded: knobby tires rolling,
      // sped up with speed and softer on pavement; the freewheel ticking at the wheel's pawl rate;
      // and skids off pavement.
      if (s.speed > 0.3) mix.loops.mtbRoll = { rate: 0.7 + 0.6 * pace, gain: v * (paved(s.surface) ? 0.6 : 1) * (0.08 + 0.22 * pace) * Math.min(1, s.speed / 2) };
      if (mix.freewheel.gain > 0) mix.loops.mtbFreewheel = { rate: mix.freewheel.rate / freewheelLoopTicks, gain: v * (0.06 + 0.08 * pace) };
      if (!paved(s.surface) && !s.boat && v > 0) mix.bikeSkid = slide;
    }
  } else if (s.mode === 'plane' && s.plane === 'glider') {
    // No engine: wind in the wires, rising with airspeed, and the variometer beeping in lift,
    // faster and higher the faster it climbs.
    mix.wind = v * Math.min(0.6, 1.2 * (s.speed / 24) ** 2);
    const climb = s.vario ?? 0;
    if (climb > 0.25) mix.vario = { freq: 650 + 150 * Math.min(5, climb), rate: 2 + 1.4 * Math.min(5, climb), gain: v * 0.07 };
  } else if (s.mode === 'plane' && s.plane === 'sleigh') {
    // Santa's sleigh (specs/48-seasons.md#the-sleigh): no engine, the wind of its flight, and the
    // reindeer's bells ringing faster as they run harder, until their recording comes in.
    mix.wind = v * Math.min(0.6, 1.2 * (s.speed / 30) ** 2);
    mix.vario = { freq: 2500, rate: 2.5 + 7 * s.throttle, gain: v * 0.05 };
  } else if (s.mode === 'plane') {
    // Turbines come up behind their starters' whine; a piston engine's own mix does it as it catches.
    const up = s.starting ?? 1;
    if (s.plane === 'cessna' || s.plane === 'cub' || s.plane === 'gyro' || s.plane === 'beaver') pistonMix(mix, s, v);
    else turbineMix(mix, s.plane ?? 'iskra', s.throttle, s.burner ?? 0, up, v);
    mix.wind = v * wind;
    if (s.buffet) mix.loops.mtbRoll = { rate: 0.65, gain: v * 0.22 * s.buffet };
  } else if (s.fall > 3) mix.wind = v * wind;
  // An aircraft you just got out of, winding down where it stands (specs/10-sound.md#starting-up):
  // a helicopter's rotor slows, and a turbine sinks from the throttle it was at.
  if (s.stopping && s.mode !== 'plane' && s.stopping.up > 0) {
    const { plane, throttle, up, distance } = s.stopping;
    const rotor = plane === 'md500' || plane === 'apache';
    turbineMix(mix, plane, throttle * up, 0, rotor ? 1 : up, v * attenuate(distance, stoppingRange));
  }
  // The jet pack and Steelsuit's armor: a rocket's roar and rumble rising and brightening with the
  // burn, silent when it doesn't burn; Steelsuit flying, the wind of his speed too.
  const scaled = (t: Thruster): Thruster => ({ ...t, roar: { ...t.roar, gain: v * t.roar.gain }, rush: { ...t.rush, gain: v * t.rush.gain }, rumble: v * t.rumble });
  if (s.mode === 'foot' && s.jetpack && s.jetpack > 0.02) mix.thruster = scaled(thrusterVoice(s.jetpack));
  else if (s.mode === 'foot' && s.armor) {
    const a = s.armor;
    mix.thruster = scaled(thrusterVoice(armorBurn(a), a.boost ? Math.min(1, a.speed / 60) : 0));
    mix.wind = Math.max(mix.wind, v * Math.min(0.7, 0.8 * (a.speed / 50) ** 2));
  }
  // A zip line: the trolley's sheaves whirring on the cable, higher and louder the faster, and the wind.
  if (s.mode === 'foot' && s.zip !== undefined) {
    const pace = Math.min(1, Math.abs(s.zip) / 20);
    if (Math.abs(s.zip) > 0.3) mix.loops.mtbRoll = { rate: 1.1 + 1.3 * pace, gain: v * (0.06 + 0.3 * pace) };
    mix.wind = Math.max(mix.wind, v * 0.5 * pace * pace);
  }
  // Pushing through a bush: silent below 0.5 m/s, loudest by 10 m/s, a third as loud on foot.
  if (s.mode !== 'plane' && s.brush) {
    const pace = Math.max(0, Math.min(1, (s.speed - 0.5) / 9.5));
    mix.rustle = v * 0.4 * Math.min(1, s.brush) * Math.sqrt(pace) * (s.mode === 'foot' ? 1 / 3 : 1);
  }
  if (s.traffic) {
    const t = s.traffic;
    // Faded in from its range, never cut in (it jumped from nothing at 30 m).
    const near = attenuate(t.distance, trafficRange);
    const load = Math.min(1, 0.2 + t.speed / 25),
      loud = v * near * Math.min(1, 0.3 + t.speed / 12);
    // A truck's, tank's or dirt bike's recording, as in your own (it was only its faint model).
    const r = recordingOf(t.engine, t.rpm, load);
    if (t.engine.cylinders > 0)
      mix.traffic = {
        profile: t.engine,
        freq: firingRate(t.rpm, t.engine.cylinders) * t.doppler,
        rpm: t.rpm * t.doppler,
        load,
        gain: 0.12 * t.engine.level * loud,
        brightness: 260,
        at: t.at,
        recorded: r?.share ?? 0,
        recording: r && { loop: r.loop, rate: r.rate * t.doppler, gain: trafficRecorded * r.gain * loud },
      };
  }
  if (s.siren && s.mode === 'car') mix.siren = v * 0.11 * sirenKinds[s.siren].level;
  // The two nearest NPC sirens, nearest first.
  const sirens = (s.sirens ?? []).filter((n) => n.distance < sirenRange).sort((a, b) => a.distance - b.distance);
  sirens.slice(0, 2).forEach((n, i) => (mix.sirens[i] = { gain: v * 0.16 * sirenKinds[n.kind ?? 'police'].level * attenuate(n.distance, sirenRange), rate: n.doppler, at: n.at, kind: n.kind ?? 'police' }));
  if (s.aircraft) {
    const a = s.aircraft;
    const voice = a.voice ?? patternPlane;
    const near = v * attenuate(a.distance, voice.range);
    // `gain` is the made-up drone's, for until the recording loads.
    mix.aircraft = { freq: aircraftProp * voice.rate * a.doppler, rate: voice.rate * a.doppler, gain: near * (2 / 3) * voice.gain, at: a.at, loop: voice.loop, loopGain: near * voice.gain, cutoff: voice.cutoff };
  }
  return mix;
}
