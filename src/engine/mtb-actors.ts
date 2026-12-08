// Renders Mt. Tam's autumn downhill mountain bike runs (specs/52-autumn.md#downhill-mountain-biking):
// each run's tread and built features (tabletops, step-downs, drops, rollers) as one mesh drawn
// from the heights the bike rides, start/gate banners, bike racks at each launch and Repack top,
// and Birch in his autumn trail-steward jacket.
import { type AppBase, Entity, type Mesh, MeshInstance } from 'playcanvas';
import { MeshData } from '../world/lowpoly';
import type { MillValley } from '../world/map';
import type { MtbRun, MtbTry } from '../gameplay/mtb';
import { trailRibbonMesh } from '../world/mtb-trail';
import { lowPolyMaterial, toMesh } from './meshes';
import { PersonActor } from './actors';
import { personModelFor } from './person-models';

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
  /** The next gates ahead while riding a timed run (specs/52-autumn.md#r3--the-downhill-feel). */
  private readonly nextGates: Entity[] = [];
  private birch: PersonActor | null = null;

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
  ) {
    app.root.addChild(this.root);
    this.root.enabled = false;
  }

  /** The ground's height at (x, z): in autumn, the trail's, as the bike rides it. */
  private groundY(x: number, z: number) {
    return this.world.ground(x, z, 1e4).y;
  }

  private build(runs: readonly MtbRun[], birchAt: { x: number; z: number } | null) {
    this.built = true;
    const groundY = (x: number, z: number) => this.groundY(x, z);
    const rack = toMesh(this.app.graphicsDevice, rackMesh());
    rack.incRefCount();
    this.gateMesh = toMesh(this.app.graphicsDevice, gateBannerMesh());
    this.gateMesh.incRefCount();

    for (const run of runs) {
      // Bike rack at each launch and Repack top.
      const r = run.rack;
      const ry = groundY(r.x, r.z);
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
      se.setPosition(s0.x, groundY(s0.x, s0.z), s0.z);
      se.setEulerAngles(0, (syaw * 180) / Math.PI, 0);
      this.root.addChild(se);

      // The tread and its built features, one mesh per run, laid out around its start (so its
      // coordinates stay small).
      const trail = new MeshData();
      const home = (p: [number, number, number]): [number, number, number] => [p[0] - s0.x, p[1], p[2] - s0.z];
      trail.append(trailRibbonMesh(run.points, groundY, run.features), home);
      const te = new Entity(`MtbTrail-${run.id}`);
      te.addComponent('render', {
        meshInstances: [new MeshInstance(toMesh(this.app.graphicsDevice, trail), lowPolyMaterial())],
        castShadows: false,
        receiveShadows: true,
      });
      te.setPosition(s0.x, 0, s0.z);
      this.root.addChild(te);
    }

    // The next three gates while riding a timed run, so the line ahead reads.
    for (let k = 0; k < 3; k++) {
      const gate = new Entity(`MtbNextGate-${k}`);
      gate.addComponent('render', { meshInstances: [new MeshInstance(this.gateMesh, lowPolyMaterial())], castShadows: false, receiveShadows: true });
      gate.enabled = false;
      this.root.addChild(gate);
      this.nextGates.push(gate);
    }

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
      this.birch.stand(birchAt.x, groundY(birchAt.x, birchAt.z), birchAt.z, 0.4);
    }
  }

  update(active: boolean, runs: readonly MtbRun[] | null, birchAt: { x: number; z: number } | null, currentTry: MtbTry | null) {
    this.root.enabled = active;
    if (!active || !runs) return;
    if (!this.built) this.build(runs, birchAt);

    const riding = currentTry && !currentTry.finished ? currentTry : null;
    this.nextGates.forEach((gate, k) => {
      const g = riding?.run.gates[riding.nextGate + k];
      gate.enabled = Boolean(g);
      if (!g) return;
      gate.setPosition(g.x, this.groundY(g.x, g.z), g.z);
      gate.setEulerAngles(0, (Math.atan2(-g.dx, -g.dz) * 180) / Math.PI, 0);
    });
  }
}
