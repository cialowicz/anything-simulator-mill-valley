import { Companion } from '../gameplay/pets';
import { dinosaurThreats, dinoStrike } from '../gameplay/dino-encounters';
import { DinoTown } from '../gameplay/play-dino';
import { Furniture } from '../gameplay/furniture';
import { roadPoles } from '../world/street';
// The shared town on the server: the townspeople, traffic, wildlife, monsters and police,
// stepped for everyone in the lobby from their poses, with a snapshot of the NPCs near each
// player and the events their devices send applied for all. Loaded by `npm run lan` through
// Vite, so it may import the game's own code. See specs/31-multiplayer.md#one-town-for-everyone.
import { V3 } from '../physics/math';
import { parseMap, type MapJson, type MillValley } from '../world/map';
import { Forest } from '../world/trees';
import { traceRuns } from '../gameplay/skiing';
import { traceMtbRuns } from '../gameplay/mtb';
import { HauntedHouse, installHauntedHouse } from '../gameplay/haunted-house';
import { ParkObstacles, layOutParks } from '../world/parks';
import { skyAt } from '../gameplay/sky';
import { crowdOpen, festiveFirObstacles } from '../gameplay/festive';
import { dockObstacles, fixedObstacles, installWorldObstacles, listed } from '../world/obstacle-sources';
import { dayOf, type Season } from '../gameplay/seasons';
import { formulaRaceId, spanOf, specs, type ModelId } from '../gameplay/vehicles';
import { horseHerd, roadCreatures, townSystems } from '../gameplay/town-setup';
import type { Horses } from '../gameplay/horses';
import { arenaGeometry } from '../gameplay/arena';
import { StoryWorld } from '../gameplay/story-world';
import { storyMap } from '../gameplay/story-map';
import { millValleyLayout } from '../gameplay/fleet';
import { garageSpots } from '../gameplay/garage';
import { blastRules, blastTargets } from '../gameplay/explosions';
import type { PartyProgress } from './party';
import type { PartyWorld, StandingVehicle } from './lobby';
import type { ArenaBases, ArenaId } from './lobby';
import type { TakenCar } from '../gameplay/simulation';
import { poseFootprint, type Town, type TownPlayer, type TownVehicle } from '../gameplay/town';
import { presenceRules, type NetPose } from './presence';
import type { SharedKind } from './kinds';
import { townKinds } from './town-kinds';
import { EventBuffer } from './objects';
import { SharedState, type StateRule } from './shared-state';
import { blackoutState } from '../gameplay/blackout';
import { kaiState } from '../gameplay/kai';
import { frankState } from '../gameplay/glow-watch';
import { deeState } from '../gameplay/the-dive';
import type { MotherView } from '../gameplay/tide-mother';
import type { NestView } from '../gameplay/nest-fight';
import { ParkStory } from '../gameplay/park-story';
import { HalloweenStreets } from '../gameplay/halloween-streets';
import { courseRoads, dipseaRules, traceDipsea, type DipseaCourse } from '../gameplay/dipsea';
import { onRunnersStreet } from '../gameplay/dipsea-crowd';
import { FormulaRace } from '../gameplay/formula';
import { TownDipsea } from '../gameplay/dipsea-together';
import { allTrials } from '../gameplay/activity-map';
import { CourseKeeper, courseRules, RaceCourse } from '../gameplay/race-course';
import { dipseaKinds } from './dipsea-kind';
import type { Edge } from '../world/map';
import { emptySnapshot, townNetRules, type TownEffect, type TownEvent, type TownSnapshot } from './town-net';

/** Where Red's and Blue's flags fly in each arena, for the lobby's capture the flag. */
export function arenaBases(world: MillValley): ArenaBases {
  const out: ArenaBases = {};
  for (const id of ['downtown', 'airfield', 'school'] as ArenaId[]) out[id] = arenaGeometry(world, id).bases;
  return out;
}

/** The map from its two files. */
export function mapFrom(json: MapJson, binary: ArrayBuffer) {
  return parseMap(json, binary);
}

export const townHostRules = {
  /** Steps a second. */
  rate: 30,
  /** The single-player numbers the town starts from (Medium). */
  cars: 50,
  people: 80,
};

