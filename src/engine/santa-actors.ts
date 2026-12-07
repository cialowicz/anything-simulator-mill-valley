// Santa's rescue on screen (specs/48-seasons.md#santa): Juniper the elf at Pantoll, Santa by his
// crashed sleigh, Hal by the plow (or up on the road below the crash with it), the reindeer out
// in their groups (or home by the sleigh), the sleigh lying askew until its runners are fitted,
// the presents flung from a sleigh (all of them one instanced draw per color), a star popping up
// over each house reached, and the sleigh flying off with Santa after his round. Winter only.
import { BUFFER_DYNAMIC, Entity, Mat4, MeshInstance, Quat, Vec3, VertexBuffer, VertexFormat, type AppBase, type Mesh } from 'playcanvas';
import { presentColors, santaRules, type DeliveryRound, type DepartingSleigh, type Present, type SantaQuest } from '../gameplay/santa';
import type { Season } from '../gameplay/seasons';
import { specs, type PlaneSpec } from '../gameplay/vehicles';
import type { MillValley } from '../world/map';
import { MeshData } from '../world/lowpoly';
import { personModel } from '../world/models/people';
import { sleighModel } from '../world/models/sleigh';
import { starModel } from '../world/models/winter';
import type { PersonLook } from '../world/models/types';
import { cached, PersonActor, VehicleRig, vehicleModelFor } from './actors';
import { glowMaterial, lowPolyMaterial, meshEntity } from './meshes';
import { ReindeerActor, TeamGait } from './reindeer-actor';
import { vehicleModel } from '../world/models/vehicles';
import type { Point } from '../world/map';
import { gallopPace, gallopPose, strideRate } from '../gameplay/reindeer-gait';

const base: Omit<PersonLook, 'skin' | 'hair' | 'shirt' | 'pants' | 'shoes' | 'height' | 'build' | 'hairStyle'> = { beard: 'none', glasses: 'none', top: 'jacket', bottom: 'pants', bag: 'none', camo: 'none' };
const looks: Record<'juniper' | 'santa' | 'hal', PersonLook> = {
  // An elf in a green coat and a red beanie.
  juniper: { ...base, skin: 0xe8b996, hair: 0x7a3d1c, shirt: 0xf2efe6, jacket: 0x2e8b3e, pants: 0x1f5a2e, shoes: 0x5a2d14, height: 1.35, build: 0.25, hairStyle: 'beanie', cap: 0xc8362e },
  // The folklore figure: a red suit, a white beard, boots and a red cap.
  santa: { ...base, skin: 0xf0c4a8, hair: 0xf4f4f0, shirt: 0xf4f4f0, jacket: 0xc8231c, pants: 0xc8231c, shoes: 0x1a1a18, height: 1.75, build: 1, hairStyle: 'beanie', cap: 0xc8231c, beard: 'full', glasses: 'round', senior: true },
  // Public works' orange.
  hal: { ...base, skin: 0x8d5a3b, hair: 0x2b2420, shirt: 0x4a5a6b, jacket: 0xf07b1e, pants: 0x2f3b4a, shoes: 0x3a2a1c, height: 1.8, build: 0.7, hairStyle: 'cap', cap: 0xf07b1e, beard: 'stubble' },
};

