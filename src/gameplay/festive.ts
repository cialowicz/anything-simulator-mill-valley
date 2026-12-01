// Festive towns in winter (specs/48-seasons.md#festive-towns): where the trees stand and when
// their lights shine. Mill Valley's fir in the Depot plaza, Tiburon's on Shoreline Park's green,
// and lights wound up Lytton Square's redwoods.
import type { Point } from '../world/map';
import { landmarkTrees } from '../world/map';
import { holidayShare } from './night-lights';
import type { Season } from './seasons';

export const festiveRules = {
  trees: [
    { name: "Mill Valley's tree", at: { x: 13, z: 64 } as Point, height: 12 },
    { name: "Tiburon's tree", at: { x: 8150, z: 3715 } as Point, height: 10 },
  ],
  /** Lytton Square's redwoods carry warm white lights up to this high (m). */
  redwoodLights: 12,
  colors: [0xff3b30, 0x34c759, 0x3d7bff, 0xffcc00, 0xff7ad9, 0xffffff],
  warm: 0xffd98a,
};

/** The redwoods in Lytton Square's divider that carry lights in winter. */
export const litRedwoods = (): Point[] => landmarkTrees.map((t) => ({ x: t.x, z: t.z }));

/** Whether the trees stand, and whether their lights are on: in winter, from the half hour before sunset until midnight. */
export function festiveLights(season: Season, hour: number) {
  const winter = season === 'winter';
  return { trees: winter, lit: winter && holidayShare(hour, season) > 0 && (hour >= 12 || hour < 0.01) };
}
