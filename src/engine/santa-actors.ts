// Santa's rescue on screen (specs/48-seasons.md#santa): Juniper the elf at Pantoll, Santa by his
// crashed sleigh, Hal by the plow, the reindeer out on the mountain (or home by the sleigh), the
// sleigh lying askew until its runners are fitted, and a delivery round's presents and the
// stars over its target houses. Winter only.
import { Entity, type AppBase } from 'playcanvas';
import type { DeliveryRound, SantaQuest } from '../gameplay/santa';
import type { Season } from '../gameplay/seasons';
import { specs, type PlaneSpec } from '../gameplay/vehicles';
import type { MillValley } from '../world/map';
import { MeshData } from '../world/lowpoly';
import { personModel } from '../world/models/people';
import { sleighModel } from '../world/models/sleigh';
import { starModel } from '../world/models/winter';
import type { PersonLook } from '../world/models/types';
import { cached, PersonActor } from './actors';
import { glowMaterial, meshEntity } from './meshes';
import { ReindeerActor } from './reindeer-actor';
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
  private presents: Entity[] = [];
  private stars: Entity[] = [];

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
      const whole = sleighModel(specs.sleigh as PlaneSpec).body;
      const m = new MeshData();
      m.append(whole);
      return m;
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

  /** Draws it all for this moment: `eye` is where you look from, `sleighOut` whether the real sleigh is parked. */
  update(dt: number, season: Season, eye: { x: number; z: number }, sleighOut: boolean, round: DeliveryRound | null) {
    if (season !== 'winter') {
      if (this.root) this.root.enabled = false;
      for (const p of this.people.values()) p.actor.visible = false;
      return;
    }
    this.root ??= this.build();
    this.root.enabled = true;
    const q = this.quest;
    const { juniper, crash, hal } = q.places;
    this.stand('juniper', dt, juniper.x, juniper.z, eye.x, eye.z);
    this.stand('hal', dt, hal.x, hal.z, eye.x, eye.z);
    // Santa by his sleigh once you've found him (at Pantoll after the first round); stuck in the snow before.
    const home = q.home();
    this.stand('santa', dt, home.x + 3, home.z + 2, eye.x, eye.z);
    if (q.progress.step === 'meet' || q.progress.step === 'santa') this.people.get('santa')!.actor.root.setLocalPosition(crash.x + 3, this.world.terrain.heightAt(crash.x + 3, crash.z + 2) - 0.6, crash.z + 2);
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
      e.enabled = !(sleighOut && found.includes(i));
      e.setPosition(at.x, this.world.terrain.heightAt(at.x, at.z), at.z);
      e.setEulerAngles(0, (i * 47) % 360, 0);
    });
    this.crashed!.enabled = !sleighOut && q.progress.rounds === 0;
    this.drawRound(round);
  }

  /** A delivery round: the presents falling and lying, and a star over each target house. */
  private drawRound(round: DeliveryRound | null) {
    const device = this.app.graphicsDevice;
    const presents = round?.presents ?? [];
    while (this.presents.length < presents.length) {
      const k = this.presents.length;
      const color = presents[k].color;
      const e = meshEntity(device, 'Present', cached(this.app, `present-${color}`, () => {
        const m = new MeshData();
        m.box(0, 0.2, 0, 0.4, 0.4, 0.4, color);
        m.box(0, 0.41, 0, 0.42, 0.04, 0.08, 0xf2d24a);
        m.box(0, 0.41, 0, 0.08, 0.04, 0.42, 0xf2d24a);
        return m;
      }));
      this.root!.addChild(e);
      this.presents.push(e);
    }
    this.presents.forEach((e, k) => {
      const p = presents[k];
      e.enabled = !!p;
      if (p) e.setPosition(p.x, p.y, p.z);
    });
    const targets = round?.targets ?? [];
    while (this.stars.length < targets.length) {
      const e = meshEntity(device, 'Target star', cached(this.app, 'target-star', () => starModel(3)), { material: glowMaterial(), castShadows: false });
      this.root!.addChild(e);
      this.stars.push(e);
    }
    this.stars.forEach((e, k) => {
      const t = targets[k];
      e.enabled = !!t && !round!.reached[k];
      if (t) e.setPosition(t.x, this.world.terrain.heightAt(t.x, t.z) + 22, t.z);
    });
  }
}
