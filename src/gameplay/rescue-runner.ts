// Running a rescue (specs/57-rescues.md#every-rescue): getting there before the allowance runs
// out, the scene's own clock once you arrive, Nova on the radio, the medal at the end, and the
// scene left on show until you're well away.
import type { Medal } from './activities';
import type { Carriable, HitWeapon, Simulation, Target, VehicleEntry } from './simulation';
import type { V3 } from '../physics/math';
import { heroStats, type HeroId } from './heroes';
import { heroHQLaunchSpot, heroHQLiftDoor, heroHQRules, heroHQStops } from '../world/hero-hq-site';
import { builtRescues, type RescueSites, type Spot } from './rescue-sites';
import { allRescuesWon, loadRescueProgress, recordRescue, rescueById, rescueMedal, rescueRules, saveRescueProgress, travelAllowance, type RescueId, type RescueInfo, type RescueProgress } from './rescues';
import { BayScene } from './rescue-bay';
import { QuakeScene } from './rescue-quake';
import { TruckScene } from './rescue-truck';
import { PileupScene } from './rescue-pileup';
import { RockScene } from './rescue-rockslide';
import { RoofScene } from './rescue-roof';
import { CanopyScene } from './rescue-canopy';
import { BusScene } from './rescue-bus';
import { CraneScene } from './rescue-crane';
import { GymScene } from './rescue-gym';
import { FogScene } from './rescue-fog';
import { StinsonScene } from './rescue-stinson';
import { DuxburyScene } from './rescue-duxbury';
import { TreesScene } from './rescue-trees';
import { HorsesScene } from './rescue-horses';
import { MarinaScene } from './rescue-marina';
import { FirebreakScene } from './rescue-firebreak';
import { LightsScene } from './rescue-lights';

/** How a person in a scene is posed, for drawing. */
export type ScenePose = 'swim' | 'lying' | 'stand' | 'walk' | 'carried' | 'knocked';

export interface ScenePerson {
  key: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pose: ScenePose;
  /** Waving for help. */
  wave?: boolean;
  /** Which outfit: a sailor in a life jacket, a driver, a student, a hiker, someone from an office. */
  look: 'sailor' | 'driver' | 'student' | 'hiker' | 'office' | 'ranger';
  /** Sliding down a rescue line: hands up on it. */
  sliding?: boolean;
  /** Walking speed, m/s, for the stride. */
  speed?: number;
}

export interface SceneProp {
  key: string;
  kind:
    | 'capsized'
    | 'ambulance'
    | 'truck'
    | 'boulder'
    | 'rubble'
    | 'fire'
    | 'line'
    | 'wreck'
    | 'door'
    | 'crane'
    | 'beam'
    | 'glider'
    | 'reserve'
    | 'yacht'
    | 'log'
    | 'horse'
    | 'cocoon'
    | 'sealion'
    | 'net'
    | 'tree'
    | 'flash'
    | 'flare';
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** A line's far end; the crane's jib tip. */
  to?: { x: number; y: number; z: number };
  /**
   * How big: a boulder's radius, a fire's, the crane's height, a log's length; a door's 1 shut, 0
   * open; a marked tree's fall, 0 standing to 1 down; which horse.
   */
  size?: number;
  /** A log's or a felled tree's tilt about its long axis, radians (a log thrown, tumbling). */
  roll?: number;
}

/** One rescue's scene: its people and things, what E does there, and how it's going. */
export interface RescueScene {
  readonly total: number;
  /** The scene's clock once you arrive, s. */
  readonly rescueTime: number;
  readonly center: { x: number; z: number };
  readonly landing: Spot;
  /** Slips that cost a medal (a freed person knocked over). */
  slips: number;
  saved(): number;
  /** Everyone saved or handed on. */
  over(): boolean;
  /** You've arrived: its own timers start. */
  begin(sim: Simulation): void;
  step(dt: number, sim: Simulation, say: (text: string) => void): void;
  /** Time's up: whoever's left is handed on to someone else. */
  timeUp(sim: Simulation, say: (text: string) => void): void;
  action(sim: Simulation): { label: string; run: () => void } | null;
  objective(sim: Simulation): { text: string; target: { x: number; z: number; label: string } };
  /** Takes its vehicles away and lets go of anyone carried. */
  stop(sim: Simulation): void;
  people(sim: Simulation): ScenePerson[];
  props(): SceneProp[];
  /** How hard the ground is shaking now, 0–1 (the earthquake's aftershocks). */
  shaking(): number;
  /** The scene's own cars, for tests and drawing. */
  cars(): VehicleEntry[];
  /** Its own things to hit near (x, z): the truck, boulders, hikers. */
  targets?(x: number, z: number, range: number): Target[];
  /** A hit on one of the vehicles: true if it's one of the scene's and it took the hit its own way. */
  vehicleHit?(e: VehicleEntry, weapon: HitWeapon | undefined): boolean;
  /** The grapple hooking `at`: true if the scene made a line of it. */
  grapple?(sim: Simulation, at: V3): boolean;
  /** It happens at night: the sky holds dark while it runs. */
  night?(): boolean;
  /** How thick its fog is, 0–1 (Lost in the Fog's). */
  fog?(): number;
  /** Its own medal, where it isn't by the time left (the truck: by where it's stopped). */
  medal?(): Medal | null;
  /** Its own things Mr. Hangreen can pick up near (x, z): Trees Down's broken trunks. */
  carriables?(x: number, z: number, range: number): Carriable[];
  /** Rising air at (x, z) under the cape, m/s (Lights in the Dark's ridge wind). */
  lift?(x: number, z: number): number;
}

