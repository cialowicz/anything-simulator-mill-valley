import { describe, expect, it } from 'vitest';
import { groupPlaces, labelsThatFit, travelGroups } from '../../src/gameplay/travel';

const places = (...names: string[]) => names.map((name) => ({ name }));

describe('fast travel groups', () => {
  it('are Mill Valley, Around Marin, Airports, Marinas, then Police, Fire, Military & Heroes', () => {
    expect(travelGroups).toEqual(['Mill Valley', 'Around Marin', 'Airports', 'Marinas', 'Police, Fire, Military & Heroes']);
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
    expect(groups.map((g) => g.group)).toEqual(['Mill Valley', 'Around Marin', 'Airports', 'Marinas', 'Police, Fire, Military & Heroes']);
    expect(groups[0].places.map((p) => p.name)).toEqual(['Downtown Mill Valley', 'Old Railroad Grade', 'Community Center', 'Hawk Hill']);
    expect(groups[1].places.map((p) => p.name)).toEqual(['Sausalito', 'Bolinas']);
    for (const g of groups) for (const p of g.places) expect(list[p.index].name).toBe(p.name);
  });

  it('lists Vindicators Viewtower with the police and the military', () => {
    const groups = groupPlaces(places('Fort Baker', 'Vindicators Viewtower', 'Sausalito'), []);
    expect(groups.find((g) => g.group === 'Police, Fire, Military & Heroes')!.places.map((p) => p.name)).toEqual(['Fort Baker', 'Vindicators Viewtower']);
  });

  it('lists both fire stations after the police station, before the military', () => {
    const groups = groupPlaces(places('Fort Baker', 'Throckmorton Ridge Fire Station', 'Mill Valley Fire Station', 'Mill Valley Police Station'), []);
    expect(groups.find((g) => g.group === 'Police, Fire, Military & Heroes')!.places.map((p) => p.name)).toEqual([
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

describe('big map labels', () => {
  const box = (x: number, y: number, w = 100, h = 12) => ({ x, y, w, h });

  it('writes a name only where it clears every name already written, first come first', () => {
    expect(labelsThatFit([box(0, 0), box(50, 4), box(101, 0), box(0, 13), box(150, 6)])).toEqual([true, false, true, true, false]);
  });
});
