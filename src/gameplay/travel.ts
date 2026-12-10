// The fast-travel places, grouped as the menus list them. See specs/13-navigation.md#places.

export const travelGroups = ['Mill Valley', 'Around Marin', 'Airports', 'Marinas', 'Police, Fire, Military & Heroes'] as const;

export type TravelGroup = (typeof travelGroups)[number];

/** Each group's places, in the order it lists them. The marinas are the map's own. */
const listed: Record<Exclude<TravelGroup, 'Marinas'>, string[]> = {
  'Mill Valley': [
    'Downtown Mill Valley',
    'Old Railroad Grade',
    'Community Center',
    'Hawk Hill',
    "Mayor's Lookout",
    'Horse Hill Stables',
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
  ],
  'Around Marin': [
    'Sausalito',
    'Tiburon',
    'Larkspur',
    'Corte Madera Town Park',
    'Redwood High School',
    'College of Marin',
    'Bolinas',
    'Stinson Beach',
    'Muir Beach',
    'Muir Woods',
    'Mt. Tam Peak',
    'Duxbury Point Light',
    'Mesozoic Mountain Landing',
  ],
  Airports: ['Richardson Bay Airfield', 'Seaplane base', 'Phoenix Landing Seaplane Base'],
  'Police, Fire, Military & Heroes': [
    'Mill Valley Police Station',
    'Mill Valley Fire Station',
    'Throckmorton Ridge Fire Station',
    'Bolinas Mesa Air Base',
    'Fort Baker',
    'Vindicators Viewtower',
  ],
};

/**
 * `places` sorted into the groups that have any, each place with its `index` in `places`.
 * A name no group lists goes at the end of Around Marin.
 */
export function groupPlaces(places: readonly { name: string }[], marinas: readonly string[]) {
  const named: Record<TravelGroup, readonly string[]> = { ...listed, Marinas: marinas };
  const found = places.map(({ name }, index) => {
    const group = travelGroups.find((g) => named[g].includes(name)) ?? 'Around Marin';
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
