// Draws Hero Headquarters (specs/53-hero-headquarters.md#budgets): its outside, its see-through
// panes, and its inside only near the podium or the crown.
import { BLEND_NORMAL, CULLFACE_NONE, Color, Entity, StandardMaterial, type GraphicsDevice } from 'playcanvas';
import { heroHQCabin, heroHQModel, heroHQRules, toSite } from '../world/hero-hq';
import type { HeroHQ } from '../world/hero-hq-place';
import { hazeDetail } from './haze-culling';
import { meshEntity } from './meshes';

/** The panes: a pale blue tint that keeps the view out. */
export function paneMaterial() {
  const pane = new StandardMaterial();
  pane.diffuse = new Color(0.62, 0.78, 0.86);
  pane.specular = new Color(0.5, 0.55, 0.6);
  pane.gloss = 0.8;
  pane.opacity = 0.28;
  pane.blendType = BLEND_NORMAL;
  pane.depthWrite = false;
  pane.cull = CULLFACE_NONE;
  pane.update();
  return hazeDetail(pane);
}

/** How near (m) the camera must be to the podium or the crown for the inside to be drawn. */
export const insideReach = 300;

export class HeroHQView {
  readonly root = new Entity('Hero Headquarters');
  private readonly inside: Entity;
  private readonly cabins: Entity[] = [];
  private readonly device: GraphicsDevice;
  /** The elevator's tube on the site. */
  private readonly tube: { x: number; z: number };
  /** Where the cabin waits with nobody in it: the last stop a ride of yours ended at (height above the plaza). */
  private parked = 0;

  constructor(
    device: GraphicsDevice,
    private readonly hq: HeroHQ,
    heightAt: (x: number, z: number) => number,
  ) {
    const model = heroHQModel((x, z) => heightAt(hq.x + x, hq.z + z) - hq.plaza);
    this.root.setPosition(hq.x, hq.plaza, hq.z);
    this.root.addChild(meshEntity(device, 'Hero Headquarters outside', model.solid));
    this.root.addChild(meshEntity(device, 'Hero Headquarters glass', model.glass, { material: paneMaterial(), castShadows: false }));
    this.inside = meshEntity(device, 'Hero Headquarters inside', model.inside, { castShadows: false });
    this.root.addChild(this.inside);
    this.device = device;
    const [tx, , tz] = toSite([heroHQRules.elevator.x, 0, heroHQRules.elevator.z]);
    this.tube = { x: tx, z: tz };
  }

  /** A cabin entity, made the first time it's wanted. */
  private cabin(i: number) {
    if (!this.cabins[i]) {
      const mesh = heroHQCabin();
      const e = new Entity('Hero Headquarters elevator cabin');
      e.addChild(meshEntity(this.device, 'cabin', mesh.solid, { castShadows: false }));
      e.addChild(meshEntity(this.device, 'cabin glass', mesh.glass, { material: paneMaterial(), castShadows: false }));
      this.root.addChild(e);
      this.cabins[i] = e;
    }
    return this.cabins[i];
  }

  /**
   * Draws a cabin under each rider in the tube (`riders`: world heights of their feet), or one
   * waiting at the stop the last ride of yours ended at; `yours` is your own ride's height, if any.
   */
  cabinsAt(riders: { x: number; y: number; z: number }[], yours: number | null) {
    const heights = riders.filter((p) => Math.hypot(p.x - this.hq.x - this.tube.x, p.z - this.hq.z - this.tube.z) < 2).map((p) => p.y - this.hq.plaza);
    if (yours !== null) {
      heights.push(yours);
      this.parked = yours;
    }
    if (!heights.length) heights.push(this.parked);
    // Riders sharing a cabin share its height: one cabin for each.
    heights.sort((a, b) => a - b);
    const cabins = heights.filter((y, i) => i === 0 || y - heights[i - 1] > 2);
    cabins.forEach((y, i) => {
      const e = this.cabin(i);
      e.enabled = true;
      e.setLocalPosition(this.tube.x, y, this.tube.z);
    });
    for (let i = cabins.length; i < this.cabins.length; i++) this.cabins[i].enabled = false;
  }

  /** Shows the inside only near the podium or the crown. */
  update(camera: { x: number; y: number; z: number }) {
    const dx = camera.x - this.hq.x,
      dz = camera.z - this.hq.z;
    const across = Math.hypot(dx, dz);
    const low = Math.hypot(across, camera.y - this.hq.plaza);
    const high = Math.hypot(across, camera.y - this.hq.plaza - heroHQRules.observation);
    this.inside.enabled = Math.min(low, high) < insideReach;
  }
}