export interface RunningRescue {
  id: RescueId;
  info: RescueInfo;
  scene: RescueScene;
  /** Getting there, then on the scene. */
  phase: 'travel' | 'scene';
  /** Seconds left to get there. */
  travelLeft: number;
  /** Seconds left on the scene's clock, and its length. */
  left: number;
  limit: number;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** What a finished rescue earned, for the HUD and the board. */
export interface RescueResult {
  id: RescueId;
  medal: Medal | null;
  saved: number;
  total: number;
  best: boolean;
  /** This one made it all eighteen won: the Vindicators badge (specs/57-rescues.md#rewards). */
  everyOne?: boolean;
}

export class Rescues {
  readonly progress: RescueProgress;
  readonly built: readonly RescueId[] = builtRescues;
  running: RunningRescue | null = null;
  /** The last one's scene, on show until you're `clear` m from it. */
  private leftover: RescueScene | null = null;
  /** Rescues finished since last asked (the HUD's card). */
  readonly results: RescueResult[] = [];

  constructor(
    private readonly storage: StorageLike | undefined,
    private readonly sites: () => RescueSites,
  ) {
    this.progress = loadRescueProgress(storage);
  }

  /** The scene on show: the one running, or the last one until you're away from it. */
  get scene(): RescueScene | null {
    return this.running?.scene ?? this.leftover;
  }

  private makeScene(id: RescueId, sim: Simulation): RescueScene | null {
    const s = this.sites();
    if (id === 'capsized') return new BayScene(s.capsized);
    if (id === 'quake') return new QuakeScene(s.quake, sim);
    if (id === 'truck') return new TruckScene(s.truck);
    if (id === 'pileup') return new PileupScene(s.pileup, sim);
    if (id === 'rockslide') return new RockScene(s.rockslide, (x, z) => sim.world.ground(x, z, 1e4).y);
    if (id === 'roof') return new RoofScene(s.roof);
    const ground = (x: number, z: number) => sim.world.ground(x, z, 1e4).y;
    if (id === 'canopyLine') return new CanopyScene(s.canopyLine);
    if (id === 'bus') return new BusScene(s.bus, sim);
    if (id === 'crane') return new CraneScene(s.crane);
    if (id === 'gym') return new GymScene(s.gym);
    if (id === 'fog') return new FogScene(s.fog, ground);
    if (id === 'stinson') return new StinsonScene(s.stinson, ground);
    if (id === 'duxbury') return new DuxburyScene(s.duxbury, sim.world.waterLevel);
    if (id === 'trees') return new TreesScene(s.trees, ground);
    if (id === 'horses') return new HorsesScene(s.horses, ground);
    if (id === 'marina') return new MarinaScene(s.marina, sim.world.waterLevel);
    if (id === 'firebreak') return new FirebreakScene(s.firebreak, ground);
    if (id === 'lights') return new LightsScene(s.lights, ground);
    return null;
  }

  /** Starts rescue `id` for its own hero, and Nova sends you to the elevator; false for anyone else, or one not built. */
  start(id: RescueId, sim: Simulation): boolean {
    const info = rescueById.get(id);
    if (!info || sim.hero !== info.hero || !this.built.includes(id)) return false;
    this.quit(sim);
    this.clearLeftover(sim);
    const scene = this.makeScene(id, sim);
    if (!scene) return false;
    const tower = heroHQRules.site;
    const travel = travelAllowance(Math.hypot(scene.center.x - tower.x, scene.center.z - tower.z));
    this.running = { id, info, scene, phase: 'travel', travelLeft: travel, left: scene.rescueTime, limit: scene.rescueTime };
    const stop = this.liftMark()!;
    const floor = `${stop + 1} · ${heroHQStops[stop].name}`;
    sim.message(info.drive ? `Nova: Take the elevator down to ${floor}, then grab a car in the garage. Go!` : `Nova: Take the elevator to ${floor} and launch from there. Go, go!`, 6);
    return true;
  }

