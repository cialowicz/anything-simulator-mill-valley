// The menu's Activities tab (specs/46-activities-tab.md): each section, and under it a row with
// a button for each thing to do.
import type { ActivityRow, ActivitySection } from '../gameplay/activity-list';

/**
 * Fills `#panel-activities` from `sections`, calling `go` with a row when its button is
 * clicked. The rows' statuses and buttons are read again whenever the menu opens.
 */
export function fillActivitiesMenu(sections: readonly ActivitySection[], go: (row: ActivityRow) => void) {
  const panel = document.getElementById('panel-activities')!;
  const updates: (() => void)[] = [];
  const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = '', className = '') => {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = className;
    parent.appendChild(el);
    return el;
  };
  for (const section of sections) {
    const block = add(panel, 'section');
    const heading = add(block, 'h3', section.title);
    heading.id = `activities-${section.id}`;
    block.setAttribute('aria-labelledby', heading.id);
    add(block, 'p', section.about);
    const list = add(block, 'ul');
    for (const row of section.rows) {
      const item = add(list, 'li');
      add(item, 'span', row.name, 'name');
      const status = add(item, 'span', '', 'status');
      const button = add(item, 'button');
      button.type = 'button';
      button.addEventListener('click', () => go(row));
      updates.push(() => {
        status.textContent = row.status();
        const label = row.button();
        button.hidden = label === null;
        button.textContent = label ?? '';
        button.setAttribute('aria-label', `${label}: ${row.name}`);
      });
    }
  }
  const refresh = () => updates.forEach((update) => update());
  refresh();
  const menu = document.getElementById('menu')!;
  new MutationObserver(() => {
    if (!menu.hidden) refresh();
  }).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
  document.getElementById('tab-activities')!.addEventListener('click', refresh);
}
