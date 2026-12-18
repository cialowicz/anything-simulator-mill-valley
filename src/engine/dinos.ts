// Draws Mesozoic Mountain's dinosaurs (specs/45-mesozoic-mountain.md#dinosaurs), each part
// posed by src/gameplay/dino-motion.ts from what it's doing.
import type { PersonActor } from './actors';
import { captivePose } from '../gameplay/animation';
import { hash01 } from '../net/objects';
import { type AppBase, Entity, Vec3, Quat, type Mesh, MeshInstance, SkinInstance } from 'playcanvas';
import { Dinosaurs, youngSize, type Dino, type DinoCall } from '../gameplay/dinosaurs';
import { dinoModel, dinoPose, dinoPoseInputs, type DinoPose, type DinoMotion, TailBalance } from '../gameplay/dino-motion';
import { dinoSounds, voiceOf } from '../gameplay/dino-voice';
import { closeDinosaur } from '../world/models/close-dinosaur';
import { cameraDistance, CloseGroup, FootGround } from './close-models';
import type { DinoModel, DinoPart, DinoSpecies } from '../world/models/dinosaurs';
import { FlexPart } from './flex-part';
import { rexSkin } from './rex-skin';
import { lowPolyMaterial, meshEntity, toMesh, toSkinnedMesh } from './meshes';

// Transient drawing scratch. Each attachment consumes these synchronously.
const gripTurn = new Quat(), gripTilt = new Quat();
const gripA = new Vec3(), gripB = new Vec3(), local = new Vec3();

const meshes = new Map<string, Mesh>();
const closeModels = new Map<DinoSpecies, DinoModel>();

function partMesh(app: AppBase, species: DinoSpecies, part: DinoPart, rich: boolean) {
  const key = (rich ? 'rich:' : '') + species + ':' + part.name;
  let mesh = meshes.get(key);
  if (!mesh) {
    mesh = toMesh(app.graphicsDevice, part.mesh);
    mesh.incRefCount();
    meshes.set(key, mesh);
  }
  return mesh;
}

export class DinoActor {
  readonly root = new Entity('Dinosaur');
  private ribs?: Entity;
  private flex?: FlexPart;
  private wings?: FlexPart[];
  private tipYaw = 0;
  private previous = -Infinity;
  private readonly end = new Vec3();
  private readonly point = new Vec3();
  private readonly pose: DinoPose = { height: 0, pitch: 0, joints: {}, planted: [] };
  private readonly motion: DinoMotion = { state: '', speed: 0, distance: 0, time: 0 };
  private readonly ground = new FootGround();
  private readonly balance = new TailBalance();
  private readonly parts = new Map<string, Entity>();

  private rich = false;
  private drawn: DinoModel;

  detail(rich: boolean) {
    // The render-lab skin has its own vertex layout. Keep the original rig
    // active there, including when the experiment is requested mid-flight.
    if (this.rich === rich || !this.ribs) return;
    this.flex?.release();
    this.flex = undefined;
    this.rich = rich;
    const base = dinoModel(this.species);
    if (rich && !closeModels.has(this.species)) closeModels.set(this.species, closeDinosaur(base));
    this.drawn = rich ? closeModels.get(this.species)! : base;
    for (const part of this.drawn.parts) {
      const entity = part.name === 'body' ? this.ribs : this.parts.get(part.name)!;
      entity.render!.meshInstances[0].mesh = partMesh(this.app, this.species, part, rich);
    }
  }

