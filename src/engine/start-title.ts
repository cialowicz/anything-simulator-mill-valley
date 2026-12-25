// Shows a starting title over the game (specs/88-starting-titles.md). Its timing is the stylesheet's.
import type { StartTitle } from '../gameplay/start-title';

export function showStartTitle({ name, place }: StartTitle) {
  const panel = document.getElementById('start-title')!;
  panel.querySelector('strong')!.textContent = name;
  panel.querySelector('span')!.textContent = place;
  panel.onanimationend = (e) => {
    if (e.target === panel) panel.hidden = true;
  };
  // Off and on again, so one straight after another starts over.
  panel.hidden = true;
  void panel.offsetWidth;
  panel.hidden = false;
}
