// Draws Mesozoic Mountain's dinosaurs (specs/45-mesozoic-mountain.md#dinosaurs), each part
// posed by src/gameplay/dino-motion.ts from what it's doing.
import type { PersonActor } from './actors';
import { captivePose } from '../gameplay/animation';
import { hash01 } from '../net/objects';
import { type AppBase, Entity, Vec3, Quat, type Mesh, MeshInstance, SkinInstance } from 'playcanvas';
import { Dinosaurs, youngSize, type Dino, type DinoCall } from '../gameplay/dinosaurs';
import { dinoModel, dinoPose, dinoPoseInputs, type DinoPose, TailBalance } from '../gameplay/dino-motion';
import { dinoSounds, voiceOf } from '../gameplay/dino-voice';
import type { DinoSpecies } from '../world/models/dinosaurs';
import { rexSkin } from './rex-skin';
import { lowPolyMaterial, meshEntity, toMesh, toSkinnedMesh } from './meshes';

const meshes = new Map<string, Mesh>();

export class DinoActor {
  readonly root = new Entity('Dinosaur');
  private readonly angles: DinoPose['joints'] = {};
  private readonly balance = new TailBalance();
  private readonly parts = new Map<string, Entity>();

  constructor(app: AppBase, readonly species: DinoSpecies, young: boolean) {
    const model = dinoModel(species);
    const mode = import.meta.env.MODE === 'render-lab' && species === 'rex' ? new URLSearchParams(location.search).get('skin') : null;
    const skinned = mode === 'rigid' || mode === 'blend';
    for (const part of model.parts) {
      let e: Entity;
      if (skinned) {
        e = new Entity(part.name);
      } else {
        const key = `${species}:${part.name}`;
        let mesh = meshes.get(key);
        if (!mesh) {
          mesh = toMesh(app.graphicsDevice, part.mesh);
          mesh.incRefCount();
          meshes.set(key, mesh);
        }
        e = meshEntity(app.graphicsDevice, part.name, mesh);
      }
      e.setLocalPosition(...part.pivot);
      (part.parent ? this.parts.get(part.parent)! : this.root).addChild(e);
      this.parts.set(part.name, e);
    }
    if (skinned) {
      const key = `rex:skin:${mode}`;
      let mesh = meshes.get(key);
      if (!mesh) {
        const data = rexSkin(model, mode === 'blend');
        mesh = toSkinnedMesh(app.graphicsDevice, data, data.rest, data.names);
        mesh.incRefCount();
        meshes.set(key, mesh);
      }
      const instance = new MeshInstance(mesh, lowPolyMaterial());
      instance.skinInstance = new SkinInstance(mesh.skin!);
      instance.skinInstance.bones = [...this.parts.values()];
      this.root.addComponent('render', { meshInstances: [instance], castShadows: true, receiveShadows: true });
    }
    if (young) this.root.setLocalScale(youngSize, youngSize, youngSize);
    app.root.addChild(this.root);
  }

  /** Posed from its walked distance and time in its state as its owner keeps them, and the shared clock `now`: the same on every device. */
  update(d: Pick<Dino, 'id' | 'x' | 'y' | 'z' | 'yaw' | 'speed' | 'state' | 'distance' | 'since'>, now: number, biteAge?: number) {
    const model = dinoModel(this.species);
    const motion = dinoPoseInputs(d, now);
    motion.biteAge = biteAge;
    const pose = dinoPose(model, motion, this.angles);
    if (d.state !== 'asleep' && d.state !== 'swing') this.balance.apply(this.species, now, d.yaw, d.speed, pose);
    for (const { name } of model.parts) {
      if (name !== 'body') this.parts.get(name)!.setLocalEulerAngles(...pose.joints[name]);
    }
    const body = this.parts.get('body')!;
    body.setLocalPosition(0, pose.height, 0);
    body.setLocalEulerAngles(pose.pitch, 0, 0);
    this.root.setPosition(d.x, d.y, d.z);
    this.root.setEulerAngles(0, (d.yaw * 180) / Math.PI, 0);
  }

