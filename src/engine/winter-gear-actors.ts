// Winter's gear racks (specs/48-seasons.md): drawn in winter only, each with its gear on it.
import { Entity, type AppBase } from 'playcanvas';
import type { Simulation } from '../gameplay/simulation';
import type { GearRack } from '../gameplay/winter-gear';
import { gearRackModel } from '../world/models/winter';
import { cached } from './actors';
import { meshEntity } from './meshes';

export class WinterGearRenderer {
  private shown: GearRack[] | null = null;
  private entities: Entity[] = [];

  constructor(
    private readonly app: AppBase,
    private readonly game: Simulation,
  ) {}

  update() {
    const racks = this.game.gearRacks;
    if (racks === this.shown) return;
    this.shown = racks;
    for (const e of this.entities) e.destroy();
    this.entities = racks.map((r) => {
      const e = meshEntity(this.app.graphicsDevice, `${r.name} rack`, cached(this.app, `gear-rack-${r.kind}`, () => gearRackModel(r.kind)));
      e.setPosition(r.x, this.game.world.ground(r.x, r.z, 1e4).y, r.z);
      e.setEulerAngles(0, (r.yaw * 180) / Math.PI, 0);
      this.app.root.addChild(e);
      return e;
    });
  }
}
