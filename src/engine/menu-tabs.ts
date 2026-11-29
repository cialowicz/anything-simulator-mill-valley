// The start and pause menu's tabs (specs/41-menus.md#tabs): Activities, Play (Travel when
// paused), You, Settings and Controls, each showing its own panel. The tab list follows the
// ARIA pattern: click or arrow keys to switch.

export type MenuTab = 'activities' | 'play' | 'you' | 'settings' | 'controls';

export function menuTabs(paused: boolean): { id: MenuTab; label: string }[] {
  return [
    { id: 'activities', label: 'Activities' },
    { id: 'play', label: paused ? 'Travel' : 'Play' },
    { id: 'you', label: 'You' },
    { id: 'settings', label: 'Settings' },
    { id: 'controls', label: 'Controls' },
  ];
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
 * `[role=tabpanel][data-tab]`, Play to start with. Returns `pause(paused)`, which relabels
 * the Play tab.
 */
export function bindMenuTabs(menu: HTMLElement) {
  const tabs = [...menu.querySelectorAll<HTMLButtonElement>('[role=tab][data-tab]')];
  const panels = [...menu.querySelectorAll<HTMLElement>('[role=tabpanel][data-tab]')];
  const ids = tabs.map((t) => t.dataset.tab as MenuTab);
  let shown: MenuTab = 'play';
  const show = (id: MenuTab, focus = false) => {
    shown = id;
    for (const t of tabs) {
      const on = t.dataset.tab === id;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    }
    for (const p of panels) p.hidden = p.dataset.tab !== id;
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
  show('play');
  return (paused: boolean) => {
    const labels = menuTabs(paused);
    tabs.forEach((t) => (t.textContent = labels.find((l) => l.id === t.dataset.tab)!.label));
    show(shown);
  };
}
