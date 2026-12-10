// Searching the menu's pickers (specs/13-navigation.md#the-place-picker, specs/46-activities-tab.md#the-tab).
import { describe, expect, it } from 'vitest';
import { matchesSearch, searchWords } from '../../src/gameplay/search';

describe('search words', () => {
  it('are lower case, without accents, apostrophes or punctuation', () => {
    expect(searchWords("Mayor's Lookout")).toEqual(['mayors', 'lookout']);
    expect(searchWords('Mayor’s Lookout')).toEqual(['mayors', 'lookout']);
    expect(searchWords('Mt. Tam Peak')).toEqual(['mt', 'tam', 'peak']);
    expect(searchWords('Café  F-16 · Gold')).toEqual(['cafe', 'f', '16', 'gold']);
    expect(searchWords('  ')).toEqual([]);
  });
});

describe('matching a search', () => {
  it('matches everything while nothing is typed', () => {
    expect(matchesSearch('', 'Hawk Hill')).toBe(true);
    expect(matchesSearch('  ', 'Hawk Hill')).toBe(true);
  });

  it('needs each word typed to start a word of the text, in any order, any case', () => {
    expect(matchesSearch('hawk', 'Hawk Hill')).toBe(true);
    expect(matchesSearch('HI', 'Hawk Hill')).toBe(true);
    expect(matchesSearch('hill hawk', 'Hawk Hill')).toBe(true);
    expect(matchesSearch('seaplane phoenix', 'Phoenix Landing Seaplane Base')).toBe(true);
    // Inside a word doesn't count: "ark" isn't Park.
    expect(matchesSearch('ark', 'Park Elementary')).toBe(false);
    // Every word must match.
    expect(matchesSearch('hawk valley', 'Hawk Hill')).toBe(false);
  });

  it('ignores apostrophes, accents and punctuation on both sides', () => {
    expect(matchesSearch('mayors', "Mayor's Lookout")).toBe(true);
    expect(matchesSearch("mayor's", 'Mayors Lookout')).toBe(true);
    expect(matchesSearch('mt tam', 'Mt. Tam Peak')).toBe(true);
    expect(matchesSearch('cafe', 'Café Rustico')).toBe(true);
  });
});