  constructor(private readonly app: AppBase, readonly species: DinoSpecies, readonly young: boolean) {
    const model = this.drawn = dinoModel(species);
    const mode = import.meta.env.MODE === 'render-lab' && species === 'rex' ? new URLSearchParams(location.search).get('skin') : null;
    const skinned = mode === 'rigid' || mode === 'blend';
    for (const part of model.parts) {
      let e: Entity;
      if (skinned) {
        e = new Entity(part.name);
      } else {
        e = meshEntity(app.graphicsDevice, part.name, partMesh(app, species, part, false));
      }
      if (part.name === 'body' && !skinned) {
        // Never stretch the legs, neck or occupant anchors when inhaling.
        this.ribs = e;
        e.name = 'Ribcage';
        e = new Entity('body');
        e.addChild(this.ribs);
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
  update(d: Pick<Dino, 'id' | 'x' | 'y' | 'z' | 'yaw' | 'speed' | 'distance' | 'since'> & {state:string}, now: number, biteAge?: number, distance = Infinity,
    ground?: (x: number, z: number) => number) {
    const model = this.drawn;
    const motion = dinoPoseInputs(d, now, this.motion);
    motion.biteAge = biteAge;
    const scale = this.root.getLocalScale().x;
    const range = Math.min(95, 25 + 20 * model.hip * scale);
    const near = Math.min(1, Math.max(0, (range - distance) / (range * 0.32)));
    if (near && ground && this.species !== 'mosa' && this.species !== 'ptero') {
      motion.ground = this.ground.at(ground, d.x, d.y, d.z, d.yaw, near, scale);
    }
    const pose = dinoPose(model, motion, this.pose);
    if (d.state !== 'asleep' && d.state !== 'swing') this.balance.apply(this.species, now, d.yaw, d.speed, pose);
    for (const { name } of model.parts) {
      if (name !== 'body') this.parts.get(name)!.setLocalEulerAngles(...pose.joints[name]);
    }
    const body = this.parts.get('body')!;
    body.setLocalPosition(0, pose.height, 0);
    body.setLocalEulerAngles(pose.pitch, 0, 0);
    const breath = near * Math.sin(motion.time * (d.state === 'asleep' ? 0.9 : 1.4));
    if (this.ribs && (near || this.ribs.getLocalScale().x !== 1)) this.ribs.setLocalScale(1 + breath * 0.024, 1 + breath * 0.014, 1);
    this.root.setPosition(d.x, d.y, d.z);
    this.root.setEulerAngles(0, (d.yaw * 180) / Math.PI, 0);
    if (!this.ribs || this.species === 'mosa') return;
    if (this.species === 'ptero') {
      if (near && !this.wings) {
        this.wings = ['wingl', 'wingr'].map((name, i) => {
          const mesh = model.parts.find(p => p.name === name)!.mesh;
          return new FlexPart(this.parts.get(name)!, mesh, [{
            name: 'Wrist', pivot: [i ? 1.7 : -1.7, 0.08, -0.65],
            weight: j => Math.abs(mesh.positions[j * 3]) > 2 ? 1 : 0,
          }]);
        });
      }
      if (this.wings) {
        const hard = d.state === 'carry' || d.state === 'flee';
        const dive = pose.joints.wingl[1] / 38;
        const beat = hard ? 17 * Math.cos(motion.time * 9) :
          12 * Math.cos(motion.time * 3.5) * (1 - Math.max(0, Math.sin(motion.time * 0.72)));
        const lag = !pose.planted.some(Boolean) && d.state !== 'asleep' ? beat * (1 - dive) : 0;
        this.wings[0].bones[0].setLocalEulerAngles(0, 18 * dive * near, lag * near);
        this.wings[1].bones[0].setLocalEulerAngles(0, -18 * dive * near, -lag * near);
        if (distance > range * 1.16) {
          for (const wing of this.wings) wing.release();
          this.wings = undefined;
        }
      }
      return;
    }
    if (distance > range * 1.16 && this.flex) {
      this.flex.release();
      this.flex = undefined;
    }
    if (!near) {
      this.flex?.bones[0].setLocalEulerAngles(0, 0, 0);
      return;
    }
    const distal = this.parts.get('tail2')!;
    if (!this.flex) {
      const mesh = model.parts.find(p => p.name === 'tail2')!.mesh;
      const { max } = mesh.bounds();
      const length = max[2];
      const drop = this.species === 'brachio' ? -1.2 : this.species === 'trike' ? -0.5 : this.species === 'parasaur' ? -0.35 : 0;
      this.end.set(0, drop * 0.5, length * 0.5);
      this.flex = new FlexPart(distal, mesh, [{
        name: 'Tail tip', pivot: [0, drop * 0.5, length * 0.5],
        weight: i => Math.max(0, Math.min(1, mesh.positions[i * 3 + 2] / length * 2 - 0.96)),
      }]);
    }
    // The last section trails the second joint through reversals. Stop
    // following after a teleport or pause and preserve scripted strikes.
    const dt = now - this.previous;
    const target = pose.joints.tail2[1];
    if (dt > 0.35 || dt < 0) this.tipYaw = target;
    else this.tipYaw += (target - this.tipYaw) * (1 - Math.exp(-dt / (0.09 + model.hip * 0.04)));
    this.previous = now;
    const tip = this.flex.bones[0];
    const active = d.state !== 'asleep' && d.state !== 'swing';
    const amount = near * (this.species === 'raptor' ? 0.32 : 0.82);
    tip.setLocalEulerAngles(0, active ? amount * (this.tipYaw + 3 * Math.sin(motion.time * 1.1)) : 0, 0);
    if (ground && active) {
      tip.getWorldTransform().transformPoint(this.end, this.point);
      const gap = ground(this.point.x, this.point.z) + 0.08 * model.hip * scale - this.point.y;
      if (gap > 0) {
        const root = this.parts.get('tail1')!;
        const arm = this.point.distance(root.getPosition());
        const lift = Math.min(30, Math.asin(Math.min(1, gap / arm)) * 180 / Math.PI);
        const [pitch, yaw, roll] = pose.joints.tail1;
        root.setLocalEulerAngles(pitch - near * lift, yaw, roll);
      }
    }
  }

  mouthPoint() {
    return this.parts.get('head')!.getWorldTransform().transformPoint(new Vec3(...this.drawn.mouth));
  }

  /** Sample the actual bones after this frame's pose, including scale and body pitch.
   * Only move the drawing. Physics, camera, damage and network positions use the stable grip. */
  attach(person: PersonActor, since: number) {
    const carried = this.species === 'ptero';
    const turn = gripTurn;
    const pose = captivePose(since, carried);
    person.apply(pose);
    if (carried) {
      for (let i = 0; i < 2; i++) {
        const { lower, foot } = this.drawn.legs[i];
        this.parts.get(lower)!.getWorldTransform().transformPoint(local.set(...foot), i ? gripB : gripA);
      }
      const at = gripA.add(gripB).mulScalar(0.5);
      turn.mul2(this.root.getRotation(), gripTilt.setFromEulerAngles(14 * Math.sin(since * 3), 0, 9 * Math.sin(since * 4)));
      // Use the posed shoulders, since both player height and torso lean vary.
      person.root.setRotation(turn);
      const left = person.part('leftUpperArm').getPosition();
      const right = person.part('rightUpperArm').getPosition();
      person.root.translate(at.sub(gripB.lerp(left, right, 0.5)));
      person.rememberGrip(pose);
      return;
    }
    const head = this.parts.get('head')!;
    const jaw = this.parts.get('jaw')!;
    const depth = this.species === 'rex' ? -1.22 : -1.78;
    const upper = head.getWorldTransform().transformPoint(local.set(0, -0.2, depth), gripA);
    const lower = jaw.getWorldTransform().transformPoint(local.set(0, 0, depth + 0.1), gripB);
    const at = upper.add(lower).mulScalar(0.5);
    turn.mul2(head.getRotation(), gripTilt.setFromEulerAngles(0, 0, 83 + 12 * Math.sin(since * 9)));
    person.tumble(at, turn);
    person.rememberGrip(pose);
  }

  destroy() {
    this.flex?.release();
    if (this.wings) for (const wing of this.wings) wing.release();
    this.root.destroy();
  }
}

export class DinoRenderer {
  private readonly seen = new Set<number>();
  private readonly close = new CloseGroup<number>(2);
  private readonly actors = new Map<number, DinoActor>();
  /** Each one as last heard, for its calls and footfalls. */
  private readonly heard = new Map<number, Pick<Dino, 'state' | 'since' | 'distance'>>();
  /** Called with each sound a dinosaur makes. */
  onCall?: (what: DinoCall['what'], d: Dino, choice?: number) => void;

  constructor(
    private readonly app: AppBase,
    private readonly dinos: Dinosaurs,
    private readonly ground?: (x: number, z: number) => number,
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
    const last = this.heard.get(d.id);
    for (const { what, n } of dinoSounds(last ?? null, d)) {
      const sound = what === 'step' ? 'step' : voiceOf(d);
      // The same recording at the same pitch on every device.
      if (sound) this.onCall?.(sound, d, hash01(`dino:${d.id}:${d.state}:${what}`, n));
    }
    if (last) {
      last.state = d.state;
      last.since = d.since;
      last.distance = d.distance;
    } else this.heard.set(d.id, { state: d.state, since: d.since, distance: d.distance });
  }

  /** `now` is the shared clock: the server's, drawn as late as the town, in the shared town. */
  update(dt: number, camera: { x: number; y?: number; z: number }, range: number, now: number, scale = 0) {
    this.close.begin(scale);
    if (scale) for (const d of this.dinos.dinos) {
      if (d.species === 'rex' || d.species === 'brachio') {
        this.close.offer(d.id, cameraDistance(camera, d), Dinosaurs.size(d).height);
      }
    }
    const seen = this.seen;
    seen.clear();
    for (const [id, start] of this.bites) if (now - start >= 0.5 || now < start) this.bites.delete(id);
    // One gone from the town is forgotten, so coming back it calls only for a change seen here.
    for (const id of this.heard.keys()) if (!this.dinos.dinos.some((d) => d.id === id)) this.heard.delete(id);
    for (const d of this.dinos.dinos) {
      // Heard farther than seen; paused, nothing is heard.
      if (dt > 0 && Math.hypot(d.x - camera.x, d.z - camera.z) < 500) this.listen(d);
      // Their size lets them be seen from farther than smaller things.
      const distance = Math.hypot(d.x - camera.x, d.z - camera.z);
      if (distance > range + Dinosaurs.size(d).length) continue;
      seen.add(d.id);
      let actor = this.actors.get(d.id);
      if (actor && (actor.species !== d.species || actor.young !== d.young)) {
        actor.destroy();
        actor = undefined;
      }
      if (!actor) this.actors.set(d.id, (actor = new DinoActor(this.app, d.species, d.young)));
      actor.detail(this.close.has(d.id));
      const bite = this.bites.get(d.id);
      actor.update(d, now, bite === undefined ? undefined : now - bite, distance, this.ground);
    }
    for (const [id, actor] of this.actors)
      if (!seen.has(id)) {
        actor.destroy();
        this.actors.delete(id);
      }
  }
}
