// Collects the lights of a chunk that switch on and off through the night (windows, porch
// lamps and their pools), each with its bedtime level, and sorts them by level so the lit
// ones are one contiguous run of vertices (see gameplay/night-lights.ts).
import { MeshData, type PackedMesh } from './lowpoly';

// The display glass stands 5 cm out. Its depth layer also distinguishes
// it from ordinary panes (4 or 4.5 cm) in the lit window vertex shader.
export const displayOffset = 0.05;
/** Where a shop's display glass sits, from its floor, and the room the shader draws behind it (meters; specs/35-graphics.md#shop-windows). */
export const displayPane = { low: 0.4, high: 2.7, deep: 4.2, ceiling: 2.9, stand: 0.55 };

export class LitWindows {
  readonly mesh = new MeshData();
  private marks: { start: number; end: number; level: number }[] = [];

  get count() {
    return this.marks.length;
  }

  /** Draws one light into the collection, with its bedtime level. */
  add(level: number, draw: (mesh: MeshData) => void) {
    const start = this.mesh.vertexCount;
    draw(this.mesh);
    if (this.mesh.vertexCount > start) this.marks.push({ start, end: this.mesh.vertexCount, level });
  }

  /**
   * The lights sorted by level: the mesh, each light's level, and the vertex count through each
   * light. The mesh comes in typed arrays sized up front: copied a number at a time into growing
   * arrays, a downtown chunk's windows took 15–25 ms in one frame (specs/35-graphics.md#frame-rate).
   */
  sorted(): { mesh: PackedMesh; levels: number[]; ends: number[] } {
    const order = [...this.marks].sort((a, b) => a.level - b.level);
    const src = this.mesh;
    const count = src.vertexCount;
    const mesh = { positions: new Float32Array(count * 3), normals: new Float32Array(count * 3), colors: new Uint8Array(count * 4), vertexCount: count };
    const levels: number[] = [],
      ends: number[] = [];
    let at = 0;
    for (const m of order) {
      for (let v = m.start; v < m.end; v++, at++) {
        for (let k = 0; k < 3; k++) {
          mesh.positions[at * 3 + k] = src.positions[v * 3 + k];
          mesh.normals[at * 3 + k] = src.normals[v * 3 + k];
        }
        for (let k = 0; k < 4; k++) mesh.colors[at * 4 + k] = src.colors[v * 4 + k];
      }
      levels.push(m.level);
      ends.push(at);
    }
    return { mesh, levels, ends };
  }
}
