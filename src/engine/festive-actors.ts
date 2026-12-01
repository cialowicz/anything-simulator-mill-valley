// Festive towns in winter (specs/48-seasons.md#festive-towns): the two decorated firs with their
// spiraling lights and stars, and the lights wound up Lytton Square's redwoods. They stand in
// winter only; the lights shine from the half hour before sunset until midnight.
import { Entity, type AppBase } from 'playcanvas';
import { festiveLights, festiveRules, litRedwoods } from '../gameplay/festive';
import type { Season } from '../gameplay/seasons';
import type { MillValley } from '../world/map';
import type { Pole } from '../gameplay/furniture';
import { garlandMeshes, garlandSpans, wreathModel, wreathSpots } from '../world/decorations';
import { bulbGlow } from '../world/holiday-lights';
import { firModel, spiralGlow, spiralLights, starModel } from '../world/models/winter';
import { bulbGlowMaterial, glowMaterial, haloMaterial, meshEntity } from './meshes';
import { MeshData } from '../world/lowpoly';

export class FestiveRenderer {
  private root: Entity | null = null;
  private lights: Entity[] = [];

  /** Downtown's wreaths, each on its streetlight (gone while the pole is down). */
  private wreaths: { pole: Pole; entity: Entity }[] = [];

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
    /** The streetlights, for the wreaths downtown (specs/48-seasons.md#decorations). */
    private readonly poles: readonly Pole[] = [],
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
      const glow = meshEntity(device, `${t.name} glow`, spiralGlow(t.height * 0.15, t.height * 0.92, t.height * 0.3, 6, festiveRules.colors, 0.4), { material: bulbGlowMaterial(), castShadows: false });
      glow.setPosition(t.at.x, y, t.at.z);
      // The star shines out round itself.
      const shine = meshEntity(device, `${t.name} star glow`, new MeshData().blob(0, 0, 0, t.height * 0.12, t.height * 0.12, t.height * 0.12, 0x8a6a1c, 8), { material: haloMaterial(), castShadows: false });
      shine.setPosition(t.at.x, y + t.height + 0.2, t.at.z);
      root.addChild(lit);
      root.addChild(glow);
      root.addChild(star);
      root.addChild(shine);
      this.lights.push(lit, glow, star, shine);
    }
    // Warm white strings wound up the redwoods' trunks and through their lower boughs.
    for (const p of litRedwoods()) {
      const y = this.world.terrain.heightAt(p.x, p.z);
      const lit = meshEntity(device, 'Redwood lights', spiralLights(1.5, festiveRules.redwoodLights, 1.6, 7, [festiveRules.warm], 0.12), { material: glowMaterial(), castShadows: false });
      lit.setPosition(p.x, y, p.z);
      const glow = meshEntity(device, 'Redwood lights glow', spiralGlow(1.5, festiveRules.redwoodLights, 1.6, 7, [festiveRules.warm], 0.35), { material: bulbGlowMaterial(), castShadows: false });
      glow.setPosition(p.x, y, p.z);
      root.addChild(lit);
      root.addChild(glow);
      this.lights.push(lit, glow);
    }
    // Wreaths on the streetlights and garlands on the shopfronts, downtown in both towns.
    const wreath = wreathModel();
    for (const pole of wreathSpots(this.poles.filter((p) => p.kind === 'streetlight'))) {
      const e = meshEntity(device, 'Wreath', wreath, { castShadows: false });
      e.setPosition(pole.x - Math.sin(pole.yaw) * 0.12, pole.y + 3.6, pole.z - Math.cos(pole.yaw) * 0.12);
      e.setEulerAngles(0, (pole.yaw * 180) / Math.PI, 0);
      root.addChild(e);
      this.wreaths.push({ pole, entity: e });
    }
    const spans = garlandSpans(this.world);
    const { green, bulbs, lights } = garlandMeshes(spans, (x, z) => this.world.terrain.heightAt(x, z));
    if (green.vertexCount) root.addChild(meshEntity(device, 'Garlands', green, { castShadows: false }));
    if (bulbs.vertexCount) {
      const lit = meshEntity(device, 'Garland bulbs', bulbs, { material: glowMaterial(), castShadows: false });
      const glows = new MeshData();
      for (const b of lights) bulbGlow(glows, b.x, b.y, b.z, 0.45, festiveRules.warm, 1, 0);
      const glow = meshEntity(device, 'Garland glow', glows, { material: bulbGlowMaterial(), castShadows: false });
      root.addChild(lit);
      root.addChild(glow);
      this.lights.push(lit, glow);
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
    for (const w of this.wreaths) w.entity.enabled = w.pole.state === 'up';
  }
}
