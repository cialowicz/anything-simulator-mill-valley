// The menu's Activities tab (specs/46-activities-tab.md): each section, and under it a row with
// a button for each thing to do.
import type { ActivityRow, ActivitySection } from '../gameplay/activity-list';

/**
 * Fills `#panel-activities` from `sections`, calling `go` with a row when its button is
 * clicked. The rows' statuses, buttons and whether they're listed are read again whenever the
 * menu opens, and by the returned refresh (when the season changes). Winter's rows get a ❄.
 */
export function fillActivitiesMenu(sections: readonly ActivitySection[], go: (row: ActivityRow, button: HTMLButtonElement) => void) {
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
    const items: { row: (typeof section.rows)[number]; item: HTMLElement }[] = [];
    for (const row of section.rows) {
      const item = add(list, 'li');
      const name = add(item, 'span', row.name, 'name');
      if (row.winter) {
        const flake = document.createElement('span');
        flake.className = 'winter-mark';
        flake.textContent = '❄ ';
        flake.setAttribute('aria-hidden', 'true');
        name.prepend(flake);
      }
      items.push({ row, item });
      const status = add(item, 'span', '', 'status');
      const button = add(item, 'button');
      button.type = 'button';
      button.addEventListener('click', () => go(row, button));
      updates.push(() => {
        item.hidden = row.shown?.() === false;
        status.textContent = row.status();
        const label = row.button();
        button.hidden = label === null;
        button.textContent = label ?? '';
        button.setAttribute('aria-label', `${label}: ${row.name}`);
      });
    }
    // A section with none of its rows listed goes too.
    updates.push(() => (block.hidden = items.every(({ item }) => item.hidden)));
  }
  const refresh = () => updates.forEach((update) => update());
  refresh();
  const menu = document.getElementById('menu')!;
  new MutationObserver(() => {
    if (!menu.hidden) refresh();
  }).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
  document.getElementById('tab-activities')!.addEventListener('click', refresh);
  return refresh;
}
