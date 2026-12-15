// Draws dogs (on leashes held in their owners' hands) and wild animals, posed by the
// procedural gait and behaviors in src/gameplay/animal-motion.ts.
import { cameraDistance, CloseGroup } from './close-models';
import { animalLength } from '../world/models/animals';
import { FlexPart } from './flex-part';
import { hash01 } from '../net/objects';
import { type AppBase, Entity, type Mesh, Quat, Vec3 } from 'playcanvas';
import type { Traffic } from '../gameplay/traffic';
import type { Animal, Wildlife } from '../gameplay/animals';
import { AnimalAnimator, animalRig, leashPoints, styleOf, type AnimalMotion, type AnimalRig } from '../gameplay/animal-motion';
import { animalModel, dogKinds, type AnimalKind, type AnimalModel, type AnimalPart } from '../world/models';
import { MeshData } from '../world/lowpoly';
import { V3 } from '../physics/math';
import { castShadowsIf, meshEntity, toMesh } from './meshes';

const models = new Map<AnimalKind, { model: AnimalModel; rig: AnimalRig }>();
const meshes = new Map<string, Mesh>();
const closeModels = new Map<AnimalKind, AnimalModel>();
function partMesh(app: AppBase, kind: AnimalKind, model: AnimalModel, name: AnimalPart, rich: boolean) {
  const key = (rich ? 'rich:' : '') + kind + ':' + name;
  let mesh = meshes.get(key);
  if (!mesh) {
    mesh = toMesh(app.graphicsDevice, model.parts[name].mesh);
    mesh.incRefCount();
    meshes.set(key, mesh);
  }
  return mesh;
}
function model(kind: AnimalKind) {
  let m = models.get(kind);
  if (!m) {
    const built = animalModel(kind);
    models.set(kind, (m = { model: built, rig: animalRig(built) }));
  }
  return m;
}
let animalsMade = 0;

/** A dog's leash, in hip heights and meters. */
const leashLength = 2.5;

/** Where a dog's collar is, in the world. */
export function collarOf(kind: AnimalKind, dog: { x: number; y: number; z: number; yaw: number }) {
  const m = model(kind).model;
  return new V3(dog.x - Math.sin(dog.yaw) * m.length * 0.5, dog.y + m.hip * 1.15, dog.z - Math.cos(dog.yaw) * m.length * 0.5);
}
export const dogKindOf = (look: number) => dogKinds[look % dogKinds.length];

export class AnimalActor {
  readonly root: Entity;
  private ears?: FlexPart;
  private parts = new Map<AnimalPart, Entity>();
  private readonly animator: AnimalAnimator;
  private rich = false;
  private drawn: AnimalModel;
  get model() { return this.drawn; }

  detail(rich: boolean) {
    if (rich === this.rich) return;
    // Release the old skin before replacing its rigid source. The normal pose
    // update binds and applies the ears on the new head in this same frame.
    this.ears?.release();
    this.ears = undefined;
    this.rich = rich;
    if (rich && !closeModels.has(this.kind)) closeModels.set(this.kind, animalModel(this.kind, true));
    this.drawn = rich ? closeModels.get(this.kind)! : model(this.kind).model;
    for (const [name, e] of this.parts)
      e.render!.meshInstances[0].mesh = partMesh(this.app, this.kind, this.drawn, name, rich);
  }

  /** `seed` sets where its gait and glances start: from its key, so every device starts it alike (by default, the order animals were made here). */
  constructor(private readonly app: AppBase, readonly kind: AnimalKind, name = 'Animal', seed = animalsMade++ % 89) {
    this.root = new Entity(name);
    const { model: built, rig } = model(kind);
    this.drawn = built;
    this.animator = new AnimalAnimator(rig, seed, styleOf(kind));
    for (const name of Object.keys(built.parts) as AnimalPart[]) {
      this.parts.set(name, meshEntity(app.graphicsDevice, name, partMesh(app, kind, built, name, false)));
    }
    for (const [name, part] of Object.entries(this.model.parts) as [AnimalPart, AnimalModel['parts'][AnimalPart]][]) {
      const e = this.parts.get(name)!;
      e.setLocalPosition(...part.pivot);
      (part.parent ? this.parts.get(part.parent)! : this.root).addChild(e);
    }
    app.root.addChild(this.root);
  }

