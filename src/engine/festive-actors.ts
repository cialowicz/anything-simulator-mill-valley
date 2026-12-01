// Festive towns in winter (specs/48-seasons.md#festive-towns): the two decorated firs with their
// spiraling lights and stars, and the lights wound up Lytton Square's redwoods. They stand in
// winter only; the lights shine from the half hour before sunset until midnight.
import { Entity, type AppBase } from 'playcanvas';
import { festiveLights, festiveRules, litRedwoods } from '../gameplay/festive';
import type { Season } from '../gameplay/seasons';
import type { MillValley } from '../world/map';
import { firModel, spiralLights, starModel } from '../world/models/winter';
import { glowMaterial, meshEntity } from './meshes';

export class FestiveRenderer {
  private root: Entity | null = null;
  private lights: Entity[] = [];

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
  ) {}

  private build() {
    const device = this.app.graphicsDevice;
    const root = new Entity('Festive');
    for (const t of festiveRules.trees) {
      const y = this.world.terrain.heightAt(t.at.x, t.at.z);
      const tree = meshEntity(device, t.name, firModel(t.height));
      tree.setPosition(t.at.x, y, t.at.z);
      root.addChild(tree);
      const lit = meshEntity(device, `${t.name} lights`, spiralLights(t.height * 0.15, t.height * 0.92, t.height * 0.3, 6, festiveRules.colors), { material: glowMaterial(), castShadows: false });
      lit.setPosition(t.at.x, y, t.at.z);
      const star = meshEntity(device, `${t.name} star`, starModel(t.height * 0.09), { material: glowMaterial(), castShadows: false });
      star.setPosition(t.at.x, y + t.height + 0.2, t.at.z);
      root.addChild(lit);
      root.addChild(star);
      this.lights.push(lit, star);
    }
    // Warm white strings wound up the redwoods' trunks and through their lower boughs.
    for (const p of litRedwoods()) {
      const y = this.world.terrain.heightAt(p.x, p.z);
      const lit = meshEntity(device, 'Redwood lights', spiralLights(1.5, festiveRules.redwoodLights, 1.6, 7, [festiveRules.warm], 0.12), { material: glowMaterial(), castShadows: false });
      lit.setPosition(p.x, y, p.z);
      root.addChild(lit);
      this.lights.push(lit);
    }
    this.app.root.addChild(root);
    return root;
  }

  update(season: Season, hour: number) {
    const on = festiveLights(season, hour);
    if (!on.trees) {
      if (this.root) this.root.enabled = false;
      return;
    }
    this.root ??= this.build();
    this.root.enabled = true;
    for (const l of this.lights) l.enabled = on.lit;
  }
}
