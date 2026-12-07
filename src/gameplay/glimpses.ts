// The T. rex glimpsed in the island storm's lightning (specs/45-mesozoic-mountain.md#glimpses):
// rare, out in the mist to one side and there for one flash, so it never seems to keep pace with you.
import type { Point } from '../world/map';

export const glimpseRules = {
  /** Glimpses in a storm, and seconds at least between them. */
  most: 3,
  gap: 45,
  /** How far off, m, out in the storm's mist but not lost in it, and how far to one side of the view, radians. */
  near: 60,
  far: 100,
  side: [0.3, 0.6] as [number, number],
  /** Not drawn within this of you; not stood within these of a road, or of the real T. rex, m. */
  hide: 40,
  road: 15,
  rex: 200,
};

export class Glimpses {
  private count = 0;
  private last = -Infinity;
  /** Where the one in this flash stands. */
  private at: Point | null = null;

  /** A new storm. */
  reset() {
    this.count = 0;
    this.last = -Infinity;
    this.at = null;
  }

  /**
   * Lightning at `time`, seen from `eye` looking along `facing` (flat): where a glimpse stands
   * in this flash, or null. `clear` says whether one may stand at a spot.
   */
  strike(time: number, eye: Point, facing: Point, random: () => number, clear: (x: number, z: number) => boolean): Point | null {
    const r = glimpseRules;
    if (this.count >= r.most || time - this.last < r.gap) return null;
    const side = (r.side[0] + random() * (r.side[1] - r.side[0])) * (random() < 0.5 ? -1 : 1);
    const a = Math.atan2(facing.x, facing.z) + side;
    const d = r.near + random() * (r.far - r.near);
    const spot = { x: eye.x + Math.sin(a) * d, z: eye.z + Math.cos(a) * d };
    if (!clear(spot.x, spot.z)) return null;
    this.count++;
    this.last = time;
    this.at = spot;
    return spot;
  }

  /** Whether to draw it now, with the flash this bright; when the flash is over, it's gone. */
  visible(eye: Point, flash: number) {
    if (flash <= 0) this.at = null;
    return this.at !== null && flash > 0.2 && Math.hypot(this.at.x - eye.x, this.at.z - eye.z) >= glimpseRules.hide;
  }
}