export class SantaRenderer {
  private root: Entity | null = null;
  private people = new Map<string, { actor: PersonActor; height: number }>();
  private deer: ReindeerActor[] = [];
  /** Each reindeer's place in its stride (0–1). */
  private strides: number[] = [];
  private crashed: Entity | null = null;
  private cloud: PresentCloud | null = null;
  /** Stars popping up over houses just reached: where, and how long they've shown (s). */
  private pops: { at: Point; t: number }[] = [];
  private stars: Entity[] = [];
  /** Hal's plow parked on the road below the crash, and the sleigh flying off with Santa. */
  private plow: VehicleRig | null = null;
  private departing: VehicleRig | null = null;
  private readonly gait = new TeamGait();

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
    private readonly quest: SantaQuest,
  ) {}

  private build() {
    const root = new Entity('Santa');
    this.app.root.addChild(root);
    for (const [who, look] of Object.entries(looks)) this.people.set(who, { actor: new PersonActor(this.app, `santa-${who}`, personModel(look)), height: look.height });
    const device = this.app.graphicsDevice;
    this.deer = this.quest.spots.map((_, i) => {
      const d = new ReindeerActor(this.app);
      root.addChild(d.root);
      this.strides[i] = i * 0.13;
      return d;
    });
    const c = this.quest.places.crash;
    this.crashed = meshEntity(device, "Santa's sleigh (crashed)", cached(this.app, 'sleigh-crashed', () => {
      // The sleigh alone, without its team.
      return sleighModel(specs.sleigh as PlaneSpec, false).body;
    }));
    this.crashed.setPosition(c.x, this.world.terrain.heightAt(c.x, c.z) - 0.3, c.z);
    this.crashed.setEulerAngles(8, 35, -14);
    root.addChild(this.crashed);
    return root;
  }

  private stand(who: string, dt: number, x: number, z: number, faceX: number, faceZ: number) {
    const p = this.people.get(who)!;
    p.actor.visible = true;
    const yaw = Math.atan2(-(faceX - x), -(faceZ - z));
    const pose = p.actor.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: p.height, yaw });
    p.actor.apply(pose);
    p.actor.stand(x, this.world.terrain.heightAt(x, z), z, yaw);
  }

  /** A gold star pops up over a house just reached. */
  pop(at: Point) {
    this.pops.push({ at, t: 0 });
    if (this.pops.length > 30) this.pops.shift();
  }

  /**
   * Draws it all for this moment: `eye` is where you look from, `sleighOut` whether the real
   * sleigh is parked; `free` the presents flung for fun, `departing` the sleigh flying off with
   * Santa, and `out` whether Santa and his team are off with the sleigh (a round, the drop-off, or
   * away on his trip).
   */
  update(dt: number, season: Season, eye: { x: number; z: number }, sleighOut: boolean, round: DeliveryRound | null, extra: { free?: DeliveryRound; departing?: DepartingSleigh | null; out?: boolean } = {}) {
    if (season !== 'winter') {
      if (this.root) this.root.enabled = false;
      for (const p of this.people.values()) p.actor.visible = false;
      if (this.plow) this.plow.root.enabled = false;
      if (this.departing) this.departing.root.enabled = false;
      return;
    }
    this.root ??= this.build();
    this.root.enabled = true;
    const q = this.quest;
    const { juniper, crash } = q.places;
    this.stand('juniper', dt, juniper.x, juniper.z, eye.x, eye.z);
    // Hal: by the plow downtown, or up on the road below the crash beside it, with the runners.
    const hal = q.halAt();
    this.stand('hal', dt, hal.x, hal.z, eye.x, eye.z);
    this.drawPlow(q.halAway ? q.plowUp : null);
    // Santa by his sleigh once you've found him (at Pantoll after the first round); stuck in the snow before;
    // off with the sleigh in a round, or flying away.
    const home = q.home();
    const santa = this.people.get('santa')!;
    this.stand('santa', dt, home.x + 3, home.z + 2, eye.x, eye.z);
    if (q.progress.step === 'meet' || q.progress.step === 'santa') santa.actor.root.setLocalPosition(crash.x + 3, this.world.terrain.heightAt(crash.x + 3, crash.z + 2) - 0.6, crash.z + 2);
    santa.actor.visible = !extra.out;
    this.drawDeparting(dt, extra.departing ?? null);
    // The reindeer: out where they bolted, or home in a row by the sleigh.
    const found = q.progress.found;
    q.spots.forEach((p, i) => {
      const d = this.deer[i];
      const e = d.root;
      // Following you: galloping along behind, its legs in a gallop's order and bounding with each stride.
      const f = q.herd.get(i);
      if (f) {
        this.strides[i] = (this.strides[i] + dt * strideRate(f.speed, false)) % 1;
        d.pose(gallopPose(this.strides[i], gallopPace(f.speed, false)));
        e.enabled = true;
        e.setPosition(f.x, this.world.terrain.heightAt(f.x, f.z), f.z);
        // Facing its heading (the model faces −z).
        e.setEulerAngles(0, (f.yaw * 180) / Math.PI, 0);
        return;
      }
      d.pose(gallopPose(0, 0));
      const at = found.includes(i) ? { x: home.x - 6 + (i % 2) * 1.2, z: home.z - 4 - Math.floor(i / 2) * 2.2 } : p;
      e.enabled = !((sleighOut || extra.out) && found.includes(i));
      e.setPosition(at.x, this.world.terrain.heightAt(at.x, at.z), at.z);
      e.setEulerAngles(0, (i * 47) % 360, 0);
    });
    this.crashed!.enabled = !sleighOut && q.progress.rounds === 0;
    this.drawRound(round, extra.free ?? null, dt);
  }

  /** Hal's plow parked along the road below the crash while he's up there. */
  private drawPlow(at: (Point & { yaw: number }) | null) {
    if (!at) {
      if (this.plow) this.plow.root.enabled = false;
      return;
    }
    this.plow ??= new VehicleRig(this.app, 'santa-plow', vehicleModelFor('santa-plow', () => vehicleModel(specs.plow)));
    const rig = this.plow;
    rig.root.enabled = true;
    rig.root.setPosition(at.x, this.world.ground(at.x, at.z, this.world.terrain.heightAt(at.x, at.z) + 3).y, at.z);
    rig.root.setEulerAngles(0, (at.yaw * 180) / Math.PI, 0);
    rig.nightLights(true);
  }

  /** The sleigh flying off with Santa aboard, its team galloping and its lights lit. */
  private drawDeparting(dt: number, s: DepartingSleigh | null) {
    if (!s) {
      if (this.departing) this.departing.root.enabled = false;
      return;
    }
    this.departing ??= new VehicleRig(this.app, 'santa-departing', vehicleModelFor('santa-departing', () => sleighModel(specs.sleigh as PlaneSpec)));
    const rig = this.departing;
    rig.root.enabled = true;
    rig.root.setPosition(s.x, s.y, s.z);
    // Nose up a little as it climbs.
    rig.root.setEulerAngles(s.airborne ? 8 : 0, (s.yaw * 180) / Math.PI, 0);
    rig.nightLights(false);
    if (rig.team) this.gait.update(dt, rig.team, s.speed, s.airborne);
    // Santa on the seat's right side.
    const seat = (rig.model as Partial<{ seat: [number, number, number] }>).seat;
    const santa = this.people.get('santa')!;
    if (!seat) return;
    const point = new Vec3();
    rig.root.getWorldTransform().transformPoint(new Vec3(seat[0] + 0.32, seat[1], seat[2]), point);
    santa.actor.visible = true;
    santa.actor.apply(santa.actor.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: santa.height, riding: { posture: 'cruiser', pedal: 0 } }));
    santa.actor.sit(point, rig.root.getRotation());
  }

  /** The presents flung in a round and for fun, and a star popping up over each house reached. */
  private drawRound(round: DeliveryRound | null, free: DeliveryRound | null, dt: number) {
    this.cloud ??= new PresentCloud(this.app, this.root!);
    this.cloud.draw([round?.presents ?? [], free?.presents ?? []]);
    const device = this.app.graphicsDevice;
    this.pops = this.pops.filter((p) => (p.t += dt) < 1.6);
    while (this.stars.length < this.pops.length) {
      const e = meshEntity(device, 'Reached star', cached(this.app, 'target-star', () => starModel(3)), { material: glowMaterial(), castShadows: false });
      this.root!.addChild(e);
      this.stars.push(e);
    }
    this.stars.forEach((e, k) => {
      const p = this.pops[k];
      e.enabled = !!p;
      if (!p) return;
      // Rising from over the roof and shrinking away.
      const k01 = p.t / 1.6;
      e.setPosition(p.at.x, this.world.terrain.heightAt(p.at.x, p.at.z) + 10 + 12 * k01, p.at.z);
      const size = 1 - 0.7 * k01;
      e.setLocalScale(size, size, size);
    });
  }
}

