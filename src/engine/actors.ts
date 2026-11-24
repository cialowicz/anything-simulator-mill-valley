// Moving things on screen: the player's vehicles (with suspension travel, steering and
// spinning wheels), animated people, and the pools of NPC cars, pedestrians and airplanes.
import { type AppBase, Entity, Mesh, Quat, Vec3 } from 'playcanvas';
import type { VehicleEntry, Walker } from '../gameplay/simulation';
import { Plane } from '../physics/plane';
import { specs, type CarStyle, type PlaneSpec } from '../gameplay/vehicles';
import type { Traffic } from '../gameplay/traffic';
import type { AirTraffic } from '../gameplay/air-traffic';
import { carModel, personModel, planeModel, randomLook, type PersonLook, type PersonModel, type PersonPart, type VehicleModel } from '../world/models';
import { Animator, joints, type Pose } from '../gameplay/animation';
import { meshEntity, toMesh } from './meshes';

const meshes = new Map<string, Mesh>();
function cached(app: AppBase, key: string, build: () => Parameters<typeof toMesh>[1]) {
  let mesh = meshes.get(key);
  if (!mesh) {
    mesh = toMesh(app.graphicsDevice, build());
    // Cached meshes are shared; keep them alive when an actor using them is destroyed.
    mesh.incRefCount();
    meshes.set(key, mesh);
  }
  return mesh;
}

const models = new Map<string, VehicleModel>();
function vehicleModelFor(key: string, build: () => VehicleModel) {
  let model = models.get(key);
  if (!model) models.set(key, (model = build()));
  return model;
}

/** A vehicle entity tree: body plus separately animated wheels and propeller. */
class VehicleRig {
  readonly root: Entity;
  readonly wheels: Entity[] = [];
  readonly propeller?: Entity;

  constructor(app: AppBase, key: string, model: VehicleModel) {
    this.root = new Entity(key);
    this.root.addChild(meshEntity(app.graphicsDevice, 'Body', cached(app, key + ':body', () => model.body)));
    const wheel = cached(app, key + ':wheel', () => model.wheel);
    for (const mount of model.wheels) {
      const holder = new Entity('Wheel');
      holder.setLocalPosition(...mount.position);
      holder.addChild(meshEntity(app.graphicsDevice, 'Tire', wheel));
      this.root.addChild(holder);
      this.wheels.push(holder);
    }
    if (model.propeller) {
      this.propeller = meshEntity(app.graphicsDevice, 'Propeller', cached(app, key + ':prop', () => model.propeller!.mesh), {
        castShadows: false,
      });
      this.propeller.setLocalPosition(...model.propeller.hub);
      this.root.addChild(this.propeller);
    }
    app.root.addChild(this.root);
  }
}

export class PlayerVehicleActor {
  private rig: VehicleRig;
  private prop = 0;

  constructor(
    app: AppBase,
    readonly entry: VehicleEntry,
  ) {
    const spec = entry.spec;
    const key = entry.paint === undefined ? entry.model : `${entry.model}-${entry.paint.toString(16)}`;
    const model = vehicleModelFor(key, () => (spec.kind === 'car' ? carModel(spec, entry.paint) : planeModel(spec)));
    this.rig = new VehicleRig(app, key, model);
  }

  update(dt: number) {
    const p = this.entry.physics;
    const b = p.body;
    const base = b.position.add(b.up.scale(-p.cgHeight));
    this.rig.root.setPosition(base.x, base.y, base.z);
    const q = new Quat(b.orientation.x, b.orientation.y, b.orientation.z, b.orientation.w);
    this.rig.root.setRotation(q);
    p.wheels.forEach((w, i) => {
      const holder = this.rig.wheels[i];
      if (!holder) return;
      // Wheel centers come from the physics, so suspension travel shows.
      holder.setPosition(w.center.x, w.center.y, w.center.z);
      // Steer about the body's up, then roll about the axle.
      const steer = new Quat().setFromEulerAngles(0, (-w.steer * 180) / Math.PI, 0);
      const roll = new Quat().setFromEulerAngles((-w.spin * 180) / Math.PI, 0, 0);
      holder.setRotation(new Quat().mul2(q, new Quat().mul2(steer, roll)));
    });
    if (this.rig.propeller && p instanceof Plane) {
      this.prop += dt * (8 + p.engine * 70);
      this.rig.propeller.setLocalEulerAngles(0, 0, (this.prop * 180) / Math.PI);
    }
  }

