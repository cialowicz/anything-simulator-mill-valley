// A detail joint replaces a rigid part in its existing draw. Like the bay
// swimmers, share the vertex streams and keep the palette local to the actor.
import { Entity, type Mesh, SkinInstance } from 'playcanvas';
import type { MeshData, Vec3 } from '../world/lowpoly';
import { toSkinnedMesh } from './meshes';

const skins = new WeakMap<Mesh, Mesh>();

export class FlexPart {
  private readonly original: Mesh;
  readonly bones: Entity[] = [];

  constructor(private readonly part: Entity, mesh: MeshData, joints: {
    name: string; pivot: Vec3; weight: (vertex: number) => number;
  }[]) {
    const instance = part.render!.meshInstances[0];
    this.original = instance.mesh!;
    let skin = skins.get(this.original);
    if (!skin) {
      const data = { mesh, joints: [] as number[], weights: [] as number[] };
      for (let i = 0; i < mesh.vertexCount; i++) {
        const a = joints[0].weight(i), b = joints[1]?.weight(i) ?? 0;
        data.joints.push(0, 1, joints.length === 2 ? 2 : 0, 0);
        data.weights.push(1 - a - b, a, b, 0);
      }
      const rest = [{ x: 0, y: 0, z: 0 }, ...joints.map(({ pivot: [x, y, z] }) => ({ x, y, z }))];
      skin = toSkinnedMesh(this.original.device, data, rest, [part.name, ...joints.map(j => j.name)]);
      skin.incRefCount();
      skins.set(this.original, skin);
    }
    for (const j of joints) {
      const e = new Entity(j.name);
      e.setLocalPosition(...j.pivot);
      part.addChild(e);
      this.bones.push(e);
    }
    instance.mesh = skin;
    instance.skinInstance = new SkinInstance(skin.skin!);
    instance.skinInstance.bones = [part, ...this.bones];
  }

  release() {
    const instance = this.part.render!.meshInstances[0];
    instance.skinInstance!.destroy();
    instance.skinInstance = null;
    instance.mesh = this.original;
    for (const e of this.bones) e.destroy();
  }
}
