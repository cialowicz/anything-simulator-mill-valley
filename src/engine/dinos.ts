// Draws Mesozoic Mountain's dinosaurs (specs/45-mesozoic-mountain.md#dinosaurs), each part
// posed by src/gameplay/dino-motion.ts from what it's doing.
import { type AppBase, Entity, type Mesh } from 'playcanvas';
import { Dinosaurs, dinoRules, youngSize, type Dino, type DinoCall } from '../gameplay/dinosaurs';
import { dinoModel, dinoPose } from '../gameplay/dino-motion';
import type { DinoSpecies } from '../world/models/dinosaurs';
import { meshEntity, toMesh } from './meshes';

const meshes = new Map<string, Mesh>();

export class DinoActor {
  readonly root = new Entity('Dinosaur');
  private readonly parts = new Map<string, Entity>();
  /** Its gait's own count of the ground covered, and how long it has done what it's doing. */
  private distance = Math.random() * 4;
  private state = '';
  private since = 0;
  private time = Math.random() * 20;

  constructor(app: AppBase, readonly species: DinoSpecies, young: boolean) {
    const model = dinoModel(species);
    for (const part of model.parts) {
      const key = `${species}:${part.name}`;
      let mesh = meshes.get(key);
      if (!mesh) {
        mesh = toMesh(app.graphicsDevice, part.mesh);
        mesh.incRefCount();
        meshes.set(key, mesh);
      }
      const e = meshEntity(app.graphicsDevice, part.name, mesh);
      e.setLocalPosition(...part.pivot);
      (part.parent ? this.parts.get(part.parent)! : this.root).addChild(e);
      this.parts.set(part.name, e);
    }
    if (young) this.root.setLocalScale(youngSize, youngSize, youngSize);
    app.root.addChild(this.root);
  }

  update(dt: number, d: Pick<Dino, 'x' | 'y' | 'z' | 'yaw' | 'speed' | 'state' | 'young'>) {
    this.time += dt;
    if (d.state !== this.state) {
      this.state = d.state;
      this.since = 0;
    } else this.since += dt;
    // A young one's shorter legs step more often.
    this.distance += (d.speed * dt) / (d.young ? youngSize : 1);
    const model = dinoModel(this.species);
    const pose = dinoPose(model, { state: d.state, speed: d.speed, distance: this.distance, time: this.time, since: this.since });
    for (const [name, [x, y, z]] of Object.entries(pose.joints)) this.parts.get(name)!.setLocalEulerAngles(x, y, z);
    const body = this.parts.get('body')!;
    body.setLocalPosition(0, pose.height, 0);
    body.setLocalEulerAngles(pose.pitch, 0, 0);
    this.root.setPosition(d.x, d.y, d.z);
    this.root.setEulerAngles(0, (d.yaw * 180) / Math.PI, 0);
  }

  destroy() {
    this.root.destroy();
  }
}

/** What each state sounds like as it begins. */
function voiceOf(d: Dino): DinoCall['what'] | null {
  switch (d.state) {
    case 'call':
      return 'honk';
    case 'warn':
      return 'stamp';
    case 'swing':
      return 'swish';
    case 'eat':
      return 'grunt';
    case 'flee':
      return d.species === 'compy' ? 'chirp' : d.species === 'raptor' ? 'snarl' : 'bellow';
    case 'hunt':
    case 'roar':
      return 'roar';
    case 'stalk':
      return d.species === 'compy' ? 'chirp' : 'snarl';
    case 'lunge':
    case 'dive':
      return 'screech';
    default:
      return null;
  }
}

export class DinoRenderer {
  private readonly actors = new Map<number, DinoActor>();
  /** Each one's last state and distance walked, for its calls and footfalls. */
  private readonly heard = new Map<number, { state: string; x: number; z: number; walked: number }>();
  /** Called with each sound a dinosaur makes. */
  onCall?: (what: DinoCall['what'], d: Dino) => void;

  constructor(
    private readonly app: AppBase,
    private readonly dinos: Dinosaurs,
  ) {}

  /** For checks: how many are drawn now. */
  get drawn() {
    return this.actors.size;
  }

  private listen(d: Dino) {
    const last = this.heard.get(d.id);
    if (!last) return void this.heard.set(d.id, { state: d.state, x: d.x, z: d.z, walked: 0 });
    if (d.state !== last.state) {
      const what = voiceOf(d);
      if (what) this.onCall?.(what, d);
      last.state = d.state;
    }
    // A T. rex is felt as it walks.
    if (d.species === 'rex') {
      last.walked += Math.min(5, Math.hypot(d.x - last.x, d.z - last.z));
      if (last.walked >= dinoRules.rexStep) {
        last.walked = 0;
        this.onCall?.('step', d);
      }
    }
    last.x = d.x;
    last.z = d.z;
  }

  update(dt: number, camera: { x: number; z: number }, range: number) {
    const seen = new Set<number>();
    for (const d of this.dinos.dinos) {
      // Heard farther than seen.
      if (Math.hypot(d.x - camera.x, d.z - camera.z) < 500) this.listen(d);
      // Their size lets them be seen from farther than smaller things.
      if (Math.hypot(d.x - camera.x, d.z - camera.z) > range + Dinosaurs.size(d).length) continue;
      seen.add(d.id);
      let actor = this.actors.get(d.id);
      if (actor && actor.species !== d.species) {
        actor.destroy();
        actor = undefined;
      }
      if (!actor) this.actors.set(d.id, (actor = new DinoActor(this.app, d.species, d.young)));
      actor.update(dt, d);
    }
    for (const [id, actor] of this.actors)
      if (!seen.has(id)) {
        actor.destroy();
        this.actors.delete(id);
      }
  }
}