  /**
   * The elevator's stop on the way out to the rescue under way, an index into `heroHQStops`: the
   * launch platform, or the lobby (over the garage) for one you drive to; null with none on.
   */
  liftMark(): number | null {
    const r = this.running;
    if (r?.phase !== 'travel') return null;
    return r.info.drive ? 0 : heroHQStops.findIndex((s) => s.y === heroHQRules.launch);
  }

  /**
   * The way out of the tower while you're still in it, on foot at one of the elevator's stops (or
   * riding it): to the elevator's doors, then on the launch platform to the launcher. Null once
   * you're off the tower, on the lobby floor to drive, or on your way some other way (a launch,
   * a fall, flying).
   */
  private wayOut(sim: Simulation): { text: string; target: { x: number; z: number; label: string } } | null {
    const hq = sim.world.hq;
    const w = sim.walker;
    const goal = this.liftMark();
    if (!hq || goal === null || sim.mode !== 'foot' || w.launch || w.fall || w.flight || w.swimming) return null;
    const stop = heroHQStops[goal];
    const ride = { text: `elevator to ${goal + 1} · ${stop.name}`, label: 'Elevator' };
    const launcher = () => {
      const s = heroHQLaunchSpot();
      return { text: 'to the launcher · E · Launch', target: { x: hq.x + s.x, z: hq.z + s.z, label: 'Launcher' } };
    };
    if (sim.lift) {
      if (!this.running!.info.drive) return { text: ride.text, target: launcher().target };
      const d = heroHQLiftDoor(1.5, stop.faces);
      return { text: ride.text, target: { x: hq.x + d.x, z: hq.z + d.z, label: stop.name } };
    }
    if (Math.hypot(w.x - hq.x, w.z - hq.z) > rescueRules.tower.reach) return null;
    const at = heroHQStops.findIndex((s) => Math.abs(w.y - hq.plaza - s.y) < 1.5);
    if (at < 0) return null;
    if (at === goal) return this.running!.info.drive ? null : launcher();
    const d = heroHQLiftDoor(1.5, heroHQStops[at].faces);
    return { text: ride.text, target: { x: hq.x + d.x, z: hq.z + d.z, label: ride.label } };
  }

  /** Ends the rescue now, handing it on; nothing earned. */
  quit(sim: Simulation, why?: string) {
    const r = this.running;
    if (!r) return;
    r.scene.stop(sim);
    this.running = null;
    this.leftover = r.scene;
    if (why) sim.message(why, 4);
  }

  private clearLeftover(sim: Simulation) {
    this.leftover?.stop(sim);
    this.leftover = null;
  }

  step(dt: number, sim: Simulation) {
    const w = sim.walker;
    if (this.leftover && Math.hypot(w.x - this.leftover.center.x, w.z - this.leftover.center.z) > rescueRules.clear) this.clearLeftover(sim);
    const r = this.running;
    if (!r) return;
    const say = (text: string) => sim.message(`Nova: ${text}`, 5);
    if (sim.hero !== r.info.hero) return this.quit(sim, `Nova: We need ${heroStats[r.info.hero].name} out there!`);
    if (r.phase === 'travel') {
      r.travelLeft -= dt;
      if (Math.hypot(w.x - r.scene.center.x, w.z - r.scene.center.z) <= rescueRules.travel.arrive) {
        r.phase = 'scene';
        r.scene.begin(sim);
        say(`You're on the scene. ${Math.round(r.limit)} seconds, go!`);
      } else if (r.travelLeft <= 0) return this.quit(sim, 'Nova: Too late, the local crews have it. Come back and try again.');
      return;
    }
    r.left = Math.max(0, r.left - dt);
    r.scene.step(dt, sim, say);
    if (r.left <= 0 && !r.scene.over()) r.scene.timeUp(sim, say);
    if (r.scene.over()) this.finish(sim);
  }

