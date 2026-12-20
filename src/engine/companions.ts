import { type AppBase, BLEND_NORMAL, Color, Entity, StandardMaterial, Vec3 } from 'playcanvas';
import type { SoundSystem } from '../audio/sound';
import type { Pet, PetFrame } from '../gameplay/pets';
import type { Simulation } from '../gameplay/simulation';
import { MeshData } from '../world/lowpoly';
import { petShops } from '../world/pet-sites';
import { petParts, petStorefront } from '../world/pet-models';
import type { WalkerActor } from './actors';
import { AnimalActor } from './animals';
import { glowMaterial, meshEntity } from './meshes';
import type { RemotePlayers } from './remote-players';

const degrees = 180 / Math.PI;
const offset = new Vec3();
const at = new Vec3();
let glass: StandardMaterial | undefined;

class PetActor {
  private root: Entity;
  private dog?: AnimalActor;
  private parts = new Map<string, Entity>();
  private acting = false;

  constructor(
    app: AppBase,
    readonly kind: Pet,
  ) {
    if (kind === 'dog') {
      this.dog = new AnimalActor(app, 'golden', 'Pet dog');
      this.root = this.dog.root;
      return;
    }
    this.root = new Entity('Pet ' + kind);
    for (const part of petParts(kind)) {
      const e = meshEntity(app.graphicsDevice, part.name, part.mesh, part.glow ? { material: glowMaterial(), castShadows: false } : {});
      e.setLocalPosition(...part.pivot);
      this.parts.set(part.name, e);
      this.root.addChild(e);
    }
    if (kind === 'fireflies') {
      if (!glass) {
        glass = new StandardMaterial();
        glass.diffuse = new Color(0.61, 0.96, 1);
        glass.blendType = BLEND_NORMAL;
        glass.opacity = 0.26;
        glass.depthWrite = false;
        glass.update();
      }
      const jar = new MeshData();
      jar.cylinder([0, 0.01, 0], [0, 0.23, 0], 0.092, 0.092, 12, 0xffffff);
      this.root.addChild(meshEntity(app.graphicsDevice, 'Glass', jar, { material: glass, castShadows: false }));
    }
    app.root.addChild(this.root);
  }

  draw(f: PetFrame, walker: WalkerActor, time: number, dt: number, audio: SoundSystem, rich: boolean) {
    if (this.dog) {
      this.dog.detail(rich);
      this.dog.update(dt, f.x, f.y, f.z, f.yaw, { speed: f.speed, pounce: f.action > 0, alert: f.action > 0, wag: f.speed < 0.1 });
      return;
    }
    if (f.kind === 'fireflies' || f.kind === 'parrot') {
      const bird = f.kind === 'parrot';
      const person = walker.person;
      const joint = person.part(bird ? 'chest' : 'torso');
      if (bird) {
        if (f.action > 0 && !this.acting) audio.squawk(f);
        this.acting = f.action > 0;
        offset.copy(person.part('leftUpperArm').getLocalPosition());
        offset.y += 0.07;
        offset.x -= 0.02;
        for (const s of [-1, 1]) {
          const angle = f.action > 0 ? 70 + Math.cos(f.action * 27) * 46 : 6 + Math.sin(time * 3) * 3;
          this.parts.get('wing' + s)!.setLocalEulerAngles(0, 0, s * angle);
        }
      } else {
        offset.set(-0.15, -0.2, 0.215);
        for (let i = 0; i < 7; i++) {
          const a = i * 3 + time * (0.8 + i * 0.1);
          const fly = this.parts.get('fly' + i)!;
          fly.setLocalPosition(Math.cos(a) * 0.053, 0.12 + Math.sin(a * 1.7) * 0.078, Math.sin(a) * 0.053);
          const scale = 0.91 + 0.27 * Math.cos(a * 2);
          fly.setLocalScale(scale, scale, scale);
        }
      }
      this.root.enabled = person.root.enabled;
      joint.getWorldTransform().transformPoint(offset, at);
      this.root.setPosition(at);
      this.root.setRotation(joint.getRotation());
      if (bird) this.root.rotateLocal(0, Math.sin(time * 1.8) * 13, 0);
      else this.root.rotateLocal(Math.sin(time * 8) * Math.min(f.speed * 1.2, 12), 0, 0);
      return;
    }
    const rabbit = f.kind === 'rabbit';
    const moving = Math.min(1, f.speed * 2);
    const stride = f.distance * (rabbit ? 4 : 5.4);
    const hop = rabbit ? Math.max(0, Math.sin(stride)) * moving : 0;
    this.root.setPosition(f.x, f.y + hop * 0.24, f.z);
    this.root.setEulerAngles(hop * 12, f.yaw * degrees, 0);
    this.parts.get('tail')!.setLocalEulerAngles(0, 0, Math.sin(time * 3) * (rabbit ? 8 : 22));
    this.parts.get('head')!.setLocalEulerAngles(Math.sin(time * 3) * 5, Math.sin(time * 1.4) * 18 * (1 - moving), 0);
    for (const s of [-1, 1])
      for (const end of [-1, 1]) {
        const angle = moving * (rabbit ? end * 36 * Math.cos(stride) : s * end * 34 * Math.sin(stride));
        this.parts.get('leg' + s + ',' + end)!.setLocalEulerAngles(angle, 0, 0);
      }
  }

