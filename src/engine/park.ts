// Mesozoic Mountain on screen (specs/45-mesozoic-mountain.md): the island story and its
// storm. Alone it runs the story here; on the home network it shows the server's. It draws
// what changes (the fuel can, the fallen tree, the post's zone lamps, a silhouette in a
// flash of lightning) and tells the game what to say and where to point.
import { type AppBase, Entity } from 'playcanvas';
import type { Simulation } from '../gameplay/simulation';
import { Storm } from '../gameplay/storm';
import { Glimpses, glimpseRules } from '../gameplay/glimpses';
import { actions, blackoutState } from '../gameplay/blackout';
import { ParkStory, actionLabels, parkStoryRules } from '../gameplay/park-story';
import type { Dinosaurs } from '../gameplay/dinosaurs';
import { SharedState, type StateValue } from '../net/shared-state';
import { onIsland, storyPost, storySpots, type MesozoicPark } from '../world/mesozoic';
import { closestOnSegment } from '../world/map';
import { storySizes } from '../world/models/mesozoic';
import { propColliders, propModel } from '../world/models';
import { placeColliders, type Obstacle, type PhysicsWorld } from '../physics/world';
import type { SettingsStorage } from '../settings';
import { MeshData } from '../world/lowpoly';
import { glowMaterial, meshEntity, toMesh } from './meshes';
import { DinoActor } from './dinos';
import { ParkLights } from './park-lights';
import { lampZones, parkLamps } from '../world/park-tour';
import { signFoot } from '../world/solids';
import { exhibitSignColliders } from '../world/models/mesozoic';
import type { MillValley } from '../world/map';
import { PersonActor } from './actors';
import { ParkExtras, extraSpots, guide } from '../gameplay/park-extras';
import { personModel, randomLook } from '../world/models/people';

/** What the game says as the story reaches each part. */
const news: Record<string, string> = {
  tour: 'Welcome to Mesozoic Mountain! Your tour starts at the paddocks.',
  crossing: '⚡ The power is out and every dinosaur is loose! Get to Fort McDowell.',
  generator: 'You made it. Get the generator going!',
  roundup: 'The fences are live again! Lead the strays home.',
  radio: 'They’re all back. Now restore the radio on the summit.',
  camp: 'The radio is back. Ride out the night in the hut at Camp Reynolds.',
  done: '🌤 The storm has passed. Your Apache waits above Point Blunt!',
};

const apacheKey = 'anything-simulator:island-apache';
/** Seconds the lamps stutter before going dark. */
const lampSwitching = { flicker: 1.6 };

export interface ParkLink {
  /** The server's shared values when playing together, or null alone. */
  values(): Record<string, StateValue> | null;
  /** Asks the server to do something in the story. */
  use(id: number): void;
}

export class ParkScene {
  readonly storm = new Storm();
  private readonly state = new SharedState(blackoutState());
  readonly story: ParkStory;
  /** The story's stage last frame, for its news. */
  private stage = 'off';
  private shared = false;
  private quitAsked = -Infinity;
  private time = 0;
  private visitorHeight = 1.7;
  private readonly fuel: Entity;
  private readonly tree: Entity;
  private readonly lamps: { green: Entity; red: Entity }[] = [];
  private silhouette: DinoActor | null = null;
  private readonly glimpses = new Glimpses();
  private storming = false;
  private readonly treeSolids: Obstacle[];
  private readonly signSolids: Obstacle[];
  readonly lights: ParkLights;
  /** Seconds since the power failed, for the flicker. */
  private blackout = Infinity;
  /** Thunder now heard, at these distances, m. */
  readonly thunder: number[] = [];
  /** The field guide, amber and ranger jobs (specs/45-mesozoic-mountain.md#extras). */
  readonly extras: ParkExtras;
  private readonly amber = new Map<number, Entity>();
  private readonly visitor: PersonActor;
  private visitorYaw = 0;

