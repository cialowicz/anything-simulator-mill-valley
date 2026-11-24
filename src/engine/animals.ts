// Draws dogs (with leashes) and wild animals with walking, trotting and galloping legs.
import { type AppBase, Entity, type Mesh, Vec3 } from 'playcanvas';
import type { Traffic } from '../gameplay/traffic';
import type { Animal, Wildlife } from '../gameplay/animals';
import { animalModel, type AnimalKind, type AnimalModel, type AnimalPart } from '../world/models';
import { MeshData } from '../world/lowpoly';
import { meshEntity, toMesh } from './meshes';

const dogKinds: AnimalKind[] = ['golden', 'blackLab', 'terrier', 'spotted'];
const models = new Map<AnimalKind, AnimalModel>();
const meshes = new Map<string, Mesh>();
function model(kind: AnimalKind) {
  let m = models.get(kind);
  if (!m) models.set(kind, (m = animalModel(kind)));
  return m;
}

export class AnimalActor {
  readonly root = new Entity('Animal');
  private readonly body = new Entity('Body');
  private parts = new Map<AnimalPart, Entity>();
  private phase = Math.random() * Math.PI * 2;
  private time = 0;
  readonly model: AnimalModel;

  constructor(app: AppBase, readonly kind: AnimalKind) {
    this.model = model(kind);
    this.root.addChild(this.body);
    for (const [name, part] of Object.entries(this.model.parts) as [AnimalPart, AnimalModel['parts'][AnimalPart]][]) {
      const key = `${kind}:${name}`;
      let mesh = meshes.get(key);
      if (!mesh) {
        mesh = toMesh(app.graphicsDevice, part.mesh);
        mesh.incRefCount();
        meshes.set(key, mesh);
      }
      this.parts.set(name, meshEntity(app.graphicsDevice, name, mesh));
    }
    for (const [name, part] of Object.entries(this.model.parts) as [AnimalPart, AnimalModel['parts'][AnimalPart]][]) {
      const e = this.parts.get(name)!;
      e.setLocalPosition(...part.pivot);
      (part.parent ? this.parts.get(part.parent)! : this.body).addChild(e);
    }
    app.root.addChild(this.root);
  }

  /** Poses the legs for the speed: walk, trot with diagonal pairs, or gallop. */
  update(
    dt: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    speed: number,
    options: { down?: boolean; grazing?: boolean; wag?: boolean; fade?: number },
  ) {
    this.time += dt;
    const L = this.model.length;
    const gallop = speed > 6,
      trot = speed > 1.8 && !gallop;
    const stride = L * (gallop ? 2.6 : trot ? 1.5 : 1.1);
    this.phase += (2 * Math.PI * speed * dt) / stride;
    const p = this.phase;
    const amount = Math.min(1, speed / 0.8);
    const swing = (gallop ? 45 : trot ? 32 : 24) * amount;
    // Phase offsets per leg as a fraction of a stride.
    const offsets: Record<'frontLeft' | 'frontRight' | 'backLeft' | 'backRight', number> = gallop
      ? { frontLeft: 0, frontRight: 0.1, backLeft: 0.5, backRight: 0.6 }
      : trot
        ? { frontLeft: 0, backRight: 0, frontRight: 0.5, backLeft: 0.5 }
        : { frontLeft: 0, backRight: 0.25, frontRight: 0.5, backLeft: 0.75 };
    for (const [leg, offset] of Object.entries(offsets)) this.parts.get(leg as AnimalPart)!.setLocalEulerAngles(Math.sin(p + offset * Math.PI * 2) * swing, 0, 0);
    const bob = (gallop ? 0.06 : 0.02) * amount * Math.abs(Math.sin(p));
    this.body.setLocalPosition(0, bob, 0);
    const graze = options.grazing && speed < 0.1 ? Math.max(0, Math.sin(this.time * 0.6)) : 0;
    this.parts.get('head')!.setLocalEulerAngles(-45 * graze + (gallop ? 8 * Math.sin(p) : 0), 0, 0);
    this.parts.get('tail')!.setLocalEulerAngles(0, options.wag ? Math.sin(this.time * 12) * 35 : 0, 0);
    this.root.setPosition(x, y, z);
    this.root.setEulerAngles(0, (yaw * 180) / Math.PI, options.down ? 85 : 0);
    if (options.down) this.root.translateLocal(0, this.model.hip * 0.45, 0);
    const f = options.fade ?? 1;
    this.root.setLocalScale(f, f, f);
  }

  set visible(v: boolean) {
    this.root.enabled = v;
  }

  destroy() {
    this.root.destroy();
  }
}

export class AnimalRenderer {
  private wild = new Map<number, AnimalActor>();
  private dogs = new Map<number, { actor: AnimalActor; leash: Entity }>();
  private leashMesh: Mesh;

  constructor(
    private readonly app: AppBase,
    private readonly wildlife: Wildlife,
    private readonly traffic: Traffic,
  ) {
    const m = new MeshData();
    m.box(0, 0, -0.5, 0.018, 0.018, 1, 0x7a2f22);
    this.leashMesh = toMesh(app.graphicsDevice, m);
    this.leashMesh.incRefCount();
  }

  update(dt: number, camera: { x: number; z: number }, range: number, traffic: boolean) {
    const near = (a: { x: number; z: number }) => Math.hypot(a.x - camera.x, a.z - camera.z) < range;
    const seen = new Set<number>();
    for (const a of this.wildlife.animals) {
      if (!near(a)) continue;
      seen.add(a.id);
      let actor = this.wild.get(a.id);
      if (!actor) this.wild.set(a.id, (actor = new AnimalActor(this.app, a.kind)));
      actor.update(dt, a.x, a.y, a.z, a.yaw, a.speed, {
        down: a.state === 'down' || a.state === 'defeated',
        grazing: grazes(a),
        // A defeated animal fades away (by shrinking) over its last 2 s.
        fade: a.state === 'defeated' ? Math.max(0, a.timer / 2) : 1,
      });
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
          const actor = new AnimalActor(this.app, dogKinds[dog.look % dogKinds.length]);
          const leash = meshEntity(this.app.graphicsDevice, 'Leash', this.leashMesh, { castShadows: false });
          this.app.root.addChild(leash);
          this.dogs.set(p.id, (d = { actor, leash }));
        }
        d.actor.update(dt, dog.x, dog.y, dog.z, dog.yaw, dog.speed, { wag: dog.down <= 0, down: dog.down > 0 });
        // From the owner's right hand to the dog's collar.
        const c = Math.cos(p.yaw),
          s = Math.sin(p.yaw);
        const hand = new Vec3(p.x + c * 0.3 + -s * 0.1, p.y + 0.82, p.z - s * 0.3 + -c * 0.1);
        const m = d.actor.model;
        const collar = new Vec3(dog.x - Math.sin(dog.yaw) * m.length * 0.5, dog.y + m.hip * 1.15, dog.z - Math.cos(dog.yaw) * m.length * 0.5);
        const length = hand.distance(collar);
        d.leash.setPosition(hand);
        if (length > 0.01) d.leash.lookAt(collar);
        d.leash.setLocalScale(1, 1, length);
      }
    for (const [id, d] of this.dogs)
      if (!dogsSeen.has(id)) {
        d.actor.destroy();
        d.leash.destroy();
        this.dogs.delete(id);
      }
  }
}

const grazes = (a: Animal) => a.state === 'graze';
