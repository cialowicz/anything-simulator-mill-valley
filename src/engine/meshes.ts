import {
  type GraphicsDevice,
  Entity,
  Mesh,
  MeshInstance,
  StandardMaterial,
} from 'playcanvas';
import type { MeshData } from '../world/lowpoly';

let shared: StandardMaterial | undefined;

/** One material for the whole game: vertex colors only, matte, no textures. */
export function lowPolyMaterial() {
  if (!shared) {
    shared = new StandardMaterial();
    shared.diffuseVertexColor = true;
    // Vertex colors are authored in sRGB.
    shared.vertexColorGamma = true;
    shared.useMetalness = true;
    shared.metalness = 0;
    shared.gloss = 0.22;
    shared.update();
  }
  return shared;
}

export function toMesh(device: GraphicsDevice, data: MeshData) {
  const mesh = new Mesh(device);
  mesh.setPositions(data.positions);
  mesh.setNormals(data.normals);
  mesh.setColors32(data.colors);
  const count = data.vertexCount;
  const indices = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  for (let i = 0; i < count; i++) indices[i] = i;
  mesh.setIndices(indices);
  mesh.update();
  return mesh;
}

/** Creates an entity that renders the given mesh data with the shared material. */
export function meshEntity(
  device: GraphicsDevice,
  name: string,
  data: MeshData | Mesh,
  options: { castShadows?: boolean; receiveShadows?: boolean } = {},
) {
  const entity = new Entity(name);
  const mesh = data instanceof Mesh ? data : toMesh(device, data);
  entity.addComponent('render', {
    meshInstances: [new MeshInstance(mesh, lowPolyMaterial())],
    castShadows: options.castShadows ?? true,
    receiveShadows: options.receiveShadows ?? true,
  });
  return entity;
}
