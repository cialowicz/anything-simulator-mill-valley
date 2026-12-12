// Mesozoic Mountain on screen (specs/45-mesozoic-mountain.md): the island story and its
// storm. Alone it runs the story here; on the home network it shows the server's. It draws
// what changes (the fuel can, the fallen tree, the dead deer, the post's zone lamps,
// silhouettes in a flash of lightning) and tells the game what to say and where to point.
import { castRole, vanceTo } from '../gameplay/park-cast';
import type { CastMember, NetCast } from '../net/outbox';
import { type AppBase, Entity } from 'playcanvas';
import type { Simulation } from '../gameplay/simulation';
import { boltBeside, Storm, stormRules, type Thunder } from '../gameplay/storm';
import { nightRules, ParkNight } from '../gameplay/park-night';
import type { GameClock } from '../gameplay/sky';
import type { Weather } from '../gameplay/weather';
import { Glimpses, amongTrees, clearView, glimpseRules } from '../gameplay/glimpses';
import { actions, blackoutRules, blackoutSave, blackoutState, chasing, readBlackoutSave } from '../gameplay/blackout';
import { ParkStory, actionLabels, parkStoryRules } from '../gameplay/park-story';
import type { Dinosaurs } from '../gameplay/dinosaurs';
import { SharedState, type StateValue } from '../net/shared-state';
import { forkBranch, island, onIsland, storyPost, storySpots, type MesozoicPark } from '../world/mesozoic';
import { seeded } from '../net/objects';
import { closestOnSegment } from '../world/map';
import { storySizes } from '../world/models/mesozoic';
import { propColliders, propModel } from '../world/models';
import { placeColliders, type Obstacle, type PhysicsWorld } from '../physics/world';
import type { SettingsStorage } from '../settings';
import { MeshData } from '../world/lowpoly';
import { glowMaterial, meshEntity, toMesh } from './meshes';
import { DinoActor } from './dinos';
import { DeadDeer, bloodPool } from './park-deer';
import { ParkLights } from './park-lights';
import { lampZones, parkLamps } from '../world/park-tour';
import { signFoot } from '../world/solids';
import { exhibitSignColliders } from '../world/models/mesozoic';
import type { Edge, MillValley } from '../world/map';
import { ParkPeople } from './park-people';
import { Narrator, type ParkContext } from '../gameplay/park-banter';
import { cast, type Speaker } from '../gameplay/park-script';
import { follow, Guard, officerRules, parkRiders, type Follower } from '../gameplay/park-company';
import { V3 } from '../physics/math';
import { ParkExtras, extraSpots, guide } from '../gameplay/park-extras';
import { saveKeys } from '../gameplay/saves';
import type { Running } from '../gameplay/mission-end';

/** What the game says as the story reaches each part. */
/** A thrown flare burns this long, s (specs/45-mesozoic-mountain.md#the-round-up). */
export const parkFlare = { burn: 20, tell: 8 };

const news: Record<string, string> = {
  tour: 'The tour is on: Triceratops Flats first. Take a car!',
  crossing: '⚡ The power is out and every dinosaur is loose! Get to Fort McDowell.',
  generator: 'You made it. Get the generator going!',
  escape: '💡 The power is back! Now drive back to the landing at Ayala Cove.',
  roundup: 'The fences are live again! Flare the strays home: E at their own pen’s fence.',
  radio: 'They’re all back. Now restore the radio on the summit.',
  camp: 'The radio is back. Ride out the night in the hut at Camp Reynolds.',
  done: '🌤 The storm has passed. Your Apache waits above Point Blunt!',
};

const apacheKey = saveKeys.islandApache.key;
const storyKey = saveKeys.blackout.key;
/** Seconds the lamps stutter before going dark. */
const lampSwitching = { flicker: 1.6 };

export interface ParkLink {
  /** The server's shared values when playing together, or null alone. */
  values(): Record<string, StateValue> | null;
  /** Asks the server to do something in the story. */
  use(id: number): void;
  /** In the shared town: this player's id, whether they're the host, and where the others are. */
  me?(): string | null;
  host?(): boolean;
  others?(): { id: string; x: number; z: number }[];
  /** Asks for a shared value to change (the cast: src/gameplay/park-cast.ts). */
  ask?(name: string, value: StateValue): void;
  /** Another player's cast with them, as their latest pose had it, or null. */
  cast?(owner: string): NetCast | null;
  /** This device's cast for its next pose: null when none is with you. */
  send?(cast: NetCast | null): void;
}

