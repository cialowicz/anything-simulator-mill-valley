// Each vehicle's horn and siren (specs/10-sound.md#horns-and-sirens): what they're tuned to, as
// plain numbers. sound.ts plays them.
import { specs, type CarStyle, type ModelId } from '../gameplay/vehicles';

export interface Horn {
  /** The notes its trumpets sound together, Hz. */
  notes: readonly number[];
  /** An electric horn's diaphragm buzzes (square); a trumpet blown by air blares (sawtooth). */
  wave: 'square' | 'sawtooth';
  /** Where its highs end, and its lows begin, Hz: a small horn is thin. */
  cutoff: number;
  low: number;
  /** Loudness against a family car's. */
  level: number;
  /** Blown by compressed air: the note swells up to pitch, hisses, and sags as the valve shuts. */
  air?: boolean;
}

const horn = (notes: number[], more: Partial<Horn> = {}): Horn => ({ notes, wave: 'square', cutoff: 2200, low: 60, level: 1, ...more });

export const horns = {
  /** A family car's two notes. */
  car: horn([415, 523]),
  /** A little car's, higher. */
  small: horn([466, 587], { cutoff: 2000, level: 0.9 }),
  /** The Maluch's one reedy note, and the Webcar's. */
  tiny: horn([494], { cutoff: 1700, low: 420, level: 1.2 }),
  /** SUVs, pickups and the police cruiser. */
  big: horn([349, 440], { level: 1.05 }),
  /** Three notes for the fast cars. */
  sport: horn([392, 494, 622], { cutoff: 2800 }),
  /** The Humvee's and the tank's flat blare. */
  military: horn([277, 330], { wave: 'sawtooth', cutoff: 1700, level: 1.1 }),
  /** Buses and trucks. */
  air: horn([185, 233, 277], { wave: 'sawtooth', cutoff: 2400, level: 1.2, air: true }),
  /** The fire engines' deeper pair of long trumpets. */
  fire: horn([147, 185, 220], { wave: 'sawtooth', cutoff: 2100, level: 1.35, air: true }),
  tractor: horn([311], { cutoff: 1300, level: 0.95 }),
  /** A motorcycle's single small one, and a scooter's meep. */
  bike: horn([440], { cutoff: 2000, low: 300, level: 1.1 }),
  scooter: horn([587], { cutoff: 2600, low: 520, level: 1.15 }),
} satisfies Record<string, Horn>;

/** Evens out the notes and waves, so `level` alone sets how loud a horn is: a family car's two square notes come to 1. */
export const hornGain = (h: Horn) => h.level * Math.sqrt(2 / h.notes.length) * (h.wave === 'sawtooth' ? 1.7 : 1);

const byStyle: Partial<Record<CarStyle, Horn>> = {
  maluch: horns.tiny,
  webcar: horns.tiny,
  compact: horns.small,
  hatchback: horns.small,
  suv: horns.big,
  minivan: horns.big,
  pickup: horns.big,
  offroad: horns.big,
  police: horns.big,
  sport: horns.sport,
  rs6: horns.sport,
  rstron: horns.sport,
  grpb: horns.sport,
  wrc: horns.sport,
  nightcar: horns.sport,
  humvee: horns.military,
  tank: horns.military,
  bus: horns.air,
  schoolBus: horns.air,
  transporter: horns.air,
  plow: horns.air,
  fireEngine: horns.fire,
  wildland: horns.fire,
  tractor: horns.tractor,
  scooter: horns.scooter,
  dirtBike: horns.bike,
  sportBike: horns.bike,
  cruiser: horns.bike,
  snowmobile: horns.bike,
};

/** The horn of a car, truck or motorcycle of this style: a family car's unless it has its own. */
export const hornOf = (style: CarStyle | undefined): Horn => (style && byStyle[style]) ?? horns.car;

export interface Siren {
  /** Its note sweeps between these, Hz, up and back down every `period` s. */
  low: number;
  high: number;
  period: number;
  wave: 'square' | 'sawtooth';
  /** The middle of its horn's band, and where its highs end, Hz. */
  band: number;
  top: number;
  /** Loudness against a cruiser's. */
  level: number;
}

export type SirenKind = 'police' | 'fire';
export const sirens: Record<SirenKind, Siren> = {
  /** A cruiser's electronic wail. */
  police: { low: 700, high: 1600, period: 4, wave: 'square', band: 1400, top: 3500, level: 1 },
  /** The fire engines' spinning rotor, winding slowly up from a growl to a howl and down again. */
  fire: { low: 260, high: 960, period: 9, wave: 'sawtooth', band: 900, top: 3000, level: 2.2 },
};

/** A siren's pitch `t` s into its wail, Hz. */
export const wail = (t: number, kind: SirenKind = 'police') => {
  const { low, high, period } = sirens[kind];
  return low + (high - low) * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / period));
};

/**
 * The siren a vehicle sounds with its lights flashing. A school bus's red lights and the
 * snowplow's amber ones are only lights.
 */
export const sirenOf = (style: CarStyle): SirenKind | null => (style === 'schoolBus' || style === 'plow' ? null : style === 'fireEngine' || style === 'wildland' ? 'fire' : 'police');

/** The style of a car, truck or bike by its model's name (another player's is sent as one), or undefined for anything else. */
export function styleOf(model: string | undefined): CarStyle | undefined {
  const spec = model !== undefined && Object.hasOwn(specs, model) ? specs[model as ModelId] : undefined;
  return spec?.kind === 'car' ? spec.style : undefined;
}

/** The siren a vehicle of this style sounds, if its lights are on and it has one. */
export const sirenOn = (on: boolean | undefined, style: CarStyle | undefined): SirenKind | null => (on && style ? sirenOf(style) : null);
