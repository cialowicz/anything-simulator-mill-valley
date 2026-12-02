// The menu's story buttons: the first visit's choice of how to start, for someone who hasn't begun
// the story (specs/41-menus.md#the-first-visit), and starting the story over (the host's to do in
// co-op, for everyone).
import { firstVisit, welcome } from '../gameplay/first-run';
import type { Simulation } from '../gameplay/simulation';
import type { Story } from '../gameplay/story';
import type { LobbyClient } from '../net/client';
import type { browserStorage } from './settings-panel';

export function bindStoryButtons(storage: ReturnType<typeof browserStorage>, story: Story, game: Simulation, client: () => LobbyClient | null) {
  const firstRun = document.getElementById('first-run')!;
  firstRun.hidden = !firstVisit(storage, story.progress.step);
  const welcomed = () => {
    welcome(storage);
    firstRun.hidden = true;
  };
  document.getElementById('play')!.addEventListener('click', welcomed);
  for (const button of firstRun.querySelectorAll<HTMLButtonElement>('[data-start]'))
    button.addEventListener('click', () => {
      const start = button.dataset.start;
      welcomed();
      if (start === 'jobs') return document.getElementById('tab-activities')!.click();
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
