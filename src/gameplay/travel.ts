// The fast-travel places, grouped as the menus list them. See specs/13-navigation.md#places.

export const travelGroups = ['Mill Valley', 'Around Marin', 'Schools', 'Airfields', 'Marinas', 'Emergency & bases'] as const;

export type TravelGroup = (typeof travelGroups)[number];

/** Each group's places, in the order it lists them. The marinas are the map's own. */
export const listedPlaces: Record<Exclude<TravelGroup, 'Marinas'>, readonly string[]> = {
  'Mill Valley': ['Downtown Mill Valley', 'Old Railroad Grade', 'Community Center', 'Hawk Hill', "Mayor's Lookout", 'Horse Hill Stables'],
  'Around Marin': [
    'Sausalito',
    'Tiburon',
    'Larkspur',
    'Corte Madera Town Park',
    'Bolinas',
    'Stinson Beach',
    'Muir Beach',
    'Muir Woods',
    'Mt. Tam Peak',
    'Lagunitas Ridge Racetrack',
    'Ridge Paddock',
    'Duxbury Point Light',
    'Mesozoic Mountain Landing',
  ],
  Schools: [
    'Old Mill Elementary',
    'Park Elementary',
    'Edna Maguire Elementary',
    'Tam Valley Elementary',
    'Strawberry Point School',
    'Mill Valley Middle School',
    'Tamalpais High School',
    'Marin Horizon School',
    'Mt. Tam School',
    'Terra Marin School',
    'Redwood High School',
    'College of Marin',
  ],
  Airfields: ['Richardson Bay Airfield', '18-wheeler', 'Manzanita Seaplane Base', 'Phoenix Landing Seaplane Base'],
  'Emergency & bases': [
    'Mill Valley Police Station',
    'Mill Valley Fire Station',
    'Throckmorton Ridge Fire Station',
    'Bolinas Mesa Air Base',
    'Fort Baker',
    'Vindicators Viewtower',
  ],
};

/**
 * What else finds a place in the picker's search: what's there, or what it's also called
 * (specs/13-navigation.md#the-place-picker). Never a word already in its name.
 */
export const placeKeywords: Record<string, readonly string[]> = {
  'Downtown Mill Valley': ['center', 'plaza', 'depot', 'shops'],
  'Old Railroad Grade': ['trail', 'hike', 'mountain bike', 'fire road'],
  'Community Center': ['helicopter', 'md 500', 'gyrocopter', 'apache'],
  'Hawk Hill': ['helicopter', 'md 500', 'summit', 'view'],
  "Mayor's Lookout": ['hang glider', 'viewpoint', 'launch'],
  'Horse Hill Stables': ['horses', 'riding', 'ranch'],
  Sausalito: ['waterfront', 'houseboats'],
  Tiburon: ['grandma dot', 'speedboat', 'waterfront'],
  Larkspur: ['magnolia'],
  'Corte Madera Town Park': ['gyrocopter'],
  'Stinson Beach': ['surf', 'swim', 'sand'],
  'Muir Beach': ['surf', 'swim', 'sand'],
  'Muir Woods': ['redwoods', 'forest', 'canopy line', 'zip line', 'ranger ash'],
  'Mt. Tam Peak': ['tamalpais', 'mountain', 'summit', 'gardner lookout'],
  'Duxbury Point Light': ['lighthouse', 'reef'],
  'Mesozoic Mountain Landing': ['dinosaurs', 'dino', 't rex', 'angel island', 'ayala cove'],
  'Old Mill Elementary': ['helicopter', 'md 500'],
  'Redwood High School': ['helicopter', 'md 500'],
  'Lagunitas Ridge Racetrack': ['circuit', 'race track', 'raceway', 'pits', 'racing', 'motorsport'],
  'Ridge Paddock': ['pit bikes', 'race grounds', 'stands'],
  '18-wheeler': ['semi', 'truck', 'hauler', 'transporter', 'tractor trailer'],
  'Richardson Bay Airfield': ['airport', 'planes', 'cessna', 'runway'],
  'Manzanita Seaplane Base': ['floatplane', 'beaver', 'super cub', 'tour', 'richardson bay'],
  'Phoenix Landing Seaplane Base': ['floatplane', 'beaver', 'super cub'],
  'Mill Valley Police Station': ['cops', 'officers'],
  'Mill Valley Fire Station': ['firefighters', 'fire engine', 'chief ruiz'],
  'Throckmorton Ridge Fire Station': ['wildfire', 'wildland engine', 'captain hollis'],
  'Bolinas Mesa Air Base': ['military', 'army', 'tanks', 'humvee', 'apache', 'f16', 'jets', 'ac 130'],
  'Fort Baker': ['military', 'army', 'helicopter', 'md 500', 'gyrocopter', 'apache'],
  'Vindicators Viewtower': ['heroes', 'superhero', 'hero hq', 'headquarters', 'meadow club', 'suit station', 'rescues'],
};

/** What else finds every place in a group. */
const groupKeywords: Partial<Record<TravelGroup, readonly string[]>> = {
  Airfields: ['airport', 'planes', 'fly'],
  Marinas: ['boats', 'harbor', 'yacht', 'sailing', 'jet ski', 'dock'],
};

/** The words the picker's search looks through for a place in `group`: its name, the group's and their keywords. */
export function placeSearchText(name: string, group: TravelGroup) {
  return [name, group, ...(placeKeywords[name] ?? []), ...(groupKeywords[group] ?? [])].join(' · ');
}

/** The group that lists `name`, or null for a place no group knows. */
export function groupOf(name: string, marinas: readonly string[]): TravelGroup | null {
  const named: Record<TravelGroup, readonly string[]> = { ...listedPlaces, Marinas: marinas };
  return travelGroups.find((g) => named[g].includes(name)) ?? null;
}

/**
 * `places` sorted into the groups that have any, each place with its `index` in `places`.
 * A name no group lists goes at the end of Around Marin.
 */
export function groupPlaces(places: readonly { name: string }[], marinas: readonly string[]) {
  const named: Record<TravelGroup, readonly string[]> = { ...listedPlaces, Marinas: marinas };
  const found = places.map(({ name }, index) => {
    const group = groupOf(name, marinas) ?? 'Around Marin';
    const at = named[group].indexOf(name);
    return { name, index, group, order: at < 0 ? named[group].length + index : at };
  });
  return travelGroups
    .map((group) => ({
      group,
      places: found
        .filter((p) => p.group === group)
        .sort((a, b) => a.order - b.order)
        .map(({ name, index }) => ({ name, index })),
    }))
    .filter((g) => g.places.length > 0);
}

/** Which labels to write on the big map: each only if it overlaps none written before it. */
export function labelsThatFit(boxes: readonly { x: number; y: number; w: number; h: number }[]) {
  const written: (typeof boxes)[number][] = [];
  return boxes.map((b) => {
    const clear = written.every((o) => b.x >= o.x + o.w || o.x >= b.x + b.w || b.y >= o.y + o.h || o.y >= b.y + b.h);
    if (clear) written.push(b);
    return clear;
  });
}