  constructor(
    private readonly app: AppBase,
    private readonly world: PhysicsWorld & MillValley & { mesozoic: MesozoicPark | null },
    private readonly sim: Simulation,
    private readonly dinos: Dinosaurs,
    private readonly link: ParkLink,
    private readonly storage: SettingsStorage | undefined,
  ) {
    const park = world.mesozoic!;
    this.story = new ParkStory(park, dinos, this.state);
    if (read(storage)) this.state.set('park:apache', true);
    const ground = (x: number, z: number) => world.ground(x, z, 1e4).y;
    const make = (name: string, data: MeshData, x: number, y: number, z: number, yaw = 0) => {
      const e = meshEntity(app.graphicsDevice, name, toMesh(app.graphicsDevice, data));
      e.setPosition(x, y, z);
      e.setEulerAngles(0, (yaw * 180) / Math.PI, 0);
      app.root.addChild(e);
      return e;
    };
    const fuel = this.story.story.spots.fuel;
    this.fuel = make('Fuel can', propModel('fuelCan'), fuel.x, ground(fuel.x, fuel.z), fuel.z);
    const t = storySpots.tree;
    const base = Math.min(ground(t.x - 5, t.z), ground(t.x + 5, t.z), ground(t.x, t.z));
    this.tree = make('Fallen tree', propModel('fallenTree'), t.x, base, t.z, t.yaw);
    this.treeSolids = placeColliders(propColliders('fallenTree'), t.x, t.z, t.yaw, base);
    // A lamp for each paddock along the top of the ranger post's map.
    const r = storySpots.ranger;
    const { yaw } = storyPost;
    const front = storySizes.post[2] / 2 + 0.06;
    const lamp = (color: number) => new MeshData().box(0, 0, 0, 0.14, 0.14, 0.08, color);
    park.paddocks.forEach((_, i) => {
      const across = -0.55 + i * (1.1 / Math.max(1, park.paddocks.length - 1));
      const x = r.x + Math.cos(yaw) * across - Math.sin(yaw) * front,
        z = r.z - Math.sin(yaw) * across - Math.cos(yaw) * front;
      const y = ground(r.x, r.z) + 2.12;
      this.lamps.push({ green: make('Lamp', lamp(0x4fe06a), x, y, z, yaw), red: make('Lamp', lamp(0xe0402f), x, y, z, yaw) });
    });
    this.fuel.enabled = this.tree.enabled = false;
    this.signSolids = (park.exhibits ?? []).flatMap((e) => placeColliders(exhibitSignColliders(), e.x, e.z, e.yaw, signFoot(e, ground)));
    this.lights = new ParkLights(app, parkLamps(world, park));
    this.extras = new ParkExtras(extraSpots(park), storage);
    // Amber: a glowing lump of it at each hiding place, an insect inside.
    const gem = new MeshData().cone([0, 0, 0], [0, 0.18, 0], 0.13, 6, 0xf09a1e).cone([0, 0, 0], [0, -0.16, 0], 0.13, 6, 0xd47a10);
    gem.box(0, 0.02, 0, 0.03, 0.03, 0.08, 0x3a2208);
    const gemMesh = toMesh(app.graphicsDevice, gem);
    gemMesh.incRefCount();
    for (const i of this.extras.remaining()) {
      const a = this.extras.spots.amber[i];
      const e = meshEntity(app.graphicsDevice, 'Amber', gemMesh, { castShadows: false, material: glowMaterial() });
      e.setPosition(a.x, ground(a.x, a.z) + 0.4, a.z);
      app.root.addChild(e);
      this.amber.set(i, e);
    }
    let seed = 1965;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const look = randomLook(random);
    this.visitor = new PersonActor(app, 'park-visitor', personModel(look));
    this.visitorHeight = look.height;
    sim.lock('park-apache', !this.state.get('park:apache'));
  }

  private get(name: string) {
    return this.state.get(name);
  }

  /** The story is running. */
  get on() {
    return this.get('bo:stage') !== 'off' && this.get('bo:stage') !== 'done';
  }

  /** The exhibit signs' posts, and the fallen tree while it lies across the road. */
  obstacles(x: number, z: number, radius: number): Obstacle[] {
    const signs = this.signSolids.filter((o) => Math.abs(o.x - x) < radius + 4 && Math.abs(o.z - z) < radius + 4);
    return this.tree.enabled && Math.hypot(x - storySpots.tree.x, z - storySpots.tree.z) < radius + 10 ? [...signs, ...this.treeSolids] : signs;
  }

  /** What E would do in the park here: the story, or the stranded visitor. */
  offer(): string | null {
    const sim = this.sim;
    if (sim.mode !== 'foot' || sim.helpless || sim.inMatch) return null;
    const action = this.story.offer(sim.walker);
    if (action) return actionLabels[action];
    return this.extras.offer(sim.walker) ? 'Lead the visitor to the landing' : null;
  }

  act(): boolean {
    const sim = this.sim;
    if (!this.offer()) return false;
    const action = this.story.offer(sim.walker);
    if (!action) {
      this.extras.follow();
      sim.message('“Thank you! I’ll stay right behind you.”', 3);
    } else if (this.shared) this.link.use(actions.indexOf(action));
    else this.story.act(action, sim.walker);
    return true;
  }

