// The Stories tab (specs/41-menus.md#stories): a card for each story, with its icon, a sentence
// about it, how far you've got and its button, which goes there as an Activities button does.
import type { activityAction } from '../gameplay/activity-action';
import type { ActivityRow, ActivitySection } from '../gameplay/activity-list';
import { activityIcon } from '../gameplay/icons';

/**
 * Fills `#story-cards` from the stories' section, calling `go` with a story when its button is
 * pressed. Returns `refresh()`, which brings the statuses and buttons up to date; it runs
 * whenever the menu opens.
 */
export function fillStoriesMenu(section: ActivitySection, go: (row: ActivityRow, button: HTMLButtonElement) => void, action: (row: ActivityRow) => ReturnType<typeof activityAction>) {
  const cards = document.getElementById('story-cards')!;
  const updates: (() => void)[] = [];
  for (const row of section.rows) {
    const card = document.createElement('article');
    card.className = 'story-card';
    const heading = document.createElement('h3');
    heading.id = `story-${row.id}`;
    card.setAttribute('aria-labelledby', heading.id);
    const icon = document.createElement('span');
    icon.className = 'story-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = activityIcon(row.id, section.id);
    heading.textContent = row.name;
    if (row.season === 'winter') {
      const flake = document.createElement('span');
      flake.className = 'winter-mark';
      flake.setAttribute('aria-hidden', 'true');
      flake.textContent = '❄ ';
      heading.prepend(flake);
    }
    const about = document.createElement('p');
    about.className = 'story-about';
    about.textContent = row.about ?? '';
    const status = document.createElement('p');
    status.className = 'story-status';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'story-go';
    button.addEventListener('click', () => go(row, button));
    card.append(icon, heading, about, status, button);
    cards.appendChild(card);
    updates.push(() => {
      const current = action(row);
      status.textContent = current.status;
      const label = current.label;
      button.hidden = label === null;
      button.textContent = label ?? '';
      button.setAttribute('aria-label', current.aria);
    });
  }
  const refresh = () => updates.forEach((update) => update());
  refresh();
  const menu = document.getElementById('menu')!;
  new MutationObserver(() => {
    if (!menu.hidden) refresh();
  }).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
  document.getElementById('tab-stories')!.addEventListener('click', refresh);
  return refresh;
}
