// Your car: the one waiting at the start, remembered by the browser. Plus the rules for
// sending left vehicles home once you can't see them.
import { degrees } from '../physics/math';
import { lookCode, readLook } from './car-look';
import { badges, takesBadge, type Badge, type MountId } from './garage';
import { modelIds, specs, type ModelId, type VehicleSpec } from './vehicles';
import type { Tires } from '../physics/world';
import { saveKeys } from './saves';

export const homeRules = {
  /** Never closer than this to where you're looking from, m. */
  near: 150,
  /** Beyond this it's too small to notice, m. */
  far: 400,
  /** Further off the line of sight than this counts as out of view. */
  angle: 70 * degrees,
  /** Seconds between checks. */
  interval: 1,
  /** Away from home: farther than this from the spot, m… */
  moved: 3,
  /** …or turned more than this. */
  turned: 30 * degrees,
  /** Line-of-sight samples along the view, m apart. */
  step: 8,
};

export interface CarChoice {
  model: ModelId;
  paint?: number;
  loadout?: { weapon: MountId | null; ram: boolean; armor: boolean };
  /** A job's sign (specs/21-garage.md#signs). */
  badge?: Badge;
  /** Wheels, stripes, plate and finish, as their code (specs/21-garage.md#wheels-stripes-plates-and-finishes). */
  look?: string;
  /** Snow tires or chains (specs/48-seasons.md#snow-tires-and-chains); standard when left out. */
  tires?: Tires;
}

/** Whether a vehicle can be fitted with snow tires or chains: cars, trucks and SUVs, not bikes or military vehicles. */
export const takesTires = (spec: VehicleSpec) => spec.kind === 'car' && !spec.bike && !spec.tracks && spec.style !== 'humvee' && spec.style !== 'tank' && spec.style !== 'snowmobile' && spec.style !== 'plow' && spec.style !== 'tractor';

export interface CarStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const key = saveKeys.car.key;
const mounts: (MountId | null)[] = [null, 'guns', 'rockets'];

/** Every car and bike you can make yours, with its name. */
export function carChoices(): { model: ModelId; name: string }[] {
  return modelIds.filter((m) => specs[m].kind === 'car').map((model) => ({ model, name: specs[model].name }));
}

/** The Your car list's sections, in menu order. A new car or bike goes in one of them (the unit test checks). */
const sections: readonly { label: string; models: readonly ModelId[] }[] = [
  { label: 'Everyday', models: ['maluch', 'compact', 'coupe', 'hatchback', 'minivan', 'sedan', 'wagon', 'suv'] },
  { label: 'Performance', models: ['sport', 'rs6', 'grpb', 'wrc', 'formula'] },
  { label: 'Off Road and Trail', models: ['pickup', 'offroad', 'rstron'] },
  { label: 'Two Wheels', models: ['bmx', 'roadBike', 'mountainBike', 'scooter', 'dirtBike', 'cruiser', 'sportBike'] },
  { label: 'Specialty', models: ['police', 'snowmobile', 'plow', 'tractor', 'bus', 'schoolBus', 'fireEngine', 'wildland', 'transporter'] },
  { label: 'Military', models: ['humvee', 'tank'] },
  { label: 'Superhero', models: ['webcar', 'nightcar'] },
];

/** Every car and bike you can make yours, grouped into the menu's sections. */
export function carSections(): { label: string; cars: { model: ModelId; name: string }[] }[] {
  return sections.map(({ label, models }) => ({ label, cars: models.map((model) => ({ model, name: specs[model].name })) }));
}

/** A saved car, checked: a known car or bike, a real color, and fittings only on cars. */
export function sanitizeCar(raw: unknown): CarChoice | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const model = r.model as ModelId;
  if (typeof model !== 'string' || !modelIds.includes(model)) return null;
  const spec = specs[model];
  if (spec.kind !== 'car') return null;
  const out: CarChoice = { model };
  if (typeof r.paint === 'number' && Number.isInteger(r.paint) && r.paint >= 0 && r.paint <= 0xffffff) out.paint = r.paint;
  const lo = r.loadout as Record<string, unknown> | undefined;
  if (lo && typeof lo === 'object' && !spec.bike)
    out.loadout = {
      weapon: mounts.includes(lo.weapon as MountId) ? (lo.weapon as MountId | null) : null,
      ram: lo.ram === true,
      armor: lo.armor === true,
    };
  if (badges.includes(r.badge as Badge) && takesBadge(spec, r.badge as Badge)) out.badge = r.badge as Badge;
  const look = lookCode(readLook(r.look, spec));
  if (look) out.look = look;
  if (takesTires(spec) && (r.tires === 'snow' || r.tires === 'chains')) out.tires = r.tires;
  return out;
}

export function loadCar(storage: Pick<CarStorage, 'getItem'> | undefined): CarChoice | null {
  try {
    const text = storage?.getItem(key);
    return text ? sanitizeCar(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

export function saveCar(storage: CarStorage | undefined, choice: CarChoice) {
  try {
    storage?.setItem(key, JSON.stringify(choice));
  } catch {
    // Storage full or blocked: your car lasts this session only.
  }
}
