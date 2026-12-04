// The close trees (specs/23-parks-and-trees.md#close-trees): the trees near the camera that
// get fuller crowns on High. The set is gathered for a margin around a spot and gathered again
// once the camera has moved part of that margin, so it always holds every tree within the
// radius; the graphics chip then draws each tree in one form or the other by its distance.

export const closeTreeRules = {
  /** How far the camera moves before the set is gathered again, in meters. */
  regather: 20,
  /** Trees within this many meters of the camera get fuller crowns. */
  radius: (radius: number) => radius,
  /** The set reaches this far around where it was gathered: the radius plus twice the move. */
  gather: (radius: number) => (radius > 0 ? radius + 2 * 20 : 0),
};

export class CloseTreeSet {
  /** Where the set was last gathered, and for what radius. */
  at: { x: number; z: number; radius: number } | null = null;

  /** Whether to gather again for a camera at (x, z): never gathered, moved too far, a new radius, or `changed` (a tree fell or stood). */
  due(x: number, z: number, radius: number, changed = false) {
    const at = this.at;
    return changed || !at || at.radius !== radius || Math.hypot(x - at.x, z - at.z) > closeTreeRules.regather;
  }

  /** The trees to draw close around (x, z), from `within` (a box query); remembers the spot. */
  gather<T extends { x: number; z: number }>(within: (minX: number, minZ: number, maxX: number, maxZ: number) => Iterable<T>, x: number, z: number, radius: number) {
    this.at = { x, z, radius };
    const g = closeTreeRules.gather(radius),
      out: T[] = [];
    if (g > 0) for (const t of within(x - g, z - g, x + g, z + g)) if (Math.hypot(t.x - x, t.z - z) <= g) out.push(t);
    return out;
  }

  /** Forgets the set, so the next frame gathers it again (a graphics reset). */
  reset() {
    this.at = null;
  }
}
