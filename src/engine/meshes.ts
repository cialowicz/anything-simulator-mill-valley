import {
  BLEND_ADDITIVE,
  Color,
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

let windows: StandardMaterial | undefined;
/** Building glass that glows warm at night. */
export function windowMaterial() {
  if (!windows) {
    windows = lowPolyMaterial().clone() as StandardMaterial;
    windows.emissive = new Color(1, 0.78, 0.45);
    windows.emissiveIntensity = 0;
    windows.update();
  }
  return windows;
}

let glow: StandardMaterial | undefined;
/** Lamps that shine in their own vertex colors: streetlights, headlights, taillights. */
export function glowMaterial() {
  if (!glow) {
    glow = new StandardMaterial();
    glow.diffuse = new Color(0, 0, 0);
    glow.emissiveVertexColor = true;
    glow.vertexColorGamma = true;
    glow.emissive = new Color(1, 1, 1);
    glow.useLighting = false;
    glow.update();
  }
  return glow;
}

let stars: StandardMaterial | undefined;
/** Additive and unlit, so faded-out stars vanish against the sky. */
export function starMaterial() {
  if (!stars) {
    stars = new StandardMaterial();
    stars.diffuse = new Color(0, 0, 0);
    stars.emissive = new Color(1, 1, 1);
    stars.useLighting = false;
    stars.useFog = false;
    stars.blendType = BLEND_ADDITIVE;
    stars.depthWrite = false;
    stars.update();
  }
  return stars;
}

/** Night-light state shared by everything that glows. */
export const night = { on: false, glow: 0 };

export function setNightGlow(lightsOn: boolean, amount: number) {
  night.on = lightsOn;
  night.glow = amount;
  const w = windowMaterial();
  if (Math.abs(w.emissiveIntensity - amount * 0.9) > 0.01) {
    w.emissiveIntensity = amount * 0.9;
    w.update();
  }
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
  options: { castShadows?: boolean; receiveShadows?: boolean; material?: StandardMaterial } = {},
) {
  const entity = new Entity(name);
  const mesh = data instanceof Mesh ? data : toMesh(device, data);
  entity.addComponent('render', {
    meshInstances: [new MeshInstance(mesh, options.material ?? lowPolyMaterial())],
    castShadows: options.castShadows ?? true,
    receiveShadows: options.receiveShadows ?? true,
  });
  return entity;
}