  /** Sample the actual bones after this frame's pose, including scale and body pitch.
   * Only move the drawing. Physics, camera, damage and network positions use the stable grip. */
  attach(person: PersonActor, since: number) {
    const carried = this.species === 'ptero';
    const turn = new Quat();
    person.apply(captivePose(since, carried));
    if (carried) {
      const foot = (leg: number) => {
        const { lower, foot: offset } = dinoModel('ptero').legs[leg];
        return this.parts.get(lower)!.getWorldTransform().transformPoint(new Vec3(...offset));
      };
      const at = foot(0).add(foot(1)).mulScalar(0.5);
      turn.mul2(this.root.getRotation(), new Quat().setFromEulerAngles(14 * Math.sin(since * 3), 0, 9 * Math.sin(since * 4)));
      // Use the posed shoulders, since both player height and torso lean vary.
      person.root.setRotation(turn);
      const left = person.part('leftUpperArm').getPosition();
      const right = person.part('rightUpperArm').getPosition();
      person.root.translate(at.sub(new Vec3().lerp(left, right, 0.5)));
      return;
    }
    const head = this.parts.get('head')!;
    const jaw = this.parts.get('jaw')!;
    const depth = this.species === 'rex' ? -1.22 : -1.78;
    const upper = head.getWorldTransform().transformPoint(new Vec3(0, -0.2, depth));
    const lower = jaw.getWorldTransform().transformPoint(new Vec3(0, 0, depth + 0.1));
    const at = upper.add(lower).mulScalar(0.5);
    turn.mul2(head.getRotation(), new Quat().setFromEulerAngles(0, 0, 83 + 12 * Math.sin(since * 9)));
    person.tumble(at, turn);
  }

  destroy() {
    this.root.destroy();
  }
}

export class DinoRenderer {
  private readonly actors = new Map<number, DinoActor>();
  /** Each one as last heard, for its calls and footfalls. */
  private readonly heard = new Map<number, Pick<Dino, 'state' | 'since' | 'distance'>>();
  /** Called with each sound a dinosaur makes. */
  onCall?: (what: DinoCall['what'], d: Dino, choice?: number) => void;

  constructor(
    private readonly app: AppBase,
    private readonly dinos: Dinosaurs,
  ) {}

  attach(on: string, id: number, person: PersonActor) {
    if (this.dinos.name !== on || !person.root.enabled) return;
    const d = this.dinos.dinos.find(d => d.id === id);
    if (d && (d.state === 'carry' || d.state === 'hold')) this.actors.get(id)?.attach(person, d.since);
  }

  private readonly bites = new Map<number, number>();

  /** Called once with the sound on both the server's client and a guest. IDs
   * are local to each herd. Never infer missed bites from a new snapshot. */
  bite(herd: Dinosaurs, id: number, now: number) {
    if (this.dinos === herd) this.bites.set(id, now);
  }

  /** For checks: how many are drawn now. */
  get drawn() {
    return this.actors.size;
  }

  /** Its call when its state changes or comes round again, and a T. rex's footfalls: from what its owner keeps, so the same on every device. */
  private listen(d: Dino) {
    for (const { what, n } of dinoSounds(this.heard.get(d.id) ?? null, d)) {
      const sound = what === 'step' ? 'step' : voiceOf(d);
      // The same recording at the same pitch on every device.
      if (sound) this.onCall?.(sound, d, hash01(`dino:${d.id}:${d.state}:${what}`, n));
    }
    this.heard.set(d.id, { state: d.state, since: d.since, distance: d.distance });
  }

  /** `now` is the shared clock: the server's, drawn as late as the town, in the shared town. */
  update(dt: number, camera: { x: number; z: number }, range: number, now: number) {
    const seen = new Set<number>();
    for (const [id, start] of this.bites) if (now - start >= 0.5 || now < start) this.bites.delete(id);
    // One gone from the town is forgotten, so coming back it calls only for a change seen here.
    for (const id of this.heard.keys()) if (!this.dinos.dinos.some((d) => d.id === id)) this.heard.delete(id);
    for (const d of this.dinos.dinos) {
      // Heard farther than seen; paused, nothing is heard.
      if (dt > 0 && Math.hypot(d.x - camera.x, d.z - camera.z) < 500) this.listen(d);
      // Their size lets them be seen from farther than smaller things.
      if (Math.hypot(d.x - camera.x, d.z - camera.z) > range + Dinosaurs.size(d).length) continue;
      seen.add(d.id);
      let actor = this.actors.get(d.id);
      if (actor && actor.species !== d.species) {
        actor.destroy();
        actor = undefined;
      }
      if (!actor) this.actors.set(d.id, (actor = new DinoActor(this.app, d.species, d.young)));
      const bite = this.bites.get(d.id);
      actor.update(d, now, bite === undefined ? undefined : now - bite);
    }
    for (const [id, actor] of this.actors)
      if (!seen.has(id)) {
        actor.destroy();
        this.actors.delete(id);
      }
  }
}
