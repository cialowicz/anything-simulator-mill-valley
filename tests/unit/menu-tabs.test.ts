import { describe, expect, it } from 'vitest';
import { firstTab, menuTabs, nextTab } from '../../src/engine/menu-tabs';

// specs/41-menus.md#tabs
describe('the menu tabs', () => {
  it('are Stories, Activities, Locations and You, before playing and paused', () => {
    expect(menuTabs.map((t) => t.label)).toEqual(['Stories', 'Activities', 'Locations', 'You']);
  });

  it('open on Stories for a first visit, and on Locations after', () => {
    expect(firstTab(true)).toBe('stories');
    expect(firstTab(false)).toBe('locations');
  });

  it('step with the arrow keys, wrapping around, and jump to the ends', () => {
    const ids = menuTabs.map((t) => t.id);
    expect(nextTab(ids, 'activities', 'ArrowRight')).toBe('locations');
    expect(nextTab(ids, 'you', 'ArrowRight')).toBe('stories');
    expect(nextTab(ids, 'stories', 'ArrowLeft')).toBe('you');
    expect(nextTab(ids, 'locations', 'Home')).toBe('stories');
    expect(nextTab(ids, 'activities', 'End')).toBe('you');
    expect(nextTab(ids, 'you', 'Enter')).toBeNull();
  });
});
