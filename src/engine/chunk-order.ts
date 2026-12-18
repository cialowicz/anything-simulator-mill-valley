// The chunks the scenery looks at each frame, nearest the camera first, so the little building
// done each frame goes where it shows most. Only chunks within reach of anything that changes
// with distance are held: walking all ~5,950 every frame cost about a millisecond for nothing
// (docs/performance-findings-2026-12-04.md, finding 7). Sorting every frame cost more than it
// bought too, so the list is kept until the camera has moved 40 m (a chunk's own distance, for
// its level of detail, is still worked out fresh each frame). See specs/35-graphics.md#memory.

/** How far the camera moves before the order is sorted again, in meters. */
export const reorderAfter = 40;

export class ChunkOrder<C extends { center: { x: number; z: number } }> {
  private order: C[] = [];
  /** How many of `order` were within reach at the last sort; the rest are stragglers. */
  private near = 0;
  private at = { x: Infinity, z: Infinity };
  private reach = NaN;

  constructor(private readonly chunks: readonly C[]) {}

  /**
   * The chunks whose centers are within `reach` of the camera, nearest first (as of the last
   * sort, which takes in 40 m more so that none is missed until the next), then the chunks
   * outside it that aren't `settled` yet, nearest first, until they are.
   */
  around(camera: { x: number; z: number }, reach: number, settled: (c: C) => boolean): readonly C[] {
    if (reach !== this.reach || Math.hypot(camera.x - this.at.x, camera.z - this.at.z) > reorderAfter) {
      const within = (reach + reorderAfter) ** 2;
      // Squared distance gives the same order. Recompute for the short
      // lists being sorted instead of storing all 5,952 distances.
      const distance = (c: C) => (c.center.x - camera.x) ** 2 + (c.center.z - camera.z) ** 2;
      const near: C[] = [],
        strays: C[] = [];
      for (const c of this.chunks) {
        if (distance(c) <= within) near.push(c);
        else if (!settled(c)) strays.push(c);
      }
      // Preserve the previous build order even where Math.hypot rounds
      // two otherwise equal distances a fraction of a millimeter apart.
      const meters = (c: C) => Math.hypot(c.center.x - camera.x, c.center.z - camera.z);
      const by = (a: C, b: C) => distance(a) - distance(b) || meters(a) - meters(b);
      near.sort(by);
      strays.sort(by);
      this.near = near.length;
      this.order = near.concat(strays);
      this.at = { x: camera.x, z: camera.z };
      this.reach = reach;
    } else if (this.order.length > this.near) {
      // Let go of the stragglers that have settled since, in place.
      let kept = this.near;
      for (let i = this.near; i < this.order.length; i++) if (!settled(this.order[i])) this.order[kept++] = this.order[i];
      this.order.length = kept;
    }
    return this.order;
  }

  /** Sorts again on the next call, taking in every chunk not settled (after a graphics reset). */
  invalidate() {
    this.reach = NaN;
  }
}
