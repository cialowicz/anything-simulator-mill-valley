// Draws monsters: zombies, runners and brutes as jointed people with their own gaits (brutes
// scaled up), slimes as wobbling blobs. Eyes glow at night. The down lie flat; the defeated
// shrink away.
import { type AppBase, Entity, type Mesh, Quat, Vec3 } from 'playcanvas';
import type { Monster, Monsters } from '../gameplay/monsters';
import { MeshData } from '../world/lowpoly';
import { monsterLook, nestGlow, nestModel, personModel, slimeModel } from '../world/models';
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
}

export class MonsterRenderer {
  private actors = new Map<number, Actor>();
  private meshes = new Map<string, Mesh>();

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
      // A pod that pulses slowly, its veins and eyes always glowing.
      const blob = meshEntity(this.app.graphicsDevice, 'Nest', this.mesh('nest', nestModel));
      const eyes = meshEntity(this.app.graphicsDevice, 'Nest glow', this.mesh('nest-glow', nestGlow), {
        castShadows: false,
        receiveShadows: false,
        material: glowMaterial(),
      });
      blob.addChild(eyes);
      this.app.root.addChild(blob);
      return { blob, eyes, scale: 1, time: 0, nest: true };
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
      if (!a) this.actors.set(m.id, (a = this.build(m)));
      a.time += dt;
      a.eyes.enabled = night.on || Boolean(a.nest);
      // Shrink away once defeated.
      const fade = m.state === 'defeated' ? Math.max(0, m.timer / 2) : 1;
      const lying = m.state === 'down' || m.state === 'defeated';
      if (a.blob) {
        const wobble = 1 + Math.sin(a.time * (a.nest ? 1.6 : m.speed > 0 ? 9 : 3)) * (a.nest ? 0.05 : 0.08);
        a.blob.setPosition(m.x, m.y, m.z);
        a.blob.setEulerAngles(0, (m.yaw * 180) / Math.PI, 0);
        a.blob.setLocalScale(fade / wobble, fade * wobble * (lying ? 0.5 : 1), fade / wobble);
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
