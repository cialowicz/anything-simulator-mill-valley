import { Entity, type Mesh, Quat, SkinInstance, Vec3 } from 'playcanvas';
import type { PlaneSpec } from '../gameplay/vehicles';
import type { PlaneControls } from '../physics/plane';
import { deflection, type Panel } from '../world/models/flight-surfaces';
import { keepSnowOffGlass, shinePaint } from '../world/models/glass';
import { planeModel } from '../world/models/vehicles';
import { toSkinnedMesh } from './meshes';

// One shared vertex buffer per airframe and detail level. Joint 0 is the
// stationary fuselage. Every vertex has exactly one owner, even at the hinge.
const skins = new WeakMap<Mesh, { mesh: Mesh; panels: Panel[] }>();
const rotation = new Quat();

function build(original: Mesh, spec: PlaneSpec, rich: boolean) {
  const panels: Panel[] = [];
  const model = planeModel(spec, panels, rich);
  keepSnowOffGlass(model);
  shinePaint(model);
  const mesh = model.body;
  const joints = new Array<number>(mesh.vertexCount * 4).fill(0);
  const weights = new Array<number>(joints.length).fill(0);
  for (let i = 0; i < weights.length; i += 4) weights[i] = 1;
  panels.forEach((p, index) => {
    for (let i = p.first; i < p.end; i++) joints[4 * i] = index + 1;
  });
  const rest = [{ x: 0, y: 0, z: 0 }, ...panels.map(({ from: [x, y, z] }) => ({ x, y, z }))];
  const names = ['Body', ...panels.map(p => p.kind + ':' + p.side)];
  const skin = toSkinnedMesh(original.device, { mesh, joints, weights }, rest, names);
  skin.incRefCount();
  const result = { mesh: skin, panels };
  skins.set(original, result);
  return result;
}

/** Lets go of the skin made from `original`, if any; false while an aircraft is drawn in it. */
export function dropSkin(original: Mesh) {
  const skin = skins.get(original)?.mesh;
  if (!skin) return true;
  if (skin.refCount > 1) return false;
  skins.delete(original);
  skin.decRefCount();
  skin.destroy();
  return true;
}

/** Bind in place, preserving the body draw, shadows and cockpit material.
 * Each aircraft keeps its own pose even when two use the same geometry. */
export class FlightSurfaces {
  private readonly original: Mesh;
  private readonly hinges: { panel: Panel; axis: Vec3; joint: Entity; angle: number }[];

  constructor(private readonly body: Entity, spec: PlaneSpec, rich: boolean) {
    const instance = body.render!.meshInstances[0];
    this.original = instance.mesh!;
    const { mesh, panels } = skins.get(this.original) ?? build(this.original, spec, rich);
    this.hinges = panels.map((panel, i) => {
      const joint = new Entity(mesh.skin!.boneNames[i + 1]);
      joint.setLocalPosition(...panel.from);
      body.addChild(joint);
      const axis = new Vec3(...panel.to).sub(joint.getLocalPosition()).normalize();
      return { panel, axis, joint, angle: 0 };
    });
    instance.mesh = mesh;
    instance.skinInstance = new SkinInstance(mesh.skin!);
    instance.skinInstance.bones = [body, ...this.hinges.map(h => h.joint)];
  }

  pose(input: PlaneControls, shake = 0) {
    for (const h of this.hinges) {
      const limit = h.panel.kind === 'elevator' ? 24 : h.panel.kind === 'stabilator' ? 25 : 0;
      const target = deflection(h.panel, input);
      const angle = limit ? Math.max(-limit, Math.min(limit, target + shake)) : target;
      if (angle === h.angle) continue;
      h.joint.setLocalRotation(rotation.setFromAxisAngle(h.axis, angle));
      h.angle = angle;
    }
  }

  release() {
    const instance = this.body.render!.meshInstances[0];
    instance.skinInstance!.destroy();
    instance.skinInstance = null;
    instance.mesh = this.original;
    for (const h of this.hinges) h.joint.destroy();
  }
}
