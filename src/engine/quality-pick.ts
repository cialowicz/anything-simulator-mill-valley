// The graphics level, picked before playing on the first visit ever
// (specs/09-settings.md#picking-a-level-first): the toggle beside Play starts with nothing chosen,
// and Play, the how-to-play cards and Join game wait until something is.

/** What starts the game, or a lobby: every way in presses one of these (the rest press Play). */
const starts = '#play, #join, [data-start]';
const hint = 'High suits most computers, Medium phones and tablets.';

/** Call after the settings form is bound, so the toggle's chosen level is cleared, not set again. */
export function askForQuality(needed: boolean) {
  if (!needed) return;
  const toggle = document.getElementById('quality-toggle')!;
  const note = document.getElementById('quality-note')!;
  const radios = [...toggle.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  for (const radio of radios) radio.checked = false;
  note.textContent = `Pick one to start: ${hint}`;
  // Before any of their own listeners: a capture on the document comes first.
  const hold = (e: Event) => {
    if (!(e.target instanceof Element) || !e.target.closest(starts)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    note.textContent = `Pick a graphics level to start: ${hint}`;
    // Taken off and put back, so the nudge plays again on each press.
    for (const el of [toggle, note]) el.classList.remove('asking');
    void toggle.offsetWidth;
    for (const el of [toggle, note]) el.classList.add('asking');
    toggle.scrollIntoView({ block: 'nearest' });
    radios[0].focus({ preventScroll: true });
  };
  document.addEventListener('click', hold, true);
  toggle.addEventListener(
    'input',
    () => {
      document.removeEventListener('click', hold, true);
      note.textContent = '';
      for (const el of [toggle, note]) el.classList.remove('asking');
    },
    { once: true },
  );
}