  /** Stands the animal at its feet facing `yaw`, posed for its motion; `fade` shrinks it away. */
  update(dt: number, x: number, y: number, z: number, yaw: number, motion: AnimalMotion & { fade?: number },
    distance = 0, ground?: (x: number, z: number) => number) {
    if (ground && distance < 32 && !motion.down) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const blend = Math.min(1, (32 - distance) / 9);
      motion = { ...motion, ground: (u, v) => blend * (ground(x + u * c + v * s, z + v * c - u * s) - y) };
    }
    const pose = this.animator.update(dt, { ...motion, yaw });
    const body = this.parts.get('body')!;
    body.setLocalPosition(0, pose.body.height, 0);
    body.setLocalEulerAngles(pose.body.pitch, 0, pose.body.roll);
    for (const name in pose.joints) {
      const joint = name as keyof typeof pose.joints;
      this.parts.get(joint)!.setLocalEulerAngles(...pose.joints[joint]);
    }
    if (distance < 25 && !motion.down && !this.ears) {
      this.ears = new FlexPart(this.parts.get('head')!, this.model.parts.head.mesh, this.model.ears.map(({ first, end, pivot }, i) => ({
        name: i ? 'Right ear' : 'Left ear', pivot, weight: v => v >= first && v < end ? 1 : 0,
      })));
    }
    if (this.ears) {
      const near = Math.min(1, Math.max(0, (25 - distance) / 7));
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1;
        const angle = this.animator.ear(side, this.model.floppy) * near;
        this.ears.bones[i].setLocalEulerAngles(angle, angle * side * 0.64, angle * side * -0.45);
      }
      if (distance > 31 || motion.down) {
        this.ears.release();
        this.ears = undefined;
      }
    }
    this.root.setPosition(x, y, z);
    this.root.setEulerAngles(0, (yaw * 180) / Math.PI, 0);
    const f = motion.fade ?? 1;
    this.root.setLocalScale(f, f, f);
  }

  /** Carries `child` on the body, as a saddle rides a horse's back. */
  attach(child: Entity) {
    this.parts.get('body')!.addChild(child);
  }

  /** A point in the body's frame as drawn now, in the world, and the body's turn there. */
  bodyPoint(local: Vec3): { point: Vec3; rotation: Quat } {
    const body = this.parts.get('body')!;
    const point = body.getWorldTransform().transformPoint(local, new Vec3());
    return { point, rotation: body.getRotation().clone() };
  }

  /** Where each sole is drawn, in the world. */
  soles(): V3[] {
    const lower = model(this.kind).rig.lower;
    return (['frontLeft', 'frontRight', 'backLeft', 'backRight'] as const).map((leg) => {
      const at = new Vec3();
      this.parts.get(`${leg}Lower`)!.getWorldTransform().transformPoint(new Vec3(0, -lower, 0), at);
      return new V3(at.x, at.y, at.z);
    });
  }

  set visible(v: boolean) {
    this.root.enabled = v;
  }

  destroy() {
    this.ears?.release();
    this.root.destroy();
  }
}

export class AnimalRenderer {
  private readonly closeWild = new CloseGroup<number>(3);
  private readonly closeDogs = new CloseGroup<number>(2);
  private wild = new Map<number, AnimalActor>();
  private dogs = new Map<number, { actor: AnimalActor; leash: Entity[]; still: number }>();
  private leashMesh: Mesh;
  /** Where townsperson `id`'s right palm is drawn, if it is. */
  hands: (id: number) => V3 | null = () => null;
  /** How near an animal must be to cast the sun's shadows (specs/35-graphics.md#frame-rate). */
  shadowReach: () => number = () => Infinity;

  constructor(
    private readonly app: AppBase,
    private readonly wildlife: Wildlife,
    private readonly traffic: Traffic,
    private readonly ground?: (x: number, z: number) => number,
  ) {
    const m = new MeshData();
    m.box(0, 0, -0.5, 0.018, 0.018, 1, 0x7a2f22);
    this.leashMesh = toMesh(app.graphicsDevice, m);
    this.leashMesh.incRefCount();
  }

  /** For checks: a drawn dog's soles, where its leash starts, and its owner's palm. */
  dog(id: number) {
    const d = this.dogs.get(id);
    if (!d) return null;
    const p = d.leash[0].getPosition();
    return { soles: d.actor.soles(), leash: new V3(p.x, p.y, p.z), hand: this.hands(id) };
  }

