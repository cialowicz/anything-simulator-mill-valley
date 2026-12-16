// Draws Horse Hill's herd (specs/44-horses.md) with the animals' gaits, the saddles on the
// stable's horses, tamed ones and ridden ones, and says where each saddle's seat is.
import { cameraDistance, CloseGroup } from './close-models';
import { hash01 } from '../net/objects';
import { type AppBase, type Entity, type Mesh, Quat, Vec3 } from 'playcanvas';
import type { Horse, Horses } from '../gameplay/horses';
import { horseSeat, saddleModel } from '../world/models/animals';
import { AnimalActor } from './animals';
import { meshEntity, toMesh } from './meshes';

const seatPoint = new Vec3(...horseSeat);

export interface Saddle {
  point: Vec3;
  rotation: Quat;
}

export class HorseRenderer {
  private readonly close = new CloseGroup<string>(2);
  private actors = new Map<string, { actor: AnimalActor; saddle: Entity }>();
  private saddleMesh: Mesh;

  constructor(
    private readonly app: AppBase,
    private readonly horses: Horses,
    private readonly ground?: (x: number, z: number) => number,
  ) {
    this.saddleMesh = toMesh(app.graphicsDevice, saddleModel());
    this.saddleMesh.incRefCount();
  }

  update(dt: number, camera: { x: number; y?: number; z: number }, range: number, scale = 0) {
    this.close.begin(scale);
    if (scale) for (const h of this.horses.horses) {
      const size = h.state === 'ridden' || h.state === 'buck' ? 3 : 1.95;
      this.close.offer(h.id, cameraDistance(camera, h), size);
    }
    for (const h of this.horses.horses) {
      let drawn = this.actors.get(h.id);
      const distance = Math.hypot(h.x - camera.x, h.z - camera.z);
      if (distance >= range) {
        if (drawn) {
          drawn.actor.visible = false;
          drawn.actor.detail(false);
        }
        continue;
      }
      if (!drawn) {
        const actor = new AnimalActor(this.app, h.kind, 'Horse', Math.floor(hash01(`horse:${h.id}`, 1) * 89));
        const saddle = meshEntity(this.app.graphicsDevice, 'Saddle', this.saddleMesh);
        actor.attach(saddle);
        this.actors.set(h.id, (drawn = { actor, saddle }));
      }
      drawn.actor.detail(this.close.has(h.id));
      drawn.actor.visible = true;
      drawn.saddle.enabled = saddled(h);
      drawn.actor.update(dt, h.x, h.y, h.z, h.yaw, {
        speed: Math.abs(h.speed),
        graze: h.state === 'graze',
        alert: h.state === 'wary',
        flee: h.state === 'bolt',
        buck: h.state === 'buck' || (h.state === 'remote' && !!h.bucking),
        down: h.state === 'down',
        gait: h.gait,
      }, distance, this.ground);
    }
  }

  /** Where a rider sits on horse `id`, as it's drawn, or null when it isn't. */
  saddle(id: string): Saddle | null {
    const drawn = this.actors.get(id);
    if (!drawn || !drawn.actor.root.enabled) return null;
    return drawn.actor.bodyPoint(seatPoint);
  }

  /** How many horses are drawn, and saddled, for checks. */
  get drawn() {
    return [...this.actors.values()].filter((d) => d.actor.root.enabled).length;
  }
}

/** The stable yard's horses, tamed ones and any with a rider wear a saddle. */
const saddled = (h: Horse) => h.paddock === 0 || h.tamed || h.state === 'ridden' || h.state === 'buck' || h.state === 'remote';
