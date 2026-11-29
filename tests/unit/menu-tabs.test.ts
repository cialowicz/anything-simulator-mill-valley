import { describe, expect, it } from 'vitest';
import { menuTabs, nextTab } from '../../src/engine/menu-tabs';

describe('the menu tabs', () => {
  it('start with Activities and Play, and turn Play into Travel when paused', () => {
    expect(menuTabs(false).map((t) => t.label)).toEqual(['Activities', 'Play', 'You', 'Settings', 'Controls']);
    expect(menuTabs(true).map((t) => t.label)).toEqual(['Activities', 'Travel', 'You', 'Settings', 'Controls']);
    // The same panels either way.
    expect(menuTabs(true).map((t) => t.id)).toEqual(menuTabs(false).map((t) => t.id));
  });

  it('step with the arrow keys, wrapping around, and jump to the ends', () => {
    const ids = menuTabs(false).map((t) => t.id);
    expect(nextTab(ids, 'play', 'ArrowRight')).toBe('you');
    expect(nextTab(ids, 'controls', 'ArrowRight')).toBe('activities');
    expect(nextTab(ids, 'play', 'ArrowLeft')).toBe('activities');
    expect(nextTab(ids, 'settings', 'Home')).toBe('activities');
    expect(nextTab(ids, 'you', 'End')).toBe('controls');
    expect(nextTab(ids, 'you', 'Enter')).toBeNull();
  });
});