export class ParkScene {
  readonly storm = new Storm();
  private readonly state = new SharedState(blackoutState());
  readonly story: ParkStory;
  /** The story's stage last frame, for its news. */
  private stage = 'off';
  private shared = false;
  /** The story's place as last saved (or read), so it's written only when it changes. */
  private savedPlace: string | null = null;
  /** The flare you last threw, burning where it landed until then. */
  private flare: { x: number; z: number; until: number } | null = null;
  /** The pen whose fence you were last told about, and when; and the strays out last frame. */
  private toldPen: { name: string; at: number } | null = null;
  private straysOut = 0;
  private time = 0;
  private readonly fuel: Entity;
  private readonly tree: Entity;
  private readonly lamps: { green: Entity; red: Entity }[] = [];
  private silhouette: DinoActor | null = null;
  private readonly glimpses = new Glimpses();
  /** The raptors standing in a flash at the generator, and when they were shown. */
  private shapes: DinoActor[] | null = null;
  private shapesAt = -Infinity;
  /** The story's sightings and chase as last seen, so each is shown as it comes (null: not seen yet). */
  private sighted: number | null = null;
  /** The road the T. rex stands in at the fork, for the directions to keep off once it's seen. */
  private readonly forkRoad: ReadonlySet<Edge>;
  /** Whether the power was on at the last step (null: not seen yet). */
  private powered: boolean | null = null;
  private chased: number | null = null;
  /** Whether the T. rex was last seen standing at the gate, roaring. */
  private stood = false;
  private readonly deer: DeadDeer;
  /** The pool of blood under the T. rex's kill by Parasaur Hollow, once it's down (specs/45-mesozoic-mountain.md#the-chase). */
  private readonly killPool: Entity;
  private killedAt: { x: number; z: number } | null = null;
  /** The story's night, and its stage when last lit. */
  private readonly night = new ParkNight();
  private lit: string | null = null;
  /** The server's story values have arrived. */
  private synced = false;
  private storming = false;
  private readonly treeSolids: Obstacle[];
  private readonly signSolids: Obstacle[];
  readonly lights: ParkLights;
  /** Seconds since the power failed, for the flicker. */
  private blackout = Infinity;
  /** Thunder now heard, at these distances, m. */
  readonly thunder: Thunder[] = [];
  /** The field guide, amber and ranger jobs (specs/45-mesozoic-mountain.md#extras). */
  readonly extras: ParkExtras;
  private readonly amber = new Map<number, Entity>();
  private readonly people: ParkPeople;
  /** The founder by the post, Dr. Vance, Jamie and Officer Brooks: where they stand. */
  private readonly founder: Follower;
  private readonly scientist: Follower;
  private readonly hiker: Follower;
  private readonly officer: Follower;
  private readonly narrator = new Narrator();
  private line: { name: string; color: string; text: string } | null = null;
  // eslint-disable-next-line no-restricted-properties -- rolled only on the device she's with; her darts, hit or miss, go out to everyone
  private readonly guard = new Guard(Math.random);
  /** Where the founder and the scientist stand when not with you. */
  private readonly posts: { founder: Follower; scientist: Follower };
  /** Officer Brooks' darts just fired, for their tracers and sound. */
  readonly shots: { from: V3; to: V3; hit: boolean }[] = [];
  /** Her latest darts, numbered, for others to see when she's with you; and the newest heard of each other player's. */
  private readonly darts: NonNullable<NetCast['d']> = [];
  private dartCount = 0;
  private readonly heardDarts = new Map<string, number>();
  /** When each shared value was last asked for, so asking waits a second between tries. */
  private readonly asked = new Map<string, number>();
  private health = 100;
  private condition = 1;
  /** Whether the field guide notes kinds you come near: off with `?discover=off` (specs/45-mesozoic-mountain.md#extras). */
  discovering = true;

  constructor(
    private readonly app: AppBase,
    private readonly world: PhysicsWorld & MillValley & { mesozoic: MesozoicPark | null },
    private readonly sim: Simulation,
    private readonly dinos: Dinosaurs,
    private readonly link: ParkLink,
    private readonly storage: SettingsStorage | undefined,
    /** How many trees stand within r m of (x, z): glimpses stand among them. */
    private readonly trees: (x: number, z: number, r: number) => number = () => 0,
  ) {
    const park = world.mesozoic!;
    this.story = new ParkStory(park, dinos, this.state);
    if (read(storage)) this.state.set('park:apache', true);
    this.pickUp();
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
    // On the road under its middle: its root plate reaches down the slope beside it.
    const base = ground(t.x, t.z);
    this.tree = make('Fallen tree', propModel('fallenTree'), t.x, base, t.z, t.yaw);
    this.treeSolids = placeColliders(propColliders('fallenTree'), t.x, t.z, t.yaw, base);
    this.deer = new DeadDeer(app, ground);
    this.killPool = meshEntity(app.graphicsDevice, 'Blood', bloodPool(3));
    this.killPool.setLocalScale(3.2, 1, 3.2);
    this.killPool.enabled = false;
    app.root.addChild(this.killPool);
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
    this.lights = new ParkLights(app, parkLamps(world, park), park, ground);
    this.forkRoad = new Set(forkBranch(world));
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
    this.people = new ParkPeople(app);
    // By the ranger post, either side of the map, facing whoever walks up.
    const side = (k: number) => {
      const x = r.x + Math.cos(yaw) * k - Math.sin(yaw) * 0.5,
        z = r.z - Math.sin(yaw) * k - Math.cos(yaw) * 0.5;
      return { x, z, yaw, speed: 0 };
    };
    this.founder = side(1.7);
    this.scientist = side(-1.7);
    const v = this.extras.visitor;
    this.hiker = { x: v.x, z: v.z, yaw: 0, speed: 0 };
    this.officer = { x: v.x + 1.4, z: v.z, yaw: 0, speed: 0 };
    this.posts = { founder: { ...this.founder }, scientist: { ...this.scientist } };
    sim.lock('park-apache', !this.state.get('park:apache'));
  }

  /** Picks your own story up where it was saved (specs/45-mesozoic-mountain.md#saving-your-place). */
  private pickUp() {
    let text: string | null = null;
    try {
      text = this.storage?.getItem(storyKey) ?? null;
    } catch {
      // Storage blocked: the story starts fresh.
    }
    const save = readBlackoutSave(text);
    this.savedPlace = save ? JSON.stringify(save) : null;
    if (!save) return;
    this.story.resume(save);
    // The power was already out: the lamps are dark from the start, not stuttering out.
    if (this.get('park:power') === false) this.blackout = lampSwitching.flicker;
  }