  private finish(sim: Simulation) {
    const r = this.running!;
    const s = r.scene;
    const medal = s.medal ? s.medal() : rescueMedal({ saved: s.saved(), total: s.total, left: r.left, limit: r.limit, slips: s.slips });
    const before = allRescuesWon(this.progress);
    const best = medal ? recordRescue(this.progress, r.id, medal, r.limit - r.left) : false;
    if (medal) saveRescueProgress(this.storage, this.progress);
    const everyOne = !before && allRescuesWon(this.progress);
    this.results.push({ id: r.id, medal, saved: s.saved(), total: s.total, best, ...(everyOne ? { everyOne } : {}) });
    s.stop(sim);
    this.running = null;
    this.leftover = s;
    const name = medal ? medal[0].toUpperCase() + medal.slice(1) : '';
    if (everyOne) sim.message(`Nova: ${name}! And that’s all eighteen. Every corner of this valley owes you one, hero. You’ve earned your Vindicators badge.`, 8);
    else sim.message(medal ? `Nova: Nice work, hero. ${s.saved()} of ${s.total} safe. ${name}!` : `Nova: ${s.saved()} of ${s.total} safe. The crews got the rest. Try it again?`, 6);
  }

  /** What E does on the scene, if anything. */
  action(sim: Simulation) {
    const r = this.running;
    return r?.phase === 'scene' ? r.scene.action(sim) : null;
  }

  /** The launcher's aim while getting there (specs/57-rescues.md#the-rescue-launch). */
  launchAim() {
    const r = this.running;
    return r?.phase === 'travel' && !r.info.drive ? { ...r.scene.landing, name: r.info.name } : null;
  }

  /** The HUD's goal. */
  objective(sim: Simulation): { text: string; target: { x: number; z: number; label: string; radius?: number } } | null {
    const r = this.running;
    if (!r) return null;
    if (r.phase === 'travel') {
      const clock = Math.ceil(r.travelLeft);
      const time = `${Math.floor(clock / 60)}:${String(clock % 60).padStart(2, '0')}`;
      const way = this.wayOut(sim);
      if (way) return { text: `${r.info.name} · ${way.text} · ${time}`, target: way.target };
      return { text: `${r.info.name} · get there · ${Math.floor(clock / 60)}:${String(clock % 60).padStart(2, '0')}`, target: { x: r.scene.center.x, z: r.scene.center.z, label: r.info.name, radius: rescueRules.travel.arrive } };
    }
    const o = r.scene.objective(sim);
    return { text: `${o.text} · ${Math.ceil(r.left)} s`, target: o.target };
  }

  /** The scene on show's own things to hit near (x, z). */
  targets(x: number, z: number, range: number): Target[] {
    return this.running?.phase === 'scene' ? (this.running.scene.targets?.(x, z, range) ?? []) : [];
  }

  /** A hit on a vehicle: true if the running scene took it its own way. */
  vehicleHit(e: VehicleEntry, weapon: HitWeapon | undefined) {
    return this.running?.phase === 'scene' ? (this.running.scene.vehicleHit?.(e, weapon) ?? false) : false;
  }

  /** The grapple hooking `at`: true if the running scene made a line of it. */
  grapple(sim: Simulation, at: V3) {
    return this.running?.phase === 'scene' ? (this.running.scene.grapple?.(sim, at) ?? false) : false;
  }

  /** The running scene's things Mr. Hangreen can pick up near (x, z). */
  carriables(x: number, z: number, range: number): Carriable[] {
    return this.running?.phase === 'scene' ? (this.running.scene.carriables?.(x, z, range) ?? []) : [];
  }

  /** Rising air under the cape at (x, z), m/s: a running scene's own. */
  lift(x: number, z: number) {
    return this.running?.phase === 'scene' ? (this.running.scene.lift?.(x, z) ?? 0) : 0;
  }

  /** Whether the sky should hold dark: a night rescue under way. */
  night() {
    return this.running?.scene.night?.() ?? false;
  }

  /** How thick a rescue's fog should be, 0–1: Lost in the Fog's while it runs. */
  fog() {
    return this.running?.scene.fog?.() ?? 0;
  }

  /** The running scene's cars (Earthquake at Tam High's). */
  sceneCars(): VehicleEntry[] {
    return this.scene?.cars() ?? [];
  }

  /** Where rescue `id` happens, for the map table; only those built. */
  placeOf(id: RescueId): { x: number; z: number } {
    const s = this.sites() as unknown as Partial<Record<RescueId, { center: { x: number; z: number } }>>;
    return s[id]?.center ?? { x: 0, z: 0 };
  }

  /** Whether Nova has something for `hero`: a rescue of his built and not yet won gold (specs/57-rescues.md#nova-and-the-rescue-board). */
  hasNews(hero: HeroId | null) {
    if (!hero) return false;
    return this.built.some((id) => rescueById.get(id)!.hero === hero && this.progress.best[id]?.medal !== 'gold');
  }

  /** The name of what's running, for X and fast travel to end it. */
  runningName() {
    return this.running?.info.name ?? null;
  }
}
