// Draws Hero Headquarters (specs/53-hero-headquarters.md#budgets): its outside, its see-through
// panes, and its inside only near the podium or the crown.
import { BLEND_NORMAL, CULLFACE_NONE, Color, Entity, StandardMaterial, type GraphicsDevice } from 'playcanvas';
import { heroHQModel, heroHQRules } from '../world/hero-hq';
import type { HeroHQ } from '../world/hero-hq-place';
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
  return pane;
}

/** How near (m) the camera must be to the podium or the crown for the inside to be drawn. */
export const insideReach = 300;

export class HeroHQView {
  readonly root = new Entity('Hero Headquarters');
  private readonly inside: Entity;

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
