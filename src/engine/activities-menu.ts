// The menu's Activities tab (specs/46-activities-tab.md): each section, and under it a row with
// a button for each thing to do, in a picker like the places' (specs/46-activities-tab.md#the-tab).
import type { activityAction } from '../gameplay/activity-action';
import type { ActivityRow, ActivitySection } from '../gameplay/activity-list';
import { activityIcon } from '../gameplay/icons';
import { Picker } from './picker';

/**
 * Fills `#panel-activities` from `sections`, calling `go` with a row when its button is
 * clicked. The rows' statuses, buttons and seasons are read again whenever the
 * menu opens, and by the returned refresh (when the season changes). Winter's rows get a ❄.
 */
export function fillActivitiesMenu(sections: readonly ActivitySection[], go: (row: ActivityRow, button: HTMLButtonElement) => void, action: (row: ActivityRow) => ReturnType<typeof activityAction>) {
  const panel = document.getElementById('panel-activities')!;
  const list = document.createElement('div');
  const picker = new Picker({ panel, title: 'Activities', searchLabel: 'Search activities', railLabel: 'Activity sections', list, primary: (row) => row.querySelector('button') });
  const updates: (() => void)[] = [];
  const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = '', className = '') => {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = className;
    parent.appendChild(el);
    return el;
  };
  for (const section of sections) {
    const block = document.createElement('section');
    block.className = 'picker-section';
    const heading = add(block, 'h3', section.title);
    heading.id = `activities-${section.id}`;
    block.setAttribute('aria-labelledby', heading.id);
    add(block, 'p', section.about, 'picker-about');
    picker.addSection(section.id, section.title, block, heading);
    const rows = add(block, 'ul');
    for (const row of section.rows) {
      const item = add(rows, 'li', '', 'picker-row activity-row');
      add(item, 'span', activityIcon(row.id, section.id), 'activity-icon').setAttribute('aria-hidden', 'true');
      const name = add(item, 'span', row.name, 'name');
      if (row.season === 'winter') {
        const flake = document.createElement('span');
        flake.className = 'winter-mark';
        flake.textContent = '❄ ';
        flake.setAttribute('aria-hidden', 'true');
        name.prepend(flake);
      } else if (row.season === 'autumn') {
        const mark = document.createElement('span');
        mark.className = 'autumn-mark';
        mark.setAttribute('aria-hidden', 'true');
        mark.innerHTML =
          '<svg class="leaf-icon" viewBox="0 0 16 16" width="13" height="13" focusable="false"><path fill="currentColor" d="M13.8 2.2C9.2 2.1 5.1 4.1 3.7 8.1c-.4 1.1-.4 2.2-.1 3.1L2 12.8l1.2 1.2 1.6-1.6c.9.3 2 .3 3.1-.1 4-1.4 6-5.5 5.9-10.1zM5.6 10.4c.7-1.7 2.5-3.8 5.2-5.2-1.8 1.9-3.3 3.7-4.2 5.4-.3.1-.7 0-1-.2z"/></svg> ';
        name.prepend(mark);
      }
      const status = add(item, 'span', '', 'status');
      picker.addRow(section.id, item, () => `${row.name} · ${section.title} · ${status.textContent}`);
      const button = add(item, 'button');
      button.type = 'button';
      button.addEventListener('click', () => go(row, button));
      updates.push(() => {
        const current = action(row);
        status.textContent = current.status;
        const label = current.label;
        button.hidden = label === null;
        button.textContent = label ?? '';
        button.setAttribute('aria-label', current.aria);
      });
    }
  }
  // A section with none of its rows listed goes too (the picker sees to it).
  const refresh = () => {
    updates.forEach((update) => update());
    picker.refresh();
  };
  refresh();
  const menu = document.getElementById('menu')!;
  new MutationObserver(() => {
    if (!menu.hidden) refresh();
  }).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
  document.getElementById('tab-activities')!.addEventListener('click', refresh);
  return refresh;
}
