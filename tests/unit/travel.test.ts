import { describe, expect, it } from 'vitest';
import { groupOf, groupPlaces, labelsThatFit, placeKeywords, placeSearchText, travelGroups, type TravelGroup } from '../../src/gameplay/travel';
import { matchesSearch } from '../../src/gameplay/search';

const places = (...names: string[]) => names.map((name) => ({ name }));

describe('fast travel groups', () => {
  it('are Mill Valley, Around Marin, Schools, Airfields, Marinas, then Emergency & bases', () => {
    expect(travelGroups).toEqual(['Mill Valley', 'Around Marin', 'Schools', 'Airfields', 'Marinas', 'Emergency & bases']);
  });

  it('sorts places into their groups, in each group’s own order, keeping where each is in the list', () => {
    const list = places(
      'Downtown Mill Valley',
      'Richardson Bay Airfield',
      'Bolinas',
      'Sausalito',
      'Bolinas Mesa Air Base',
      'Travis Marina',
      'Hawk Hill',
      'Community Center',
      'Old Railroad Grade',
    );
    const groups = groupPlaces(list, ['Travis Marina']);
    expect(groups.map((g) => g.group)).toEqual(['Mill Valley', 'Around Marin', 'Airfields', 'Marinas', 'Emergency & bases']);
    expect(groups[0].places.map((p) => p.name)).toEqual(['Downtown Mill Valley', 'Old Railroad Grade', 'Community Center', 'Hawk Hill']);
    expect(groups[1].places.map((p) => p.name)).toEqual(['Sausalito', 'Bolinas']);
    for (const g of groups) for (const p of g.places) expect(list[p.index].name).toBe(p.name);
  });

  it('lists the Mill Valley schools under Schools, then Redwood High and College of Marin', () => {
    const groups = groupPlaces(places('College of Marin', 'Redwood High School', 'Tam Valley Elementary', 'Old Mill Elementary', 'Hawk Hill'), []);
    expect(groups.map((g) => g.group)).toEqual(['Mill Valley', 'Schools']);
    expect(groups[1].places.map((p) => p.name)).toEqual(['Old Mill Elementary', 'Tam Valley Elementary', 'Redwood High School', 'College of Marin']);
  });

  it('lists Vindicators Viewtower under Emergency & bases, with the police and the military', () => {
    const groups = groupPlaces(places('Fort Baker', 'Vindicators Viewtower', 'Sausalito'), []);
    expect(groups.find((g) => g.group === 'Emergency & bases')!.places.map((p) => p.name)).toEqual(['Fort Baker', 'Vindicators Viewtower']);
  });

  it('lists both fire stations after the police station, before the military', () => {
    const groups = groupPlaces(places('Fort Baker', 'Throckmorton Ridge Fire Station', 'Mill Valley Fire Station', 'Mill Valley Police Station'), []);
    expect(groups.find((g) => g.group === 'Emergency & bases')!.places.map((p) => p.name)).toEqual([
      'Mill Valley Police Station',
      'Mill Valley Fire Station',
      'Throckmorton Ridge Fire Station',
      'Fort Baker',
    ]);
  });

  it('leaves out empty groups, and puts a place it doesn’t know around Marin, after the ones it does', () => {
    const groups = groupPlaces(places('Atlantis', 'Tiburon'), []);
    expect(groups).toHaveLength(1);
    expect(groups[0].group).toBe('Around Marin');
    expect(groups[0].places.map((p) => p.name)).toEqual(['Tiburon', 'Atlantis']);
  });

  it('knows the Horse Hill Stables are in Mill Valley', () => {
    expect(groupPlaces(places('Horse Hill Stables'), [])[0].group).toBe('Mill Valley');
  });
});

describe('searching the places', () => {
  /** The places that `query` finds among `names`, each in its group. */
  const find = (query: string, names: string[], marinas: string[] = []) =>
    groupPlaces(places(...names), marinas).flatMap(({ group, places }) => places.filter((p) => matchesSearch(query, placeSearchText(p.name, group))).map((p) => p.name));
  const some = ['Duxbury Point Light', 'Mesozoic Mountain Landing', 'Horse Hill Stables', "Mayor's Lookout", 'Vindicators Viewtower', 'Hawk Hill', 'Sausalito', 'Mill Valley Fire Station', 'Clipper Yacht Harbor'];

  it('finds a place by what is there, not only by its name', () => {
    expect(find('lighthouse', some)).toEqual(['Duxbury Point Light']);
    expect(find('dinosaurs', some)).toEqual(['Mesozoic Mountain Landing']);
    expect(find('horses', some)).toEqual(['Horse Hill Stables']);
    expect(find('glider', some)).toEqual(["Mayor's Lookout"]);
    expect(find('meadow club', some)).toEqual(['Vindicators Viewtower']);
    expect(find('helicopter', some)).toEqual(['Hawk Hill']);
    expect(find('fire', some)).toEqual(['Mill Valley Fire Station']);
  });

  it('finds every place in a group by the group’s name, and the marinas by boats', () => {
    expect(find('marinas', some, ['Clipper Yacht Harbor'])).toEqual(['Clipper Yacht Harbor']);
    expect(find('boats', some, ['Clipper Yacht Harbor'])).toEqual(['Clipper Yacht Harbor']);
    expect(find('school', ['Old Mill Elementary', 'College of Marin', 'Hawk Hill'])).toEqual(['Old Mill Elementary', 'College of Marin']);
  });

  it('has keywords only for places the groups list, none repeating the name', () => {
    for (const [name, words] of Object.entries(placeKeywords)) {
      expect(groupOf(name, []), name).not.toBeNull();
      for (const word of words) expect(name.toLowerCase().includes(word.toLowerCase()), `${name}: ${word}`).toBe(false);
    }
    expect(groupOf('Atlantis', [])).toBeNull();
    expect(groupOf('Travis Marina', ['Travis Marina'])).toBe('Marinas');
  });

  it('puts the group in the text to search', () => {
    const group: TravelGroup = 'Airfields';
    expect(matchesSearch('airfields', placeSearchText('Manzanita Seaplane Base', group))).toBe(true);
  });
});

describe('big map labels', () => {
  const box = (x: number, y: number, w = 100, h = 12) => ({ x, y, w, h });

  it('writes a name only where it clears every name already written, first come first', () => {
    expect(labelsThatFit([box(0, 0), box(50, 4), box(101, 0), box(0, 13), box(150, 6)])).toEqual([true, false, true, true, false]);
  });
});