interface Seat {
  companion?: Companion;
  dinoSince?: number;
  lastDino?: number;
  pose: NetPose;
  time: number;
  effects: TownEffect[];
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export interface TownHostOptions {
  /** More kinds of things than today's (kinds.ts). */
  extra?: (systems: ReturnType<typeof townSystems>) => SharedKind[];
  /** The shared values the town starts with (shared-state.ts). */
  state?: Record<string, StateRule>;
}

export class TownHost {
  readonly systems: ReturnType<typeof townSystems> & { horses: Horses | null };
  /** What things did once lately, sent with every snapshot for half a second. */
  private readonly events = new EventBuffer(0.5);
  /** Co-op: the story's monsters, for the party. */
  readonly story: StoryWorld;
  private seats = new Map<string, Seat>();
  /** Vehicles players left standing (Lobby.standing), as the town sees them: parked where they are. */
  private left: TownVehicle[] = [];
  /** Seconds the town has run. */
  time = 0;
  /** The town clock's hour, for night. */
  hour = 14;
  /** The town clock's season, for when night falls. */
  season: Season = 'summer';
  private readonly forest: Forest;
  private readonly dinoTown = new DinoTown();
  private poles?: Furniture;
  private readonly fallen = new Set<number>();
  private readonly dinoTimes = new Map<number,number>();
  /** The ski and autumn MTB runs, traced once per season, and which glades are cut. */
  private skiRuns: { x: number; z: number }[][] | null = null;
  private mtbRuns: { x: number; z: number }[][] | null = null;
  private gladesMode: 'none' | 'winter' | 'autumn' = 'none';
  /** Server time of the last step. */
  private now = 0;
  private formula?: FormulaRace;
  private podiumUntil = 0;
  /**
   * The co-op story read the monsters' defeats and arrivals since the last step, emptying them.
   * Without a story nothing reads them, so the step empties them instead.
   */
  private storyRead = false;
  /** Every kind of thing in the town (kinds.ts). */
  private readonly kinds: SharedKind[];
  /** Named values the town owns, which lobby-server.ts shares with everyone. */
  readonly state: SharedState;
  /** Mesozoic Mountain's story (specs/45-mesozoic-mountain.md#the-story-blackout). */
  readonly parkStory: ParkStory | null;
  /** The Dipsea, when somebody calls it (specs/60-dipsea.md#together). */
  readonly dipsea: TownDipsea;
  private dipseaRoads: Set<Edge> | null = null;
  private dipseaCourse: DipseaCourse | null | undefined;
  /** Monsters keep this far from each player racing it. */
  private readonly dipseaSafe: { x: number; z: number; radius: number }[] = [];
  private dipseaSweep = 0;
  /** Roads cleared for players' time trials and rally stages (specs/24-activities.md#a-clear-road), and the trials, once somebody races. */
  private courseKeeper: CourseKeeper | undefined;
  private trials: { course: RaceCourse; start: { x: number; z: number } }[] | undefined;
  /** The fleet's vehicles, by id, as every device lays them out. */
  private readonly fleet: Set<string>;
  /** Who the lobby's host is, who may end the island story; and whether a match is on, when it can't start. */
  hostId: string | null = null;
  matching = false;

  static fromMap(json: MapJson, binary: ArrayBuffer) {
    return new TownHost(parseMap(json, binary));
  }

