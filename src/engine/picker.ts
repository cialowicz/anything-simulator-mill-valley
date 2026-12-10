// The menu's pickers (specs/13-navigation.md#the-place-picker, specs/46-activities-tab.md#the-tab):
// a title, a search box, a column of sections with how many rows each lists, and one list of
// every row, scrolling by itself, each section under a heading that stays at its top.
import { matchesSearch } from '../gameplay/search';

/** What a picker is made with. */
export interface PickerOptions {
  /** The tab panel it goes in, before anything already there. */
  panel: HTMLElement;
  title: string;
  /** The search box's name and placeholder: "Search places". */
  searchLabel: string;
  /** The column of sections' name, for screen readers: "Place groups". */
  railLabel: string;
  /** The list to fill with sections, made by the caller (its tag, id and name are the caller's). */
  list: HTMLElement;
  /** The row's button that Enter in the search box presses, when it's there to press. */
  primary: (row: HTMLElement) => HTMLButtonElement | null;
}

interface Section {
  id: string;
  element: HTMLElement;
  heading: HTMLElement;
  rail: HTMLButtonElement;
  count: HTMLElement;
  rows: { element: HTMLElement; text: () => string }[];
}

export class Picker {
  readonly root: HTMLElement;
  readonly title: HTMLElement;
  readonly search: HTMLInputElement;
  readonly notice: HTMLElement;
  readonly list: HTMLElement;
  private readonly rail: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly sections: Section[] = [];
  private current: Section | null = null;
  /** The section last picked in the column, kept lit while the list can't scroll it any higher. */
  private chosen: Section | null = null;

  constructor(private readonly options: PickerOptions) {
    const { panel, title, searchLabel, railLabel, list } = options;
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement, text = '') => {
      const el = document.createElement(tag);
      el.className = className;
      if (text) el.textContent = text;
      parent.appendChild(el);
      return el;
    };
    this.root = document.createElement('div');
    this.root.className = 'picker';
    panel.prepend(this.root);
    this.title = make('h2', 'picker-title', this.root, title);
    const searchRow = make('div', 'picker-search', this.root);
    searchRow.innerHTML =
      '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="8.5" cy="8.5" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M13 13l5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    this.search = make('input', '', searchRow);
    this.search.type = 'search';
    this.search.placeholder = searchLabel;
    this.search.setAttribute('aria-label', searchLabel);
    this.search.autocomplete = 'off';
    this.search.spellcheck = false;
    this.search.enterKeyHint = 'go';
    this.notice = make('p', 'picker-notice', this.root);
    this.notice.setAttribute('role', 'status');
    this.notice.hidden = true;
    const body = make('div', 'picker-body', this.root);
    this.rail = make('nav', 'picker-rail', body);
    this.rail.setAttribute('aria-label', railLabel);
    list.classList.add('picker-list');
    body.appendChild(list);
    this.list = list;
    this.empty = make('p', 'picker-empty', list);
    this.empty.hidden = true;

