// Focus put on a button for the keyboard's sake when a menu or panel opens
// (specs/41-menus.md#the-pause-menu): Enter presses it, but no focus ring is drawn around it
// until you move the focus yourself, as Tab back to it does.

/** Focuses `el` without drawing its focus ring, until it loses the focus. */
export function quietFocus(el: HTMLElement | null) {
  if (!el) return;
  el.classList.add('quiet-focus');
  el.addEventListener('blur', () => el.classList.remove('quiet-focus'), { once: true });
  el.focus({ preventScroll: true });
}
