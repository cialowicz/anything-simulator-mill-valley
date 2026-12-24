// How a car is dressed at a garage beyond its paint: wheels, stripes, a license plate and the
// paint's finish (specs/21-garage.md#wheels-stripes-plates-and-finishes). Looks only.
import type { VehicleSpec } from './vehicles';

export const wheelPatterns = ['five', 'split', 'ten', 'deep', 'steel'] as const;
export type WheelPattern = (typeof wheelPatterns)[number];
export const rims = ['silver', 'black', 'white', 'gold', 'red'] as const;
export type Rim = (typeof rims)[number];
export const stripes = ['racing', 'center', 'side', 'flames'] as const;
export type Stripe = (typeof stripes)[number];
export const stripeColors = ['white', 'black', 'red', 'blue', 'yellow', 'orange', 'green'] as const;
export type StripeColor = (typeof stripeColors)[number];
export const finishes = ['metallic', 'pearl', 'matte', 'chrome'] as const;
export type Finish = (typeof finishes)[number];

export const rimPaint: Record<Rim, number> = { silver: 0xc9ced2, black: 0x2a2d30, white: 0xeceeef, gold: 0xc9a24a, red: 0xc0281f };
export const stripePaint: Record<StripeColor, number> = { white: 0xf4f2ec, black: 0x1a1b1d, red: 0xc62a24, blue: 0x2457b8, yellow: 0xf4c81f, orange: 0xf07a1c, green: 0x2f9a50 };

export interface CarLook {
  wheels?: WheelPattern;
  /** With `wheels`: silver when left out. */
  rim?: Rim;
  stripe?: Stripe;
  /** With `stripe`: white when left out, or orange for flames. */
  stripeColor?: StripeColor;
  /** The license plate's letters. */
  plate?: string;
  finish?: Finish;
}

export const plateLength = 7;

/** The color a stripe is drawn in. */
export const stripeColorOf = (look: CarLook): StripeColor => look.stripeColor ?? (look.stripe === 'flames' ? 'orange' : 'white');

const dressed: ReadonlySet<string> = new Set(['maluch', 'compact', 'coupe', 'hatchback', 'minivan', 'sedan', 'wagon', 'suv', 'sport', 'rs6', 'grpb', 'wrc', 'pickup', 'offroad']);

/** Whether a vehicle takes wheels, a plate and a finish: the cars, trucks and SUVs with a shaped body. */
export const takesLook = (spec: VehicleSpec) => spec.kind === 'car' && !spec.formula && dressed.has(spec.style);
/** Whether it takes stripes too: the rally cars wear liveries of their own. */
export const takesStripes = (spec: VehicleSpec) => takesLook(spec) && spec.kind === 'car' && spec.style !== 'grpb' && spec.style !== 'wrc';

/** What was typed, as it goes on a plate: capitals, digits and single spaces, seven at most. */
export const plateText = (typed: string) =>
  typed
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .replace(/ +/g, ' ')
    .trimStart()
    .slice(0, plateLength)
    .trimEnd();

/**
 * A look as a short code, for saving, sending and naming a dressed car's model: a digit each for
 * the wheels, rim, stripe, its color and the finish (0 for the usual), then the plate after a
 * dash. Empty for a car as it came.
 */
export function lookCode(look: CarLook | undefined): string {
  if (!look) return '';
  const digit = (list: readonly string[], v: string | undefined) => (v === undefined ? 0 : list.indexOf(v) + 1);
  const digits = [
    digit(wheelPatterns, look.wheels),
    look.wheels ? digit(rims, look.rim ?? 'silver') : 0,
    digit(stripes, look.stripe),
    look.stripe ? digit(stripeColors, stripeColorOf(look)) : 0,
    digit(finishes, look.finish),
  ].join('');
  const plate = plateText(look.plate ?? '');
  return digits === '00000' && !plate ? '' : digits + (plate ? '-' + plate : '');
}

/** A look from its code, for this vehicle: undefined for a bad code, a vehicle that takes none, or nothing in it. */
export function readLook(code: unknown, spec: VehicleSpec): CarLook | undefined {
  if (typeof code !== 'string' || !takesLook(spec)) return undefined;
  const m = /^(\d)(\d)(\d)(\d)(\d)(?:-([A-Z0-9 ]{1,7}))?$/.exec(code);
  if (!m) return undefined;
  const look: CarLook = {};
  const wheels = wheelPatterns[Number(m[1]) - 1],
    rim = rims[Number(m[2]) - 1],
    stripe = stripes[Number(m[3]) - 1],
    color = stripeColors[Number(m[4]) - 1],
    finish = finishes[Number(m[5]) - 1],
    plate = plateText(m[6] ?? '');
  if (wheels) look.wheels = wheels;
  if (wheels && rim) look.rim = rim;
  if (stripe && takesStripes(spec)) {
    look.stripe = stripe;
    if (color) look.stripeColor = color;
  }
  if (plate) look.plate = plate;
  if (finish) look.finish = finish;
  return lookCode(look) ? look : undefined;
}
