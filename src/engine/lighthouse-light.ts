// Duxbury Point Light's lamp (specs/03-mill-valley-map.md#duxbury-point-light): from dusk to
// dawn, while the street lights are on, the lantern glows and two beams sweep round it.
import { type AppBase, Entity } from 'playcanvas';
import { MeshData } from '../world/lowpoly';
import { beamYaw, type LighthouseLayout } from '../world/lighthouse';
import { bulbGlowMaterial, glowMaterial, meshEntity, night } from './meshes';

/** How far out each beam reaches, and how wide it is there, m. */
const beam = { reach: 300, spread: 18 };

export class LighthouseLight {
  private readonly root: Entity;
  private readonly beams: Entity;

  constructor(app: AppBase, layout: LighthouseLayout) {
    const { lantern } = layout;
    this.root = new Entity('Lighthouse light');
    this.root.setPosition(lantern.x, lantern.y, lantern.z);
    const lamp = new MeshData();
    lamp.blob(0, 0, 0, 0.55, 0.7, 0.55, 0xfff1c4, 6);
    this.root.addChild(meshEntity(app.graphicsDevice, 'Lantern glow', lamp, { castShadows: false, receiveShadows: false, material: glowMaterial() }));
    // Two faint cones, back to back, opening out from the lamp: added light, seen from either side.
    const cones = new MeshData();
    for (const way of [1, -1]) cones.cylinder([0, 0, way * 0.6], [0, 0, way * beam.reach], 0.35, beam.spread / 2, 8, 0x2c2618);
    this.beams = meshEntity(app.graphicsDevice, 'Lighthouse beams', cones, { castShadows: false, receiveShadows: false, material: bulbGlowMaterial() });
    this.root.addChild(this.beams);
    this.root.enabled = night.on;
    app.root.addChild(this.root);
  }

  /** Lit while the street lights are, the beams turned to the shared clock `time`, s. */
  update(time: number) {
    this.root.enabled = night.on;
    if (night.on) this.beams.setLocalEulerAngles(0, (beamYaw(time) * 180) / Math.PI, 0);
  }
}
