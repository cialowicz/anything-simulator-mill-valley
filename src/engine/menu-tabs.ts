// The start and pause menu's tabs (specs/41-menus.md#tabs): Stories, Activities, Locations and
// You, each showing its own panel, and the Settings button at the end of their line, which shows
// Settings in the tab's place. The tab list follows the ARIA pattern: click or arrow keys to switch.

export type MenuTab = 'stories' | 'activities' | 'locations' | 'you';

export const menuTabs: readonly { id: MenuTab; label: string }[] = [
  { id: 'stories', label: 'Stories' },
  { id: 'activities', label: 'Activities' },
  { id: 'locations', label: 'Locations' },
  { id: 'you', label: 'You' },
];

/** The tab the menu opens on: Stories for a first visit, Locations after. */
export function firstTab(firstVisit: boolean): MenuTab {
  return firstVisit ? 'stories' : 'locations';
}

/** The tab a key moves to from `current`, or null for a key that doesn't move. */
export function nextTab(ids: readonly MenuTab[], current: MenuTab, key: string): MenuTab | null {
  const i = ids.indexOf(current);
  if (key === 'ArrowRight' || key === 'ArrowDown') return ids[(i + 1) % ids.length];
  if (key === 'ArrowLeft' || key === 'ArrowUp') return ids[(i - 1 + ids.length) % ids.length];
  if (key === 'Home') return ids[0];
  if (key === 'End') return ids[ids.length - 1];
  return null;
}

/**
 * Wires the tab list in `menu`: buttons `[role=tab][data-tab]` show the panels
 * `[role=tabpanel][data-tab]`, Locations to start with, and `#open-settings` shows `#settings-view`
 * in their place until a tab (or Settings again) brings them back. Returns `show(tab)`.
 */
export function bindMenuTabs(menu: HTMLElement) {
  const tabs = [...menu.querySelectorAll<HTMLButtonElement>('[role=tab][data-tab]')];
  const panels = [...menu.querySelectorAll<HTMLElement>('[role=tabpanel][data-tab]')];
  const settingsButton = menu.querySelector<HTMLButtonElement>('#open-settings')!;
  const settings = menu.querySelector<HTMLElement>('#settings-view')!;
  const ids = tabs.map((t) => t.dataset.tab as MenuTab);
  let shown: MenuTab = 'locations';
  const setSettings = (open: boolean) => {
    settingsButton.setAttribute('aria-expanded', String(open));
    settings.hidden = !open;
    for (const t of tabs) t.setAttribute('aria-selected', String(!open && t.dataset.tab === shown));
    for (const p of panels) p.hidden = open || p.dataset.tab !== shown;
  };
  const show = (id: MenuTab, focus = false) => {
    shown = id;
    for (const t of tabs) {
      const on = t.dataset.tab === id;
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    }
    setSettings(false);
  };
  for (const t of tabs) {
    t.addEventListener('click', () => show(t.dataset.tab as MenuTab));
    t.addEventListener('keydown', (e) => {
      const next = nextTab(ids, t.dataset.tab as MenuTab, e.key);
      if (!next) return;
      e.preventDefault();
      show(next, true);
    });
  }
  settingsButton.addEventListener('click', () => setSettings(settingsButton.getAttribute('aria-expanded') !== 'true'));
  show('locations');
  return show;
}