  /** Saves your own story's place when it changes; before it starts and once it's done, nothing. */
  private savePlace() {
    const save = blackoutSave(this.state);
    const text = save ? JSON.stringify(save) : null;
    if (text === this.savedPlace) return;
    this.savedPlace = text;
    try {
      const storage = this.storage as (SettingsStorage & { removeItem?(key: string): void }) | undefined;
      if (text) storage?.setItem(storyKey, text);
      else if (storage?.removeItem) storage.removeItem(storyKey);
      else storage?.setItem(storyKey, '');
    } catch {
      // Storage blocked: the place lasts for this visit.
    }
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
    if (sim.helpless || sim.inMatch) return null;
    // Driving, a flare goes out of the window (specs/45-mesozoic-mountain.md#the-round-up).
    if (sim.mode !== 'foot') return this.driving() && this.story.offer(sim.active) === 'flare' ? 'Throw a flare out of the window' : null;
    const action = this.story.offer(sim.walker);
    if (action) return actionLabels[action];
    return this.extras.offer(sim.walker) ? 'Ask Jamie and Officer Brooks along' : null;
  }

  /** At the wheel of a vehicle on the ground, or riding along in one (a passenger throws flares too). */
  private driving() {
    const sim = this.sim;
    if (!sim.current && !sim.passenger) return false;
    // On fire or burnt out, E gets you out, not a flare.
    const e = sim.current;
    if (e && (e.burning !== undefined || e.burnt)) return false;
    const at = sim.active;
    return at.y - this.world.ground(at.x, at.z, at.y + 2).y < 2.5;
  }

  act(): boolean {
    const sim = this.sim;
    if (!this.offer()) return false;
    const at = sim.mode === 'foot' ? sim.walker : sim.active;
    const action = this.story.offer(at);
    if (!action) this.extras.follow();
    else {
      if (action === 'flare') this.flare = { ...this.story.flareAt(at)!, until: this.time + parkFlare.burn };
      if (this.shared) this.link.use(actions.indexOf(action));
      else this.story.act(action, at);
    }
    return true;
  }

  /** P on the island: a photo of the dinosaur in front of you, if one is. */
  photo(at: { x: number; z: number }, facing: { x: number; z: number }) {
    const species = this.extras.photo(this.dinos.dinos, at, facing);
    if (species) this.sim.message(`📷 ${guide[species].name}! It’s in your field guide.`, 3);
    return species !== null;
  }

  /** The story while it runs, to end once asked (gameplay/mission-end.ts). */
  running(): Running | null {
    if (!this.on) return null;
    return {
      name: 'the island story',
      end: () => {
        if (this.shared) this.link.use(parkStoryRules.quit);
        else this.story.quit();
      },
    };
  }

  /** For the Activities tab (gameplay/activity-list.ts). */
  progress() {
    return { stage: this.get('bo:stage') as string, objective: this.story.story.objective().text, apache: this.get('park:apache') as boolean };
  }

  /**
   * The island's objective, its place named and with arrows on the road to it
   * (specs/45-mesozoic-mountain.md#directions): before the story, on the island, the ranger post.
   */
  objective() {
    const o = this.story.story.objective();
    const at = this.sim.active;
    if (!this.on) return this.get('bo:stage') === 'off' && onIsland(at.x, at.z) && o.target ? { text: o.text, target: { ...o.target, label: o.label ?? 'Story' }, arrows: true } : null;
    // On the tour, Jamie and Officer Brooks wait to be picked up at Triceratops Flats.
    const mask = this.get('bo:tour') as number;
    const seen = this.story.story.spots.tour.filter((_, i) => mask & (1 << i));
    const wanted = this.extras.wanted(this.get('bo:stage') as string, at, seen);
    if (wanted) return { text: wanted, target: { x: this.extras.visitor.x, z: this.extras.visitor.z, label: 'Jamie' }, arrows: true };
    // Rounding up: the nearest stray's own pen, at the fence.
    const goal = this.get('bo:stage') === 'roundup' ? this.story.goal(at) : null;
    if (goal) return { ...goal, arrows: true };
    const target = o.target;
    // The generator's work is done on foot.
    const text = this.get('bo:stage') === 'generator' && this.sim.mode !== 'foot' ? `Get out (E). ${o.text}` : o.text;
    // Once the T. rex is seen standing in the road at the fork, the directions take the other way (#the-fork).
    const avoid = this.get('bo:stage') === 'crossing' && (this.get('bo:sight') as number) >= 2 ? this.forkRoad : undefined;
    return { text, target: target ? { ...target, label: o.label ?? 'Story' } : null, arrows: true, avoid };
  }

  /** The motion tracker: dinosaurs on the move near you, while the story runs. */
  motion(): { x: number; z: number }[] {
    if (!this.on) return [];
    const at = this.sim.active;
    return this.dinos.dinos.filter((d) => d.speed > 0.4 && Math.hypot(d.x - at.x, d.z - at.z) < 150);
  }