  /** P on the island: a photo of the dinosaur in front of you, if one is. */
  photo(at: { x: number; z: number }, facing: { x: number; z: number }) {
    const species = this.extras.photo(this.dinos.dinos, at, facing);
    if (species) this.sim.message(`📷 ${guide[species].name}! It’s in your field guide.`, 3);
    return species !== null;
  }

  /** X: ends the story, asked twice. False if it isn't running. */
  quit(): boolean {
    if (!this.on) return false;
    if (this.time - this.quitAsked > 4) {
      this.quitAsked = this.time;
      this.sim.message('Press X again to end the island story', 3);
      return true;
    }
    if (this.shared) this.link.use(parkStoryRules.quit);
    else this.story.quit();
    return true;
  }

  /** For the Activities tab (gameplay/activity-list.ts). */
  progress() {
    return { stage: this.get('bo:stage') as string, objective: this.story.story.objective().text, apache: this.get('park:apache') as boolean };
  }

  objective() {
    if (!this.on) return null;
    const o = this.story.story.objective();
    // Rounding up, point to the nearest stray.
    const at = this.sim.active;
    const stray = this.get('bo:stage') === 'roundup' ? this.dinos.strays().sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0] : undefined;
    const target = o.target ?? (stray ? { x: stray.x, z: stray.z } : null);
    // The generator's work is done on foot.
    const text = this.get('bo:stage') === 'generator' && this.sim.mode !== 'foot' ? `Get out (E). ${o.text}` : o.text;
    return { text, target: target ? { ...target, label: 'Story' } : null };
  }

  /** The motion tracker: dinosaurs on the move near you, while the story runs. */
  motion(): { x: number; z: number }[] {
    if (!this.on) return [];
    const at = this.sim.active;
    return this.dinos.dinos.filter((d) => d.speed > 0.4 && Math.hypot(d.x - at.x, d.z - at.z) < 150);
  }

  /** The extras as you go: what you see and pick up, and the visitor following. */
  private wander(dt: number) {
    const sim = this.sim;
    const at = sim.active;
    if (!sim.paused && onIsland(at.x, at.z)) {
      // Several kinds at once share one notice.
      const fresh = this.extras.see(this.dinos.dinos, at);
      if (fresh.length) sim.message(`New in your field guide: ${fresh.map((s) => guide[s].name).join(', ')}`, 2.5);
      if (sim.mode === 'foot') {
        const i = this.extras.pickUp(sim.walker);
        if (i !== null) {
          this.amber.get(i)?.destroy();
          this.amber.delete(i);
          sim.message(`Amber! ${8 - this.extras.remaining().length} / ${this.extras.spots.amber.length}`, 2.5);
        }
      }
    }
    for (const [i, e] of this.amber) e.setEulerAngles(0, this.time * 60 + i * 40, 0);
    const v = this.extras.visitor;
    const before = { x: v.x, z: v.z };
    const riding = sim.mode !== 'foot';
    if (!sim.paused && this.extras.step(dt, at, riding)) sim.message('The visitor is safe at the landing. Nice work, ranger!', 4);
    // Only where they can be seen: not while riding with you.
    const near = !(riding && this.extras.visitorState === 'following') && Math.hypot(v.x - at.x, v.z - at.z) < 250;
    this.visitor.visible = near;
    if (!near) return;
    const speed = dt > 0 ? Math.hypot(v.x - before.x, v.z - before.z) / dt : 0;
    if (speed > 0.1) this.visitorYaw = Math.atan2(-(v.x - before.x), -(v.z - before.z));
    else if (this.extras.visitorState !== 'safe') this.visitorYaw = Math.atan2(-(at.x - v.x), -(at.z - v.z));
    const y = this.world.ground(v.x, v.z, 1e4).y;
    // Waving you over while stranded.
    const gesture = this.extras.visitorState === 'stranded' && Math.hypot(v.x - at.x, v.z - at.z) < 25 ? 'wave' : undefined;
    this.visitor.apply(this.visitor.animator.update(dt, { forward: speed, side: 0, airborne: false, vy: 0, swimming: false, height: this.visitorHeight, yaw: this.visitorYaw, gesture }));
    this.visitor.stand(v.x, y, v.z, this.visitorYaw);
  }

  /** Steps the story and its storm; `eye` is the camera and `facing` where it looks. */
  update(dt: number, eye: { x: number; z: number }, facing: { x: number; z: number }) {
    this.time += dt;
    const values = this.link.values();
    if (values) {
      if (!this.shared) this.story.quit();
      this.shared = true;
      this.state.adopt(values);
    } else {
      if (this.shared) {
        // Back alone: the shared story stays behind.
        this.shared = false;
        this.story.quit();
      }
      if (!this.sim.paused) {
        const at = this.sim.active;
        const car = this.sim.current?.spec.kind === 'car';
        this.story.step(dt, [{ id: 'me', x: at.x, z: at.z, sheltered: this.sim.shelter?.kind === 'hut', ...(car ? { driving: Math.abs(at.speed) } : {}) }]);
      }
    }
    const stage = this.get('bo:stage') as string;
    if (stage !== this.stage) {
      this.stage = stage;
      if (news[stage]) this.sim.message(news[stage], 6);
    }
    const apache = this.get('park:apache') as boolean;
    if (apache && !values) write(this.storage);
    this.sim.lock('park-apache', !apache);

    const storming = this.get('park:storm') as boolean;
    if (storming && !this.storming) this.glimpses.reset();
    this.storming = storming;
    const { strike, thunder } = this.storm.update(this.sim.paused ? 0 : dt, storming || this.story.story.gathering());
    this.thunder.push(...thunder);
    this.sim.storm = this.storm.strength;

    this.fuel.enabled = this.on && !this.get('bo:fuel');
    this.tree.enabled = storming;
    const power = this.get('park:power') as boolean;
    const breakers = this.get('bo:breakers') as number;
    this.lamps.forEach((lamp, i) => {
      // The breakers light their zones one by one as the power comes back.
      const lit = power || i < breakers;
      lamp.green.enabled = lit;
      lamp.red.enabled = !lit;
    });

    this.power(dt, power, breakers);

    this.wander(dt);

    this.glimpse(strike !== null, eye, facing);
  }

  /**
   * The park's lamps: lit with the power, flickering as it fails, back a circuit a breaker; and
   * the red lamp over whatever the generator needs next.
   */
  private power(dt: number, on: boolean, breakers: number) {
    const { flicker } = lampSwitching;
    this.blackout = on ? Infinity : this.blackout === Infinity ? 0 : this.blackout + dt;
    lampZones.forEach((zone, i) => {
      // Stuttering out: on and off a few times before going dark.
      const dying = !on && this.blackout < flicker && Math.floor((this.blackout * 9 + i) % 3) !== 0;
      this.lights.set(zone, on || i < breakers || dying);
    });
    const stage = this.get('bo:stage') as string;
    const { fuel, generator } = this.story.story.spots;
    const at = stage !== 'generator' && stage !== 'crossing' ? null : stage === 'generator' && !this.get('bo:fuel') ? fuel : generator;
    this.lights.mark(at ? { x: at.x, y: this.world.ground(at.x, at.z, 1e4).y + (at === fuel ? 1.5 : 2.6), z: at.z } : null, this.time);
  }

  /** A flash can show a silhouette that wasn't there a moment ago, far off to one side. */
  private glimpse(struck: boolean, eye: { x: number; z: number }, facing: { x: number; z: number }) {
    if (struck && onIsland(eye.x, eye.z)) {
      const spot = this.glimpses.strike(this.time, eye, facing, Math.random, (x, z) => this.lurkable(x, z));
      if (spot) {
        this.silhouette ??= new DinoActor(this.app, 'rex', false);
        const y = this.world.ground(spot.x, spot.z, 1e4).y;
        this.silhouette.update(0, { ...spot, y, yaw: Math.atan2(spot.x - eye.x, spot.z - eye.z) + Math.PI / 2, speed: 0, state: 'roar', young: false });
      }
    }
    if (this.silhouette) this.silhouette.root.enabled = this.glimpses.visible(eye, this.storm.flash);
  }

  /** Dry island ground, off the roads and paths, with the real T. rex nowhere near. */
  private lurkable(x: number, z: number) {
    const r = glimpseRules;
    if (this.dinos.chasing() || this.get('bo:chase') === 1) return false;
    if (!onIsland(x, z) || this.world.ground(x, z, 1e4).y <= this.world.waterLevel + 0.5) return false;
    if (this.dinos.dinos.some((d) => d.species === 'rex' && Math.hypot(d.x - x, d.z - z) < r.rex)) return false;
    return !this.world.edges.some((e) => e.points.some((b, i) => i > 0 && closestOnSegment(x, z, e.points[i - 1], b).distance < r.road + e.width / 2));
  }
}

function read(storage: SettingsStorage | undefined) {
  try {
    return storage?.getItem(apacheKey) === '1';
  } catch {
    return false;
  }
}

function write(storage: SettingsStorage | undefined) {
  try {
    if (storage && storage.getItem(apacheKey) !== '1') storage.setItem(apacheKey, '1');
  } catch {
    // Storage blocked: the Apache lasts for this visit.
  }
}
