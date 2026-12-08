// Renders Mt. Tam's autumn downhill mountain bike runs (specs/52-autumn.md#downhill-mountain-biking):
// built trail features (tabletops, step-downs, berms, drops, rollers), start/gate banners,
// bike racks at each launch and Repack top, and Birch in his autumn trail-steward jacket.
import { type AppBase, Entity, type Mesh, MeshInstance } from 'playcanvas';
import { MeshData, shade } from '../world/lowpoly';
import type { MillValley } from '../world/map';
import type { MtbFeature, MtbRun, MtbTry } from '../gameplay/mtb';
import { lowPolyMaterial, toMesh } from './meshes';
import { PersonActor } from './actors';
import { personModelFor } from './person-models';

function featureMesh(f: MtbFeature): MeshData {
  const m = new MeshData();
  const dirt = 0x8b6844;
  const lip = 0x735232;
  const wood = 0x7b5636;
  const halfW = f.width * 0.5;
  if (f.kind === 'berm') {
    const bank = f.bank ?? 1;
    // Banked dirt wall on the outside of the turn.
    m.box(bank * halfW * 0.45, f.height * 0.45, 0, f.width * 0.55, f.height * 0.9, f.length * 0.85, dirt);
    return m;
  }
  if (f.kind === 'tabletop') {
    m.box(0, f.height * 0.5, 0, f.width, f.height, f.length * 0.45, dirt);
    m.box(0, f.height * 0.3, -f.length * 0.34, f.width * 0.96, f.height * 0.6, f.length * 0.28, lip);
    m.box(0, f.height * 0.3, f.length * 0.34, f.width * 0.96, f.height * 0.6, f.length * 0.28, lip);
    return m;
  }
  if (f.kind === 'drop') {
    // Timber drop lip with dark dirt run-in.
    m.box(0, f.height * 0.45, -f.length * 0.1, f.width, f.height * 0.9, f.length * 0.7, dirt);
    m.box(0, f.height * 0.92, f.length * 0.22, f.width * 0.95, 0.14, 0.9, wood);
    return m;
  }
  if (f.kind === 'stepDown') {
    m.box(0, f.height * 0.42, 0, f.width, f.height * 0.84, f.length * 0.72, lip);
    return m;
  }
  // Roller.
  m.lump(0, f.height * 0.35, 0, f.width * 0.52, f.height * 0.55, f.length * 0.45, { bottom: shade(dirt, -0.2), top: dirt });
  return m;
}

function gateBannerMesh(): MeshData {
  const m = new MeshData();
  const post = 0x5d4530;
  const flag = 0xe86c22;
  m.box(-5.5, 1.5, 0, 0.16, 3.0, 0.16, post);
  m.box(5.5, 1.5, 0, 0.16, 3.0, 0.16, post);
  m.box(-5.5, 2.55, 0.28, 0.08, 0.55, 0.75, flag);
  m.box(5.5, 2.55, 0.28, 0.08, 0.55, 0.75, flag);
  return m;
}

function rackMesh(): MeshData {
  const m = new MeshData();
  const frame = 0x3b4248;
  const bike = 0xe0a42c;
  const tire = 0x222222;
  // Simple steel bike rack with two parked mountain bikes standing in it.
  m.box(0, 0.45, 0, 2.6, 0.08, 0.08, frame);
  m.box(-1.2, 0.22, 0, 0.08, 0.45, 0.7, frame);
  m.box(1.2, 0.22, 0, 0.08, 0.45, 0.7, frame);
  for (const bx of [-0.55, 0.55]) {
    m.box(bx, 0.36, -0.45, 0.1, 0.65, 0.65, tire);
    m.box(bx, 0.36, 0.45, 0.1, 0.65, 0.65, tire);
    m.box(bx, 0.66, 0, 0.08, 0.12, 1.05, bike);
    m.box(bx, 0.96, -0.35, 0.55, 0.06, 0.06, frame);
  }
  return m;
}