  constructor(
    readonly world: MillValley,
    options: TownHostOptions = {},
  ) {
    const forest = (this.forest = new Forest(world));
    const parks = layOutParks(world);
    const parkSolid = new ParkObstacles(parks, (x, z) => world.terrain.heightAt(x, z));
    // What stands solid as on every device: trunks, parks, what's built into the map and, in
    // winter, the festive firs (src/world/obstacle-sources.ts). Street furniture that falls and
    // stands up is each device's own, so it isn't here.
    const obstacles = installWorldObstacles(world);
    obstacles.add(listed((x, z, r) => forest.trunks(x, z, r)));
    obstacles.add(listed((x, z, r) => parkSolid.near(x, z, r)));
    const fixed = fixedObstacles(world);
    obstacles.add(listed((x, z, r) => fixed.near(x, z, r)));
    obstacles.add(festiveFirObstacles((x, z) => world.terrain.heightAt(x, z), () => this.season === 'winter'));
    // In autumn Mountain Home Inn is the haunted house, its walls and floors as on every device (specs/52-autumn.md#r5--the-haunted-house).
    installHauntedHouse(world, new HauntedHouse(world), () => this.season === 'autumn');
    this.systems = {
      ...townSystems(world, {
        cars: townHostRules.cars,
        people: townHostRules.people,
        benches: parks.pieces.filter((p) => p.kind === 'bench').map(({ x, z, yaw }) => ({ x, z, yaw })),
        night: () => skyAt(this.hour, dayOf(this.season)).lightsOn,
        crowd: () => crowdOpen(this.season, this.hour),
      }),
      // Horse Hill's herd, everyone's (specs/44-horses.md#on-the-home-network).
      horses: horseHerd(world),
    };
    // Drivers stop for a horse loose in the road too.
    this.systems.traffic.creatures.push(roadCreatures({ horses: this.systems.horses }));
    this.dipsea = new TownDipsea({
      course: () =>
        (this.dipseaCourse ??= traceDipsea(world, (x, z, r) => {
          const y = world.ground(x, z, 1e4).y;
          return Boolean(world.solid(x, z, r, y + 0.3, y + 1.7)) || forest.clutter(x, z, r);
        })),
      day: () => ({ season: this.season, hour: this.hour, match: this.matching }),
    });
    const dipsea = this.dipsea;
    // Drivers stop for its runners too.
    this.systems.traffic.creatures.push(function* () {
      for (const r of dipsea.race?.field ?? []) if (!r.waiting && r.finished === null) yield { x: r.x, z: r.z, radius: dipseaRules.radius };
    });
    this.kinds = [...dipseaKinds(this.dipsea), ...Object.values(townKinds(this.systems)), ...(options.extra?.(this.systems) ?? [])];
    this.state = new SharedState({ ...blackoutState(), ...kaiState(), ...frankState(), ...deeState(), ...options.state });
    const park = world.mesozoic;
    this.parkStory = park && this.systems.dinos ? new ParkStory(park, this.systems.dinos, this.state) : null;
    const layout = millValleyLayout(world, forest);
    const docks = dockObstacles(world);
    obstacles.add(listed((x, z, r) => docks.near(x, z, r)));
    this.fleet = new Set(layout.vehicles.map((v) => v.id));
    this.story = new StoryWorld(storyMap(world, layout, garageSpots(world), this.systems.monsters.options.safe), this.systems.monsters);
  }

  /**
   * Whether `vid` names one of the town's own vehicles, as a device counts them
   * (Simulation.isTownVehicle): the fleet's, or a parked car ('parked-N').
   */
  townVehicle(vid: string) {
    return this.fleet.has(vid) || /^parked-\d{1,6}$/.test(vid);
  }

  /** The story's monsters for the party at `progress`, for the players in the town now. */
  storyStep(dt: number, progress: PartyProgress): { events: { news: string; advance?: PartyProgress['step']; won?: number; smashed?: number; sunk?: number; popped?: number; stage?: number }[]; world: PartyWorld } {
    const players = [...this.seats.values()].filter((s) => this.now - s.time <= presenceRules.stale).map((s) => ({ x: s.pose.x, y: s.pose.y, z: s.pose.z }));
    const events = this.story.step(dt, this.time, players, progress);
    this.storyRead = true;
    const s = this.story;
    return {
      events,
      world: { wave: s.waveOn, left: s.waveLeft(), nest: s.nestHealth(), goo: s.goo.map((g) => ({ id: g.id, x: r2(g.x), z: r2(g.z) })), boss: roundBoss(s.boss()), mother: roundMother(s.mother()) },
    };
  }

  takeGoo(id: number) {
    return this.story.takeGoo(id);
  }

  storyReset() {
    this.story.reset();
  }

  /** A player's newest pose, at server time `time`. */
  pose(id: string, pose: NetPose, time: number) {
    const seat = this.seats.get(id);
    if (seat) Object.assign(seat, { pose, time });
    else this.seats.set(id, { pose, time, effects: [], dinoSince: this.dinoTown.effects.at(-1)?.id ?? 0 });
    // A racer's every pose counts, not just the newest at each tick: held up on the Wi-Fi, several
    // come at once, and between them they go through the gates (specs/64-formula-racing.md).
    if (this.formula && pose.k === 'ride' && pose.model === formulaRaceId) {
      const driver = this.formula.state.drivers.find((d) => d.id === id);
      if (driver) this.formula.move(driver, pose, time, { x: -Math.sin(pose.yaw) * pose.speed, z: -Math.cos(pose.yaw) * pose.speed });
    }
  }