  destroy() {
    if (this.dog) this.dog.destroy();
    else this.root.destroy();
  }
}

export class Companions {
  readonly shadows: PetFrame[] = [];
  private actors = new Map<string, PetActor>();
  private light = new Entity('Firefly light');

  constructor(
    private app: AppBase,
    private game: Simulation,
  ) {
    const pane = new StandardMaterial();
    pane.diffuse = new Color(0.63, 0.88, 1);
    pane.opacity = 0.14;
    pane.blendType = BLEND_NORMAL;
    pane.depthWrite = false;
    pane.update();
    for (const s of petShops) {
      const { frame, glass, lit, display } = petStorefront(s.name);
      const { x, z } = s.shop;
      const shop = meshEntity(app.graphicsDevice, s.name, frame);
      shop.setPosition(x, game.world.ground(x, z, 1e4).y, z);
      shop.setEulerAngles(0, s.yaw * degrees, 0);
      for (const pet of display) lit.append(pet.mesh);
      shop.addChild(meshEntity(app.graphicsDevice, 'Window pets and sign', lit, { material: glowMaterial(), castShadows: false }));
      shop.addChild(meshEntity(app.graphicsDevice, 'Display glass', glass, { material: pane, castShadows: false }));
      app.root.addChild(shop);
    }
    this.light.addComponent('light', { type: 'omni', color: new Color(1, 0.88, 0.39), intensity: 2.8, range: 8, castShadows: false });
    this.light.enabled = false;
    app.root.addChild(this.light);
  }

  update(dt: number, walker: WalkerActor, remotes: RemotePlayers, audio: SoundSystem, night: boolean, rich: boolean, creating: boolean) {
    this.shadows.length = 0;
    const game = this.game;
    const radius = game.petLight(night);
    this.light.enabled = radius > 0 && !creating;
    if (this.light.enabled) {
      this.light.light!.range = radius;
      this.light.setPosition(game.walker.x, game.walker.y + 1.25, game.walker.z);
    }
    if (!game.activePet && !this.actors.size && !(game.shared && game.sharedPets.length)) return;
    const seen = new Set<string>();
    const draw = (id: string, f: PetFrame, owner?: WalkerActor) => {
      if (!owner || (owner === walker && (creating || game.activePet !== f.kind))) return;
      seen.add(id);
      if (f.kind !== 'parrot' && f.kind !== 'fireflies') this.shadows.push(f);
      let actor = this.actors.get(id);
      if (actor?.kind !== f.kind) {
        actor?.destroy();
        actor = new PetActor(this.app, f.kind);
        this.actors.set(id, actor);
      }
      actor.draw(f, owner, game.time, dt, audio, rich);
    };
    if (game.shared) {
      for (const frame of game.sharedPets) draw(frame.id, frame, frame.id === remotes.me ? walker : remotes.walkerFor(frame.id));
    } else if (game.companion.frame) draw('solo', game.companion.frame, walker);
    for (const [id, actor] of this.actors)
      if (!seen.has(id)) {
        actor.destroy();
        this.actors.delete(id);
      }
  }
}