export class MtbRenderer {
  private readonly root = new Entity('Autumn MTB');
  private built = false;
  private gateMesh: Mesh | null = null;
  private activeGate: Entity | null = null;
  private birch: PersonActor | null = null;

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
  ) {
    app.root.addChild(this.root);
    this.root.enabled = false;
  }

  private build(runs: readonly MtbRun[], birchAt: { x: number; z: number } | null) {
    this.built = true;
    const rack = toMesh(this.app.graphicsDevice, rackMesh());
    rack.incRefCount();
    this.gateMesh = toMesh(this.app.graphicsDevice, gateBannerMesh());
    this.gateMesh.incRefCount();

    for (const run of runs) {
      // Bike rack at each launch and Repack top.
      const r = run.rack;
      const ry = this.world.terrain.heightAt(r.x, r.z);
      const re = new Entity(`MtbRack-${run.id}`);
      re.addComponent('render', { meshInstances: [new MeshInstance(rack, lowPolyMaterial())], castShadows: true, receiveShadows: true });
      re.setPosition(r.x, ry, r.z);
      re.setEulerAngles(0, (r.yaw * 180) / Math.PI, 0);
      this.root.addChild(re);

      // Start banner at run start.
      const s0 = run.points[0],
        s1 = run.points[1];
      const syaw = Math.atan2(-(s1.x - s0.x), -(s1.z - s0.z));
      const se = new Entity(`MtbStart-${run.id}`);
      se.addComponent('render', { meshInstances: [new MeshInstance(this.gateMesh, lowPolyMaterial())], castShadows: false, receiveShadows: true });
      se.setPosition(s0.x, this.world.terrain.heightAt(s0.x, s0.z), s0.z);
      se.setEulerAngles(0, (syaw * 180) / Math.PI, 0);
      this.root.addChild(se);

      // Built trail features.
      for (let i = 0; i < run.features.length; i++) {
        const f = run.features[i];
        const fy = this.world.terrain.heightAt(f.x, f.z);
        const yaw = Math.atan2(-f.dx, -f.dz);
        const fe = new Entity(`MtbFeature-${run.id}-${i}`);
        fe.addComponent('render', {
          meshInstances: [new MeshInstance(toMesh(this.app.graphicsDevice, featureMesh(f)), lowPolyMaterial())],
          castShadows: false,
          receiveShadows: true,
        });
        fe.setPosition(f.x, fy, f.z);
        fe.setEulerAngles(0, (yaw * 180) / Math.PI, 0);
        this.root.addChild(fe);
      }
    }

    // Active next-gate marker while riding a timed run.
    this.activeGate = new Entity('MtbActiveGate');
    this.activeGate.addComponent('render', { meshInstances: [new MeshInstance(this.gateMesh, lowPolyMaterial())], castShadows: false, receiveShadows: true });
    this.activeGate.enabled = false;
    this.root.addChild(this.activeGate);

    // Birch in an autumn trail-steward light jacket at Gardner Lookout.
    if (birchAt) {
      const look = {
        skin: 0xd9a882,
        hair: 0x4b3424,
        hairStyle: 'cap' as const,
        cap: 0x3f5e36,
        top: 'jacket' as const,
        shirt: 0xd4c29a,
        jacket: 0xb65524,
        bottom: 'pants' as const,
        pants: 0x3b4046,
        shoes: 0x4a3525,
        height: 1.82,
        build: 0.55,
      };
      this.birch = new PersonActor(this.app, 'birch-autumn', personModelFor('birch-autumn', look));
      this.birch.root.reparent(this.root);
      this.birch.stand(birchAt.x, this.world.terrain.heightAt(birchAt.x, birchAt.z), birchAt.z, 0.4);
    }
  }

  update(active: boolean, runs: readonly MtbRun[] | null, birchAt: { x: number; z: number } | null, currentTry: MtbTry | null) {
    this.root.enabled = active;
    if (!active || !runs) return;
    if (!this.built) this.build(runs, birchAt);

    if (this.activeGate) {
      if (currentTry && !currentTry.finished && currentTry.nextGate < currentTry.run.gates.length) {
        const g = currentTry.run.gates[currentTry.nextGate];
        const gy = this.world.terrain.heightAt(g.x, g.z);
        this.activeGate.setPosition(g.x, gy, g.z);
        this.activeGate.setEulerAngles(0, (Math.atan2(-g.dx, -g.dz) * 180) / Math.PI, 0);
        this.activeGate.enabled = true;
      } else {
        this.activeGate.enabled = false;
      }
    }
  }
}
