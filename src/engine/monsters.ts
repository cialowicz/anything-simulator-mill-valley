// Draws monsters: zombies, runners and brutes as jointed people with their own gaits (brutes
// scaled up), slimes as wobbling blobs. Eyes glow at night. The down lie flat; the defeated
// shrink away.
import { type AppBase, Entity, type Mesh, Quat, Vec3 } from 'playcanvas';
import { monsterRules, type Monster, type Monsters } from '../gameplay/monsters';
import { MeshData } from '../world/lowpoly';
import { clutchGlow, clutchModel, monsterLook, nestCore, nestGlow, nestModel, nestOpenModel, personModel, podGlow, podModel, scuttlerModel, slimeModel, swimmerModel, tideMotherGlow, tideMotherModel } from '../world/models';
import { PersonActor } from './actors';
import { dollPose } from '../gameplay/ragdoll';
import { glowMaterial, meshEntity, night, toMesh } from './meshes';

interface Actor {
  person?: PersonActor;
  blob?: Entity;
  eyes: Entity;
  scale: number;
  time: number;
  nest?: boolean;
  /** The nest drawn open (specs/22-story.md#the-nest-fight). */
  open?: boolean;
  /** A scuttler: it skitters, its eyes always glow, and it goes down on its back. */
  crab?: boolean;
  /** A swimmer, bobbing and leaping. */
  swim?: boolean;
  /** The Tide Mother, rising and sinking; a barnacle on her side. */
  mother?: boolean;
  barnacle?: boolean;
}

export class MonsterRenderer {
  private actors = new Map<number, Actor>();
  private meshes = new Map<string, Mesh>();
  /** The nest fight: whether it's cracked open, and how swollen before a slam (0–1). */
  nestOpen: () => boolean = () => false;
  nestSwell: () => number = () => 0;

  constructor(
    private readonly app: AppBase,
    private readonly monsters: Monsters,
  ) {}

  private mesh(key: string, build: () => MeshData) {
    let m = this.meshes.get(key);
    if (!m) {
      m = toMesh(this.app.graphicsDevice, build());
      m.incRefCount();
      this.meshes.set(key, m);
    }
    return m;
  }

