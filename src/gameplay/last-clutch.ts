// The Last Clutch (specs/55-muir-woods.md#the-last-clutch): after Tide Pools, one egg cluster the
// sea carried up Redwood Creek, half sunk in the gravel past Bridge 2. An optional side
// encounter: nothing comes to fight for it, and smashing it is kept in the story's progress.
// Run by the story's world: on the device alone, on the server for a party.
import type { Monsters } from './monsters';
import type { Place, Progress } from './story';
import { stepIds } from './story-steps';
import type { StoryWorldEvent } from './story-world';

export const clutchRules = {
  /** The cluster is out while anyone is this close, m, and goes with nobody within `gone`. */
  appear: 400,
  gone: 600,
  /** Its column of light shows this far off, m, from dusk to dawn. */
  seen: 600,
};

export const clutchLines = {
  smashed: 'The glow is out. Ranger Ash will want to hear about this.',
  journal: 'The Last Clutch: one cluster had drifted up Redwood Creek. Smashed.',
};

/** The cluster's monster tag. */
export const lastClutchTag = 'woods:clutch';

/** Whether Tide Pools is done, so the cluster can be up the creek. */
export const afterTidePools = (step: Progress['step']) => stepIds.indexOf(step) > stepIds.indexOf('pools');

/** How it stands: not yet (before Tide Pools is done), out in the creek, or smashed. */
export type ClutchState = 'later' | 'out' | 'smashed';

export function clutchState(progress: Progress, place: Place | null | undefined): ClutchState {
  if (!place || !afterTidePools(progress.step)) return 'later';
  return progress.clutch ? 'smashed' : 'out';
}

export class LastClutch {
  private out = false;

  constructor(
    private readonly place: Place | null,
    private readonly monsters: Monsters,
  ) {}

  /** `smashed`: whether the cluster was defeated since the last step. */
  step(near: (p: Place, r: number) => boolean, progress: Progress, smashed: boolean, out: StoryWorldEvent[]) {
    if (smashed && clutchState(progress, this.place) === 'out') {
      out.push({ news: clutchLines.smashed, clutch: true });
      this.out = false;
      return;
    }
    const c = this.place;
    if (!c || clutchState(progress, c) !== 'out') return this.end();
    if (!this.out) {
      if (!near(c, clutchRules.appear)) return;
      this.out = true;
      const [m] = this.monsters.addGroup('clutch', c.x, c.z, 1);
      m.tag = lastClutchTag;
    } else if (!near(c, clutchRules.gone)) this.end();
  }

  end() {
    this.monsters.removeTagged(lastClutchTag);
    this.out = false;
  }
}
