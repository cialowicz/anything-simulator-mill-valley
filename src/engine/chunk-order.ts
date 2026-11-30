// The order the scenery's chunks are looked at in each frame: nearest the camera first, so the
// little building done each frame goes where it shows most. Sorting every chunk every frame
// cost more than it bought, so the order is kept until the camera has moved 40 m (a chunk's
// own distance, for its level of detail, is still worked out fresh each frame).

/** How far the camera moves before the order is sorted again, in meters. */
export const reorderAfter = 40;

export class ChunkOrder<C extends { center: { x: number; z: number } }> {
  private order: C[] = [];
  private at = { x: Infinity, z: Infinity };

  constructor(private readonly chunks: readonly C[]) {}

  /** The chunks, nearest to `camera` first (as of the last sort). */
  around(camera: { x: number; z: number }): readonly C[] {
    if (this.order.length !== this.chunks.length || Math.hypot(camera.x - this.at.x, camera.z - this.at.z) > reorderAfter) {
      const d = new Map(this.chunks.map((c) => [c, Math.hypot(c.center.x - camera.x, c.center.z - camera.z)]));
      this.order = [...this.chunks].sort((a, b) => d.get(a)! - d.get(b)!);
      this.at = { x: camera.x, z: camera.z };
    }
    return this.order;
  }
}
