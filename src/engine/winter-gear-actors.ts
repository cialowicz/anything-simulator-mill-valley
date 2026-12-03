// Winter's gear racks (specs/48-seasons.md): drawn in winter only, each with its gear on it, and
// gear you set down with G, lying where you left it.
import { Entity, type AppBase } from 'playcanvas';
import type { Simulation } from '../gameplay/simulation';
import type { GearRack } from '../gameplay/winter-gear';
import { gearDownModel, gearRackModel } from '../world/models/winter';
import { cached } from './actors';
import { meshEntity } from './meshes';

export class WinterGearRenderer {
  private shown: GearRack[] | null = null;
  private entities: Entity[] = [];
  private downShown: Simulation['gearDown'] = null;
  private down: Entity | null = null;

  constructor(
    private readonly app: AppBase,
    private readonly game: Simulation,
  ) {}

  update() {
    const g = this.game.gearDown;
    if (g !== this.downShown) {
      this.downShown = g;
      this.down?.destroy();
      this.down = null;
      if (g) {
        const e = meshEntity(this.app.graphicsDevice, `Set-down ${g.kind}`, cached(this.app, `gear-down-${g.kind}`, () => gearDownModel(g.kind)));
        e.setPosition(g.x, g.y, g.z);
        e.setEulerAngles(0, (g.yaw * 180) / Math.PI, 0);
        this.app.root.addChild(e);
        this.down = e;
      }
    }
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
