import { describe, expect, it } from 'vitest';
import { BUFFER_STATIC, Mesh, NullGraphicsDevice, VertexBuffer, VertexFormat } from 'playcanvas';
import { letGoOfCopy } from '../../src/engine/meshes';

// Scenery keeps no copy in ordinary memory once it's on the graphics chip (specs/35-graphics.md#memory).
function triangle(device: NullGraphicsDevice) {
  const mesh = new Mesh(device);
  mesh.setPositions([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  mesh.setIndices([0, 1, 2]);
  mesh.update();
  return mesh;
}

describe('scenery copies', () => {
  it('lets go of a mesh copy and takes it off the restore list, and it still destroys cleanly', () => {
    const device = new NullGraphicsDevice({} as HTMLCanvasElement);
    const before = { vb: device._vram.vb, ib: device._vram.ib, buffers: device.buffers.size };
    const mesh = triangle(device);
    const vb = mesh.vertexBuffer,
      ib = mesh.indexBuffer[0];
    expect(vb.storage.byteLength).toBeGreaterThan(0);
    letGoOfCopy(mesh);
    expect(ArrayBuffer.isView(vb.storage) || vb.storage instanceof ArrayBuffer).toBe(false);
    expect(ArrayBuffer.isView(ib.storage) || ib.storage instanceof ArrayBuffer).toBe(false);
    expect(device.buffers.has(vb)).toBe(false);
    expect(device.buffers.has(ib)).toBe(false);
    // The memory count still sees it on the chip.
    expect(device._vram.vb).toBe(before.vb + vb.numBytes);
    // A graphics reset leaves it to its owner to rebuild.
    expect(() => {
      device.loseContext();
      device.restoreContext();
    }).not.toThrow();
    mesh.destroy();
    expect(device.buffers.size).toBe(before.buffers);
  });

  it('lets go of an instance buffer too, and leaves a mesh that keeps its copy alone', () => {
    const device = new NullGraphicsDevice({} as HTMLCanvasElement);
    const kept = triangle(device);
    const format = VertexFormat.getDefaultInstancingFormat(device);
    const instances = new VertexBuffer(device, format, 2, { usage: BUFFER_STATIC, data: new Float32Array(32) });
    letGoOfCopy(instances);
    expect(device.buffers.has(instances)).toBe(false);
    expect(device.buffers.has(kept.vertexBuffer)).toBe(true);
    expect(kept.vertexBuffer.storage.byteLength).toBe(kept.vertexBuffer.numBytes);
    instances.destroy();
  });
});