  update(dt: number, camera: { x: number; y?: number; z: number }, range: number, traffic: boolean, scale = 0) {
    this.closeWild.begin(scale);
    this.closeDogs.begin(scale);
    if (scale) {
      for (const a of this.wildlife.animals) this.closeWild.offer(a.id, cameraDistance(camera, a), animalLength(a.kind));
      if (traffic) for (const p of this.traffic.people) {
        if (p.dog) this.closeDogs.offer(p.id, cameraDistance(camera, p.dog), animalLength(dogKindOf(p.dog.look)));
      }
    }
    const near = (a: { x: number; z: number }) => Math.hypot(a.x - camera.x, a.z - camera.z) < range;
    const seen = new Set<number>();
    const reach = this.shadowReach();
    const casts = (actor: AnimalActor, x: number, z: number) => castShadowsIf(actor.root, Math.hypot(x - camera.x, z - camera.z) < reach);
    for (const a of this.wildlife.animals) {
      if (!near(a)) continue;
      seen.add(a.id);
      let actor = this.wild.get(a.id);
      if (!actor) this.wild.set(a.id, (actor = new AnimalActor(this.app, a.kind, 'Animal', Math.floor(hash01(`animal:${a.id}`, 1) * 89))));
      actor.detail(this.closeWild.has(a.id));
      actor.update(dt, a.x, a.y, a.z, a.yaw, {
        speed: a.speed,
        graze: grazes(a),
        alert: a.group.state === 'alarmed' && a.state !== 'flee',
        flee: a.state === 'flee' || a.state === 'retreat',
        stalk: a.state === 'stalk',
        pounce: a.state === 'pounce',
        down: a.state === 'down' || a.state === 'defeated',
        // A defeated animal fades away (by shrinking) over its last 2 s.
        fade: a.state === 'defeated' ? Math.max(0, a.timer / 2) : 1,
        gait: a.gait,
      }, Math.hypot(a.x - camera.x, a.z - camera.z), this.ground);
      casts(actor, a.x, a.z);
    }
    for (const [id, actor] of this.wild)
      if (!seen.has(id)) {
        actor.destroy();
        this.wild.delete(id);
      }
    const dogsSeen = new Set<number>();
    if (traffic)
      for (const p of this.traffic.people) {
        const dog = p.dog;
        if (!dog || !near(p) || Math.hypot(p.x - camera.x, p.z - camera.z) > Math.min(range, 300)) continue;
        dogsSeen.add(p.id);
        let d = this.dogs.get(p.id);
        if (!d) {
          const actor = new AnimalActor(this.app, dogKindOf(dog.look), 'Animal', Math.floor(hash01(`dog:${p.id}`, 1) * 89));
          const leash = Array.from({ length: 8 }, () => {
            const e = meshEntity(this.app.graphicsDevice, 'Leash', this.leashMesh, { castShadows: false });
            this.app.root.addChild(e);
            return e;
          });
          this.dogs.set(p.id, (d = { actor, leash, still: 0 }));
        }
        // A dog sits once its owner has stood still for 2 s, and sniffs when it stops.
        d.still = p.speed < 0.1 ? d.still + dt : 0;
        const sit = d.still > 2 && dog.speed < 0.2;
        d.actor.detail(this.closeDogs.has(p.id));
        d.actor.update(dt, dog.x, dog.y, dog.z, dog.yaw, { speed: dog.speed, wag: dog.down <= 0, down: dog.down > 0, sit, sniff: !sit && dog.speed < 0.4, gait: dog.gait }, Math.hypot(dog.x - camera.x, dog.z - camera.z));
        casts(d.actor, dog.x, dog.z);
        // From the owner's right hand to the dog's collar, sagging when slack.
        const c = Math.cos(p.yaw),
          s = Math.sin(p.yaw);
        const hand = this.hands(p.id) ?? new V3(p.x + c * 0.3 + -s * 0.1, p.y + 0.82, p.z - s * 0.3 + -c * 0.1);
        const points = leashPoints(hand, collarOf(d.actor.kind, dog), leashLength, Math.min(p.y, dog.y));
        d.leash.forEach((e, i) => {
          const a = points[i],
            b = points[i + 1];
          const length = b.sub(a).length();
          e.setPosition(a.x, a.y, a.z);
          if (length > 0.001) e.lookAt(b.x, b.y, b.z);
          e.setLocalScale(1, 1, length);
        });
      }
    for (const [id, d] of this.dogs)
      if (!dogsSeen.has(id)) {
        d.actor.destroy();
        for (const e of d.leash) e.destroy();
        this.dogs.delete(id);
      }
  }
}

const grazes = (a: Animal) => a.state === 'graze';
