import { describe, expect, it } from 'vitest';
import { personModelFor, townsfolkKey } from '../../src/engine/person-models';
import { heroLook, officerLook } from '../../src/world/models';

// specs/07-low-poly-look.md#people: built once per look.
describe('Person models, built once per look', () => {
  it('builds a look the first time its name is asked for and hands back the same model after', () => {
    const first = personModelFor('test-hero', heroLook);
    expect(personModelFor('test-hero', heroLook)).toBe(first);
    expect(first.height).toBeCloseTo(heroLook.height);
  });

  it('builds another model for another name', () => {
    const officer = officerLook(() => 0.5);
    expect(personModelFor('test-officer', officer)).not.toBe(personModelFor('test-hero', heroLook));
  });

  it('names a townsperson the same whether they ride or walk, and apart by season', () => {
    expect(townsfolkKey('summer', 'adult', 3)).toBe('adult-3');
    expect(townsfolkKey('winter', 'adult', 3)).toBe('winter-adult-3');
    expect(townsfolkKey('winter', 'kid', 1)).not.toBe(townsfolkKey('summer', 'kid', 1));
    expect(townsfolkKey('summer', 'officer', 2)).not.toBe(townsfolkKey('summer', 'adult', 2));
  });
});
