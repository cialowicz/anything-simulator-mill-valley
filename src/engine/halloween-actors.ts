// Renders autumn Halloween in Mill Valley (specs/52-autumn.md#halloween):
// - Depot Plaza harvest display (hay bales, giant prize pumpkin, string lights, jack-o'-lanterns)
// - Decorated houses' smashable jack-o'-lanterns, wind-swaying inflatables, skeletons, gravestones & cobwebs
// (The trick-or-treaters are townspeople in traffic, drawn with the town: halloween-streets.ts. The
// haunted house at Mountain Home Inn draws itself: haunted-actors.ts.)
import { type AppBase, Entity } from 'playcanvas';
import type { MillValley } from '../world/map';
import { halloweenRules, type DecoratedHouse } from '../gameplay/halloween';
import { depotFacing } from '../gameplay/halloween-decor';
import { HalloweenProps } from './halloween-props';

export class HalloweenRenderer {
  private readonly root = new Entity('Halloween');
  /** The houses' props and the Depot Plaza display (specs/52-autumn.md#r4--halloween-night). */
  private readonly props: HalloweenProps;

  constructor(app: AppBase, world: MillValley) {
    app.root.addChild(this.root);
    this.root.enabled = false;
    this.props = new HalloweenProps(app, this.root, world);
  }

  update(_dt: number, time: number, active: boolean, duskLit: boolean, windSway: number, camera: { x: number; z: number }, houses: readonly DecoratedHouse[]) {
    this.root.enabled = active;
    if (!active) return;
    // Decorated houses' props near the camera, and the Depot Plaza display.
    this.props.update(time, duskLit, windSway, camera, houses, { ...halloweenRules.depotPlaza, yaw: depotFacing });
  }
}
