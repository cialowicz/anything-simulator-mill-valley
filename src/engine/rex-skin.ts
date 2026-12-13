// Spec 62 experiment. The same joint hierarchy and topology as the rigid actor.
import { MeshData } from '../world/lowpoly';
import type { DinoModel } from '../world/models/dinosaurs';

export function rexSkin(model: DinoModel, blend: boolean) {
  const mesh = new MeshData();
  const rest: { x: number; y: number; z: number }[] = [];
  const names = model.parts.map(p => p.name);
  const joints: number[] = [], weights: number[] = [];
  for (const [bone, part] of model.parts.entries()) {
    const parent = part.parent ? names.indexOf(part.parent) : 0;
    const origin = rest[parent] ?? { x: 0, y: 0, z: 0 };
    const at = { x: origin.x + part.pivot[0], y: origin.y + part.pivot[1], z: origin.z + part.pivot[2] };
    rest.push(at);
    mesh.append(part.mesh, ([x, y, z]) => [at.x + x, at.y + y, at.z + z]);
    const p = part.mesh.positions;
    for (let i = 0; i < p.length; i += 3) {
      // Measure along the limb so every vertex in a ring bends together.
      let along = Infinity;
      if (blend) {
        if (part.name === 'neck1') along = -p[i + 2];
        if (part.name === 'tail1' || part.name === 'tail2') along = p[i + 2];
        if (part.name === 'blu' || part.name === 'bru') along = -p[i + 1];
      }
      const share = 0.5 * Math.max(0, 1 - Math.max(0, along) / 0.8);
      joints.push(bone, parent, 0, 0);
      weights.push(1 - share, share, 0, 0);
    }
  }
  return { mesh, rest, names, joints, weights };
}
