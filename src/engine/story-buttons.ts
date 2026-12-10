// The menu's story buttons: how to play, asked on every start (specs/41-menus.md#how-to-play),
// and starting the story over (the host's to do in co-op, for everyone).
import { howToPlay, welcome } from '../gameplay/first-run';
import type { Simulation } from '../gameplay/simulation';
import type { Story } from '../gameplay/story';
import type { LobbyClient } from '../net/client';
import type { browserStorage } from './settings-panel';

export function bindStoryButtons(storage: ReturnType<typeof browserStorage>, story: Story, game: Simulation, client: () => LobbyClient | null) {
  const choices = document.getElementById('start-choices')!;
  const { prompt, story: storyCard } = howToPlay(storage, story.progress.step);
  document.getElementById('start-prompt')!.textContent = prompt;
  const storyButton = choices.querySelector<HTMLButtonElement>('[data-start="story"]')!;
  storyButton.firstChild!.textContent = storyCard.label + ' ';
  storyButton.querySelector('small')!.textContent = storyCard.note;
  // Pressing Play or any choice: no longer greeted as new. The choices go with the start menu
  // (the pause menu hides them, style.css).
  document.getElementById('play')!.addEventListener('click', () => welcome(storage));
  for (const button of choices.querySelectorAll<HTMLButtonElement>('[data-start]'))
    button.addEventListener('click', () => {
      const start = button.dataset.start;
      welcome(storage);
      if (start === 'jobs') {
        // The Activities tab, its list at the jobs (specs/41-menus.md#how-to-play).
        document.getElementById('tab-activities')!.click();
        document.querySelector<HTMLButtonElement>('#panel-activities .picker-rail-item[data-section="jobs"]')?.click();
        return;
      }
      // Exploring: no directions to the story's next step.
      const directions = document.getElementById('directions') as HTMLSelectElement;
      directions.value = start === 'explore' ? 'off' : 'auto';
      directions.dispatchEvent(new Event('input'));
      document.getElementById('play')!.click();
    });
  document.getElementById('new-story')!.addEventListener('click', () => {
    // In co-op the party's story is the host's to restart, for everyone.
    if (story.inParty) {
      const party = client();
      if (!party?.host) return game.message('Only the host can do that', 2.5);
      if (confirm("Start the party's story over, for everyone?")) party.send({ t: 'restart' });
      return;
    }
    if (confirm('Start the story over? Your missions and items start again; your discoveries and golden acorns stay.')) story.reset();
  });
}
