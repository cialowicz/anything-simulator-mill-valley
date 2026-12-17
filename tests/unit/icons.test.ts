import { describe, expect, it } from 'vitest';
import { activityIcon, isOneEmoji, placeIcon, sectionIcons } from '../../src/gameplay/icons';
import { listedPlaces, travelGroups } from '../../src/gameplay/travel';
import type { SectionId } from '../../src/gameplay/activity-list';

// specs/13-navigation.md#the-place-picker, specs/46-activities-tab.md#the-tab
describe('place icons', () => {
  const marinas = ['Richardson Bay Marina', 'Sausalito Marina', 'Phoenix Landing Marina'];

  it('gives every listed place one emoji', () => {
    for (const group of travelGroups) {
      const names = group === 'Marinas' ? marinas : listedPlaces[group];
      expect(names.length, group).toBeGreaterThan(0);
      for (const name of names) expect(isOneEmoji(placeIcon(name, group)), name).toBe(true);
    }
  });

  it('says what each place is', () => {
    expect(placeIcon('Old Mill Elementary', 'Schools')).toBe('🏫');
    expect(placeIcon('Tamalpais High School', 'Schools')).toBe('🏫');
    expect(placeIcon('College of Marin', 'Schools')).toBe('🎓');
    expect(placeIcon('Mt. Tam Peak', 'Around Marin')).toBe('⛰️');
    expect(placeIcon('Mill Valley Police Station', 'Emergency & bases')).toBe('🚓');
    expect(placeIcon('Mill Valley Fire Station', 'Emergency & bases')).toBe('🚒');
    expect(placeIcon('Throckmorton Ridge Fire Station', 'Emergency & bases')).toBe('🚒');
    expect(placeIcon('Richardson Bay Airfield', 'Airfields')).toBe('✈️');
    expect(placeIcon('Manzanita Seaplane Base', 'Airfields')).toBe('🛩️');
    expect(placeIcon('Phoenix Landing Seaplane Base', 'Airfields')).toBe('🛩️');
    expect(placeIcon('Mesozoic Mountain Landing', 'Around Marin')).toBe('🦖');
    for (const marina of marinas) expect(placeIcon(marina, 'Marinas')).toBe('⛵');
  });

  it('falls back to the group’s for a place it doesn’t name', () => {
    expect(placeIcon('Somewhere New', 'Schools')).toBe('🏫');
    expect(isOneEmoji(placeIcon('Somewhere New', 'Around Marin'))).toBe(true);
  });
});

describe('activity icons', () => {
  it('gives each section its own emoji', () => {
    const icons = Object.values(sectionIcons);
    for (const icon of icons) expect(isOneEmoji(icon), icon).toBe(true);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('says what each kind of thing is', () => {
    const cases: [string, SectionId, string][] = [
      ['lost-hiker', 'woods', '🥾'],
      ['ski', 'outdoors', '⛷️'],
      ['mtb', 'outdoors', '🚵'],
      ['dipsea', 'outdoors', '🏃'],
      ['skates-richardson-bay', 'outdoors', '⛸️'],
      ['lou', 'jobs', '🚕'],
      ['gio', 'jobs', '🍕'],
      ['ruiz', 'jobs', '🚒'],
      ['ortiz', 'jobs', '🚓'],
      ['mara', 'jobs', '🛩️'],
      ['trial-panoramic', 'trials', '🏁'],
      ['sailing', 'outdoors', '⛵'],
      ['horses', 'outdoors', '🐴'],
      ['mesozoic', 'park', '🦖'],
      ['rescues-webshot', 'heroes', '🦸'],
    ];
    for (const [id, section, icon] of cases) expect(activityIcon(id, section), id).toBe(icon);
  });

  it('falls back to the section’s for a row it doesn’t name', () => {
    expect(activityIcon('something-new', 'jobs')).toBe(sectionIcons.jobs);
  });

  it('knows one emoji from text', () => {
    expect(isOneEmoji('⛰️')).toBe(true);
    expect(isOneEmoji('🦸')).toBe(true);
    expect(isOneEmoji('')).toBe(false);
    expect(isOneEmoji('ab')).toBe(false);
    expect(isOneEmoji('🏫🏫')).toBe(false);
  });
});
