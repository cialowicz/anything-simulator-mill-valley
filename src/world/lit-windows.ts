// Collects the lights of a chunk that switch on and off through the night (windows, porch
// lamps and their pools), each with its bedtime level, and sorts them by level so the lit
// ones are one contiguous run of vertices (see gameplay/night-lights.ts).
import { MeshData } from './lowpoly';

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

  /** The lights sorted by level: the mesh, each light's level, and the vertex count through each light. */
  sorted() {
    const order = [...this.marks].sort((a, b) => a.level - b.level);
    const mesh = new MeshData();
    const levels: number[] = [],
      ends: number[] = [];
    const src = this.mesh;
    for (const m of order) {
      for (let v = m.start; v < m.end; v++) {
        mesh.positions.push(src.positions[v * 3], src.positions[v * 3 + 1], src.positions[v * 3 + 2]);
        mesh.normals.push(src.normals[v * 3], src.normals[v * 3 + 1], src.normals[v * 3 + 2]);
        mesh.colors.push(src.colors[v * 4], src.colors[v * 4 + 1], src.colors[v * 4 + 2], src.colors[v * 4 + 3]);
      }
      levels.push(m.level);
      ends.push(mesh.vertexCount);
    }
    return { mesh, levels, ends };
  }
}