  leave(id: string) {
    this.seats.delete(id);
    this.courseKeeper?.release(id);
    // The park's cast they had waits for someone else (src/gameplay/park-cast.ts).
    for (const name of ['park:guide', 'park:vance', 'story:kai', 'story:frank', 'story:dee']) if (this.state.get(name) === id) this.state.set(name, '');
  }

  /**
   * The vehicles players have left standing, from the lobby: NPC cars steer round them, or wait,
   * as they do for an empty car in single player.
   */
  standing(list: StandingVehicle[]) {
    this.left = [];
    for (const { model, at, trailer } of list) {
      if (!(model in specs)) continue;
      const [x, y, z, qx, qy, qz, qw] = at;
      // Its nose, (0, 0, -1) turned by the rotation, flattened.
      const fx = -2 * (qx * qz + qw * qy),
        fz = -(1 - 2 * (qx * qx + qy * qy));
      const yaw = Math.atan2(-fx, -fz);
      const forward = new V3(-Math.sin(yaw), 0, -Math.cos(yaw));
      this.left.push({
        circles: poseFootprint(model as ModelId, x, y, z, yaw, trailer, at.slice(3)),
        position: new V3(x, y + 0.6, z),
        forward,
        right: new V3(-forward.z, 0, forward.x),
        velocity: new V3(0, 0, 0),
        speed: 0,
        sleeping: true,
        width: spanOf(specs[model as ModelId]),
        body: null,
        driver: null,
        reported: true,
      });
    }
  }

  /** The players in the town at server time `now`: seated and heard from lately. */
  private town(now: number): Town {
    const players: TownPlayer[] = [];
    const vehicles: TownVehicle[] = [];
    for (const [id, seat] of this.seats) {
      if (now - seat.time > presenceRules.stale) continue;
      const p = seat.pose;
      const effect = (e: TownEffect) => {
        // A backlog nobody collects stays short.
        if (seat.effects.length < 32) seat.effects.push(e);
      };
      const player: TownPlayer = {
        dino: p.k === 'foot' ? p.dino?.species : undefined,
        id,
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        speed: p.k === 'ride' ? p.speed : p.k === 'foot' ? Math.hypot(p.fw, p.sd) : 0,
        foot: p.k === 'foot' ? { x: p.x, y: p.y, z: p.z } : null,
        helpless: p.k === 'foot' && (p.tq !== null || p.gb !== undefined),
        hidden: p.k === 'foot' && p.sh !== undefined,
        quiet: p.k === 'foot' && p.qt === 1,
        swimming: p.k === 'foot' && p.swim,
        // Only Mr. Hangreen's updates count his pounds.
        heavy: p.k === 'foot' && p.pd !== undefined,
        vehicle: null,
        hurt: (n) => effect({ k: 'hurt', n }),
        tumble: (v, m) => effect({ k: 'tumble', v: [v.x, v.y, v.z], ...(m ? { m } : {}) }),
        offense: (what) => effect({ k: 'offense', what }),
        thump: (s) => effect({ k: 'thump', s }),
        damageVehicle: (n) => effect({ k: 'damage', n }),
        shoveVehicle: (v) => effect({ k: 'shove', v: [v.x, v.y, v.z] }),
        grab: (on, id) => effect({ k: 'grab', on, id }),
        drop: (v) => effect({ k: 'drop', v: [v.x, v.y, v.z] }),
        bitten: (by, n) => {
          effect({ k: 'bitten', by, n });
          // Everyone else sees the bite too (docs/object-model-design.md).
          this.events.push('bite', 0, by, now, p, id);
        },
      };
      if (p.k === 'ride' && p.model in specs) {
        const model = p.model as ModelId;
        const forward = new V3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
        const v: TownVehicle = {
          circles: poseFootprint(model, p.x, p.y, p.z, p.yaw, p.trailer, p.q),
          position: new V3(p.x, p.y + 0.6, p.z),
          forward,
          right: new V3(-forward.z, 0, forward.x),
          velocity: forward.scale(p.speed),
          speed: p.speed,
          sleeping: Math.abs(p.speed) < 0.1,
          width: spanOf(specs[model]),
          body: null,
          driver: player,
          reported: true,
          siren: p.siren,
        };
        player.vehicle = v;
        vehicles.push(v);
      }
      players.push(player);
    }
    vehicles.push(...this.left);
    const traffic = this.systems.traffic;
    return {
      time: this.time,
      world: this.world,
      players,
      dinoThreats: dinosaurThreats(players, this.systems.dinos, this.systems.baldHill),
      vehicles,
      onRunway: (x, z) => this.world.onRunway(x, z),
      alarm: (x, z, r) => traffic.alarm(x, z, r),
    };
  }