  /** The extras as you go: what you see and pick up. */
  private wander(dt: number) {
    const sim = this.sim;
    const at = sim.active;
    if (!sim.paused && onIsland(at.x, at.z)) {
      // Several kinds at once share one notice.
      const fresh = this.discovering ? this.extras.see(this.dinos.dinos, at) : [];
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
    this.company(sim.paused ? 0 : dt);
    this.chatter(sim.paused ? 0 : dt);
  }

  /** Rounding up: a stray home, or you at the wrong pen's fence (specs/45-mesozoic-mountain.md#the-round-up). */
  private roundupNotes(stage: string) {
    const out = this.get('bo:strays') as number;
    const was = this.straysOut;
    this.straysOut = out;
    if (stage !== 'roundup') return void (this.toldPen = null);
    if (out < was && out > 0) this.sim.message(`Back in its pen! Strays out: ${out}`, 3);
    const at = this.sim.mode === 'foot' ? this.sim.walker : this.sim.active;
    // Stopped at the fence, not driving past it.
    const pen = (this.sim.mode === 'foot' || this.driving()) && Math.abs(this.sim.active.speed) < 2 ? this.story.wrongPen(at) : null;
    if (!pen) return;
    if (this.toldPen?.name === pen && this.time - this.toldPen.at < parkFlare.tell) return;
    this.toldPen = { name: pen, at: this.time };
    const goal = this.story.goal(at);
    this.sim.message(goal ? `No stray from ${pen} is near. Follow the red lamp to ${goal.target.label}.` : `No stray from ${pen} is near.`, 4);
  }

  /**
   * The founder and scientist, the hiker following and Officer Brooks covering you. In the
   * shared town each of the cast is with one player, whose device runs them and sends where
   * they are; everyone else draws them from that (src/gameplay/park-cast.ts).
   */
  private company(dt: number) {
    const sent: CastMember[] = [];
    this.castStep(dt, sent);
    const darts = this.darts.length ? { d: this.darts.slice() } : {};
    this.link.send?.(sent.length || this.darts.length ? { c: sent, ...darts } : null);
  }

  private castStep(dt: number, sent: CastMember[]) {
    const sim = this.sim;
    const at = sim.active;
    const riding = sim.mode !== 'foot';
    const on = this.on;
    const hidden = sim.shelter !== null;
    const near = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - at.x, p.z - at.z) < r;
    const stand = (who: Speaker, f: Follower, gesture?: 'wave') => this.people.draw(who, dt, { ...f, y: this.world.ground(f.x, f.z, 1e4).y }, gesture);
    const turnTo = (f: Follower) => {
      if (near(f, 12) && f.speed < 0.1) f.yaw = Math.atan2(-(at.x - f.x), -(at.z - f.z));
    };
    const shared = this.link.values() !== null;
    const me = this.link.me?.() ?? null;
    const guide = castRole(shared ? (this.get('park:guide') as string) : null, me);
    const vance = castRole(shared ? (this.get('park:vance') as string) : null, me);
    const ask = (name: string, value: StateValue) => {
      if (this.time - (this.asked.get(name) ?? -Infinity) < 1) return;
      this.asked.set(name, this.time);
      this.link.ask?.(name, value);
    };
    const member = (w: CastMember['w'], f: Follower, aim?: { pitch: number; recoil: number }): CastMember => ({
      w,
      x: r2(f.x),
      y: r2(this.world.ground(f.x, f.z, 1e4).y),
      z: r2(f.z),
      h: r3(f.yaw),
      v: r2(f.speed),
      ...(aim ? { ap: r3(aim.pitch), rc: r2(aim.recoil) } : {}),
    });
    /** One of another player's cast, where their device has them (or out of sight, not drawn). */
    const drawFrom = (who: Speaker, f: Follower, m: CastMember | undefined, aim?: { pitch: number; recoil: number }) => {
      if (!m) return this.people.hide(who);
      Object.assign(f, { x: m.x, z: m.z, yaw: m.h, speed: m.v });
      this.people.draw(who, dt, { ...f, y: m.y }, undefined, aim);
    };
    // Brought home by whoever had them: done for everyone.
    if (shared && this.get('park:safe') === true && this.extras.visitorState !== 'safe') this.extras.broughtHome();

    // The founder stays by the post.
    Object.assign(this.founder, this.posts.founder);
    turnTo(this.founder);
    if (near(this.founder, 250)) stand('founder', this.founder, near(this.founder, 10) && !on ? 'wave' : undefined);
    else this.people.hide('founder');

    // Dr. Vance comes along for the story, with the player he's with: the host's to start, then
    // whoever is clearly nearer him.
    if (vance === 'theirs') drawFrom('scientist', this.scientist, this.link.cast?.(this.get('park:vance') as string)?.c.find((m) => m.w === 0));
    else {
      const withMe = on && vance !== 'free';
      // Beside you, out of the way of the view behind.
      if (withMe) follow(this.scientist, at, -1.9, 0.5, dt, riding);
      else Object.assign(this.scientist, this.posts.scientist);
      turnTo(this.scientist);
      if (near(this.scientist, 250) && !(withMe && (riding || hidden))) stand('scientist', this.scientist);
      else this.people.hide('scientist');
      if (vance === 'free' && on && this.link.host?.() && me) ask('park:vance', me);
      if (vance === 'mine') {
        if (!on) ask('park:vance', '');
        else {
          if (!(riding || hidden)) sent.push(member(0, this.scientist));
          const to = vanceTo(this.scientist, at, this.link.others?.() ?? []);
          if (to) ask('park:vance', to);
        }
      }
    }

    // Jamie, and Officer Brooks with them: with whoever picked them up.
    if (guide === 'theirs') {
      const holder = this.get('park:guide') as string;
      const cast = this.link.cast?.(holder) ?? null;
      this.extras.handOff();
      drawFrom('hiker', this.hiker, cast?.c.find((m) => m.w === 2));
      const b = cast?.c.find((m) => m.w === 1);
      drawFrom('officer', this.officer, b, b?.ap !== undefined ? { pitch: b.ap, recoil: b.rc ?? 0 } : undefined);
      this.hearDarts(holder, cast);
      this.darts.length = 0;
      return;
    }
    const v = this.extras.visitor;
    // Stop a vehicle on the ground beside them and they climb in.
    if (dt > 0 && sim.current && !sim.inMatch && at.y - this.world.ground(at.x, at.z, at.y + 2).y < 2.5) this.extras.board(at, at.speed);
    const following = this.extras.visitorState === 'following';
    // Picked up while nobody had them: they're yours; let go of, they wait for someone.
    if (guide === 'free' && following && me) ask('park:guide', me);
    if (guide === 'mine' && !following) ask('park:guide', '');
    const before = { x: v.x, z: v.z };
    // In the story, they catch up rather than waiting far behind.
    if (following && on && !riding && Math.hypot(v.x - at.x, v.z - at.z) > 50) Object.assign(v, { x: at.x + 2, z: at.z + 2 });
    if (dt > 0 && this.extras.step(dt, at, riding, on)) {
      sim.message('Jamie and Officer Brooks are safe at the landing. Nice work, ranger!', 4);
      if (shared) ask('park:safe', true);
    }
    const moved = Math.hypot(v.x - before.x, v.z - before.z);
    const speed = dt > 0 && moved < 3 ? moved / dt : 0;
    Object.assign(this.hiker, { x: v.x, z: v.z, speed });
    if (speed > 0.1) this.hiker.yaw = Math.atan2(-(v.x - before.x), -(v.z - before.z));
    turnTo(this.hiker);
    // With you (not left waiting far behind), they ride in your vehicle or shelter in your hut.
    const withMe = this.extras.withYou(at);
    const aboard = riding && withMe;
    if (following) follow(this.officer, { ...this.hiker, yaw: this.hiker.yaw }, 1.2, 0.2, dt, aboard);
    else Object.assign(this.officer, { x: v.x + 1.4, z: v.z, speed: 0 });
    const away = (withMe && (riding || hidden)) || !near(v, 250);
    // In the shared town Officer Brooks darts only for the one she's with.
    const aim = this.cover(dt, aboard, at, away, shared && guide !== 'mine', guide === 'mine');
    if (guide === 'mine' && !((riding || hidden) && withMe)) sent.push(member(2, this.hiker), member(1, this.officer, aim));
    if (away) {
      // Riding with you, she's in the car too: not left standing where she climbed in.
      this.people.hide('hiker');
      this.people.hide('officer');
      return;
    }
    // Waving you over while stranded.
    stand('hiker', this.hiker, this.extras.visitorState === 'stranded' && near(v, 25) ? 'wave' : undefined);
  }

