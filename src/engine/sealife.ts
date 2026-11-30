// Draws the bay's sea life: fish that wiggle, sharks and rays that glide, seals and crabs.
import { type AppBase, Entity, type Mesh } from 'playcanvas';
import type { SeaLife } from '../gameplay/sealife';
import { seaModel } from '../world/models';
import { meshEntity, toMesh } from './meshes';

export class SeaLifeRenderer {
  private actors = new Map<number, { entity: Entity; time: number }>();
  private meshes = new Map<string, Mesh>();

  constructor(
    private readonly app: AppBase,
    private readonly life: SeaLife,
  ) {}

  update(dt: number, camera: { x: number; z: number }, range: number) {
    const seen = new Set<number>();
    for (const c of this.life.creatures) {
      if (Math.hypot(c.x - camera.x, c.z - camera.z) > range) continue;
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
        this.actors.set(c.id, (a = { entity, time: c.id }));
      }
      a.time += dt * (1 + c.speed);
      // Fish and seals wiggle; rays flap their wings. Knocked out, it lies still, belly-up.
      const out = c.down > 0;
      const wiggle = out ? 0 : c.kind === 'fish' ? Math.sin(a.time * 9) * 12 : c.kind === 'seal' || c.kind === 'shark' ? Math.sin(a.time * 3) * 6 : 0;
      const flap = out ? 180 : c.kind === 'ray' ? Math.sin(a.time * 2.2) * 10 : 0;
      a.entity.setPosition(c.x, c.y + (c.kind === 'crab' ? (out ? 0.15 : 0) : 0.2), c.z);
      a.entity.setEulerAngles(0, (c.yaw * 180) / Math.PI + wiggle, flap);
    }
    for (const [id, a] of this.actors)
      if (!seen.has(id)) {
        a.entity.destroy();
        this.actors.delete(id);
      }
  }
}
