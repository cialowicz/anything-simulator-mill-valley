// The Stories tab's greeting and New story (specs/41-menus.md#stories): a first visit opens the
// menu on Stories with New here?, and New story starts the main story over (the host's to do in
// co-op, for everyone).
import { firstVisit, welcome } from '../gameplay/first-run';
import type { Simulation } from '../gameplay/simulation';
import type { Story } from '../gameplay/story';
import type { LobbyClient } from '../net/client';
import { firstTab } from './menu-tabs';
import type { browserStorage } from './settings-panel';

export function bindStoryButtons(storage: ReturnType<typeof browserStorage>, story: Story, game: Simulation, client: () => LobbyClient | null) {
  const fresh = firstVisit(storage, story.progress.step);
  const greeting = document.getElementById('start-prompt')!;
  greeting.hidden = !fresh;
  // Pressing Play or a story's button: no longer greeted as new. The greeting is for starting.
  const welcomed = () => {
    welcome(storage);
    greeting.hidden = true;
  };
  document.getElementById('play')!.addEventListener('click', welcomed);
  // The cards are made later, with the menus: a press on any card's button counts.
  document.getElementById('story-cards')!.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('.story-go')) welcomed();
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
  /** Opens the menu on its first tab: call once the tabs are bound. */
  return () => document.getElementById(`tab-${firstTab(fresh)}`)!.click();
}
