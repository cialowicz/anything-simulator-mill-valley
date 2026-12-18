import type { PersonLook } from '../world/models/types';
import { formulaPaints } from './vehicles';

// Flat fields keep gear in the ordinary character save and LAN look message.
// A missing choice (including older saves) or -1 follows the current car.
type GearInput = Partial<Record<'raceHelmet' | 'raceSuit' | 'wearHelmet' | 'wearSuit' | 'racePaint', unknown>>;
const choice = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < formulaPaints.length ? v : -1);

export function gearChoice(look: GearInput) {
  return {
    raceHelmet: choice(look.raceHelmet),
    raceSuit: choice(look.raceSuit),
    wearHelmet: look.wearHelmet === true,
    wearSuit: look.wearSuit === true,
  };
}

/** Keep the driver's designs and restore the clothes underneath on foot. */
export function carOnly<T extends GearInput>(look: T) {
  return { ...look, wearHelmet: false, wearSuit: false };
}

export function savedGear(look: GearInput) {
  const gear = gearChoice(look);
  if (gear.raceHelmet < 0 && gear.raceSuit < 0 && !gear.wearHelmet && !gear.wearSuit) return {};
  return { ...gear, racePaint: Math.max(0, choice(look.racePaint)) };
}

export function racingGear(look: GearInput, paint = Math.max(0, choice(look.racePaint))) {
  const h = choice(look.raceHelmet),
    s = choice(look.raceSuit);
  return { helmet: h < 0 ? paint : h, suit: s < 0 ? paint : s };
}

const helmetCovers = new Set<keyof PersonLook>(['hairStyle', 'hair', 'beard', 'cap', 'glasses', 'helmet', 'nvg']);
const suitCovers = new Set<keyof PersonLook>(['top', 'shirt', 'jacket', 'bottom', 'pants', 'shoes', 'bag', 'camo', 'belt', 'boots']);

export function gearCover(look: PersonLook, key: keyof PersonLook) {
  const gear = outsideGear(look);
  if (gear.helmet !== undefined && helmetCovers.has(key)) return 'Race helmet';
  if (gear.suit !== undefined && suitCovers.has(key)) return 'Racing suit';
  return undefined;
}

export function outsideGear(look: PersonLook): { helmet?: number; suit?: number } {
  if (look.suit || look.uniform || (look.costume && look.costume !== 'none')) return {};
  const gear = racingGear(look);
  return { ...(look.wearHelmet && { helmet: gear.helmet }), ...(look.wearSuit && { suit: gear.suit }) };
}