  /** Another player's Officer Brooks' darts, each drawn and heard once. */
  private hearDarts(holder: string, cast: NetCast | null) {
    const last = this.heardDarts.get(holder) ?? 0;
    let newest = last;
    for (const d of cast?.d ?? [])
      if (d[7] > last) {
        this.shots.push({ from: new V3(d[0], d[1], d[2]), to: new V3(d[3], d[4], d[5]), hit: d[6] === 1 });
        newest = Math.max(newest, d[7]);
      }
    this.heardDarts.set(holder, newest);
  }

  /**
   * Officer Brooks shoots darts at predators after you, out of the window if you're driving.
   * `quiet`, she doesn't (another player's device has her, or nobody's does). `send`, her darts
   * go out with your pose. Her aim, for others to draw.
   */
  private cover(dt: number, riding: boolean, at: { x: number; y: number; z: number }, away: boolean, quiet = false, send = false) {
    const following = this.extras.visitorState === 'following';
    const o = this.officer;
    const from = following && riding ? at : o;
    const guarding = !quiet && (following || Math.hypot(o.x - at.x, o.z - at.z) < 40) && !this.sim.inMatch && this.sim.shelter === null;
    const shot = guarding && dt > 0 ? this.guard.step(dt, from, at, this.dinos.dinos, (d, x, z) => this.dinos.canReach(d, x, z)) : null;
    if (!guarding) this.guard.aim = null;
    const target = this.guard.aim;
    const y = this.world.ground(from.x, from.z, 1e4).y;
    if (shot) {
      const d = shot.target;
      const to = new V3(d.x, d.y + 1, d.z);
      const muzzle = new V3(from.x, y + (riding && following ? 1.8 : 1.4), from.z);
      const end = shot.hit ? to : to.add(new V3(1.5, -1, 1.5));
      this.shots.push({ from: muzzle, to: end, hit: shot.hit });
      if (send) {
        this.darts.push([r2(muzzle.x), r2(muzzle.y), r2(muzzle.z), r2(end.x), r2(end.y), r2(end.z), shot.hit ? 1 : 0, ++this.dartCount]);
        if (this.darts.length > 4) this.darts.shift();
      }
      const l = Math.hypot(d.x - from.x, d.z - from.z) || 1;
      if (shot.hit) this.sim.dart(d.id, officerRules.damage, { x: (d.x - from.x) / l, z: (d.z - from.z) / l });
    }
    if (!send) this.darts.length = 0;
    const aim = target ? { pitch: Math.atan2(target.y + 1 - (y + 1.4), Math.hypot(target.x - o.x, target.z - o.z) || 1), recoil: Math.max(0, 1 - this.guard.since / 0.15) } : undefined;
    if (away) return aim;
    if (target) o.yaw = Math.atan2(-(target.x - o.x), -(target.z - o.z));
    else if (!following && Math.hypot(o.x - at.x, o.z - at.z) < 12) o.yaw = Math.atan2(-(at.x - o.x), -(at.z - o.z));
    this.people.draw('officer', dt, { ...o, y }, undefined, aim);
    return aim;
  }

  /** What the narrator sees, and the line it has showing. */
  private chatter(dt: number) {
    const ctx = this.context();
    const line = this.narrator.step(dt, ctx);
    if (!line) this.line = null;
    else {
      // Once you've left the post, the founder talks over the radio.
      const at = this.sim.active;
      const radio = line.who === 'founder' && Math.hypot(at.x - this.founder.x, at.z - this.founder.z) > 15;
      this.line = { name: cast[line.who].name + (radio ? ' 📻' : ''), color: cast[line.who].color, text: line.text };
      // The parasaurolophus call as they're shown off.
      if (ctx.near.exhibit === 'Parasaur Hollow' && line.who === 'founder' && this.line.text.includes('Parasaur') && !this.dinos.calls.some((c) => c.what === 'honk')) {
        const d = this.dinos.dinos.find((d) => d.species === 'parasaur' && d.paddock === 5);
        if (d) this.dinos.call(d, 'honk');
      }
    }
  }