  /** Steps the town `dt` seconds at server time `now`; with nobody in it, it rests. */
  step(dt: number, now: number) {
    this.now = now;
    const town = this.town(now);
    this.dipsea.step(dt, town.players.map((p) => ({ id: p.id, x: p.x, z: p.z, speed: Math.abs(p.speed), foot: p.foot !== null })));
    this.raceDay(dt);
    this.stepCourses();
    const race = this.formula;
    if (race) {
      // Sweep all racers together, past every pose that came in since the last tick.
      race.step(now, new Set(town.players.map((p) => p.id)));
      if (!race.state.drivers.some((d) => !d.ai && !d.out && !d.finish)) {
        if (!this.podiumUntil) this.podiumUntil = now + 15;
        if (now >= this.podiumUntil) this.formula = undefined;
      }
    }
    if (!town.players.length) return;
    this.time += dt;
    this.dinoTown.step(dt);
    for (const [id, t] of this.dinoTimes) if (this.time - t > 0.6) this.dinoTimes.delete(id);
    if (this.poles && this.fallen.size) {
      this.poles.step(dt, (x, z) => town.players.every((p) => Math.hypot(x - p.x, z - p.z) > 60));
      for (const id of this.fallen) if (this.poles.poles[id].state === 'up') this.fallen.delete(id);
      this.poles.changed.clear();
    }
    // The woods thinned down the runs in winter (ski) and autumn (downhill MTB), so client and server agree.
    const gladeMode = this.season === 'winter' ? 'winter' : this.season === 'autumn' ? 'autumn' : 'none';
    if (gladeMode !== this.gladesMode) {
      this.gladesMode = gladeMode;
      if (gladeMode === 'winter') {
        this.skiRuns ??= traceRuns(this.world, (x, z, r) => this.forest.clutter(x, z, r)).map((r) => r.points);
        this.forest.setGlades(this.skiRuns);
      } else if (gladeMode === 'autumn') {
        this.mtbRuns ??= traceMtbRuns(this.world, (x, z, r) => this.forest.clutter(x, z, r))
          .filter((r) => r.cutGlade)
          .map((r) => r.points);
        this.forest.setGlades(this.mtbRuns);
      } else {
        this.forest.setGlades(null);
      }
      // Nothing is drawn here.
      this.forest.changed.length = 0;
    }
    town.time = this.time;
    const s = this.systems;
    // Halloween night in the streets (specs/52-autumn.md#r4--halloween-night): the server runs the
    // closures, blockades and crowd, at Medium's size, from its own clock; it waits for autumn,
    // then stays (asleep outside the evening). Devices add the same door spots in the same order.
    if (this.season === 'autumn') HalloweenStreets.install(s.traffic, this.world, () => ({ hour: this.hour, season: this.season, quality: 'medium' }));
    // Sounds and events only a device plays or reads: nobody here would empty them, and they'd
    // pile up for as long as the server runs. (Cries, calls and attacks go out as events: the
    // kinds drain them after the step.)
    for (const list of [s.traffic.honks, s.police.shots]) list.length = 0;
    // Monster defeats and arrivals are the co-op story's to read and empty, after this step. A
    // player's shot lands between steps, so emptying them here would lose the defeats it made
    // (the nest would fade away and come back whole). With no story, nothing reads them.
    if (!this.storyRead) for (const list of [s.monsters.defeats, s.monsters.arrivals]) list.length = 0;
    this.storyRead = false;
    // The first player in finds the town already busy around them, as in single player.
    if (!s.traffic.cars.length && !s.traffic.people.length) s.traffic.spawnAll(town.players[0], 25, 700);
    s.traffic.step(dt, town);
    for (const owner of town.players) {
      const seat = this.seats.get(owner.id)!;
      const pose = seat.pose;
      const pet = pose.k === 'foot' && !this.matching && !owner.helpless && !owner.hidden && !owner.dino && !pose.swim && !pose.hr && !pose.fall ? pose.pet : undefined;
      if (pet || seat.companion) (seat.companion ??= new Companion()).begin(this.world, owner, pet, town.time);
    }
    s.wildlife.step(dt, town);
    s.monsters.step(dt, town);
    for (const owner of town.players) this.seats.get(owner.id)?.companion?.step(dt);
    s.police.step(dt, town);
    this.parkStory?.step(
      dt,
      town.players.map((p) => {
        const pose = this.seats.get(p.id)?.pose;
        const car = pose?.k === 'ride' && pose.model in specs && specs[pose.model as ModelId].kind === 'car';
        // Out of any vehicle the T. rex comes after them too (specs/45-mesozoic-mountain.md#the-chase).
        const moving = car ? { driving: Math.abs(p.speed) } : pose?.k === 'foot' ? { going: Math.abs(p.speed) } : {};
        return { id: p.id, x: p.x, z: p.z, sheltered: !!p.hidden, ...moving };
      }),
    );
    // A horse a player rides goes where their updates have it, bucking under them or not.
    for (const seat of this.seats.values()) {
      const p = seat.pose;
      const h = p.k === 'foot' && p.hr && !p.tq ? s.horses?.horses[p.hr[0]] : undefined;
      if (h && now - seat.time <= presenceRules.stale && p.k === 'foot' && p.hr) s.horses!.remote(h.id, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, speed: p.hr[1], buck: p.hr[2] === 1, gait: p.hr[3] });
    }
    for (const k of this.kinds) k.step?.(dt, town);
    // Cars that blew up knock over and damage the NPCs round them; each device hurts its own player.
    for (const b of s.traffic.explosions.splice(0)) {
      const r = blastRules.vehicle.radius + 3;
      const near = this.kinds.flatMap((k) => k.targets?.(b.x, b.z, r) ?? []);
      blastTargets(near, new V3(b.x, b.y, b.z), blastRules.vehicle);
      s.traffic.alarm(b.x, b.z, blastRules.alarm);
    }
    // What things did once this step (blasts included), for the snapshots' events (docs/object-model-design.md).
    for (const k of this.kinds) for (const e of k.drain?.() ?? []) this.events.push(e.k, e.i, e.e, now, e);
  }

