// Birch's ski runs on the mountain in winter (specs/48-seasons.md#skiing): each gate a pair of
// flags, red and blue in turn, the run's line pressed into the snow as a groove you can follow,
// and Birch the ski patroller in his red jacket at Gardner Lookout.
import { Entity, MeshInstance, type AppBase } from 'playcanvas';
import type { SkiRun } from '../gameplay/skiing';
import { skiRunRules } from '../gameplay/skiing';
import type { Season } from '../gameplay/seasons';
import type { MillValley, Point } from '../world/map';
import { personModel } from '../world/models/people';
import { gateFlagModel, grooveMesh } from '../world/models/winter';
import { cached, PersonActor } from './actors';
import { darkenMaterial, meshEntity, toMesh } from './meshes';

export class SkiRenderer {
  private root: Entity | null = null;
  private birch: PersonActor | null = null;

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
  ) {}

  private build(runs: readonly SkiRun[]) {
    const root = new Entity('Ski runs');
    const device = this.app.graphicsDevice;
    for (const run of runs) {
      const groove = grooveMesh(run.points, this.world.terrain);
      if (groove.vertexCount) {
        const e = new Entity('Ski run groove');
        e.addComponent('render', { meshInstances: [new MeshInstance(toMesh(device, groove), darkenMaterial())], castShadows: false, receiveShadows: false });
        root.addChild(e);
      }
      run.gates.forEach((g, k) => {
        const color = k % 2 ? 0x2d6fb8 : 0xd8322a;
        for (const s of [-1, 1]) {
          const x = g.x - g.dz * s * (skiRunRules.width / 2),
            z = g.z + g.dx * s * (skiRunRules.width / 2);
          const flag = meshEntity(device, 'Gate flag', cached(this.app, `gate-flag-${color}`, () => gateFlagModel(color)));
          flag.setPosition(x, this.world.terrain.heightAt(x, z), z);
          flag.setEulerAngles(0, (Math.atan2(g.dx, g.dz) * 180) / Math.PI, 0);
          root.addChild(flag);
        }
      });
    }
    this.app.root.addChild(root);
    // A ski patroller's red jacket, a white cross on it, and a red beanie.
    this.birch = new PersonActor(this.app, 'birch', personModel({ skin: 0xc68c64, hair: 0xb07a3a, shirt: 0xf2efe6, pants: 0x2a2d31, shoes: 0x3a2a1c, height: 1.82, build: 0.55, hairStyle: 'beanie', cap: 0xc8231c, top: 'jacket', jacket: 0xd8322a, bottom: 'pants', beard: 'stubble', glasses: 'sunglasses', bag: 'none', camo: 'none' }));
    return root;
  }

  update(dt: number, season: Season, runs: readonly SkiRun[] | null, birch: Point | null, eye: Point) {
    if (season !== 'winter' || !runs) {
      if (this.root) this.root.enabled = false;
      if (this.birch) this.birch.visible = false;
      return;
    }
    this.root ??= this.build(runs);
    this.root.enabled = true;
    if (!birch || !this.birch) return;
    const yaw = Math.atan2(-(eye.x - birch.x), -(eye.z - birch.z));
    this.birch.visible = true;
    this.birch.apply(this.birch.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.82, yaw }));
    this.birch.stand(birch.x, this.world.terrain.heightAt(birch.x, birch.z), birch.z, yaw);
  }
}
