// One mesh drawn many times in one call, each copy with its own place and turn: Halloween's props
// (specs/52-autumn.md) and the Dipsea's crowd (specs/60-dipsea.md#the-start).
import { BUFFER_DYNAMIC, MeshInstance, VertexBuffer, VertexFormat, type AppBase, type Mat4, type Material, type Mesh } from 'playcanvas';

/** One instanced mesh: a buffer of matrices that grows as it needs to. */
export class Instances {
  readonly instance: MeshInstance;
  private buffer: VertexBuffer;
  private data: Float32Array;
  private capacity = 16;
  count = 0;

  constructor(
    private readonly app: AppBase,
    mesh: Mesh,
    material: Material,
  ) {
    this.instance = new MeshInstance(mesh, material);
    this.data = new Float32Array(this.capacity * 16);
    this.buffer = this.makeBuffer();
    this.instance.setInstancing(this.buffer, true);
    this.instance.instancingCount = 0;
  }

  private makeBuffer() {
    return new VertexBuffer(this.app.graphicsDevice, VertexFormat.getDefaultInstancingFormat(this.app.graphicsDevice), this.capacity, { usage: BUFFER_DYNAMIC });
  }

  push(m: Mat4) {
    if (this.count >= this.capacity) {
      this.capacity *= 2;
      const grown = new Float32Array(this.capacity * 16);
      grown.set(this.data);
      this.data = grown;
      this.buffer.destroy();
      this.buffer = this.makeBuffer();
      this.instance.setInstancing(this.buffer, true);
    }
    this.data.set(m.data, this.count * 16);
    this.count++;
  }

  /** Uploads what was pushed since the last `clear`. */
  flush() {
    if (this.count) this.buffer.setData(this.data);
    this.instance.instancingCount = this.count;
    this.instance.visible = this.count > 0;
  }

  clear() {
    this.count = 0;
  }

  destroy() {
    this.buffer.destroy();
  }
}
