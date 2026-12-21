// The emoji at the start of each row in the place picker and on the Activities tab: a picture of
// what the place or thing to do is (specs/13-navigation.md#the-place-picker,
// specs/46-activities-tab.md#the-tab). Only pictures: the menus hide them from screen readers.
import type { SectionId } from './activity-list';
import type { TravelGroup } from './travel';

/** A group's icon, for a place `placeIcons` doesn't name. */
export const groupIcons: Record<TravelGroup, string> = {
  'Mill Valley': '🏘️',
  'Around Marin': '📍',
  Schools: '🏫',
  Airfields: '✈️',
  Marinas: '⛵',
  'Emergency & bases': '🚨',
};

/** Each place's own icon, where its group's doesn't say what it is. */
const placeIcons: Record<string, string> = {
  'Downtown Mill Valley': '🏘️',
  'Old Railroad Grade': '🥾',
  'Community Center': '🏛️',
  'Hawk Hill': '🦅',
  "Mayor's Lookout": '🪂',
  'Horse Hill Stables': '🐴',
  Sausalito: '🌉',
  Tiburon: '⚓',
  Larkspur: '🏡',
  'Corte Madera Town Park': '🌳',
  Bolinas: '🏄',
  'Stinson Beach': '🏖️',
  'Muir Beach': '🌊',
  'Muir Woods': '🌲',
  'Mt. Tam Peak': '⛰️',
  'Lagunitas Ridge Racetrack': '🏁',
  'Ridge Paddock': '🏍️',
  'Duxbury Point Light': '🗼',
  'Mesozoic Mountain Landing': '🦖',
  'College of Marin': '🎓',
  'Richardson Bay Airfield': '✈️',
  'Manzanita Seaplane Base': '🛩️',
  'Phoenix Landing Seaplane Base': '🛩️',
  'Mill Valley Police Station': '🚓',
  'Mill Valley Fire Station': '🚒',
  'Throckmorton Ridge Fire Station': '🚒',
  'Bolinas Mesa Air Base': '🪖',
  'Fort Baker': '🏰',
  'Vindicators Viewtower': '🦸',
};

/** The icon for place `name`, listed under `group`. */
export function placeIcon(name: string, group: TravelGroup) {
  return placeIcons[name] ?? groupIcons[group];
}

/** A section's icon, for a row `activityIcons` doesn't name. Each section's is its own. */
export const sectionIcons: Record<SectionId, string> = {
  story: '🌙',
  park: '🦕',
  woods: '🌲',
  flight: '🪂',
  trials: '🏁',
  outdoors: '⛰️',
  jobs: '💼',
  town: '🏘️',
  heroes: '🦸',
};

/** Rows' icons by id, or for ids that start with `prefix-`, by prefix. */
const activityIcons: Record<string, string> = {
  wash: '🫧',
  pet: '🐾',
  formula: '🏎️',
  laps: '⏱️',
  points: '💯',
  'ridge-sport': '🛣️',
  'pit-bike-paddock-1': '🏍️',
  transporter: '🚛',
  story: '🌙',
  tide: '🌊',
  trial: '🏁',
  photos: '📷',
  acorns: '🌰',
  discoveries: '🧭',
  military: '🪖',
  sailing: '⛵',
  horses: '🐴',
  'hero-hq': '🚀',
  'suit-station': '🦸',
  rescues: '🦸',
  blackout: '⛈️',
  'fire-season': '🧑‍🚒',
  mesozoic: '🦖',
  'field-guide': '📖',
  'last-clutch': '🥚',
  'canopy-ride': '🌲',
  ash: '⏱️',
  salmon: '🐟',
  'lost-hiker': '🥾',
  skates: '⛸️',
  snowshoes: '🥾',
  santa: '🎅',
  'santa-': '🎁',
  plow: '🚜',
  ski: '⛷️',
  mtb: '🚵',
  halloween: '🍬',
  'haunted-house': '👻',
  'pumpkin-haul': '🎃',
  'corn-maze': '🌽',
  'pumpkin-chunkin': '🎯',
  dipsea: '🏃',
  wren: '🪂',
  kestrel: '🚁',
  swift: '🚀',
  gio: '🍕',
  lou: '🚕',
  dana: '🚑',
  ruiz: '🚒',
  hollis: '🔥',
  vega: '✈️',
  'danger-close': '🧯',
  burnover: '⛺',
  'red-flag': '🚩',
  smokejumpers: '🪂',
  backburn: '🔥',
  'have-the-radio': '📻',
  'first-smoke': '🔭',
  ortiz: '🚓',
  mara: '🛩️',
  jo: '📦',
  dot: '🚤',
  maya: '🐕',
};

/** The icon for Activities row `id`, in section `section`. */
export function activityIcon(id: string, section: SectionId) {
  if (activityIcons[id]) return activityIcons[id];
  // Santa's rescue is `santa`; its deliveries are `santa-<round>`.
  if (id.startsWith('santa-')) return activityIcons['santa-'];
  const prefix = id.split('-')[0];
  return activityIcons[prefix] ?? sectionIcons[section];
}

/** Whether `text` is a single emoji (one picture, maybe with its variation selector or joiners). */
export function isOneEmoji(text: string) {
  return /^\p{Extended_Pictographic}️?(‍\p{Extended_Pictographic}️?)*$/u.test(text);
}