  private build(m: Monster): Actor {
    const glow = (spread: number, y: number, z: number) =>
      meshEntity(
        this.app.graphicsDevice,
        'Eyes',
        this.mesh(`eyes-${spread}-${y}-${z}`, () => {
          const e = new MeshData();
          for (const x of [-spread, spread]) e.box(x, y, z, 0.035, 0.025, 0.02, 0xd8ff6a);
          return e;
        }),
        { castShadows: false, receiveShadows: false, material: glowMaterial() },
      );
    if (m.kind === 'nest') {
      // A pod that pulses slowly, its veins and eyes always glowing; open, its core glows.
      const open = this.nestOpen();
      const blob = meshEntity(this.app.graphicsDevice, 'Nest', this.mesh(open ? 'nest-open' : 'nest', open ? nestOpenModel : nestModel));
      const eyes = meshEntity(this.app.graphicsDevice, 'Nest glow', this.mesh(open ? 'nest-core' : 'nest-glow', open ? nestCore : nestGlow), {
        castShadows: false,
        receiveShadows: false,
        material: glowMaterial(),
      });
      blob.addChild(eyes);
      this.app.root.addChild(blob);
      return { blob, eyes, scale: 1, time: 0, nest: true, open };
    }
    if (m.kind === 'pod') {
      const blob = meshEntity(this.app.graphicsDevice, 'Nest pod', this.mesh('pod', podModel));
      const eyes = meshEntity(this.app.graphicsDevice, 'Pod glow', this.mesh('pod-glow', podGlow), { castShadows: false, receiveShadows: false, material: glowMaterial() });
      blob.addChild(eyes);
      this.app.root.addChild(blob);
      return { blob, eyes, scale: 1, time: m.id, nest: true };
    }
    if (m.kind === 'clutch') {
      // Tide Pools' eggs (specs/49-the-tide-things.md#tide-pools): glowing, pulsing slowly.
      const blob = meshEntity(this.app.graphicsDevice, 'Egg cluster', this.mesh('clutch', clutchModel));
      const eyes = meshEntity(this.app.graphicsDevice, 'Egg glow', this.mesh('clutch-glow', clutchGlow), { castShadows: false, receiveShadows: false, material: glowMaterial() });
      blob.addChild(eyes);
      this.app.root.addChild(blob);
      return { blob, eyes, scale: 1, time: m.id, nest: true };
    }
    if (m.kind === 'scuttler') {
      const blob = meshEntity(this.app.graphicsDevice, 'Scuttler', this.mesh('scuttler', scuttlerModel));
      const eyes = glow(0.14, 0.6, -0.31);
      blob.addChild(eyes);
      this.app.root.addChild(blob);
      return { blob, eyes, scale: 1, time: m.id, crab: true };
    }
    if (m.kind === 'mother') {
      // The Tide Mother (specs/49-the-tide-things.md#the-tide-mother): rising out of the bay, her eye always glowing.
      const blob = meshEntity(this.app.graphicsDevice, 'Tide Mother', this.mesh('tide-mother', tideMotherModel));
      const eyes = meshEntity(this.app.graphicsDevice, 'Tide Mother eye', this.mesh('tide-mother-eye', tideMotherGlow), { castShadows: false, receiveShadows: false, material: glowMaterial() });
      blob.addChild(eyes);
      this.app.root.addChild(blob);
      return { blob, eyes, scale: 1, time: 0, nest: true, mother: true };
    }
    if (m.kind === 'barnacle') {
      const blob = meshEntity(this.app.graphicsDevice, 'Barnacle', this.mesh('pod', podModel));
      const eyes = meshEntity(this.app.graphicsDevice, 'Barnacle glow', this.mesh('pod-glow', podGlow), { castShadows: false, receiveShadows: false, material: glowMaterial() });
      blob.addChild(eyes);
      this.app.root.addChild(blob);
      return { blob, eyes, scale: 0.9, time: m.id, nest: true, barnacle: true };
    }
    if (m.kind === 'swimmer') {
      const blob = meshEntity(this.app.graphicsDevice, 'Swimmer', this.mesh('swimmer', swimmerModel));
      const eyes = glow(0.1, 0.16, -0.9);
      blob.addChild(eyes);
      this.app.root.addChild(blob);
      return { blob, eyes, scale: 1, time: m.id, swim: true };
    }
    if (m.kind === 'slime' || m.kind === 'smallSlime') {
      const small = m.kind === 'smallSlime';
      const blob = meshEntity(this.app.graphicsDevice, 'Slime', this.mesh('slime-' + small, () => slimeModel(small)));
      const s = small ? 0.6 : 1;
      const eyes = glow(0.2 * s, 0.62 * s, -0.6 * s);
      blob.addChild(eyes);
      this.app.root.addChild(blob);
      return { blob, eyes, scale: 1, time: m.id };
    }
    const look = monsterLook(m.kind, m.id % 6);
    const model = personModel(look);
    const person = new PersonActor(this.app, `monster-${m.kind}-${m.kind === 'zombie' ? m.id % 6 : 0}`, model);
    // Eyes sit on the head, in front of the face.
    const head = model.parts.head;
    const ys = head.mesh.positions.filter((_, i) => i % 3 === 1);
    const zs = head.mesh.positions.filter((_, i) => i % 3 === 2);
    const top = Math.max(...ys);
    const eyes = glow(0.045, top * 0.55, Math.min(...zs) - 0.005);
    person.part('head').addChild(eyes);
    return { person, eyes, scale: m.kind === 'brute' ? 1.75 : 1, time: 0 };
  }

