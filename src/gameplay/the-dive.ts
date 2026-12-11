// The Dive, the second act's sixth mission (specs/49-the-tide-things.md#the-dive): three pods on
// the bay floor at the mouth of Horseshoe Cove, popped by swimming into them, and Dee riding along
// to hold the boat. The pods are run by the story's world: on the device alone, on the server for
// a party, from everyone's position.
import type { StateRule } from '../net/shared-state';
import { held } from './blackout';
import { Ride, type RideView } from './rides';
import type { Place, Progress } from './story';
import type { StoryWorldEvent } from './story-world';

/** Co-op: who Dee rides with (a player's id, '' nobody), free to take, let go of only by them. */
export const deeState = (): Record<string, StateRule> => ({ 'story:dee': { initial: '', allow: held('story:dee') } });

export const diveRules = {
  /** A pod pops with someone this close to its middle, m. */
  touch: 2,
  /** The spot's message comes this close to a pod, m. */
  spot: 60,
  /** Dee gets into a boat with a free seat this close to where she stands, m. */
  board: 30,
  /** Placing them: the water's depth over the floor, m; the gap between pods, m; how far from a moored boat, m; how far from the marina, m. */
  depth: [4, 8] as [number, number],
  gap: [12, 20] as [number, number],
  boats: 40,
  reach: 600,
  /** How high a pod's middle sits over the floor, m, and how big it's drawn (the nest's pods are 2.1 m high). */
  rise: 0.7,
  scale: 0.7,
};

/** Where The Dive is played: the pods on the floor, Dee's spot on the dock, and where a knockout wakes you. */
export interface DiveMap {
  pods: (Place & { y: number })[];
  dee: Place & { yaw: number };
  wake: Place & { yaw: number };
}

export const diveLines = {
  popped: (n: number, of: number) => `Pod popped · ${n} / ${of}`,
  done: 'All three pods popped! Far out past the Golden Gate, something huge is stirring…',
  joined: "Dee: Off to Fort Baker! I'll hold the boat while you dive.",
  spot: 'This is the spot! Over the side, dive down and swim into the pods. Come up for air!',
  wake: 'You come to on the dock at Horseshoe Cove. Catch your breath and dive again!',
};

/** Someone in the water (or anywhere): a position with its height. */
export type Diver = Place & { y?: number };

export class TheDive {
  /** Popped here, before the saved progress catches up. */
  private popped = new Set<number>();

  constructor(private readonly map: DiveMap) {}

  /** On The Dive. */
  step(players: readonly Diver[], progress: Progress, out: StoryWorldEvent[]) {
    // Dee's briefing starts the dive: till then the pods aren't there to pop.
    if (!progress.rallied) return this.end();
    const pods = this.map.pods;
    const done = new Set([...(progress.pods ?? []), ...this.popped]);
    for (let i = 0; i < pods.length; i++) {
      const p = pods[i];
      if (done.has(i) || !players.some((a) => a.y !== undefined && Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z) <= diveRules.touch)) continue;
      done.add(i);
      this.popped.add(i);
      if (done.size < pods.length) out.push({ news: diveLines.popped(done.size, pods.length), popped: i });
      else out.push({ news: diveLines.done, popped: i, advance: 'mother' });
    }
  }

  /** Off The Dive, or reset: the next dive starts from the saved progress. */
  end() {
    this.popped.clear();
  }
}

/** Dee, holding the boat on The Dive: boats only, and she doesn't shoot. */
export class DeeRide extends Ride {
  constructor() {
    super(diveRules.board);
  }

  step(v: RideView) {
    return this.board(v);
  }
}