    this.search.addEventListener('input', () => {
      this.refresh();
      list.scrollTop = 0;
      this.spy();
    });
    this.search.addEventListener('keydown', (e) => {
      // The game's keys stay out of it.
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        this.first()?.click();
      } else if (e.key === 'Escape' && this.search.value) {
        e.preventDefault();
        this.search.value = '';
        this.refresh();
      }
    });
    list.addEventListener('scroll', () => this.spy(), { passive: true });
    // Hidden (another tab open), the list has no layout to go by: look again once it's shown.
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.spy()).observe(list);
    // Typing on the tab, outside a field, starts a search with it.
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || !/[\p{L}\p{N}]/u.test(e.key)) return;
      if (!this.root.isConnected || this.root.offsetParent === null) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      this.search.focus();
      this.search.value += e.key;
      this.search.dispatchEvent(new Event('input'));
    });
  }

  /** A section under `label`, its heading `heading` already in `element`, appended to the list. */
  addSection(id: string, label: string, element: HTMLElement, heading: HTMLElement) {
    this.list.insertBefore(element, this.empty);
    heading.classList.add('picker-heading');
    const rail = document.createElement('button');
    rail.type = 'button';
    rail.className = 'picker-rail-item';
    rail.dataset.section = id;
    const name = document.createElement('span');
    name.className = 'picker-rail-name';
    name.textContent = label;
    const count = document.createElement('span');
    count.className = 'picker-count';
    rail.append(name, count);
    this.rail.appendChild(rail);
    const section: Section = { id, element, heading, rail, count, rows: [] };
    rail.addEventListener('click', () => this.show(id));
    this.sections.push(section);
    return section;
  }

  /** A row of section `id`, found by search in what `text` says. */
  addRow(id: string, element: HTMLElement, text: () => string) {
    this.sections.find((s) => s.id === id)!.rows.push({ element, text });
  }

  /**
   * Applies the search and the rows the caller has hidden: a section with no row left goes, and
   * the counts say how many are left.
   */
  refresh() {
    const query = this.search.value;
    let any = false;
    for (const section of this.sections) {
      let left = 0;
      for (const row of section.rows) {
        const found = matchesSearch(query, row.text());
        row.element.classList.toggle('picker-filtered', !found);
        if (found && !row.element.hidden) left++;
      }
      section.element.hidden = left === 0;
      section.rail.hidden = left === 0;
      section.count.textContent = String(left);
      section.rail.setAttribute('aria-label', `${section.rail.firstChild!.textContent}, ${left}`);
      any ||= left > 0;
    }
    this.empty.hidden = any;
    this.empty.textContent = any ? '' : `Nothing matches “${query.trim()}”`;
    this.spy();
  }

  /** Scrolls the list to section `id`'s heading and lights it. */
  show(id: string) {
    const section = this.sections.find((s) => s.id === id);
    if (!section || section.element.hidden) return;
    this.list.scrollTop = section.element.offsetTop;
    this.chosen = section;
    this.light(section);
  }

  /** Puts the focus in the search box, unless this is a touch screen, where it would bring up the keyboard. */
  focusSearch() {
    if (matchMedia('(hover: none)').matches) return;
    this.search.focus();
  }

  /** The first row's button left, enabled and shown, for Enter. */
  private first() {
    for (const section of this.sections) {
      if (section.element.hidden) continue;
      for (const { element } of section.rows) {
        if (element.hidden || element.classList.contains('picker-filtered')) continue;
        const button = this.options.primary(element);
        if (button && !button.hidden && !button.disabled) return button;
      }
    }
    return null;
  }

  /** Lights the section at the top of the list. */
  private spy() {
    const shown = this.sections.filter((s) => !s.element.hidden);
    if (shown.length === 0) return this.light(null);
    // Hidden, every section is at 0: nothing to tell from that.
    if (this.list.clientHeight === 0) return;
    const top = this.list.scrollTop;
    let at = shown[0];
    for (const s of shown) if (s.element.offsetTop <= top + 4) at = s;
    // At the bottom the last sections can't reach the top: the one picked last stays lit if its
    // heading is in view, or else the last one is (unless the list doesn't scroll at all).
    const bottom = top + this.list.clientHeight >= this.list.scrollHeight - 2;
    if (bottom && this.chosen && !this.chosen.element.hidden && this.chosen.element.offsetTop >= top) at = this.chosen;
    else if (bottom && top > 0) at = shown[shown.length - 1];
    else if (!bottom) this.chosen = null;
    this.light(at);
  }

  private light(section: Section | null) {
    if (section === this.current) return;
    this.current = section;
    for (const s of this.sections) {
      if (s === section) s.rail.setAttribute('aria-current', 'true');
      else s.rail.removeAttribute('aria-current');
    }
    // As chips in a row, the lit one is scrolled into the row's view.
    const rail = this.rail;
    if (section && rail.scrollWidth > rail.clientWidth) {
      const chip = section.rail;
      if (chip.offsetLeft < rail.scrollLeft) rail.scrollLeft = chip.offsetLeft - 8;
      else if (chip.offsetLeft + chip.offsetWidth > rail.scrollLeft + rail.clientWidth) rail.scrollLeft = chip.offsetLeft + chip.offsetWidth - rail.clientWidth + 8;
    }
  }
}
