import { Entity, SkinInstance, type GraphicsDevice, type Mesh } from 'playcanvas';
import { V3 } from '../physics/math';
import { pedalOffset } from '../gameplay/bike-rider';
import { bikeBones, type BikeModel } from '../world/models/bikes';
import { toSkinnedMesh } from './meshes';

export type Bicycle = BikeModel & { crank: NonNullable<BikeModel['crank']> };

/** A shared frame mesh with rigidly moving parts, still one draw. */
export function bicycleMesh(device: GraphicsDevice, bike: Bicycle) {
  const joints: number[] = [], weights: number[] = [];
  for (const bone of bike.crank.bones) {
    joints.push(bone, 0, 0, 0);
    weights.push(1, 0, 0, 0);
  }
  const hub = new V3(...bike.feet);
  const offset = pedalOffset(bike.crank, 0);
  const rest = [V3.zero, V3.zero, V3.zero, hub, hub.sub(offset), hub.add(offset)];
  return toSkinnedMesh(device, { mesh: bike.body, joints, weights }, rest, [...bikeBones]);
}

/** Per bicycle, so the stroke stays where the rider left it when coasting or dismounting. */
export class BikeDrive {
  phase = 0;
  private readonly parts = bikeBones.map(name => new Entity(name));

  constructor(body: Entity, mesh: Mesh, private readonly bike: Bicycle) {
    for (const part of this.parts) body.addChild(part);
    const instance = body.render!.meshInstances[0];
    instance.skinInstance = new SkinInstance(mesh.skin!);
    instance.skinInstance.bones = this.parts;
    this.parts[3].setLocalPosition(...bike.feet);
    this.positionPedals();
  }

  turn(dt: number, rate: number) {
    if (!rate) return;
    this.phase = (this.phase + dt * rate) % (2 * Math.PI);
    this.positionPedals();
  }

  private positionPedals() {
    const [, , , arms, left, right] = this.parts;
    const [, y, z] = this.bike.feet;
    const offset = pedalOffset(this.bike.crank, this.phase);
    arms.setLocalEulerAngles(-this.phase * 180 / Math.PI, 0, 0);
    left.setLocalPosition(0, y - offset.y, z - offset.z);
    right.setLocalPosition(0, y + offset.y, z + offset.z);
  }

  lowerSaddle(drop: number) {
    const [, seat, tube] = this.parts;
    if (seat.getLocalPosition().y === -drop) return;
    seat.setLocalPosition(0, -drop, 0);
    tube.setLocalPosition(0, -Math.max(0, drop - this.bike.crank.post + 0.025), 0);
  }
}