  get entity() {
    return this.rig.root;
  }

  destroy() {
    this.rig.root.destroy();
  }
}

/** A jointed person whose pose comes from an Animator. */
export class PersonActor {
  readonly root: Entity;
  /** Carries the hip bob so the whole body moves together. */
  private readonly body: Entity;
  private parts = new Map<PersonPart, Entity>();
  readonly animator = new Animator();
  readonly hipHeight: number;

  constructor(
    app: AppBase,
    key: string,
    model: PersonModel,
  ) {
    this.root = new Entity('Person');
    this.body = new Entity('Body');
    this.root.addChild(this.body);
    this.hipHeight = model.parts.torso.pivot[1];
    const names = Object.keys(model.parts) as PersonPart[];
    for (const name of names) {
      const part = model.parts[name];
      const entity = meshEntity(app.graphicsDevice, name, cached(app, `${key}:${name}`, () => part.mesh));
      entity.setLocalPosition(...part.pivot);
      this.parts.set(name, entity);
    }
    for (const name of names) {
      const parent = model.parts[name].parent;
      (parent ? this.parts.get(parent)! : this.body).addChild(this.parts.get(name)!);
    }
    app.root.addChild(this.root);
  }

  apply(pose: Pose) {
    this.body.setLocalPosition(0, pose.bob, 0);
    for (const joint of joints) this.parts.get(joint)?.setLocalEulerAngles(...pose.joints[joint]);
  }

  /** Stands the person at their feet facing `yaw`. */
  stand(x: number, y: number, z: number, yaw: number) {
    this.root.setPosition(x, y, z);
    this.root.setEulerAngles(0, (yaw * 180) / Math.PI, 0);
  }

  /** Places a tumbling body by its center and orientation. */
  tumble(center: Vec3, orientation: Quat) {
    const offset = orientation.transformVector(new Vec3(0, this.hipHeight, 0));
    this.root.setPosition(center.x - offset.x, center.y - offset.y, center.z - offset.z);
    this.root.setRotation(orientation);
  }

  set visible(v: boolean) {
    this.root.enabled = v;
  }
}

/** The player's own character: a kid-friendly look that matches the green Maluch. */
export const heroLook: PersonLook = {
  skin: 0xd8a37f,
  hair: 0x4a3224,
  shirt: 0x7cc04b,
  pants: 0x34506e,
  shoes: 0xe8e2d6,
  height: 1.62,
  build: 0.4,
  hairStyle: 'cap',
};

const toQuat = (q: { x: number; y: number; z: number; w: number }) => new Quat(q.x, q.y, q.z, q.w);

export class WalkerActor {
  readonly person: PersonActor;
  constructor(app: AppBase) {
    this.person = new PersonActor(app, 'hero', personModel(heroLook));
  }
  update(dt: number, w: Walker, visible: boolean) {
    this.person.visible = visible;
    const t = w.tumble;
    const pose = this.person.animator.update(dt, {
      forward: w.forward,
      side: w.side,
      airborne: w.airborne,
      vy: w.vy,
      swimming: w.swimming,
      height: heroLook.height,
      tumble: t ? { mode: t.mode, energy: Math.min(1, t.velocity.length() / 8 + t.spin.length() / 12), seed: t.seed } : undefined,
      getUp: w.getUp < 1 ? w.getUp : undefined,
    });
    if (!visible) return;
    this.person.apply(pose);
    if (t) {
      this.person.tumble(new Vec3(t.center.x, t.center.y, t.center.z), toQuat(t.orientation));
      return;
    }
    if (w.getUp < 1 && w.lying) {
      // Rise from where the tumble left the body to standing, facing the way we were going.
      const k = w.getUp * w.getUp * (3 - 2 * w.getUp);
      const upright = new Quat().setFromEulerAngles(0, (w.yaw * 180) / Math.PI, 0);
      const q = new Quat().slerp(toQuat(w.lying), upright, k);
      const lyingCenter = new Vec3(w.x, w.y + 0.35, w.z);
      const offset = q.transformVector(new Vec3(0, this.person.hipHeight, 0));
      const lyingRoot = lyingCenter.clone().sub(offset);
      this.person.root.setPosition(lyingRoot.lerp(lyingRoot, new Vec3(w.x, w.y, w.z), k));
      this.person.root.setRotation(q);
      return;
    }
    this.person.stand(w.x, w.y, w.z, w.yaw);
  }
}

