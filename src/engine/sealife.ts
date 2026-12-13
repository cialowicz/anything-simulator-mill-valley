// Draws the bay's sea life: fish that wiggle, sharks and rays that glide, seals and crabs.
import { type AppBase, Entity, type Mesh, SkinInstance } from 'playcanvas';
import type { SeaLife } from '../gameplay/sealife';
import { seaModel } from '../world/models';
import { closeSwimmer, swimAngles, swimLimit, swimSkin, type Swimmer } from '../world/models/swim';
import { meshEntity, toMesh, toSkinnedMesh } from './meshes';

type Actor = { entity: Entity; time: number; original: Mesh; joints?: [Entity, Entity] };

export class SeaLifeRenderer {
  private actors = new Map<number, Actor>();
  private skins = new Map<Swimmer, { mesh: Mesh; rest: ReturnType<typeof swimSkin>['rest'] }>();
  private meshes = new Map<string, Mesh>();

  constructor(
    private readonly app: AppBase,
    private readonly life: SeaLife,
  ) {}

  /** Keep one render component and one draw through the switch. Only close
   * actors have a bone palette. Each species shares its immutable mesh. */
  private rig(actor: Actor, kind: Swimmer) {
    let skin = this.skins.get(kind);
    if (!skin) {
      const data = swimSkin(kind);
      const mesh = toSkinnedMesh(this.app.graphicsDevice, data, data.rest, data.names);
      mesh.incRefCount();
      this.skins.set(kind, (skin = { mesh, rest: data.rest }));
    }
    const instance = actor.entity.render!.meshInstances[0];
    const joint = (i: number) => {
      const e = new Entity('Swim joint');
      const p = skin.rest[i];
      e.setLocalPosition(p.x, p.y, p.z);
      actor.entity.addChild(e);
      return e;
    };
    actor.joints = [joint(1), joint(2)];
    instance.mesh = skin.mesh;
    instance.skinInstance = new SkinInstance(skin.mesh.skin!);
    instance.skinInstance.bones = [actor.entity, ...actor.joints];
  }

  private unrig(actor: Actor) {
    const instance = actor.entity.render!.meshInstances[0];
    instance.skinInstance!.destroy();
    instance.skinInstance = null;
    instance.mesh = actor.original;
    for (const joint of actor.joints!) joint.destroy();
    actor.joints = undefined;
  }

  update(dt: number, camera: { x: number; y: number; z: number }, range: number, focal: number) {
    let detailed = 0;
    for (const a of this.actors.values()) if (a.joints) detailed++;
    const seen = new Set<number>();
    for (const c of this.life.creatures) {
      const horizontal = Math.hypot(c.x - camera.x, c.z - camera.z);
      if (horizontal > range) continue;
      seen.add(c.id);
      let a = this.actors.get(c.id);
      if (!a) {
        const key = c.kind + (c.kind === 'fish' ? c.id % 4 : '');
        let mesh = this.meshes.get(key);
        if (!mesh) {
          mesh = toMesh(this.app.graphicsDevice, seaModel(c.kind, c.id % 4));
          mesh.incRefCount();
          this.meshes.set(key, mesh);
        }
        const entity = meshEntity(this.app.graphicsDevice, 'Sea creature', mesh, { castShadows: false });
        this.app.root.addChild(entity);
        this.actors.set(c.id, (a = { entity, time: c.id, original: mesh }));
      }
      a.time += dt * (1 + c.speed);
      // Fish and seals wiggle; rays flap their wings. Knocked out, it lies still, belly-up.
      const out = c.down > 0;
      let rigid = 1;
      const distance = focal && c.kind !== 'fish' && c.kind !== 'crab' ? Math.hypot(horizontal, c.y + 0.2 - camera.y) : Infinity;
      if ((a.joints || detailed < swimLimit) && closeSwimmer(c.kind, distance, focal, !!a.joints)) {
        if (!a.joints) {
          this.rig(a, c.kind);
          detailed++;
        }
        const angles = swimAngles(c.kind, a.time, out);
        // Fade in movement across the transition band. Use the existing root
        // animation outside it so changing levels cannot suddenly turn a fish.
        const blend = Math.min(1, Math.max(0, (focal / Math.max(0.1, distance) - 62) / 38));
        for (let i = 0; i < 2; i++) {
          const angle = angles[i] * blend;
          a.joints![i].setLocalEulerAngles(c.kind === 'seal' ? angle : 0, c.kind === 'shark' ? angle : 0, c.kind === 'ray' ? angle : 0);
        }
        rigid = 1 - blend;
      } else if (a.joints) {
        this.unrig(a);
        detailed--;
      }
      const wiggle = out ? 0 : c.kind === 'fish' ? Math.sin(a.time * 9) * 12
        : c.kind === 'seal' || c.kind === 'shark' ? Math.sin(a.time * 3) * 6 * rigid : 0;
      const flap = out ? 180 : c.kind === 'ray' ? Math.sin(a.time * 2.2) * 10 * rigid : 0;
      a.entity.setEulerAngles(0, (c.yaw * 180) / Math.PI + wiggle, flap);
      a.entity.setPosition(c.x, c.y + (c.kind === 'crab' ? (out ? 0.15 : 0) : 0.2), c.z);
    }
    for (const [id, a] of this.actors)
      if (!seen.has(id)) {
        a.entity.destroy();
        this.actors.delete(id);
      }
  }
}