  private context(): ParkContext {
    const sim = this.sim;
    const at = sim.active;
    const park = this.world.mesozoic!;
    const story = this.story.story;
    const near = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - at.x, p.z - at.z) < r;
    const stage = this.get('bo:stage') as string;
    const chase = this.get('bo:chase') as number;
    const pair = this.extras.visitorState;
    const mask = this.get('bo:tour') as number;
    const condition = sim.current?.condition ?? 1;
    const hurt = sim.health < this.health - 1 && this.dinos.dinos.some((d) => near(d, 20) && d.species !== 'brachio');
    const rammed = condition < this.condition - 0.01;
    this.health = sim.health;
    this.condition = condition;
    const awake = (species: string, r: number) => this.dinos.dinos.some((d) => d.species === species && d.state !== 'asleep' && !d.chase && near(d, r) && this.dinos.canReach(d, at.x, at.z));
    const pairNear = near(this.extras.visitor, 25);
    const stop = story.spots.tour.findIndex((p) => near(p, 60));
    const present = new Set<Speaker>(['founder']);
    if (this.on || near(this.scientist, 15)) present.add('scientist');
    if (pair === 'following' || pairNear) present.add('hiker').add('officer');
    return {
      stage,
      tourSeen: story.spots.tour.filter((_, i) => mask & (1 << i)).length,
      tourMask: mask,
      chase,
      power: this.get('park:power') as boolean,
      sight: this.get('bo:sight') as number,
      riding: sim.mode !== 'foot',
      near: {
        post: near(this.founder, 9),
        gate: near(park.gate, 25),
        landing: near(storySpots.ranger, blackoutRules.home),
        heli: sim.current?.id.startsWith('park-heli') === true || sim.vehicles.some((v) => v.id.startsWith('park-heli') && near(v.physics.body.position, 12)),
        exhibit: park.exhibits?.find((e) => near(e, 45))?.name ?? null,
        stop: stop >= 0 ? stop : null,
        ptero: this.dinos.dinos.some((d) => d.species === 'ptero' && near(d, 150)),
        brachio: this.dinos.dinos.some((d) => d.species === 'brachio' && near(d, 30)),
        rex: awake('rex', 60),
        raptors: awake('raptor', 30),
        pair: pairNear,
        deer: storySpots.deer.some((d) => near(d, 15)),
      },
      pair,
      fuel: this.get('bo:fuel') as boolean,
      fill: this.get('bo:fill') as boolean,
      prime: this.get('bo:prime') as number,
      breakers: this.get('bo:breakers') as number,
      strays: this.get('bo:strays') as number,
      hurt,
      rammed,
      present,
    };
  }

  /** Who of the park's people ride with you. */
  passengers() {
    return this.sim.mode === 'foot' ? [] : parkRiders(this.on, this.extras.withYou(this.sim.active));
  }

  /** The line being said, for the HUD's caption. */
  speech() {
    return this.line;
  }

  /** Steps the story and its storm; `eye` is the camera, `facing` where it looks, `now` the shared clock (s). */
  update(dt: number, eye: { x: number; z: number }, facing: { x: number; z: number }, now: number) {
    this.time += dt;
    const values = this.link.values();
    if (values) {
      if (!this.shared) this.story.quit();
      this.shared = true;
      this.state.adopt(values);
    } else {
      if (this.shared) {
        // Back alone: the shared story stays behind, and your own picks up again.
        this.shared = false;
        this.story.quit();
        this.pickUp();
      }
      if (!this.sim.paused) {
        const at = this.sim.active;
        const car = this.sim.current?.spec.kind === 'car';
        // Out of any vehicle (on foot, a horse, a hero) the T. rex comes after you too (#the-chase).
        const moving = car ? { driving: Math.abs(at.speed) } : this.sim.mode === 'foot' ? { going: Math.abs(at.speed) } : {};
        this.story.step(dt, [{ id: 'me', x: at.x, z: at.z, sheltered: this.sim.shelter?.kind === 'hut', ...moving }]);
      }
      this.savePlace();
    }
    const stage = this.get('bo:stage') as string;
    // Seen going (not joined partway): the power goes with a bolt by the last tour stop, and the lamps die.
    const powered = this.get('park:power') as boolean;
    const broke = stage === 'outage' && this.powered === true && !powered;
    this.powered = powered;
    if (stage !== this.stage) {
      this.stage = stage;
      if (news[stage]) this.sim.message(news[stage], 6);
      // For the story, the stranded pair are back by Triceratops Flats.
      if (stage === 'tour') this.extras.restage();
      if (stage === 'off') this.extras.unstage();
    }
    this.roundupNotes(stage);
    const apache = this.get('park:apache') as boolean;
    if (apache && !values) write(this.storage);
    this.sim.lock('park-apache', !apache);

    const storming = this.get('park:storm') as boolean;
    if (storming && !this.storming) this.glimpses.reset();
    this.storming = storming;
    const clearing = this.get('bo:stage') === 'done' ? stormRules.dawnOut : stormRules.rollOut;
    // One storm over the island for everyone: its strikes from the shared clock, its thunder after your distance from each.
    const listener = { now, x: eye.x - island.x, z: eye.z - island.z };
    if (broke) {
      const { tour } = this.story.story.spots;
      const at = boltBeside(tour[tour.length - 1], island);
      this.storm.bolt({ x: at.x - island.x, z: at.z - island.z }, listener);
    }
    // The story's sightings, and the T. rex bursting out, each in a bolt's flash as everyone
    // sees it come (not one that came before you joined). The second T. rex never comes if you
    // reach the fort first: then the raptors follow the first.
    const sight = this.get('bo:sight') as number;
    const rexNow = this.dinos.dinos.find((d) => d.species === 'rex');
    if (this.sighted !== null && sight > this.sighted && onIsland(eye.x, eye.z)) {
      if (sight >= 3) {
        this.glimpses.forget();
        this.raptorShapes(listener);
      } else if (sight === 2 && rexNow) {
        // At the fork: the real one, standing in the road, lit from behind.
        this.glimpses.forget();
        this.backlight(rexNow, eye, listener, 'cry');
      } else this.glimpses.want(sight, this.time);
    }
    this.sighted = sight;
    if (onIsland(eye.x, eye.z)) this.rexSighting(eye, facing, listener);
    const chase = this.get('bo:chase') as number;
    const rex = this.dinos.dinos.find((d) => d.species === 'rex');
    if (this.chased !== null && chase !== this.chased && chasing(chase) && rex) {
      const at = boltBeside(rex, island);
      this.storm.bolt({ x: at.x - island.x, z: at.z - island.z }, listener);
      // The scariest moments get its screech, over the roar.
      this.dinos.calls.push({ species: 'rex', what: 'cry', x: rex.x, z: rex.z, id: -1 });
    }
    this.chased = chase;
    // At the gate: as it stops, turns and roars, a bolt behind it.
    const standing = chase === 5 && rex?.state === 'roar';
    if (standing && !this.stood && rex) this.backlight(rex, eye, listener, 'cry');
    this.stood = standing;
    const { strike, thunder } = this.storm.update(this.sim.paused ? 0 : dt, this.story.story.fierceness(), clearing, listener);
    this.thunder.push(...thunder);
    this.sim.storm = this.storm.strength;

    this.fuel.enabled = this.on && !this.get('bo:fuel');
    this.tree.enabled = storming;
    this.deer.update(storming && stage !== 'tour' && stage !== 'done' && stage !== 'off', this.sim.gore);
    this.killBlood(stage);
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

    // Only full lightning shows a glimpse.
    this.glimpse(strike && strike.glow >= 1 ? strike.seed : null, eye, facing);
    // The raptors stand there for the one flash.
    if (this.shapes) {
      if (this.storm.flash <= 0 && this.time - this.shapesAt > 0.3) this.shapesAt = -Infinity;
      const shown = this.storm.flash > 0.2 && this.time - this.shapesAt < 2;
      for (const a of this.shapes) a.root.enabled = shown;
    }
  }

  /**
   * A T. rex sighting (specs/45-mesozoic-mountain.md#sightings), once it's found somewhere in
   * plain sight (or, the wait over, somewhere unseen): there in the flash of a bolt beyond it,
   * nearer than a glimpse and in view, roaring.
   */
  private rexSighting(eye: { x: number; z: number }, facing: { x: number; z: number }, listener: { now: number; x: number; z: number }) {
    const ground = (x: number, z: number) => this.world.ground(x, z, 1e4).y;
    const solid = (x: number, z: number, y0: number, y1: number) => this.world.solid(x, z, glimpseRules.view.wide, y0, y1) !== null;
    const may = (x: number, z: number) => this.lurkable(x, z, true);
    const found = this.glimpses.seek(this.time, eye, facing, (x, z) => may(x, z) && clearView(eye, { x, z }, ground, solid), may);
    if (!found?.spot) return;
    const { spot } = found;
    if (found.seen) this.showRex(spot, eye);
    const l = Math.hypot(spot.x - eye.x, spot.z - eye.z) || 1;
    this.storm.bolt({ x: spot.x + ((spot.x - eye.x) / l) * 35 - island.x, z: spot.z + ((spot.z - eye.z) / l) * 35 - island.z }, listener, true);
    this.dinos.calls.push({ species: 'rex', what: 'cry', x: spot.x, z: spot.z, id: -1 });
  }

  /** A long bolt just beyond the T. rex as you see it, standing it out black against the flash, and its call if given. */
  private backlight(rex: { x: number; z: number }, eye: { x: number; z: number }, listener: { now: number; x: number; z: number }, call?: 'cry') {
    const l = Math.hypot(rex.x - eye.x, rex.z - eye.z) || 1;
    this.storm.bolt({ x: rex.x + ((rex.x - eye.x) / l) * 40 - island.x, z: rex.z + ((rex.z - eye.z) / l) * 40 - island.z }, listener, true);
    if (call) this.dinos.calls.push({ species: 'rex', what: call, x: rex.x, z: rex.z, id: -1 });
  }

  /** The raptors standing in the trees by the generator in a flash, the same spot for everyone. */
  private raptorShapes(listener: { now: number; x: number; z: number }) {
    const ground = (x: number, z: number) => this.world.ground(x, z, 1e4).y;
    const strike = (x: number, z: number) => this.storm.bolt({ x: x - island.x, z: z - island.z }, listener);
    // Out where the scouts will come from, looking at you.
    const { generator } = this.story.story.spots;
    const r = parkStoryRules.raptors;
    const l = Math.hypot(r.x, r.z);
    const u = { x: r.x / l, z: r.z / l };
    const at = { x: generator.x + u.x * 50, z: generator.z + u.z * 50 };
    this.shapes ??= [0, 1, 2].map(() => new DinoActor(this.app, 'raptor', false));
    this.shapes.forEach((a, i) => {
      const across = (i - 1) * 3.4,
        back = i === 1 ? 1.5 : 0;
      const x = at.x - u.z * across + u.x * back,
        z = at.z + u.x * across + u.z * back;
      a.update({ id: -1 - i, x, y: ground(x, z), z, yaw: Math.atan2(u.x, u.z), speed: 0, state: 'stalk', distance: 0, since: 0 }, this.time);
    });
    this.shapesAt = this.time;
    strike(at.x + u.x * 40, at.z + u.z * 40);
    this.dinos.calls.push({ species: 'raptor', what: 'screech', x: at.x, z: at.z, id: -1 });
  }

  /** The T. rex silhouette standing at `spot`, side on to `eye`. */
  private showRex(spot: { x: number; z: number }, eye: { x: number; z: number }) {
    this.silhouette ??= new DinoActor(this.app, 'rex', false);
    const y = this.world.ground(spot.x, spot.z, 1e4).y;
    this.silhouette.update({ ...spot, y, yaw: Math.atan2(spot.x - eye.x, spot.z - eye.z) + Math.PI / 2, speed: 0, state: 'roar', id: 0, distance: 0, since: 0 }, this.time);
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
    // Rounding up, it blinks over the fence where a flare will work.
    const pen = stage === 'roundup' ? this.story.goal(this.sim.active)?.target : null;
    const at = pen ?? (stage !== 'generator' && stage !== 'crossing' ? null : stage === 'generator' && !this.get('bo:fuel') ? fuel : generator);
    this.lights.mark(at ? { x: at.x, y: this.world.ground(at.x, at.z, 1e4).y + (at === fuel ? 1.5 : 2.6), z: at.z } : null, this.time);
    // The flare you threw, burning red where it landed.
    if (this.flare && (this.time > this.flare.until || stage !== 'roundup')) this.flare = null;
    this.lights.flare(this.flare ? { x: this.flare.x, y: this.world.ground(this.flare.x, this.flare.z, 1e4).y + 0.15, z: this.flare.z } : null, this.time);
  }

  /** Whether the island story is holding the night. */
  get nightActive() {
    return this.night.active;
  }

  /** The story's night over the game clock, and its dawn (specs/45-mesozoic-mountain.md#night-and-dawn). */
  light(dt: number, clock: GameClock, weather: Weather) {
    const stage = this.get('bo:stage') as string;
    // Joining a game partway through its story, it's night at once.
    const synced = this.link.values()?.['bo:stage'] !== undefined;
    if (synced && !this.synced) this.night.reset();
    this.synced = synced;
    // Alone, the clock moves on to morning as the danger ends; on the home network the server does it.
    if (stage === 'done' && this.lit !== 'done' && this.lit !== null && !this.shared) clock.morning(nightRules.dawnHour);
    this.lit = stage;
    const hour = this.night.update(this.sim.paused ? 0 : dt, clock.base, stage);
    clock.override = this.night.active ? hour : null;
    weather.fair = this.night.fair;
  }

  /** A flash can show a silhouette that wasn't there a moment ago, far off to one side. */
  private glimpse(struck: number | null, eye: { x: number; z: number }, facing: { x: number; z: number }) {
    if (struck !== null && onIsland(eye.x, eye.z)) {
      // Off to one side of where you look, chosen by the strike: players looking the same way see the same shape.
      // Somewhere it may stand among the trees and that you can see, no hill, building or trunk between.
      const ground = (x: number, z: number) => this.world.ground(x, z, 1e4).y;
      const solid = (x: number, z: number, y0: number, y1: number) => this.world.solid(x, z, glimpseRules.view.wide, y0, y1) !== null;
      const spot = this.glimpses.strike(this.time, eye, facing, seeded(struck), (x, z) => this.lurkable(x, z) && amongTrees(x, z, this.trees) && clearView(eye, { x, z }, ground, solid));
      if (spot) this.showRex(spot, eye);
    }
    if (this.silhouette) this.silhouette.root.enabled = this.glimpses.visible(eye, this.storm.flash);
  }

  /** Once the T. rex's kill is down, a pool of blood spreads under it, there till the story ends (with gore on). */
  private killBlood(stage: string) {
    if (stage === 'off' || stage === 'done' || stage === 'tour' || stage === 'outage' || stage === 'crossing' || stage === 'generator') this.killedAt = null;
    else if (!this.killedAt && this.get('bo:chase') === 6) {
      const rex = this.dinos.dinos.find((d) => d.species === 'rex');
      const down = rex && this.dinos.dinos.find((d) => d.species === 'parasaur' && d.state === 'asleep' && Math.hypot(d.x - rex.x, d.z - rex.z) < 15);
      if (down) {
        this.killedAt = { x: down.x, z: down.z };
        this.killPool.setPosition(down.x, this.world.ground(down.x, down.z, 1e4).y + 0.02, down.z);
      }
    }
    this.killPool.enabled = this.killedAt !== null && this.sim.gore;
  }

  /** Dry island ground, off the roads and paths, with the real T. rex nowhere near (unless it's the story's own sighting). */
  private lurkable(x: number, z: number, sighting = false) {
    const r = glimpseRules;
    const chase = this.get('bo:chase') as number;
    if (!sighting && (this.dinos.chasing() || chasing(chase) || chase === 2 || chase === 5 || chase === 6)) return false;
    if (!onIsland(x, z) || this.world.ground(x, z, 1e4).y <= this.world.waterLevel + 0.5) return false;
    if (!sighting && this.dinos.dinos.some((d) => d.species === 'rex' && Math.hypot(d.x - x, d.z - z) < r.rex)) return false;
    const road = sighting ? r.sight.road : r.road;
    return !this.world.edges.some((e) => e.points.some((b, i) => i > 0 && closestOnSegment(x, z, e.points[i - 1], b).distance < road + e.width / 2));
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

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
