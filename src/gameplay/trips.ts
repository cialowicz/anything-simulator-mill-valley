// Skipping a dull drive (specs/22-story.md#skipping-a-dull-drive): when the story's next stop is
// far off with nothing on the way, a cut to black takes you there. Never on a drive with an
// ambush on it, nor where the trip is the mission.
import type { CharacterId, Place, Progress, StoryMap } from './story';
import { storyTeller } from './dialogue';

export const tripRules = {
  /** The next stop is farther than this as the crow flies, m: about 2 miles by road. */
  far: 2000,
};

/** A trip that can be skipped: the title on the black, and where it goes. */
export interface Trip {
  title: string;
  to: Place;
}

const stops: Record<CharacterId, string> = {
  mayor: 'Lytton Square',
  scientist: 'The library',
  mechanic: 'Dee’s garage',
  coach: 'Tam Valley Elementary',
  ranger: 'Old Railroad Grade',
  pilot: 'Richardson Bay Airfield',
};
const dock = 'Schoonmaker Point Marina';

/** The next stop with nothing on the way there, and its name; null while the mission is where you are, or on the road. */
function nextStop(p: Progress, map: StoryMap, placeOf: (id: CharacterId) => Place, samples: number): { name: string; to: Place } | null {
  const who = storyTeller[p.step];
  const teller = () => (who ? { name: p.step === 'dive' ? dock : stops[who], to: placeOf(who) } : null);
  switch (p.step) {
    case 'report':
    case 'home':
    case 'sea':
    case 'homecoming':
      return teller();
    case 'samples':
      return p.items.goo >= samples ? teller() : null;
    case 'glow':
    case 'dive':
      return p.rallied ? null : teller();
    case 'pools': {
      if (!p.rallied) return teller();
      const eggs = map.pools.eggs.find((_, i) => !p.eggs?.includes(i));
      return eggs ? { name: 'Muir Beach', to: eggs } : null;
    }
    case 'boat':
      return p.rallied ? { name: dock, to: map.bay.kai } : teller();
    case 'mother':
      if (!p.rallied) return teller();
      // Her last stand is off the shore, where a knockout wakes you too.
      return (p.tide ?? 0) >= 2 ? { name: 'Bayfront Park', to: map.mother.shore } : { name: dock, to: map.bay.kai };
    default:
      return null;
  }
}

/** The trip to skip from `me`, or null with the next stop near or something on the way. */
export function tripFrom(me: Place, p: Progress, map: StoryMap, placeOf: (id: CharacterId) => Place, samples: number): Trip | null {
  const stop = nextStop(p, map, placeOf, samples);
  if (!stop || Math.hypot(stop.to.x - me.x, stop.to.z - me.z) <= tripRules.far) return null;
  return { title: `A little later · ${stop.name}`, to: { x: stop.to.x, z: stop.to.z } };
}
