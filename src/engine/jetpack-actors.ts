// The jet pack where it isn't worn (specs/43-flight-challenges.md#the-jet-pack): the racks
// around town, each with a pack hanging on it unless its own is out, and the pack standing on
// its nozzles where you set it down.
import { Entity, type AppBase } from 'playcanvas';
import type { Simulation } from '../gameplay/simulation';
import { jetpackModel, jetpackRackModel, jetpackStand } from '../world/models/jetpack';
import { cached } from './actors';
import { meshEntity } from './meshes';

/** On the rack, the pack hangs from the crossbar by its straps, its tanks toward you. */
const hanging = { y: 0.8, z: -0.18 };

export class JetpackRenderer {
  /** The packs hanging on the racks, in the racks' order; null until they're built. */
  private hung: Entity[] | null = null;
  private standing: Entity | null = null;

  constructor(
    private readonly app: AppBase,
    private readonly game: Simulation,
  ) {}

  update() {
    const racks = this.game.layout.jetpackRacks;
    const j = this.game.jetpack;
    if (!racks || !j) return;
    const device = this.app.graphicsDevice;
    if (!this.hung) {
      this.hung = racks.map((rack) => {
        const frame = meshEntity(device, 'Jet pack rack', cached(this.app, 'jetpack-rack', jetpackRackModel));
        frame.setPosition(rack.x, this.game.world.ground(rack.x, rack.z, 1e4).y, rack.z);
        frame.setEulerAngles(0, (rack.yaw * 180) / Math.PI, 0);
        const pack = meshEntity(device, 'Jet pack', cached(this.app, 'jetpack', jetpackModel));
        pack.setLocalPosition(0, hanging.y, hanging.z);
        // Turned round, so its tanks face out the front of the rack.
        pack.setLocalEulerAngles(0, 180, 0);
        frame.addChild(pack);
        this.app.root.addChild(frame);
        return pack;
      });
      this.standing = meshEntity(device, 'Jet pack', cached(this.app, 'jetpack', jetpackModel));
      this.app.root.addChild(this.standing);
    }
    this.hung.forEach((pack, i) => (pack.enabled = this.game.rackHolds(i)));
    const at = j.worn ? null : j.at;
    this.standing!.enabled = Boolean(at);
    if (at) {
      this.standing!.setPosition(at.x, at.y + jetpackStand, at.z);
      this.standing!.setEulerAngles(0, (at.yaw * 180) / Math.PI, 0);
    }
  }
}
