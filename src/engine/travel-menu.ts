// The menu's three lists of places, each in its groups (specs/13-navigation.md#places): the
// fast-travel buttons, Start at, and Directions.
import { groupPlaces } from '../gameplay/travel';

/**
 * Fills `#places` with a button for each place under its group's name, and `#start-at` and
 * `#directions` with an option group for each. An option's value is the place's index in
 * `places`. `jump` is called with that index when its button is clicked.
 */
export function fillTravelMenus(places: readonly { name: string }[], marinas: readonly string[], jump: (index: number, button: HTMLButtonElement) => void) {
  const nav = document.getElementById('places')!;
  const startAt = document.getElementById('start-at') as HTMLSelectElement;
  // After the choices already there, so they stay at the top.
  const directions = document.getElementById('directions') as HTMLSelectElement;
  for (const [g, { group, places: members }] of groupPlaces(places, marinas).entries()) {
    const section = document.createElement('div');
    section.setAttribute('role', 'group');
    const heading = document.createElement('h3');
    heading.id = `places-group-${g}`;
    heading.textContent = group;
    section.setAttribute('aria-labelledby', heading.id);
    section.appendChild(heading);
    for (const { name, index } of members) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.addEventListener('click', () => jump(index, button));
      section.appendChild(button);
    }
    nav.appendChild(section);
    for (const select of [startAt, directions]) {
      const options = document.createElement('optgroup');
      options.label = group;
      for (const { name, index } of members) options.appendChild(new Option(name, String(index)));
      select.appendChild(options);
    }
  }
}