  update(dt: number, camera: { x: number; z: number }, range: number) {
    const seen = new Set<number>();
    for (const m of this.monsters.monsters) {
      if (Math.hypot(m.x - camera.x, m.z - camera.z) > range) continue;
      seen.add(m.id);
      let a = this.actors.get(m.id);
      // The nest cracks open: drawn anew.
      if (a && m.kind === 'nest' && a.open !== this.nestOpen()) {
        a.blob?.destroy();
        a = undefined;
      }
      if (!a) this.actors.set(m.id, (a = this.build(m)));
      a.time += dt;
      a.eyes.enabled = night.on || Boolean(a.nest) || Boolean(a.crab) || Boolean(a.swim);
      // Shrink away once defeated.
      const fade = m.state === 'defeated' ? Math.max(0, m.timer / 2) : 1;
      const lying = m.state === 'down' || m.state === 'defeated';
      if (a.blob && a.crab) {
        // Skittering side to side as it goes; flipped on its back while down.
        const skitter = m.speed > 0 ? Math.sin(a.time * 16) * 12 : 0;
        a.blob.setPosition(m.x, m.y + (lying ? 0.6 * fade : 0), m.z);
        a.blob.setEulerAngles(0, (m.yaw * 180) / Math.PI + skitter, lying ? 180 : 0);
        a.blob.setLocalScale(fade, fade, fade);
        continue;
      }
      if (a.blob && a.mother) {
        // Rising out of the bay over 3 s, swaying, and sinking away once beaten.
        const rise = Math.min(1, a.time / 3);
        const sink = m.state === 'defeated' ? 1 - fade : 0;
        a.blob.setPosition(m.x, m.y - 16 * (1 - rise) - 16 * sink + Math.sin(a.time * 0.7) * 0.3, m.z);
        a.blob.setEulerAngles(Math.sin(a.time * 0.5) * 2, (m.yaw * 180) / Math.PI, Math.cos(a.time * 0.6) * 2);
        continue;
      }
      if (a.blob && a.barnacle) {
        // Its glow at the barnacle's middle; shrinking away once popped.
        const s = a.scale * fade * (1 + Math.sin(a.time * 2.2) * 0.06);
        a.blob.setPosition(m.x, m.y + 1 - 1.35 * a.scale, m.z);
        a.blob.setLocalScale(s, s, s);
        continue;
      }
      if (a.blob && a.swim) {
        // Bobbing as it swims, leaping as it strikes (just after each attack), rolled over once beaten.
        const leap = m.cooldown > monsterRules.kinds.swimmer.every - 0.7 ? Math.sin(((monsterRules.kinds.swimmer.every - m.cooldown) / 0.7) * Math.PI) : 0;
        const bob = Math.sin(a.time * 4) * 0.06;
        a.blob.setPosition(m.x, m.y + bob + leap * 1.3 - (lying ? 0.2 : 0), m.z);
        a.blob.setEulerAngles(leap * 25, (m.yaw * 180) / Math.PI, lying ? 180 : Math.sin(a.time * 3) * 6);
        a.blob.setLocalScale(fade, fade, fade);
        continue;
      }
      if (a.blob) {
        const swell = m.kind === 'nest' ? this.nestSwell() * 0.18 : 0;
        const wobble = 1 + Math.sin(a.time * (a.nest ? (a.open ? 3.2 : 1.6) : m.speed > 0 ? 9 : 3)) * (a.nest ? 0.05 : 0.08);
        a.blob.setPosition(m.x, m.y, m.z);
        a.blob.setEulerAngles(0, (m.yaw * 180) / Math.PI, 0);
        const s = fade * (1 + swell);
        a.blob.setLocalScale(s / wobble, s * wobble * (lying ? 0.5 : 1), s / wobble);
        continue;
      }
      const p = a.person!;
      const pose = p.animator.update(dt, {
        forward: m.speed,
        side: 0,
        airborne: false,
        vy: 0,
        swimming: false,
        height: 1.7,
        monster: m.kind === 'zombie' || m.kind === 'runner' || m.kind === 'brute' ? m.kind : undefined,
        tumble: lying && !m.doll ? { mode: 'flop', energy: 0, seed: m.id % 7 } : undefined,
        ragdoll: m.doll ? dollPose(m.doll) : undefined,
      });
      p.apply(pose);
      if (m.doll) p.doll(m.doll, a.scale * fade);
      else if (lying) {
        const q = new Quat().setFromEulerAngles(0, (m.yaw * 180) / Math.PI, 0).mul(new Quat().setFromEulerAngles(-90, 0, 0));
        p.tumble(new Vec3(m.x, m.y + 0.15 * a.scale, m.z), q);
      } else p.stand(m.x, m.y, m.z, m.yaw);
      p.root.setLocalScale(a.scale * fade, a.scale * fade, a.scale * fade);
    }
    for (const [id, a] of this.actors)
      if (!seen.has(id)) {
        a.person?.root.destroy();
        a.blob?.destroy();
        this.actors.delete(id);
      }
  }
}