  /** A player starts racing trial `id`, from by its gate, or is done (null). */
  private race(who: string, id: string | null, at: { x: number; z: number }) {
    const keeper = (this.courseKeeper ??= new CourseKeeper(this.systems));
    if (id === null || this.matching) return keeper.release(who);
    this.trials ??= allTrials(this.world).map(({ trial }) => ({ course: new RaceCourse(this.world, trial.id, trial.points), start: trial.start }));
    const t = this.trials.find((t) => t.course.id === id);
    if (t && Math.hypot(t.start.x - at.x, t.start.z - at.z) < courseRules.start) keeper.hold(who, t.course, at);
  }

  /** Whoever's racing is followed; anyone gone, or in a match by now, gives the road back. */
  private stepCourses() {
    for (const who of this.courseKeeper?.who() ?? []) {
      const seat = this.seats.get(who);
      if (!seat || this.matching || this.now - seat.time > presenceRules.stale) this.courseKeeper!.release(who);
      else this.courseKeeper!.follow(who, seat.pose);
    }
  }

  /** While the Dipsea's on: its roads held, Throckmorton Avenue cleared, and the wild kept off its players. */
  private raceDay(dt: number) {
    const race = this.dipsea.race,
      { traffic, wildlife, monsters } = this.systems;
    const on = race !== null;
    if (on !== (traffic.held !== null)) {
      traffic.held = race && (this.dipseaRoads ??= courseRoads(this.world, race.course));
      wildlife.shy = on;
      if (race) traffic.clearHeld(race.course.main.at(race.course.park / 2, 0), race.course.park * 0.75, (x, z) => onRunnersStreet(race.course, x, z, 6));
    }
    const { safe } = monsters.options;
    for (const s of this.dipseaSafe.splice(0)) safe.splice(safe.indexOf(s), 1);
    if (!race) return;
    const sweep = (this.dipseaSweep -= dt) <= 0;
    if (sweep) this.dipseaSweep = 1;
    for (const { racer, place } of race.entrants.values()) {
      if (place !== null) continue;
      const p = { ...race.course.main.at(racer.s, racer.off), radius: dipseaRules.wild };
      safe.push(p);
      this.dipseaSafe.push(p);
      if (sweep) monsters.clear((x, z) => Math.hypot(x - p.x, z - p.z) < p.radius);
    }
  }