// ---------------------------------------------------------------------------------------
// NPCs

const lookCount = 24;

export class NpcRenderer {
  private cars = new Map<number, { rig: VehicleRig; spin: number; style: CarStyle; paint: number }>();
  private people = new Map<number, PersonActor>();
  private planes: VehicleRig[] = [];
  private looks: { adult: PersonLook[]; child: PersonLook[] };

  constructor(
    private readonly app: AppBase,
    private readonly traffic: Traffic,
    private readonly air?: AirTraffic,
  ) {
    let seed = 99;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    this.looks = {
      adult: Array.from({ length: lookCount }, () => randomLook(random)),
      child: Array.from({ length: 6 }, () => randomLook(random, true)),
    };
    if (air)
      this.planes = air.planes.map((p, i) => {
        const spec: PlaneSpec = { ...specs.plane, paint: p.paint, trim: p.trim };
        return new VehicleRig(app, 'npc-plane-' + i, vehicleModelFor('npc-plane-' + i, () => planeModel(spec)));
      });
  }

  update(dt: number, camera: Vec3, range: number) {
    const seen = new Set<number>();
    for (const car of this.traffic.cars) {
      const far = Math.hypot(car.x - camera.x, car.z - camera.z) > range;
      let actor = this.cars.get(car.id);
      if (actor && (actor.style !== car.style || actor.paint !== car.paint)) {
        actor.rig.root.destroy();
        actor = undefined;
      }
      if (!actor) {
        if (far) continue;
        const key = `npc-${car.style}-${car.paint.toString(16)}`;
        const rig = new VehicleRig(this.app, key, vehicleModelFor(key, () => carModel(specs[car.style], car.paint)));
        actor = { rig, spin: 0, style: car.style, paint: car.paint };
        this.cars.set(car.id, actor);
      }
      seen.add(car.id);
      actor.rig.root.enabled = !far;
      if (far) continue;
      actor.rig.root.setPosition(car.x, car.y, car.z);
      actor.rig.root.setEulerAngles(0, (car.yaw * 180) / Math.PI, 0);
      // Pitch about the car's own right axis.
      actor.rig.root.rotateLocal((car.pitch * 180) / Math.PI, 0, 0);
      actor.spin += (car.speed / specs[car.style].wheelRadius) * dt;
      for (const w of actor.rig.wheels) w.setLocalEulerAngles((-actor.spin * 180) / Math.PI, 0, 0);
    }
    for (const [id, actor] of this.cars)
      if (!seen.has(id)) {
        actor.rig.root.destroy();
        this.cars.delete(id);
      }
    for (const p of this.traffic.people) {
      const far = Math.hypot(p.x - camera.x, p.z - camera.z) > Math.min(range, 400);
      let actor = this.people.get(p.id);
      if (!actor) {
        if (far) continue;
        const looks = p.child ? this.looks.child : this.looks.adult;
        const index = p.look % looks.length;
        actor = new PersonActor(this.app, `${p.child ? 'kid' : 'adult'}-${index}`, personModel(looks[index]));
        this.people.set(p.id, actor);
      }
      actor.visible = !far;
      if (far) continue;
      const looks = p.child ? this.looks.child : this.looks.adult;
      actor.apply(
        actor.animator.update(dt, {
          forward: p.speed,
          side: 0,
          airborne: p.hop > 0,
          vy: 1,
          swimming: false,
          height: looks[p.look % looks.length].height,
        }),
      );
      actor.stand(p.x, p.y, p.z, p.yaw);
    }
    if (this.air)
      this.air.planes.forEach((p, i) => {
        const rig = this.planes[i];
        rig.root.setPosition(p.x, p.y, p.z);
        rig.root.setEulerAngles(0, (p.yaw * 180) / Math.PI, 0);
        rig.root.rotateLocal((p.pitch * 180) / Math.PI, 0, (p.bank * 180) / Math.PI);
        rig.propeller?.setLocalEulerAngles(0, 0, (p.propeller * 180) / Math.PI);
      });
  }
}