/**
 * Every present in one instanced draw per color: falling and tumbling, or lying where it landed.
 * The instance buffers are sized for the most a round and free flight can show together.
 */
class PresentCloud {
  private readonly parts: { instance: MeshInstance; buffer: VertexBuffer; data: Float32Array; count: number }[];
  private readonly capacity = Math.ceil((2 * santaRules.shown) / presentColors.length) + 64;
  private readonly m = new Mat4();
  private readonly q = new Quat();
  private readonly v = new Vec3();
  private readonly one = new Vec3(1, 1, 1);

  constructor(app: AppBase, root: Entity) {
    const device = app.graphicsDevice;
    const format = VertexFormat.getDefaultInstancingFormat(device);
    const entity = new Entity('Presents');
    this.parts = presentColors.map((color) => {
      const mesh: Mesh = cached(app, `present-${color}`, () => {
        const m = new MeshData();
        m.box(0, 0.2, 0, 0.4, 0.4, 0.4, color);
        m.box(0, 0.41, 0, 0.42, 0.04, 0.08, 0xf2d24a);
        m.box(0, 0.41, 0, 0.08, 0.04, 0.42, 0xf2d24a);
        return m;
      });
      const buffer = new VertexBuffer(device, format, this.capacity, { usage: BUFFER_DYNAMIC });
      const instance = new MeshInstance(mesh, lowPolyMaterial());
      instance.setInstancing(buffer);
      // Spread all over town: drawn whole, never culled by the box's own bounds.
      instance.cull = false;
      instance.instancingCount = 0;
      return { instance, buffer, data: new Float32Array(this.capacity * 16), count: 0 };
    });
    entity.addComponent('render', { meshInstances: this.parts.map((p) => p.instance), castShadows: false, receiveShadows: true });
    root.addChild(entity);
  }

  /** Writes each present's place and turn into its color's buffer. */
  draw(sacks: readonly (readonly Present[])[]) {
    for (const p of this.parts) p.count = 0;
    for (const sack of sacks)
      for (const p of sack) {
        const part = this.parts[presentColors.indexOf(p.color)] ?? this.parts[0];
        if (part.count >= this.capacity) continue;
        // Tumbling as it falls; lying flat, turned its own way, once landed.
        if (p.landed) this.q.setFromEulerAngles(0, (p.turn * 180) / Math.PI, 0);
        else this.q.setFromEulerAngles((p.turn * 120) / Math.PI, (p.turn * 180) / Math.PI, (p.turn * 70) / Math.PI);
        this.m.setTRS(this.v.set(p.x, p.y, p.z), this.q, this.one);
        part.data.set(this.m.data, part.count * 16);
        part.count++;
      }
    for (const p of this.parts) {
      if (p.count) p.buffer.setData(p.data);
      p.instance.instancingCount = p.count;
      p.instance.visible = p.count > 0;
    }
  }
}