  /** What the town did to player `id` since last asked. */
  effects(id: string): TownEffect[] {
    const seat = this.seats.get(id);
    if (!seat || !seat.effects.length) return [];
    const out = seat.effects;
    seat.effects = [];
    return out;
  }

  /** The NPCs near player `id`, or null if they aren't in the town. */
  snapshot(id: string): TownSnapshot | null {
    const seat = this.seats.get(id);
    if (!seat) return null;
    const { x, z } = seat.pose;
    const s = this.systems;
    const out: TownSnapshot = {
      ...emptySnapshot(),
      ...(this.formula ? {formula:this.formula.state}:{}),
      t: r3(s.traffic.time),
      planes: (s.traffic.air?.planes ?? []).map((p) => ({ x: r2(p.x), y: r2(p.y), z: r2(p.z), h: r3(p.yaw), pi: r3(p.pitch), bk: r3(p.bank), pr: r2(p.propeller), ...(p.state === 'down' ? { st: 1 as const } : p.state === 'gone' ? { st: 2 as const } : {}) })),
    };
    for (const [owner, other] of this.seats) {
      const f = other.companion?.frame;
      if (f && this.now - other.time <= presenceRules.stale && Math.hypot(f.x-x, f.z-z) < 160)
        (out.pets ??= []).push({ id: owner, ...f, x: r2(f.x), y: r2(f.y), z: r2(f.z), yaw: r3(f.yaw), speed: r2(f.speed), distance: r2(f.distance), action: r2(f.action) });
    }
    const effects = this.dinoTown.effects.filter((e) => e.id > (seat.dinoSince ?? 0) && this.dinoTimes.has(e.id) && Math.hypot(e.x - x, e.z - z) < 420);
    if (effects.length || this.fallen.size || this.dinoTown.food.length)
      out.dino = {
        food: this.dinoTown.food.map((f) => ({ ...f })),
        effects,
        fallen: [...this.fallen].map((id) => {
          const p = this.poles!.poles[id];
          return [id, p.fallX, p.fallZ, p.angle];
        }),
      };
    for (const k of this.kinds) out[k.name] = k.pack((a) => Math.hypot(a.x - x, a.z - z) <= k.range);
    const ev = this.events.recent(this.now).filter((e) => e.x === undefined || e.z === undefined || Math.hypot(e.x - x, e.z - z) <= townNetRules.ranges.cars);
    if (ev.length) out.ev = ev;
    return out;
  }

