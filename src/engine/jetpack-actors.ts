// The jet pack where it isn't worn (specs/43-flight-challenges.md#the-jet-pack): its rack on
// Richardson Bay Airfield's apron, the pack hanging on it while it's home, or standing on its
// nozzles where you set it down.
import { Entity, type AppBase } from 'playcanvas';
import type { Simulation } from '../gameplay/simulation';
import { jetpackModel, jetpackRackModel, jetpackStand } from '../world/models/jetpack';
import { cached } from './actors';
import { meshEntity } from './meshes';

/** On the rack, the pack hangs from the crossbar by its straps, its tanks toward you. */
const hanging = { y: 0.8, z: -0.18 };

export class JetpackRenderer {
  private rack: Entity | null = null;
  private onRack: Entity | null = null;
  private standing: Entity | null = null;

  constructor(
    private readonly app: AppBase,
    private readonly game: Simulation,
  ) {}

  update() {
    const rack = this.game.layout.jetpackRack;
    const j = this.game.jetpack;
    if (!rack || !j) return;
    const device = this.app.graphicsDevice;
    if (!this.rack) {
      this.rack = meshEntity(device, 'Jet pack rack', cached(this.app, 'jetpack-rack', jetpackRackModel));
      this.rack.setPosition(rack.x, this.game.world.ground(rack.x, rack.z, 1e4).y, rack.z);
      this.rack.setEulerAngles(0, (rack.yaw * 180) / Math.PI, 0);
      this.onRack = meshEntity(device, 'Jet pack', cached(this.app, 'jetpack', jetpackModel));
      this.onRack.setLocalPosition(0, hanging.y, hanging.z);
      // Turned round, so its tanks face out the front of the rack.
      this.onRack.setLocalEulerAngles(0, 180, 0);
      this.rack.addChild(this.onRack);
      this.app.root.addChild(this.rack);
      this.standing = meshEntity(device, 'Jet pack', cached(this.app, 'jetpack', jetpackModel));
      this.app.root.addChild(this.standing);
    }
    this.onRack!.enabled = j.home && !j.worn;
    const at = j.worn ? null : j.at;
    this.standing!.enabled = Boolean(at);
    if (at) {
      this.standing!.setPosition(at.x, at.y + jetpackStand, at.z);
      this.standing!.setEulerAngles(0, (at.yaw * 180) / Math.PI, 0);
    }
  }
}
