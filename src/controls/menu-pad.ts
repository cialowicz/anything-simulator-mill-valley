// Moving about the menus and panels with a gamepad (specs/87-gamepad.md#menus): the D-pad or the
// left stick to the nearest button that way, A to press it, B to close. It works on whatever panel
// is on top, by its buttons on the screen, so a new panel needs nothing said here but its place.
import { nearestWay, padRules, type Way } from './pad-layout';

/** The panels over the game, whichever is open: the first here that shows is on top. */
const panels = ['#dialogue', '#creator', '#garage', '#rescue-board', '#dipsea-board', '#journal', '#lobby', '#menu'];
const pressable = 'button, a[href], input:not([type=hidden]):not([type=file]), select, summary, [role=button], [tabindex="0"]';

const showing = (e: Element | null): e is HTMLElement => e instanceof HTMLElement && !e.hidden && e.getClientRects().length > 0;

/** The panel on top, or null with none open. */
export function topPanel(): HTMLElement | null {
  // A dialog opened over the game is above every panel; the last opened, above the others.
  const dialogs = [...document.querySelectorAll<HTMLElement>('dialog[open]')];
  if (dialogs.length) return dialogs[dialogs.length - 1];
  for (const id of panels) {
    const panel = document.querySelector(id);
    if (showing(panel)) return panel;
  }
  return null;
}

export const mapOpen = () => showing(document.getElementById('bigmap'));

const key = (code: string, name = code) =>
  (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { code, key: name, bubbles: true, cancelable: true }));

/** The buttons in `panel` that can be pressed, on the screen or scrolled off it. */
const choices = (panel: HTMLElement) =>
  [...panel.querySelectorAll<HTMLElement>(pressable)].filter(
    // A tab list's other tabs are out of the Tab order but can still be moved to.
    (e) => showing(e) && !(e as HTMLButtonElement).disabled && getComputedStyle(e).visibility !== 'hidden',
  );

/** Where it is on the screen: a radio button or a box to tick by its whole label. */
const boxOf = (e: HTMLElement) => ((e instanceof HTMLInputElement && e.closest('label')) || e).getBoundingClientRect();

function focus(e: HTMLElement) {
  e.focus({ preventScroll: true });
  e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

const arrow: Record<Way, string> = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

/** Moves the focus `way`, or changes a slider or a list by one. */
export function menuMove(way: Way) {
  if (mapOpen()) return void key(arrow[way]);
  const panel = topPanel();
  if (!panel) return;
  const at = document.activeElement as HTMLElement | null;
  const step = way === 'right' ? 1 : way === 'left' ? -1 : 0;
  if (step && at && panel.contains(at)) {
    if (at instanceof HTMLSelectElement) {
      const next = at.selectedIndex + step;
      if (next < 0 || next >= at.options.length) return;
      at.selectedIndex = next;
      return changed(at);
    }
    if (at instanceof HTMLInputElement && at.type === 'range') {
      if (step > 0) at.stepUp();
      else at.stepDown();
      return changed(at);
    }
  }
  const list = choices(panel);
  if (!list.length) return;
  const from = at ? list.indexOf(at) : -1;
  if (from < 0) return focus(list[0]);
  const next = nearestWay(list.map(boxOf), from, way);
  if (next !== null) focus(list[next]);
}

function changed(e: HTMLElement) {
  e.dispatchEvent(new Event('input', { bubbles: true }));
  e.dispatchEvent(new Event('change', { bubbles: true }));
}

/** A: presses what has the focus, or with nothing focused, moves to the first button. */
export function menuPress() {
  const panel = topPanel();
  if (!panel) return;
  const at = document.activeElement as HTMLElement | null;
  if (!at || !panel.contains(at) || at === panel) {
    const [first] = choices(panel);
    if (first) focus(first);
    return;
  }
  if (at instanceof HTMLSelectElement || (at instanceof HTMLInputElement && at.type === 'range')) return menuMove('right');
  at.click();
}

/** B: closes the panel on top. False in the menu itself, which only the game can leave. */
export function menuBack(): boolean {
  if (mapOpen()) {
    key('Escape');
    return true;
  }
  const panel = topPanel();
  if (!panel || panel.id === 'menu') return false;
  if (panel instanceof HTMLDialogElement) {
    // As a browser's Esc does.
    if (panel.dispatchEvent(new Event('cancel', { cancelable: true })) && panel.open) panel.close();
  } else {
    key('Escape');
    // Panels that only close by a button of theirs.
    if (showing(panel)) panel.querySelector<HTMLElement>('[id$="-done"], [id$="-close"], [id$="-back"]')?.click();
  }
  return true;
}

/** LB and RB: the tab before or after, where the panel has tabs. */
export function menuTab(step: number) {
  const tabs = [...(topPanel()?.querySelectorAll<HTMLElement>('[role=tab]') ?? [])].filter(showing);
  if (!tabs.length) return;
  const at = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
  const next = tabs[(at + step + tabs.length) % tabs.length];
  next.click();
  focus(next);
}

/** The right stick: scrolls what has the focus, or the panel. */
export function menuScroll(push: number, dt: number) {
  if (!push || mapOpen()) return;
  const panel = topPanel();
  const at = document.activeElement;
  for (let e: Element | null = at && panel?.contains(at) ? at : panel; e; e = e.parentElement) {
    const flow = getComputedStyle(e).overflowY;
    if (e.scrollHeight > e.clientHeight + 1 && (flow === 'auto' || flow === 'scroll')) {
      e.scrollTop += push * padRules.scroll * dt;
      return;
    }
  }
}

/** The triggers zoom the big map. */
export function mapZoom(step: number) {
  if (mapOpen()) key(step > 0 ? 'Equal' : 'Minus');
}
