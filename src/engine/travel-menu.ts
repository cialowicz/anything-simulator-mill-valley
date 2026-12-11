// The places in the menu (specs/13-navigation.md#places): the place picker on the Play tab
// (Travel when paused), and the Directions list under it, both in their groups.
import { placeIcon } from '../gameplay/icons';
import { groupPlaces, placeSearchText } from '../gameplay/travel';
import { Picker } from './picker';

/** What the rows do. */
export interface TravelActions {
  /** A place's row was pressed: jump there, or before playing, start there. */
  pick(index: number, button: HTMLButtonElement): void;
  /** A place's signpost was pressed: Directions now leads there. */
  route(index: number): void;
}

const signpost =
  '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><path d="M9 2h2v2h4.5l2.5 2.5L15.5 9H11v9H9V9H4.5L2 6.5 4.5 4H9z" fill="currentColor"/></svg>';

/**
 * Fills the Play tab with the place picker and `#directions` with an option group for each
 * group of places. An option's value is the place's index in `places`, as is what `actions` are
 * called with.
 */
export function fillTravelMenus(places: readonly { name: string }[], marinas: readonly string[], actions: TravelActions) {
  const panel = document.getElementById('panel-locations')!;
  const directions = document.getElementById('directions') as HTMLSelectElement;
  const list = document.createElement('nav');
  list.id = 'places';
  list.setAttribute('aria-label', 'Fast travel');
  const picker = new Picker({ panel, title: 'Fast travel', searchLabel: 'Search places', railLabel: 'Place groups', list, primary: (row) => row.querySelector<HTMLButtonElement>('.place-go') });
  const rows: { index: number; go: HTMLButtonElement; route: HTMLButtonElement }[] = [];
  for (const [g, { group, places: members }] of groupPlaces(places, marinas).entries()) {
    const section = document.createElement('div');
    section.setAttribute('role', 'group');
    section.className = 'picker-section';
    const heading = document.createElement('h3');
    heading.id = `places-group-${g}`;
    heading.textContent = group;
    section.setAttribute('aria-labelledby', heading.id);
    section.appendChild(heading);
    picker.addSection(`group-${g}`, group, section, heading);
    for (const { name, index } of members) {
      const row = document.createElement('div');
      row.className = 'picker-row place-row';
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'place-go';
      go.id = `place-${index}`;
      go.textContent = name;
      go.addEventListener('click', () => actions.pick(index, go));
      const route = document.createElement('button');
      route.type = 'button';
      route.className = 'place-route';
      route.innerHTML = signpost;
      route.setAttribute('aria-label', 'Show the way');
      route.setAttribute('aria-describedby', go.id);
      route.setAttribute('aria-pressed', 'false');
      route.title = `Show the way to ${name}`;
      route.addEventListener('click', () => actions.route(index));
      // The icon lies over the button's start, so pressing it presses the row, and it stays out
      // of the button's name.
      const icon = document.createElement('span');
      icon.className = 'place-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = placeIcon(name, group);
      row.append(icon, go, route);
      section.appendChild(row);
      picker.addRow(`group-${g}`, row, () => placeSearchText(name, group));
      rows.push({ index, go, route });
    }
    const options = document.createElement('optgroup');
    options.label = group;
    for (const { name, index } of members) options.appendChild(new Option(name, String(index)));
    directions.appendChild(options);
  }
  picker.refresh();
  /** Lights the signpost of the place Directions leads to, if it's a place. */
  const showRoute = () => {
    for (const { index, route } of rows) route.setAttribute('aria-pressed', String(directions.value === String(index)));
  };
  directions.addEventListener('input', showRoute);
  directions.addEventListener('change', showRoute);
  let paused = false;
  let start = -1;
  /** The row of where you start is marked, before playing only. */
  const showStart = () => {
    for (const row of rows) {
      if (!paused && row.index === start) row.go.setAttribute('aria-current', 'location');
      else row.go.removeAttribute('aria-current');
    }
  };
  return {
    picker,
    showRoute,
    /** Before playing it picks where you start; paused, it jumps (specs/13-navigation.md#where-you-start). */
    setPaused(now: boolean) {
      paused = now;
      const title = paused ? 'Fast travel' : 'Where to start';
      picker.title.textContent = title;
      list.setAttribute('aria-label', title);
      showStart();
    },
    /** Marks the row of where you start, until you've played. */
    markStart(index: number) {
      start = index;
      showStart();
    },
    /** Why fast travel isn't allowed, '' for no reason given, or null where it is: the rows can't be pressed meanwhile. */
    setBlocked(why: string | null) {
      picker.notice.hidden = why === null;
      picker.notice.textContent = why === null ? '' : `No fast travel right now · ${why || 'Not while you’re knocked out'}`;
      for (const { go } of rows) go.disabled = why !== null;
    },
  };
}
