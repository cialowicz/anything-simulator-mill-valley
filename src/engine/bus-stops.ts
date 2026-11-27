// Draws the bus stops near you (specs/06-living-town.md#buses): a pole by the curb with a blue
// sign (yellow for a school stop), where the town's buses pull in.
import { type AppBase, type Entity } from 'playcanvas';
import type { BusStop } from '../gameplay/traffic';
import type { PhysicsWorld } from '../physics/world';
import { MeshData } from '../world/lowpoly';
import { cached } from './actors';
import { meshEntity } from './meshes';

function signModel(school: boolean) {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 2.6, 0], 0.04, 0.04, 6, 0x8a8f94);
  m.box(0, 2.35, 0, 0.06, 0.55, 0.45, school ? 0xf2b705 : 0x2f6fb5);
  m.box(0.035, 2.4, 0, 0.01, 0.22, 0.3, 0xf4f4f0);
  return m;
}

export class BusStopRenderer {
  private shown = new Map<BusStop, Entity>();

  constructor(
    private readonly app: AppBase,
    private readonly world: PhysicsWorld,
    private readonly stops: readonly BusStop[],
  ) {}

  update(camera: { x: number; z: number }) {
    for (const stop of this.stops) {
      const near = Math.hypot(stop.x - camera.x, stop.z - camera.z) < 250;
      const e = this.shown.get(stop);
      if (near && !e) {
        const sign = meshEntity(this.app.graphicsDevice, 'Bus stop', cached(this.app, stop.school ? 'bus-stop-school' : 'bus-stop', () => signModel(stop.school)));
        sign.setPosition(stop.x, this.world.ground(stop.x, stop.z, 1e4).y, stop.z);
        this.app.root.addChild(sign);
        this.shown.set(stop, sign);
      } else if (!near && e) {
        e.destroy();
        this.shown.delete(stop);
      }
    }
  }
}
