import { describe, expect, it } from 'vitest';
import { detailChoice, discovering, startHour } from '../../src/url-options';

// The options on the game's address that aren't settings (specs/00-project-scaffold.md#browser-test-tools).
describe('the address options', () => {
  it('starts a running clock at ?hour=, from 0 to 24, and ignores anything else', () => {
    expect(startHour('?hour=11')).toBe(11);
    expect(startHour('?quality=low&hour=19.5')).toBe(19.5);
    expect(startHour('?hour=0')).toBe(0);
    expect(startHour('?hour=24')).toBe(0);
    for (const search of ['', '?hour=', '?hour=-1', '?hour=25', '?hour=noon', '?hour=1e9', '?quality=low']) expect(startHour(search)).toBeNull();
  });

  it('turns discovering off only with ?discover=off', () => {
    expect(discovering('')).toBe(true);
    expect(discovering('?quality=low&discover=off')).toBe(false);
    expect(discovering('?discover=on')).toBe(true);
    expect(discovering('?discover')).toBe(true);
  });

  it('forces surface detail on or off with ?detail=, and leaves it to the graphics level otherwise', () => {
    expect(detailChoice('?quality=low&detail=on')).toBe(true);
    expect(detailChoice('?detail=off')).toBe(false);
    for (const search of ['', '?detail', '?detail=high']) expect(detailChoice(search)).toBeNull();
  });
});