  /**
   * Applies what player `id`'s device says they did. Returns the car they took, for a take
   * (null if it's gone or not theirs to take), and nothing otherwise.
   */
  event(id: string, e: TownEvent): { took?: TakenCar | null; note?: string } | void {
    const seat = this.seats.get(id);
    if (!seat) return e.k === 'take' ? { took: null } : undefined;
    const s = this.systems;
    const close = (a: { x: number; z: number } | undefined, reach = townNetRules.reach) => !!a && Math.hypot(a.x - seat.pose.x, a.z - seat.pose.z) <= reach;
    switch (e.k) {
      case 'struck': {
        const v = new V3(e.v[0], e.v[1], e.v[2]);
        if (e.on === 'person') {
          if (close(s.traffic.people.find((p) => p.id === e.id))) s.traffic.strikePerson(e.id, v);
        } else {
          const o = s.police.officers.find((q) => q.id === e.id);
          if (o && close(o) && o.down <= 0) s.police.knock(o, v, { vehicle: true, away: new V3(-v.z, 0, v.x).normalize() });
        }
        return;
      }
      case 'hit': {
        const where = { x: e.at[0], z: e.at[2] };
        if (!close(where, e.melee ? townNetRules.reach : townNetRules.sight)) return;
        const kind = this.kinds.find((k) => k.on.includes(e.on));
        // A blast reports its center, which may be some way from what it caught.
        const target = kind?.targets?.(where.x, where.z, townNetRules.splash).find((t) => t.ref?.on === e.on && t.ref.id === e.id);
        target?.hit(e.dmg, { x: e.push[0], z: e.push[1] }, new V3(e.at[0], e.at[1], e.at[2]), e.melee, e.w as never);
        return;
      }
      case 'bump': {
        const car = s.traffic.cars.find((c) => c.id === e.id);
        if (car && close(car)) s.traffic.bump(car, seat.pose);
        return;
      }
      case 'crush': {
        // A player's tank drove over it.
        const car = s.traffic.cars.find((c) => c.id === e.id);
        if (car && close(car)) s.traffic.crushCar(car);
        return;
      }
      case 'dino': {
        const p = seat.pose;
        if (p.k !== 'foot' || p.dino?.species !== e.species || !close(e, 5) || Math.abs(e.y - p.y) > 3 || this.time - (seat.lastDino ?? -Infinity) < 0.06) return;
        seat.lastDino = this.time;
        this.poles ??= new Furniture(roadPoles(this.world, s.control));
        const effect = this.dinoTown.act(e, s.traffic.people, this.world, this.forest, this.poles);
        dinoStrike(e, [s.traffic, s.wildlife, s.monsters, s.police, s.horses, s.sealife, s.dinos, s.baldHill], this.world);
        this.dinoTimes.set(effect.id, this.time);
        for (const pole of this.poles.changed) this.fallen.add(pole.id);
        this.poles.changed.clear();
        this.poles.events.length = 0;
        return;
      }
      case 'alarm':
        if (close(e)) {
          s.traffic.alarm(e.x, e.z, e.r);
          // A horn or a shot scares off the island's small hunters.
          s.dinos?.scare(e.x, e.z);
          s.baldHill?.scare(e.x, e.z);
          s.horses?.alarm(e.x, e.z);
        }
        return;
      case 'menace':
        if (close({ x: e.o[0], z: e.o[2] })) s.traffic.menace(new V3(e.o[0], e.o[1], e.o[2]), new V3(e.d[0], e.d[1], e.d[2]).normalize(), e.r);
        return;
      case 'siren':
        s.traffic.siren(e.id, e.on);
        return;
      case 'formula': {
        if (e.do === 'join' && this.world.lagunitas) {
          if (this.podiumUntil || !this.formula) this.formula = new FormulaRace(this.world.lagunitas.lap, 'Club');
          this.podiumUntil = 0;
          this.formula.join(id, e.paint);
          return;
        }
        const race = this.formula,
          driver = race?.state.drivers.find((d) => d.id === id);
        if (!race || !driver || driver.out || driver.finish) return;
        if (e.do === 'start' && race.state.drivers.length >= 2) race.start(id, this.now, e.fill);
        if (e.do === 'quit') race.retire(driver);
        if (e.do === 'reset' && race.state.start !== null && this.now >= race.state.start) race.recover(driver, this.now);
        return;
      }
      case 'dipsea':
        this.dipsea.heard(id, e);
        return;
      case 'course':
        return this.race(id, e.id, seat.pose);
      case 'use': {
        const at = { x: seat.pose.x, z: seat.pose.z };
        if (e.on === 'story') {
          if (this.matching) return;
          const note = this.parkStory?.use(e.id, at, id === this.hostId);
          return note ? { note } : undefined;
        }
        // The kind checks they're close enough.
        this.kinds.find((k) => k.on.includes(e.on))?.use?.(e.id, at);
        return;
      }
      case 'take': {
        const car = s.traffic.cars.find((c) => c.id === e.id);
        // A chase may call a patrol car from out of sight; a carjacker must be at the door.
        if (!car || (e.why === 'carjack' && !close(car))) return { took: null };
        return { took: (e.why === 'carjack' ? s.traffic.takeCar(e.id) : s.traffic.removeCar(e.id)) ?? null };
      }
    }
  }
}

/** The nest fight for the devices, in centimeters (specs/22-story.md#the-nest-fight). */
function roundMother(m: MotherView | null): PartyWorld['mother'] {
  return m ? { ...m, x: r2(m.x), z: r2(m.z) } : null;
}

function roundBoss(b: NestView | null): PartyWorld['boss'] {
  if (!b) return null;
  const at = (l: { id: number; x: number; z: number }) => ({ id: l.id, x: r2(l.x), z: r2(l.z) });
  return { ...b, lobs: b.lobs.map(at), puddles: b.puddles.map(at) };
}
