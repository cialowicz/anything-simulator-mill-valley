// Autumn in the game (specs/52-autumn.md): falling leaves and coastal monarchs, raked leaf piles
// and vehicle/rotor leaf wakes, Diablo wind buffeting on light aircraft, and (in phases 2–4)
// Mt. Tam downhill mountain biking, Halloween, and the Bolinas pumpkin patch and corn maze.
import { type AppBase, Color, type Entity } from 'playcanvas';
import type { SoundSystem } from '../audio/sound';
import type { Simulation } from '../gameplay/simulation';
import type { GameClock } from '../gameplay/sky';
import type { Traffic } from '../gameplay/traffic';
import type { Weather } from '../gameplay/weather';
import type { LobbyClient } from '../net/client';
import type { Settings } from '../settings';
import type { MillValley } from '../world/map';
import type { Forest } from '../world/trees';
import type { browserStorage } from './settings-panel';
import { autumnTreeTint, leafAltitudeFade } from '../world/autumn-foliage';
import { windDrift } from '../gameplay/graphics';
import { LeafPiles, type LeafMover } from '../gameplay/leaf-piles';
import { loadMtbBests, MtbFeatureField, mtbGround, type MtbRun, MtbTry, saveMtbBests, traceMtbRuns } from '../gameplay/mtb';
import {
  buildHalloweenTown,
  halloweenRules,
  loadHalloweenBest,
  saveHalloweenBest,
  TrickOrTreatRound,
  type NeighborhoodId,
  type DecoratedHouse,
} from '../gameplay/halloween';
import { needsHalloweenDusk } from '../net/town-clock';
import { halloweenShare } from '../gameplay/night-lights';
import { AutumnLeavesFx } from './leaves-fx';
import { LeafPilesRenderer } from './leaf-piles-actors';
import { MtbRenderer } from './mtb-actors';
import { HalloweenRenderer } from './halloween-actors';
import { HalloweenStreetRenderer, type StreetMover } from './halloween-street-actors';
import { closedParkedSpots, HalloweenStreets, halloweenStreetMap, streetsClosed } from '../gameplay/halloween-streets';
import { HauntedHouse, installHauntedHouse, skeletonKnockId, type HauntedScare } from '../gameplay/haunted-house';
import { HauntedRenderer } from './haunted-actors';
import {
  bolinasRules,
  buildBolinasFarm,
  carrySpeedFactor,
  cargoAccess,
  CornMazeTry,
  hasHold,
  loadCornMazeBest,
  loadPumpkinHaulBest,
  mazeHaunted,
  MazeHaunts,
  PumpkinHaulTry,
  saveCornMazeBest,
  savePumpkinHaulBest,
  standOffer,
  tractorSpot,
  vehicleCargoSlots,
  type BolinasFarm,
} from '../gameplay/bolinas-patch';
import { cannonPoint, ChunkinCannon, chunkinRules, loadChunkinBest, predictLanding, saveChunkinBest } from '../gameplay/chunkin';
import { farmOpen, FarmVisitors, Hayride, lotSpots } from '../gameplay/farm-visitors';
import type { Target } from '../gameplay/simulation';
import { BolinasRenderer, hayrideDeck, hayrideSeats } from './bolinas-actors';
import { ChunkinRenderer } from './chunkin-actors';
import { V3 } from '../physics/math';
import { onAutumnUse, type AutumnRelayOn } from '../net/autumn-relay';

export interface AutumnSetting {
  app: AppBase;
  world: MillValley;
  game: Simulation;
  forest: Forest;
  traffic: Traffic;
  storage: ReturnType<typeof browserStorage>;
  settings: Settings;
  weather: Weather;
  clock: GameClock;
  audio: SoundSystem;
  camera: Entity;
  ticks: { elapsed: number };
  client: () => LobbyClient | null;
}

const hexToRgb = (c: number): [number, number, number] => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
const defaultLeafColors: [[number, number, number], [number, number, number], [number, number, number]] = [
  [0.82, 0.36, 0.14],
  [0.88, 0.62, 0.16],
  [0.72, 0.24, 0.14],
];

export function installAutumn(setting: AutumnSetting) {
  const { app, world, game, forest, traffic, storage, settings, weather, clock, audio, camera, ticks } = setting;
  const leavesFx = new AutumnLeavesFx(app);
  const piles = new LeafPiles(world);
  const pilesRenderer = new LeafPilesRenderer(app);

  // Downhill mountain biking (specs/52-autumn.md#downhill-mountain-biking).
  let mtbRuns: MtbRun[] | null = null;
  let mtbFeatures: MtbFeatureField | null = null;
  let mtbGladesCut = false;
  let mtbBikeOut = false;
  let mtbTry: MtbTry | null = null;
  const mtbBests = loadMtbBests(storage);
  const mtbRenderer = new MtbRenderer(app, world);
  const birchAt = world.lookout ? { x: world.lookout.wren.x + 3, z: world.lookout.wren.z + 2 } : null;

  // Phase 3: Halloween in autumn (Depot Plaza, Sycamore & Tam Valley, trick-or-treaters, haunted house).
  let halloweenTown: ReturnType<typeof buildHalloweenTown> | null = null;
  // Halloween night in the streets (specs/52-autumn.md#r4--halloween-night): closures, blockades,
  // and the trick-or-treaters, all townspeople in traffic; the parked cars on closed streets put away.
  let streets: HalloweenStreets | null = null;
  let closedParked: Set<number> | null = null;
  const noneParked = new Set<number>();
  const streetRenderer = new HalloweenStreetRenderer(app, world);
  let halloweenRound: TrickOrTreatRound | null = null;
  let halloweenBest = loadHalloweenBest(storage);
  let halloweenDuskHold = false;
  const halloweenRenderer = new HalloweenRenderer(app, world);
  // The haunted house at Mountain Home Inn (specs/52-autumn.md#r5--the-haunted-house): its walls and
  // floors in the world all autumn, before the corn maze's walls go on top.
  const haunted = new HauntedHouse(world);
  installHauntedHouse(world, haunted, () => clock.season === 'autumn');
  const hauntedRenderer = new HauntedRenderer(app, world, haunted);
  /** When the hall's door slams shut after its creak. */
  let doorSlam: { at: number; x: number; y: number; z: number } | null = null;
  /** A scare's sound, heard where it happens. */
  const scareSound = (s: HauntedScare) => {
    const at = { x: s.x, y: haunted.floorAt(s.x, s.z) + 1.6, z: s.z };
    audio.loadHalloween();
    // The foyer's scare starts the organ (once a visit, as the scares are), the recording's opening.
    if (s.cue === 'organ') audio.organ(at);
    else if (s.cue === 'doorCreak') {
      audio.halloweenCue('doorCreak', at);
      doorSlam = { at: game.time + 0.25, ...at };
    } else if (s.cue === 'witchLaugh' || s.cue === 'ghostScream') audio.halloweenCue(s.cue, at);
    else if (s.cue === 'strobe') audio.halloweenCue('kidsLaugh', at);
    else audio.halloweenCue('houseDoorOpen', at);
  };
  /** Knocks the giant skeleton over from (x, z) toward it, and tells the lobby. */
  const knockSkeleton = (fromX: number, fromZ: number, speed: number) => {
    const sk = haunted.skeleton;
    const d = Math.hypot(sk.x - fromX, sk.z - fromZ) || 1;
    if (!haunted.knockSkeleton(game.time, { x: ((sk.x - fromX) / d) * speed, z: ((sk.z - fromZ) / d) * speed })) return false;
    audio.halloweenCue('smash', { x: sk.x, y: sk.y + 1.5, z: sk.z });
    shareUse('haunted', skeletonKnockId);
    return true;
  };

  // Phase 4: Bolinas pumpkin patch, farm tractor + hay-wagon, pumpkin haul & corn maze.
  let farm: BolinasFarm | null = null;
  let tractorOut = false;
  let haulTry: PumpkinHaulTry | null = null;
  let mazeTry: CornMazeTry | null = null;
  let haulBest = loadPumpkinHaulBest(storage);
  let mazeBest = loadCornMazeBest(storage);
  let lastPumpBlast = 0;
  const bolinasRenderer = new BolinasRenderer(app, world);
  // The farm's refinements (specs/52-autumn.md#r6--the-bolinas-farm): visitors, the hayride,
  // pumpkin chunkin' and the haunted maze.
  let visitors: FarmVisitors | null = null;
  let haunts: MazeHaunts | null = null;
  const hayride = new Hayride();
  /** Manning the chunkin' cannon: a round of six, or one carried pumpkin. */
  let cannon: ChunkinCannon | null = null;
  let chunkinBest = loadChunkinBest(storage);
  let fireHeld = false;
  let lastShot: string | null = null;
  const chunkinRenderer = new ChunkinRenderer(app, world);
  const terrainAt = (x: number, z: number) => world.terrain.heightAt(x, z);

  const ensureFarm = () => {
    if (!farm) {
      farm = buildBolinasFarm(terrainAt);
      visitors = new FarmVisitors(farm);
      haunts = new MazeHaunts(farm.maze);
    }
    return farm;
  };

  const startPumpkinHaul = () => {
    const f = ensureFarm();
    f.resetPumpkins(terrainAt);
    haulTry = new PumpkinHaulTry(f);
    mazeTry = null;
    cannon = null;
    game.message('Pumpkin haul! Bring the biggest pumpkins to the stand: set them on the scale (E), or unload the tractor beside it.', 6);
  };

  const startCornMaze = () => {
    const f = ensureFarm();
    if (game.mode !== 'foot') game.interact(true);
    const spooky = mazeHaunted(clock.season, clock.hour);
    mazeTry = new CornMazeTry(f.maze, spooky);
    haunts?.reset();
    haulTry = null;
    cannon = null;
    game.message(`Corn maze! Punch your card at all five stations, then come back out, on foot.${spooky ? ' It is haunted after dark…' : ''}`, 6);
  };

  /** Takes your place at the cannon: aim with the look, hold fire to build pressure. */
  const manCannon = (c: ChunkinCannon) => {
    const at = cannonPoint(chunkinRules.operator.x, chunkinRules.operator.z);
    cannon = c;
    lastShot = null;
    haulTry = null;
    mazeTry = null;
    game.walker.x = at.x;
    game.walker.z = at.z;
    game.walker.yaw = chunkinRules.cannon.yaw;
    game.lookPitch = (5 * Math.PI) / 180;
  };

  const startChunkin = () => {
    const f = ensureFarm();
    if (game.mode !== 'foot') game.interact(true);
    const at = cannonPoint(chunkinRules.operator.x, chunkinRules.operator.z);
    if (Math.hypot(game.walker.x - at.x, game.walker.z - at.z) > 3) game.travel({ x: at.x, z: at.z, yaw: chunkinRules.cannon.yaw });
    manCannon(new ChunkinCannon(f, true));
    game.message("Pumpkin chunkin'! Aim with the look, hold fire to build pressure and let go to fire. Six pumpkins: rings, the junk car and the scarecrow score extra.", 7);
  };

  // While you man the cannon, fire builds its pressure and the move keys stay put.
  const cannonKeys = new Set(['Mouse0', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  const baseStep = game.step.bind(game);
  game.step = (dt, keys) => {
    if (!cannon) return baseStep(dt, keys);
    fireHeld = keys.has('Mouse0');
    baseStep(dt, new Set([...keys].filter((k) => !cannonKeys.has(k))));
    stepCannon(dt);
  };

  const stepCannon = (dt: number) => {
    const c = cannon;
    if (!c || !farm) return;
    if (game.mode !== 'foot' || game.paused || clock.season !== 'autumn') {
      cannon = null;
      return;
    }
    const w = game.walker;
    const at = cannonPoint(chunkinRules.operator.x, chunkinRules.operator.z);
    w.x = at.x;
    w.z = at.z;
    // The look aims: its yaw (held within the traverse) and its pitch, 30° up from level.
    c.aim(w.yaw, game.lookPitch + (30 * Math.PI) / 180);
    w.yaw = c.yaw;
    const fired = c.trigger(dt, fireHeld);
    if (fired) {
      chunkinRenderer.fired();
      const m = farm.pumpkins[fired.id];
      audio.boom({ x: m.x, y: m.y, z: m.z });
    }
    const shot = c.step(dt, terrainAt, game.time);
    if (shot) {
      const p = farm.pumpkins[shot.pumpkin];
      audio.halloweenCue('smash', { x: p.x, y: p.y, z: p.z });
      if (!p.crate) shareUse('pumpkin', p.id);
      lastShot = `${shot.distance} m${shot.label ? ` + ${shot.label} +${shot.bonus}` : ''}`;
      game.message(`Shot ${c.results.length}: ${lastShot} = ${shot.score} pts`, 3.5);
      if (c.done) {
        if (c.round) {
          const medal = c.medal();
          if (c.total > chunkinBest) {
            chunkinBest = c.total;
            saveChunkinBest(storage, chunkinBest);
          }
          game.message(`Pumpkin chunkin' round: ${c.total} pts${medal ? ` · ${medal} medal!` : ''}`, 7);
        }
        cannon = null;
      }
    }
  };

  /** The haunted maze is out (sunset to 23:00), and how far its mist has closed in. */
  let hauntsOut = false;
  let mazeMist = 0;
  let lastFarmBlast = 0;

  /** The farm's visitors, the hayride (carrying whoever stands on its deck) and the haunts, for a step. */
  const stepFarmLife = (dt: number, f: BolinasFarm) => {
    const crowd = visitors!;
    const open = farmOpen(clock.season, clock.hour);
    crowd.seatAt = (seat) => {
      const s = hayrideSeats[seat % hayrideSeats.length];
      const at = hayride.toWorld(s.x, s.z);
      return { x: at.x, y: terrainAt(at.x, at.z) + hayrideDeck.top + 0.44, z: at.z, yaw: at.yaw + s.yaw };
    };
    crowd.step(dt, { season: clock.season, hour: clock.hour, quality: settings.quality }, terrainAt, world);
    // Knocked over by a moving vehicle, or a blast.
    for (const v of game.vehicles) {
      const spd = Math.abs(v.physics.speed);
      if (spd < 3) continue;
      const pos = v.physics.body.position;
      if (Math.abs(pos.x - f.stand.x) > 300 || Math.abs(pos.z - f.stand.z) > 300) continue;
      const reach = (v.spec.kind === 'car' ? v.spec.width * 0.6 : 2.2) + 0.5;
      for (const p of crowd.visitors) {
        if (p.doll || p.state === 'ride' || Math.hypot(p.x - pos.x, p.z - pos.z) > reach) continue;
        const vel = v.physics.body.velocity;
        crowd.knock(p, new V3(vel.x * 0.8, 2 + spd * 0.15, vel.z * 0.8), { vehicle: true });
      }
    }
    for (let i = lastFarmBlast; i < game.blasts.length; i++) {
      const b = game.blasts[i];
      const r = b.big ? 14 : 7;
      for (const p of crowd.visitors) {
        const d = Math.hypot(p.x - b.at.x, p.z - b.at.z);
        if (p.doll || d > r) continue;
        const k = (1 - d / r) * 14 + 3;
        crowd.knock(p, new V3(((p.x - b.at.x) / Math.max(0.5, d)) * k, k * 0.6, ((p.z - b.at.z) / Math.max(0.5, d)) * k), { away: b.at });
      }
    }
    lastFarmBlast = game.blasts.length;

    // The hayride: held up by anyone in front of it, carrying the player along on its deck.
    const w = game.walker;
    const before = hayride.pose();
    const h0 = onHayride(w.x, w.z);
    const riding = game.mode === 'foot' && onDeck(h0.lx, h0.lz) && Math.abs(w.y - h0.deck) < 0.35;
    const blockers = crowd.blockers();
    if (!riding) blockers.push({ x: game.active.x, z: game.active.z });
    hayride.step(dt, open, blockers);
    if (riding) {
      const at = hayride.toWorld(h0.lx, h0.lz);
      const after = hayride.pose();
      const deck = terrainAt(after.x, after.z) + hayrideDeck.top;
      w.x = at.x;
      w.z = at.z;
      if (w.y < deck + 0.05) w.y = deck;
      w.yaw += after.yaw - before.yaw;
    }

    // The haunts, after dark, while you're on foot in the maze; outside a run, leaving the maze lets them scare again.
    hauntsOut = mazeHaunted(clock.season, clock.hour);
    const inMaze = game.mode === 'foot' && f.maze.inside(w.x, w.z, 0.5);
    if (!inMaze && !mazeTry && !f.maze.inside(w.x, w.z, 6)) haunts?.reset();
    const lunged = haunts?.step(dt, w.x, w.z, hauntsOut && inMaze) ?? [];
    for (const fig of lunged) audio.halloweenCue(fig.kind === 'scarecrow' ? 'ghostScream' : 'witchLaugh', { x: fig.x, y: w.y + 1.5, z: fig.z });
  };

  const ensureHalloween = () => {
    if (!halloweenTown) {
      // The decorated houses are the street map's, so the doors the crowd visits are the ones drawn.
      halloweenTown = halloweenStreetMap(world).town;
      streets = HalloweenStreets.install(traffic, world, () => ({ hour: clock.hour, season: clock.season, quality: settings.quality }));
    }
    return halloweenTown;
  };

  /**
   * Shifts to dusk (~18:45) if started outside the evening so trick-or-treating & haunted house are
   * lively. Alone, the clock holds there; in a shared town the server moves everyone's clock to dusk
   * (specs/52-autumn.md#playing-together), and says who went where so friends can join.
   */
  /**
   * Does this device's clock follow the server's? In a lobby it does as soon as the server has sent
   * one, whether or not town snapshots are coming in (`game.shared`), so a hold of our own would
   * show on this screen only.
   */
  const serverSky = () => !!setting.client()?.skyNow();
  const holdHalloweenDusk = (why: 'trick' | 'haunted', where?: string) => {
    const client = setting.client();
    if (client && serverSky()) {
      client.sendDusk(why, where);
      return;
    }
    if (needsHalloweenDusk(clock.hour)) halloweenDuskHold = true;
  };

  const releaseHalloweenDusk = () => {
    halloweenDuskHold = false;
  };

  const startTrickOrTreat = (hood: NeighborhoodId) => {
    ensureHalloween();
    holdHalloweenDusk('trick', halloweenRules.neighborhoods[hood].name);
    halloweenRound = new TrickOrTreatRound(hood);
    audio.loadHalloween();
    game.message(`Trick-or-treating in ${halloweenRules.neighborhoods[hood].name}! Press E at lit doors to collect candy.`, 5);
  };

  const visitHaunted = () => {
    ensureHalloween();
    holdHalloweenDusk('haunted');
    audio.loadHalloween();
    game.message('Haunted house at Mountain Home Inn: in by the front door, down through six rooms, out to the yard!', 5);
  };

  /**
   * A knock at a trick-or-treat door: the bell or knock, the door opening and the homeowner with the
   * bowl, then "trick or treat!" and giggles (a self-serve bowl on the porch: nobody comes). `mine`:
   * your own knock, its voices beside you; a friend's (specs/52-autumn.md#playing-together) at the door.
   */
  /** The doors friends knocked at near you lately, newest last (for the e2e test). */
  const friendKnocks: number[] = [];
  const knockDoor = (h: DecoratedHouse, mine: boolean) => {
    audio.loadHalloween();
    const at = { x: h.door.x, y: h.door.y + 1.2, z: h.door.z };
    if (!h.selfServe) {
      audio.halloweenCue(h.id % 2 === 0 ? 'doorbell' : 'knock', at);
      audio.halloweenCue('houseDoorOpen', at, 1.5);
      streetRenderer.knock(h, game.time);
    }
    audio.halloweenCue('trickOrTreat', mine ? null : at, h.selfServe ? 0 : 1.9);
    audio.halloweenCue('kidsLaugh', mine ? null : at, h.selfServe ? 1.1 : 3.0);
  };

  // Autumn's shared moments (src/net/autumn-relay.ts): sent to the server, which passes them on to
  // everyone near, this device included; the echo of our own is skipped.
  const sentUses = new Map<string, number>();
  const shareUse = (on: AutumnRelayOn, id: number) => {
    const client = setting.client();
    if (!client) return;
    sentUses.set(`${on}:${id}`, game.time);
    client.townEvent({ k: 'use', on, id });
  };
  onAutumnUse((on, id) => {
    const mine = sentUses.get(`${on}:${id}`);
    if (mine !== undefined && game.time - mine < 3) return;
    if (clock.season !== 'autumn') return;
    const eye = camera.getPosition();
    if (on === 'leafpile') piles.burst(id, game.time, undefined, false);
    else if (on === 'pumpkin') {
      const p = farm?.pumpkins[id];
      if (p && farm!.smash(id, game.time)) audio.halloweenCue('smash', { x: p.x, y: p.y, z: p.z });
    } else if (on === 'halloween') {
      const h = ensureHalloween().houses.find((q) => q.id === id);
      if (h) h.smashed = true;
    } else if (on === 'doorstep') {
      // A friend trick-or-treating: their door opens and its sounds play, if you're near enough to see it.
      const h = ensureHalloween().houses.find((q) => q.id === id);
      if (h && Math.hypot(h.door.x - eye.x, h.door.z - eye.z) <= 90) {
        knockDoor(h, false);
        friendKnocks.push(h.id);
        if (friendKnocks.length > 32) friendKnocks.shift();
      }
    } else if (on === 'haunted') {
      // A friend's scare or knock, played on this copy if you're near enough to see it.
      if (Math.hypot(haunted.center.x - eye.x, haunted.center.z - eye.z) > 60) return;
      if (id === skeletonKnockId) haunted.knockSkeleton(game.time);
      else {
        const s = haunted.fire(id, game.time);
        if (s) scareSound(s);
      }
    }
  });

  // Enforce solid Bolinas corn-maze walls in autumn.
  const baseSolid = world.solid.bind(world);
  world.solid = (x, z, r, bottom, top) => {
    if (clock.season === 'autumn') {
      if (farm) {
        const hit = farm.maze.solidContact(x, z, r, bottom, top, terrainAt) ?? hayrideContact(x, z, r, bottom);
        if (hit) return hit;
      }
    }
    return baseSolid(x, z, r, bottom, top);
  };

  /** (x, z) in the hayride's frame (+x right, +z back), and its deck's height in the world. */
  const onHayride = (x: number, z: number) => {
    const p = hayride.pose();
    const dx = x - p.x,
      dz = z - p.z;
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw);
    return { lx: dx * c - dz * s, lz: dx * s + dz * c, deck: terrainAt(p.x, p.z) + hayrideDeck.top, yaw: p.yaw };
  };
  const onDeck = (lx: number, lz: number) => Math.abs(lx) <= hayrideDeck.x && lz >= hayrideDeck.z0 && lz <= hayrideDeck.z1;

  /** The hayride is solid: the tractor all the way up, the wagon below its deck. */
  const hayrideContact = (x: number, z: number, r: number, bottom: number) => {
    const p = hayride.pose();
    if (Math.abs(x - p.x) > 8 || Math.abs(z - p.z) > 8) return null;
    const h = onHayride(x, z);
    const half = 1.15 + r;
    if (Math.abs(h.lx) >= half || h.lz <= -4.25 - r || h.lz >= 4.35 + r) return null;
    if (h.lz > 0.15 && bottom >= h.deck - 0.35) return null;
    // Out the nearest side.
    const side = half - Math.abs(h.lx),
      front = h.lz + 4.25 + r,
      back = 4.35 + r - h.lz;
    const c = Math.cos(h.yaw),
      s = Math.sin(h.yaw);
    const out = (lx: number, lz: number, depth: number) => ({ nx: lx * c + lz * s, nz: -lx * s + lz * c, depth });
    if (side <= front && side <= back) return out(Math.sign(h.lx) || 1, 0, side);
    return front < back ? out(0, -1, front) : out(0, 1, back);
  };

  // The downhill trails (their banked, filled tread and built tabletops, step-downs, drops and
  // rollers) are part of world.ground() in autumn only (specs/52-autumn.md#r3--the-downhill-feel),
  // and so are the maze's lookout and the hayride's deck, to stand on.
  const baseGround = world.ground.bind(world);
  let trailGround: ReturnType<typeof mtbGround> | null = null;
  world.ground = (x, z, fromY) => {
    if (clock.season !== 'autumn') return baseGround(x, z, fromY);
    const g = trailGround ? trailGround(x, z, fromY) : baseGround(x, z, fromY);
    if (farm) {
      if (farm.maze.inside(x, z)) {
        const f = farm.maze.floorAt(x, z);
        if (f > 0 && g.y + f <= fromY + 0.5) return { ...g, y: g.y + f, normal: new V3(0, 1, 0), surface: 'pavement' };
      }
      const p = hayride.pose();
      if (Math.abs(x - p.x) < 6 && Math.abs(z - p.z) < 6) {
        const h = onHayride(x, z);
        if (onDeck(h.lx, h.lz) && h.deck <= fromY + 0.5) return { ...g, y: h.deck, normal: new V3(0, 1, 0), surface: 'pavement' };
      }
    }
    return g;
  };

  // The farm's visitors can be hit like townspeople: shots, punches and swings knock them over.
  const farmTargets = (x: number, z: number, range: number): Target[] => {
    if (!visitors || clock.season !== 'autumn') return [];
    const out: Target[] = [];
    for (const v of visitors.visitors) {
      if (Math.hypot(v.x - x, v.z - z) > range + 1) continue;
      const down = Boolean(v.doll);
      const tall = v.child ? 1.3 : 1.72;
      out.push({
        kind: 'person',
        x: v.x,
        z: v.z,
        y0: v.y + v.perch,
        y1: v.y + v.perch + (down ? 0.45 : tall),
        radius: down ? 0.8 : 0.35,
        down: () => Boolean(v.doll),
        hit: (_damage, push, point) => visitors?.knock(v, new V3(push.x, 0.5, push.z), { at: point }),
      });
    }
    return out;
  };
  const wild = game.wildlife;
  if (wild) {
    const baseTargets = wild.targets?.bind(wild);
    wild.targets = (x, z, range) => {
      const own = baseTargets?.(x, z, range) ?? [];
      const people = farmTargets(x, z, range);
      return people.length ? [...own, ...people] : own;
    };
  }

  /** Mounts a mountain bike at `run`'s trailhead start (clear of the hang glider) and starts a timed downhill run. */
  const startMtbRun = (picked?: MtbRun) => {
    if (!mtbRuns?.length) return;
    const no = game.travelBlocked();
    if (no !== null) return void (no && game.message(no));
    const run = picked ?? mtbRuns.find((r) => (mtbBests[r.id] ?? 0) < 90) ?? mtbRuns[0];
    const start = run.start;
    // Set active try before placing/mounting so extraAction never re-triggers.
    mtbTry = new MtbTry(run);
    let bike = game.vehicles.find((e) => e.id === 'mtb-tam') ?? game.vehicles.find((e) => e.model === 'mountainBike') ?? null;
    if (!bike) {
      bike = game.parkExtra({ id: 'mtb-tam', model: 'mountainBike', x: start.x, z: start.z, yaw: start.yaw });
      mtbBikeOut = Boolean(bike);
    }
    game.travel(start);
    if (bike) {
      bike.physics.place(world, start.x, start.z, start.yaw);
      game.enterVehicle(bike.id);
    }
    game.message(`Birch: ${run.name}! ${run.gates.length} gates, par ${run.par} s. Space to bunny hop & trick in the air!`, 6);
  };

  // Chain onto game.extraAction so E works for both winter (Birch/Hal/Santa) and autumn (Birch/MTB racks).
  const prevExtra = game.extraAction;
  game.extraAction = () => {
    if (clock.season === 'autumn' && game.mode === 'foot') {
      const w = game.walker;
      // Birch and the racks give their distance, so a nearer door or person comes first
      // (specs/08-player-and-carjacking.md#what-e-does).
      const birch = birchAt ? Math.hypot(w.x - birchAt.x, w.z - birchAt.z) : Infinity;
      if (birchAt && mtbRuns && !mtbTry && birch <= 3.2) {
        return { label: 'Birch · Downhill MTB', run: () => startMtbRun(), distance: birch };
      }
      if (mtbRuns && !mtbTry) {
        for (const r of mtbRuns) {
          const d = Math.hypot(w.x - r.rack.x, w.z - r.rack.z);
          if (d <= 4.5) {
            return { label: `Ride ${r.name}`, run: () => startMtbRun(r), distance: d };
          }
        }
      }
      // Bolinas pumpkin patch: carry/set down/load/unload pumpkins, Mr. Hangreen hurl, haul & maze starts.
      // A car's cargo deck answers E only when you stand at it, nearer it than the door, so a loaded
      // tractor or pickup can still be driven away (the C-130's hold is reached from its ramp).
      const atDeck = (v: (typeof game.vehicles)[number]) => {
        if (hasHold(v.model)) return Math.hypot(w.x - v.physics.body.position.x, w.z - v.physics.body.position.z) <= 12;
        const slots = vehicleCargoSlots(v.model).map((o) => v.physics.toWorld(new V3(o[0], o[1], o[2])));
        let door = Infinity;
        if (Math.abs(v.physics.speed) <= 0.5) {
          for (const side of [-1, 1]) {
            const d = game.entryPoint(v.id, side);
            door = Math.min(door, Math.hypot(w.x - d.x, w.z - d.z));
          }
        }
        return cargoAccess(slots, w.x, w.z, door > 3 ? Infinity : door);
      };
      if (farm) {
        // At the cannon: step away (ending a round, or taking back a loaded pumpkin).
        if (cannon) {
          const c = cannon;
          return {
            label: c.round ? "End the chunkin' round" : 'Step away from the cannon',
            run: () => {
              const back = c.unload();
              if (back) farm!.carried = Object.assign(back, { carriedBy: 'player' as const });
              cannon = null;
            },
          };
        }
        const gun = cannonPoint(chunkinRules.operator.x, chunkinRules.operator.z);
        const atCannon = Math.hypot(w.x - gun.x, w.z - gun.z) <= 3.2;
        if (atCannon && farm.carried) {
          return {
            label: 'Load pumpkin into the cannon',
            run: () => {
              const c = new ChunkinCannon(farm!, false);
              if (c.loadCarried()) {
                manCannon(c);
                game.message('Loaded! Aim with the look, hold fire to build pressure, let go to fire.', 4);
              }
            },
          };
        }
        if (atCannon) return { label: "Pumpkin chunkin' · fire a round of six", run: () => startChunkin() };
        // On the hayride: hop aboard while it's stopped at the stand (or crawling).
        if (hayride.running && hayride.boardable && !farm.carried) {
          const h = onHayride(w.x, w.z);
          if (Math.abs(h.lx) < 2.6 && h.lz > -0.5 && h.lz < 5 && !(onDeck(h.lx, h.lz) && w.y > h.deck - 0.3)) {
            return {
              label: 'Hop on the hayride',
              run: () => {
                const at = hayride.toWorld(0, 2.3);
                w.x = at.x;
                w.z = at.z;
                w.y = h.deck + 0.05;
                w.vy = 0;
              },
            };
          }
        }
        // Farmer at the counter: the giver for chunkin' and the haul. The nearest of him, the
        // scale and the stand answers E (specs/52-autumn.md#r6--the-bolinas-farm).
        const offer = !farm.carried && !haulTry ? standOffer(w.x, w.z) : null;
        if (offer === 'dale') {
          return {
            label: "Farmer Dale · Pumpkin chunkin'",
            run: () => {
              game.message("Farmer Dale: Cannon's out back past the maze. Six pumpkins, see how far you can chunk 'em! Or haul me the big ones to the scale.", 5);
              startChunkin();
            },
          };
        }
        const scale = bolinasRules.scale;
        if (farm.carried && Math.hypot(w.x - scale.x, w.z - scale.z) <= 2.2) {
          return {
            label: 'Weigh pumpkin on the scale',
            run: () => {
              const p = farm!.setOnScale(terrainAt(scale.x, scale.z));
              if (p && !haulTry) game.message(`${p.weight} kg! Start the haul at the scale to count them.`, 3);
            },
          };
        }
        if (offer === 'scale') {
          return { label: 'Start Bolinas pumpkin haul', run: () => startPumpkinHaul() };
        }
        if (farm.carried) {
          // Check nearby loadable vehicle (tractor, pickup, car trunk, or C-130 with open ramp).
          let loadTarget: { id: string; model: typeof game.vehicles[number]['model']; name: string; ramp: number } | null = null;
          for (const v of game.vehicles) {
            const slots = vehicleCargoSlots(v.model);
            if (!slots.length) continue;
            if (hasHold(v.model) && (v.ramp ?? 0) <= 0.5) continue;
            if (farm.loadedCount(v.id) < slots.length && atDeck(v)) {
              loadTarget = { id: v.id, model: v.model, name: v.spec.name, ramp: v.ramp ?? 0 };
              break;
            }
          }
          if (loadTarget) {
            const t = loadTarget;
            return {
              label: `Load pumpkin into ${t.name}`,
              run: () => {
                if (farm!.loadIntoVehicle(t.id, t.model, t.ramp)) {
                  game.message(`Loaded pumpkin onto ${t.name} (${farm!.loadedCount(t.id)}/${vehicleCargoSlots(t.model).length})`, 2.5);
                }
              },
            };
          }
          return {
            label: game.hero === 'hangreen' ? 'Hurl pumpkin!' : 'Set down pumpkin',
            run: () => {
              const aheadX = w.x - Math.sin(w.yaw) * 1.1;
              const aheadZ = w.z - Math.cos(w.yaw) * 1.1;
              if (game.hero === 'hangreen') {
                const hurled = farm!.hurl(aheadX, w.y + 1.5, aheadZ, -Math.sin(w.yaw) * 28, 10, -Math.cos(w.yaw) * 28);
                if (hurled) game.message(`Mr. Hangreen hurled a ${hurled.weight} kg pumpkin!`, 2.5);
              } else {
                const gy = world.terrain.heightAt(aheadX, aheadZ);
                farm!.setDown(aheadX, gy, aheadZ);
              }
            },
          };
        }
        // Unload from a nearby loaded vehicle.
        for (const v of game.vehicles) {
          if (farm.loadedCount(v.id) <= 0) continue;
          if (atDeck(v)) {
            return {
              label: `Unload pumpkin from ${v.spec.name}`,
              run: () => {
                const u = farm!.unloadFromVehicle(v.id);
                if (!u) return;
                // Unloaded beside the stand, it counts for the haul (specs/52-autumn.md#r6--the-bolinas-farm).
                if (haulTry?.unloaded(u, w.x, w.z)) {
                  haulTry.display(u, farm!);
                  game.message(`+${u.weight} kg delivered! Total: ${haulTry.weight} kg (${haulTry.count} pumpkins)`, 2.5);
                } else game.message(`Carrying ${u.weight} kg pumpkin`, 2);
              },
            };
          }
        }
        // Pick up nearest pumpkin on foot.
        const nearP = farm.nearestPickable(w.x, w.z, 2.8);
        if (nearP) {
          return {
            label: `Pick up ${nearP.weight} kg pumpkin`,
            run: () => {
              if (farm!.pickUp(nearP.id)) {
                game.message(`Picked up ${nearP.weight} kg pumpkin! Press E by the tractor or stand.`, 2.8);
              }
            },
          };
        }
        // Start pumpkin haul at the Bolinas farm stand.
        if (offer === 'stand') {
          return { label: 'Start Bolinas pumpkin haul', run: () => startPumpkinHaul() };
        }
        // Start corn maze at its east entrance.
        const ex = farm.maze.x0 + farm.maze.cols * farm.maze.cellSize + 1.5;
        if (!mazeTry && Math.hypot(w.x - ex, w.z - farm.maze.entrance.z) <= 4.0) {
          return { label: 'Start Bolinas corn maze', run: () => startCornMaze() };
        }
      }
      // Halloween door knocking, haunted house candy bowl & pop-out giant skeleton.
      if (halloweenTown) {
        const bowl = haunted.candyBowl;
        if (Math.hypot(w.x - bowl.x, w.z - bowl.z) <= 2.2 && Math.abs(w.y - bowl.y) < 2 && !haunted.bowlClaimed) {
          return {
            label: 'Grab candy jackpot bowl',
            run: () => {
              if (haunted.claimBowl()) {
                audio.halloweenCue('trickOrTreat');
                halloweenBest = Math.max(halloweenBest, 35);
                saveHalloweenBest(storage, halloweenBest);
                game.message('Haunted house jackpot! +35 candy!', 4);
              }
            },
          };
        }
        const sk = haunted.skeleton;
        if (sk.popped && !sk.knocked && Math.hypot(w.x - sk.x, w.z - sk.z) <= 3 && Math.abs(w.y - sk.y) < 2) {
          return {
            label: 'Knock over giant skeleton',
            run: () => {
              if (knockSkeleton(w.x, w.z, 5)) game.message('Timber! Giant skeleton knocked over!', 3);
            },
          };
        }
        if (halloweenShare(clock.hour, clock.season) > 0.1) {
          for (const h of halloweenTown.houses) {
            if (h.smashed || Math.hypot(w.x - h.door.x, w.z - h.door.z) > 3.2) continue;
            if (halloweenRound?.visited.has(h.id)) continue;
            return {
              label: 'Trick or treat!',
              run: () => {
                knockDoor(h, true);
                shareUse('doorstep', h.id);
                if (!halloweenRound && h.neighborhood) {
                  halloweenRound = new TrickOrTreatRound(h.neighborhood);
                  // Playing together, your first door is news: friends can join in.
                  const client = setting.client();
                  if (client && serverSky()) client.sendDusk('trick', halloweenRules.neighborhoods[h.neighborhood].name);
                }
                if (halloweenRound) {
                  const res = halloweenRound.visit(h, Boolean(game.hero));
                  if (res) {
                    game.message(res.note, 3);
                    if (halloweenRound.candy > halloweenBest) {
                      halloweenBest = halloweenRound.candy;
                      saveHalloweenBest(storage, halloweenBest);
                    }
                  }
                } else {
                  game.message('Trick or treat! +5 candy!', 2.5);
                }
              },
            };
          }
        }
      }
    }
    return prevExtra?.() ?? null;
  };

  let lastSprayTime = 0;

  // Cache nearby turned-tree & coastal-eucalyptus survey every 0.4 s so frame cost stays negligible.
  let lastSurvey = -1;
  let nearbyTurned = 0;
  let nearbyMonarchs = 0;
  let leafColors = defaultLeafColors;

  const surveyTrees = (ex: number, ez: number) => {
    let turned = 0;
    let euc = 0;
    const sampled: [number, number, number][] = [];
    const coastal = ex < -3400; // Bolinas & Stinson Beach coastal belt.
    for (const t of forest.within(ex - 42, ez - 42, ex + 42, ez + 42)) {
      if (t.kind === 'eucalyptus' && coastal) {
        euc++;
        continue;
      }
      if (t.kind !== 'oak' && t.kind !== 'bush') continue;
      const tint = autumnTreeTint(world, t.kind, t.x, t.z);
      if (tint.turns) {
        turned++;
        if (sampled.length < 3) sampled.push(hexToRgb(tint.color));
      }
    }
    nearbyTurned = turned;
    nearbyMonarchs = coastal && euc > 0 ? Math.min(1, euc / 4) : 0;
    if (sampled.length) {
      leafColors = [sampled[0], sampled[1] ?? sampled[0], sampled[2] ?? sampled[0]];
    } else {
      leafColors = defaultLeafColors;
    }
  };

  /** Gently buffets hang gliders and light aircraft during Diablo wind gusts over Mt. Tam ridges. */
  const buffetAircraft = (dt: number) => {
    if (clock.season !== 'autumn' || weather.diabloGust <= 0.05 || game.paused) return;
    const plane = game.plane;
    if (!plane || !plane.airborne) return;
    const mass = plane.spec.mass;
    const isGlider = plane.spec.style === 'glider';
    if (!isGlider && mass > 1800) return;
    const p = plane.body.position;
    // Stronger along Mt. Tam's ridges (elevation > 150 m).
    const ridge = Math.max(0.25, Math.min(1, (p.y - 100) / 250));
    const gust = weather.diabloGust * ridge * (isGlider ? 2.4 : 1.1);
    const drift = windDrift(weather.wind, weather.direction);
    const wave = Math.sin(ticks.elapsed * 3.1) * 0.6 + Math.cos(ticks.elapsed * 5.7) * 0.4;
    plane.body.velocity = plane.body.velocity.add(
      new V3((drift.x * 0.04 + wave * 0.5) * gust * dt, wave * 0.45 * gust * dt, (drift.z * 0.04 - wave * 0.4) * gust * dt),
    );
  };

  const frameAutumn = (dt: number, skyDaylight: number, underwater: boolean) => {
    const autumn = clock.season === 'autumn';
    const eye = camera.getPosition();

    // Falling leaves and coastal monarchs (off on Low graphics or underwater).
    const showFx = autumn && !underwater && settings.quality !== 'low';
    if (showFx && ticks.elapsed - lastSurvey > 0.4) {
      lastSurvey = ticks.elapsed;
      surveyTrees(eye.x, eye.z);
    }
    const windSpeed = weather.wind;
    const leafBase = nearbyTurned > 0 ? Math.min(1, nearbyTurned / 14) : 0;
    // Calm weather: a few leaves; breezy/showers/stormy: noticeably more; Diablo gust: flurry!
    const windFactor = Math.min(1, 0.12 + Math.max(0, windSpeed - 2) * 0.055 + weather.diabloGust * 0.65);
    // Leaves fall in a band near the ground, laid along the slope under the eye; from high above (a
    // glider, a plane) they fade out.
    const gh = world.terrain.heightAt(eye.x, eye.z);
    const ground: [number, number, number] = [
      gh,
      (world.terrain.heightAt(eye.x + 6, eye.z) - world.terrain.heightAt(eye.x - 6, eye.z)) / 12,
      (world.terrain.heightAt(eye.x, eye.z + 6) - world.terrain.heightAt(eye.x, eye.z - 6)) / 12,
    ];
    const high = leafAltitudeFade(eye.y - gh);
    const leafAmount = showFx ? Math.min(1, leafBase * windFactor) * high : 0;
    const monarchAmount = showFx && skyDaylight > 0.3 && weather.rain < 0.2 ? nearbyMonarchs * 0.7 * high : 0;
    const pixels = app.graphicsDevice.height / (2 * Math.tan(((camera.camera!.fov ?? 60) * Math.PI) / 360));
    leavesFx.update({
      enabled: showFx,
      time: game.time,
      leafAmount,
      monarchAmount,
      wind: windDrift(weather.wind, weather.direction),
      pixels,
      light: Math.max(skyDaylight, 0.15),
      colors: leafColors,
      ground,
    });

    // Raked leaf piles and vehicle/rotor wakes.
    if (autumn && !game.paused) {
      const movers: LeafMover[] = [];
      if (game.mode === 'foot') {
        const w = game.walker;
        movers.push({ x: w.x, y: w.y, z: w.z, vx: -Math.sin(w.yaw) * w.speed, vz: -Math.cos(w.yaw) * w.speed, radius: 0.45, speed: w.speed, local: true });
      }
      for (const e of game.vehicles) {
        const b = e.physics.body;
        if (b.sleeping && e.id !== game.mode) continue;
        const p = b.position;
        const v = b.velocity;
        const speed = Math.hypot(v.x, v.z);
        const air = e.spec.kind === 'plane';
        const agl = air ? Math.max(0, p.y - world.terrain.heightAt(p.x, p.z)) : undefined;
        const radius = e.spec.kind === 'plane' ? e.spec.length * 0.45 : Math.max(e.spec.width, e.spec.length) * 0.45;
        movers.push({
          x: p.x,
          y: p.y,
          z: p.z,
          vx: v.x,
          vz: v.z,
          radius,
          speed,
          agl,
          air,
          local: e.id === game.mode,
        });
      }
      for (const car of traffic.cars) {
        const speed = Math.abs(car.speed);
        if (speed < 1) continue;
        movers.push({
          x: car.x,
          y: car.y,
          z: car.z,
          vx: -Math.sin(car.yaw) * car.speed,
          vz: -Math.cos(car.yaw) * car.speed,
          radius: 1.1,
          speed,
        });
      }
      piles.step(game.time, movers);
      // Shots and blasts burst leaf piles and smash Halloween props (inspected before weapons.fireworks() clears them).
      for (const s of game.shots) {
        piles.hit(s.to.x, s.to.z, 1.5, game.time, true);
        // A shot through the giant skeleton knocks it down.
        const sk = haunted.skeleton;
        if (sk.popped && !sk.knocked && Math.hypot(s.to.x - sk.x, s.to.z - sk.z) < 40) {
          const d = s.to.sub(s.from);
          const t = Math.max(0, Math.min(1, new V3(sk.x, sk.y + 1.6, sk.z).sub(s.from).dot(d) / (d.dot(d) || 1)));
          if (s.from.add(d.scale(t)).sub(new V3(sk.x, sk.y + 1.6, sk.z)).length() < 0.9) knockSkeleton(s.from.x, s.from.z, 7);
        }
        if (halloweenTown) {
          for (const h of halloweenTown.houses) {
            if (!h.smashed && (Math.hypot(s.to.x - h.door.x, s.to.z - h.door.z) < 2.2 || Math.hypot(s.to.x - h.yard.x, s.to.z - h.yard.z) < 2.2)) {
              h.smashed = true;
              audio.halloweenCue('smash', { x: s.to.x, y: s.to.y, z: s.to.z });
              shareUse('halloween', h.id);
            }
          }
        }
      }
      for (const b of game.blasts) {
        piles.hit(b.at.x, b.at.z, b.big ? 16 : 8, game.time, true);
        if (halloweenTown) {
          for (const h of halloweenTown.houses) {
            if (!h.smashed && Math.hypot(b.at.x - h.door.x, b.at.z - h.door.z) < (b.big ? 18 : 10)) {
              h.smashed = true;
              shareUse('halloween', h.id);
            }
          }
        }
      }
      for (const b of piles.takeBursts()) {
        pilesRenderer.spawnBurst(b);
        audio.leafPile({ x: b.x, y: b.y + 0.5, z: b.z });
        if (b.local) shareUse('leafpile', b.id);
      }
    }
    pilesRenderer.update(dt, game.time, { x: eye.x, z: eye.z }, piles, autumn);
    buffetAircraft(dt);

    // Phase 2: Mt. Tam downhill mountain biking runs, glades, tricks, leaf spray & medals.
    if (autumn && !mtbRuns) {
      mtbRuns = traceMtbRuns(world, (x, z, r) => forest.clutter(x, z, r));
      mtbFeatures = new MtbFeatureField(mtbRuns);
      trailGround = mtbGround(baseGround, mtbFeatures);
    }
    if (autumn !== mtbGladesCut && mtbRuns) {
      mtbGladesCut = autumn;
      if (autumn) forest.setGlades(mtbRuns.filter((r) => r.cutGlade).map((r) => r.points));
      else if (clock.season === 'summer') forest.setGlades(null);
    }
    mtbRenderer.update(autumn, mtbRuns, birchAt, mtbTry);

    // Phase 3: Halloween crowds, trick-or-treat round, dusk hold, and Mountain Home Inn haunted house.
    if (autumn) {
      const hTown = ensureHalloween();
      const duskLit = halloweenShare(clock.hour, clock.season) > 0.05;
      const focus = { x: eye.x, z: eye.z };
      // The streets closed for the evening: their parked cars put away (traffic steps the crowd itself).
      const closed = streetsClosed(clock.hour, clock.season);
      if (closed) closedParked ??= closedParkedSpots(halloweenStreetMap(world), game.parked);
      game.hideParked(closed && closedParked ? closedParked : noneParked);
      if (duskLit) audio.loadHalloween();
      // What knocks the sawhorses over: you, on foot or driving, and the town's cars.
      const movers: StreetMover[] = [];
      if (game.mode === 'foot') movers.push({ x: game.walker.x, z: game.walker.z, speed: game.walker.speed, radius: 0.4 });
      else if (game.car) movers.push({ x: game.car.body.position.x, z: game.car.body.position.z, speed: Math.abs(game.car.speed), radius: 1.3 });
      for (const c of traffic.cars) if (c.blockade === undefined && Math.hypot(c.x - eye.x, c.z - eye.z) < 160) movers.push({ x: c.x, z: c.z, speed: c.speed, radius: 1.2 });
      const knocks = streetRenderer.update(dt, game.time, closed, duskLit, eye, streets, traffic.people, movers);
      if (!game.paused)
        for (const k of knocks) {
          audio.halloweenCue(k.house.id % 2 === 0 ? 'doorbell' : 'knock', { x: k.x, y: k.y, z: k.z });
          if (!k.house.selfServe) audio.halloweenCue('houseDoorOpen', { x: k.x, y: k.y, z: k.z });
          if (k.house.id % 3 === 0) audio.halloweenCue('kidsLaugh', { x: k.x, y: k.y, z: k.z });
          // About one knock in two, "trick or treat!" as the door opens.
          if ((k.house.id + Math.floor(game.time)) % 2 === 0) audio.halloweenCue('trickOrTreat', { x: k.x, y: k.y, z: k.z }, 1.4);
        }
      // Kids playing around you, by how many trick-or-treaters are near, and now and then one group giggling.
      if (!game.paused) {
        const nearKids = duskLit ? traffic.people.filter((p) => (p.child || (p.crowd && p.crowd.role !== 'post')) && !p.cycle && Math.hypot(p.x - eye.x, p.z - eye.z) <= 40) : [];
        audio.setKidsNear(nearKids.length);
        const laugh = nearKids.length && Math.floor(game.time / 9) !== Math.floor((game.time - dt) / 9) ? nearKids[Math.floor(game.time / 9) % nearKids.length] : null;
        if (laugh) audio.halloweenCue('kidsLaugh', { x: laugh.x, y: laugh.y + 1, z: laugh.z });
      }
      if (!game.paused && game.mode === 'foot') {
        const w = game.walker;
        // Haunted house scares, each once a visit.
        if (Math.hypot(w.x - haunted.center.x, w.z - haunted.center.z) < 60) {
          audio.loadHalloween();
          for (const s of haunted.step(game.time, w.x, w.z)) {
            scareSound(s);
            shareUse('haunted', s.id);
          }
        } else if (halloweenDuskHold && !halloweenRound && Math.hypot(w.x - haunted.center.x, w.z - haunted.center.z) > 120) {
          releaseHalloweenDusk();
        }
        // Sugar rush sprint speed boost during trick-or-treat rounds.
        if (halloweenRound && halloweenRound.speedBoost > 1 && w.speed > 4) {
          const extra = (halloweenRound.speedBoost - 1) * w.speed * dt;
          w.x -= Math.sin(w.yaw) * extra;
          w.z -= Math.cos(w.yaw) * extra;
        }
      }
      if (halloweenRound && !game.paused) {
        if (halloweenRound.step(dt)) {
          const medal = halloweenRound.medal ? ` · ${halloweenRound.medal} medal!` : '';
          if (halloweenRound.candy > halloweenBest) {
            halloweenBest = halloweenRound.candy;
            saveHalloweenBest(storage, halloweenBest);
          }
          game.message(`Trick-or-treating finished! ${halloweenRound.candy} candy (${halloweenRound.visited.size} houses)${medal}`, 6);
          halloweenRound = null;
          releaseHalloweenDusk();
        }
      }
      const windSway = Math.min(1, weather.wind / 16 + weather.diabloGust * 0.7);
      halloweenRenderer.update(dt, game.time, true, duskLit, windSway, focus, hTown.houses);
      if (!game.paused) {
        haunted.stepDoll(dt, world);
        if (doorSlam && game.time >= doorSlam.at) {
          audio.halloweenCue('knock', doorSlam);
          doorSlam = null;
        }
      }
      hauntedRenderer.update(dt, game.time, true, eye, settings.quality);

      // Phase 4: Bolinas pumpkin patch, farm tractor, pumpkins & corn maze.
      const f = ensureFarm();
      if (!mtbBikeOut && mtbRuns?.length) {
        mtbBikeOut = true;
        const s = mtbRuns[0].start;
        game.parkExtra({ id: 'mtb-tam', model: 'mountainBike', x: s.x, z: s.z, yaw: s.yaw });
      }
      if (!tractorOut) {
        tractorOut = true;
        game.parkExtra(tractorSpot(f));
        // The farm lot's cars are real ones: get in and drive off like any parked car.
        for (const s of lotSpots()) game.parkExtra(s);
      }
      if (!game.paused) {
        // Sync carried pumpkin to player hands & slow walk speed for heavier pumpkins.
        if (f.carried) {
          if (game.mode !== 'foot') {
            const p = game.active;
            f.setDown(p.x, world.terrain.heightAt(p.x, p.z), p.z);
          } else {
            const w = game.walker;
            const factor = carrySpeedFactor(f.carried.weight);
            if (factor < 0.99 && w.speed > 0.3) {
              const pull = (1 - factor) * w.speed * dt;
              w.x += Math.sin(w.yaw) * pull;
              w.z += Math.cos(w.yaw) * pull;
            }
            f.carried.x = w.x - Math.sin(w.yaw) * (0.62 + f.carried.radius * 0.55);
            f.carried.y = w.y + 1.08 + f.carried.radius * 0.35;
            f.carried.z = w.z - Math.cos(w.yaw) * (0.62 + f.carried.radius * 0.55);
          }
        }
        // Sync pumpkins loaded on tractor/pickup/car/C-130 slots.
        f.syncLoaded(
          game.vehicles.map((v) => ({
            id: v.id,
            model: v.model,
            toWorld: (pt: V3) => v.physics.toWorld(pt),
          })),
        );
        // Vehicle ramming & explosions smash or launch pumpkins.
        for (const v of game.vehicles) {
          const spd = Math.abs(v.physics.speed);
          if (spd < 4) continue;
          const pos = v.physics.body.position;
          const halfW = v.spec.kind === 'car' ? v.spec.width * 0.6 : 2.2;
          const hits = f.strikeAt(pos.x, pos.z, Math.max(1.4, halfW), spd, 12.5, game.time);
          for (const id of hits) {
            audio.halloweenCue('smash', { x: pos.x, y: pos.y, z: pos.z });
            shareUse('pumpkin', id);
          }
        }
        if (game.blasts.length !== lastPumpBlast) {
          for (let i = lastPumpBlast; i < game.blasts.length; i++) {
            const b = game.blasts[i];
            const hits = f.strikeAt(b.at.x, b.at.z, b.big ? 14 : 7, 25, 1, game.time);
            for (const id of hits) {
              audio.halloweenCue('smash', { x: b.at.x, y: b.at.y, z: b.at.z });
              shareUse('pumpkin', id);
            }
          }
          lastPumpBlast = game.blasts.length;
        }
        const fallSmashed = f.stepPumpkins(dt, (x, z) => world.terrain.heightAt(x, z), game.time);
        for (const id of fallSmashed) {
          const p = f.pumpkins[id];
          if (p) audio.halloweenCue('smash', { x: p.x, y: p.y, z: p.z });
          shareUse('pumpkin', id);
        }
        // Step active Pumpkin Haul challenge.
        if (haulTry) {
          const weighed = haulTry.step(dt, f);
          for (const wp of weighed) {
            game.message(`Weighed ${wp.weight} kg pumpkin! Total: ${haulTry.weight} kg`, 2.5);
          }
          if (haulTry.done) {
            if (haulTry.weight > haulBest) {
              haulBest = haulTry.weight;
              savePumpkinHaulBest(storage, haulBest);
            }
            const m = haulTry.medal();
            game.message(`Pumpkin haul complete! ${haulTry.weight} kg (${haulTry.count} pumpkins)${m ? ` · ${m} medal!` : ''}`, 6);
            haulTry = null;
          }
        }
        // Step active Corn Maze timed run.
        if (mazeTry) {
          const w = game.walker;
          const gy = world.terrain.heightAt(w.x, w.z);
          const ev = mazeTry.step(dt, {
            x: w.x,
            y: w.y,
            z: w.z,
            onFoot: game.mode === 'foot',
            flying: Boolean(w.flight || w.jet || w.glide),
            groundY: gy,
          });
          if (ev === 'punch') {
            audio.click();
            game.message(`Punched station ${mazeTry.lastPunch + 1}! (${mazeTry.punches}/${mazeTry.punched.length})${mazeTry.punches === mazeTry.punched.length ? ' Now find the way out!' : ''}`, 3);
          } else if (ev === 'incomplete') {
            game.message(`Your card's missing ${mazeTry.punched.length - mazeTry.punches} punches! Back in to find them.`, 4);
          } else if (ev === 'finish') {
            if (mazeBest === null || mazeTry.time < mazeBest) {
              mazeBest = mazeTry.time;
              saveCornMazeBest(storage, mazeBest);
            }
            const m = mazeTry.medal();
            game.message(`Corn maze finished in ${mazeTry.time.toFixed(1)} s!${m ? ` · ${m} medal!` : ''}${mazeTry.haunted ? ' · Brave! You braved the haunted maze.' : ''}`, 6);
            mazeTry = null;
          } else if (ev === 'disqualified') {
            game.message(mazeTry.reason, 4);
            mazeTry = null;
          }
        }
        // Visitors, the hayride and the haunts (specs/52-autumn.md#r6--the-bolinas-farm).
        stepFarmLife(dt, f);
      }
      const eyeNear = Math.hypot(eye.x - f.stand.x, eye.z - f.stand.z);
      bolinasRenderer.update('autumn', {
        dt: game.paused ? 0 : dt,
        eye: { x: eye.x, y: eye.y, z: eye.z },
        farm: f,
        visitors: visitors?.visitors ?? [],
        hayride,
        hayrideRunning: hayride.running,
        haunts: hauntsOut && haunts ? haunts.figures : null,
        quality: settings.quality,
        farmerTalk: game.mode === 'foot' && Math.hypot(game.walker.x - bolinasRules.farmer.x, game.walker.z - bolinasRules.farmer.z) < 4,
      });
      const c = cannon;
      const preview = c && c.ready && c.pressure > 0 ? predictLanding(c.yaw, c.elevation, c.speed, terrainAt) : null;
      chunkinRenderer.update(dt, eyeNear < 2500, eye, c ? { yaw: c.yaw, elevation: c.elevation, pressure: c.pressure, landing: preview } : null);
      // The haunted maze: a low mist and dimmer light while you're in it after dark.
      const w = game.walker;
      const inMaze = game.mode === 'foot' && f.maze.inside(w.x, w.z, 2);
      mazeMist += ((hauntsOut && inMaze ? 1 : 0) - mazeMist) * Math.min(1, dt * 1.5);
      if (mazeMist > 0.01) {
        const fog = app.scene.fog;
        fog.start = fog.start + (1 - fog.start) * mazeMist;
        fog.end = fog.end + (28 - fog.end) * mazeMist;
        // A pale, cold mist: the walls a few cells off fade into it.
        fog.color = new Color().lerp(fog.color, new Color(0.24, 0.26, 0.31), mazeMist * 0.85);
      }
    } else {
      if (halloweenRound) {
        halloweenRound = null;
        releaseHalloweenDusk();
      }
      if (mtbBikeOut) {
        mtbBikeOut = false;
        for (const e of game.vehicles.filter((e) => e.id === 'mtb-tam' && e.id !== game.mode)) game.dropVehicle(e);
      }
      if (tractorOut) {
        tractorOut = false;
        for (const e of game.vehicles.filter((e) => (e.model === 'tractor' || e.id.startsWith('farm-lot-')) && e.id !== game.mode)) game.dropVehicle(e);
      }
      haulTry = null;
      mazeTry = null;
      cannon = null;
      chunkinRenderer.update(dt, false, eye, null);
      halloweenRenderer.update(dt, game.time, false, false, 0, { x: eye.x, z: eye.z }, []);
      streetRenderer.update(dt, game.time, false, false, eye, null, [], []);
      game.hideParked(noneParked);
      hauntedRenderer.update(dt, game.time, false, eye, settings.quality);
      bolinasRenderer.update(clock.season, null);
    }

    // Track MTB tricks, shredded-leaf rear-tire spray on skids/hard turns, and active timed run.
    const bike = game.car && game.car.spec.style === 'mountainBike' ? game.car : null;
    if (autumn && bike && !game.paused) {
      const doneTrick = bike.tricks?.completed;
      if (doneTrick) {
        game.message(`${doneTrick.label}! +${doneTrick.points} pts`, 2.2);
        mtbTry?.addTrick(doneTrick.points);
      }
      const skidding = bike.wheels.some((w) => w.contact && w.skidding);
      if ((skidding || Math.abs(bike.pathRate) > 1.2) && Math.abs(bike.speed) > 6 && game.time - lastSprayTime > 0.35) {
        lastSprayTime = game.time;
        const p = bike.body.position;
        pilesRenderer.spawnBurst({
          id: 0,
          x: p.x,
          y: p.y - 0.5,
          z: p.z,
          color: 0xb85c24,
          vx: -bike.body.velocity.x * 0.25,
          vy: 2.2,
          vz: -bike.body.velocity.z * 0.25,
          local: true,
        });
      }
    }
    if (mtbTry && !game.paused) {
      if (!autumn) {
        mtbTry = null;
      } else {
        const at = game.active;
        if (mtbTry.step(dt, at.x, at.z)) {
          const score = mtbTry.score;
          const id = mtbTry.run.id;
          mtbBests[id] = Math.max(mtbBests[id] ?? 0, score);
          saveMtbBests(storage, mtbBests);
          const m = mtbTry.medal ? ` · ${mtbTry.medal} medal!` : '';
          game.message(`${mtbTry.run.name} finished! ${score} pts (${mtbTry.elapsed.toFixed(1)} s, ${mtbTry.tricksLanded} tricks)${m}`, 6);
          mtbTry = null;
        }
      }
    }
  };

  /** Bursts leaf piles near a shot or blast impact. */
  const hitPiles = (x: number, z: number, radius: number) => {
    if (clock.season !== 'autumn') return;
    piles.hit(x, z, radius, game.time, true);
  };

  const mtbObjective = () => {
    if (!mtbTry || mtbTry.finished) return null;
    const g = mtbTry.run.gates[mtbTry.nextGate] ?? mtbTry.run.points[mtbTry.run.points.length - 1];
    return {
      text: `${mtbTry.run.name} · ${mtbTry.elapsed.toFixed(1)} s · ${mtbTry.hitGates}/${mtbTry.run.gates.length} gates · ${mtbTry.trickPoints} trick pts`,
      target: { x: g.x, z: g.z, label: mtbTry.nextGate < mtbTry.run.gates.length ? `Gate ${mtbTry.nextGate + 1}` : 'Finish' },
    };
  };

  const halloweenObjective = () => {
    if (!halloweenRound || halloweenRound.finished) return null;
    const hood = halloweenRules.neighborhoods[halloweenRound.neighborhood];
    const rush = halloweenRound.sugarRushLeft > 0 ? ' · SUGAR RUSH!' : '';
    return {
      text: `Trick-or-treating (${hood.name}) · ${halloweenRound.candy} candy · ${Math.ceil(halloweenRound.remaining)} s${rush}`,
      target: { x: hood.center.x, z: hood.center.z, label: hood.name },
    };
  };

  const bolinasObjective = () => {
    if (haulTry && !haulTry.done) {
      return {
        text: `Pumpkin haul · ${haulTry.weight} kg (${haulTry.count}) · ${Math.ceil(haulTry.remaining)} s`,
        target: { x: haulTry.stand.x, z: haulTry.stand.z, label: 'Farm stand' },
      };
    }
    if (mazeTry && !mazeTry.done && !mazeTry.disqualified) {
      const m = mazeTry.maze;
      const all = mazeTry.punches === mazeTry.punched.length;
      // The card: a box per station, punched or not; no arrow inside (that's the puzzle), only to the gate once done.
      const card = mazeTry.punched.map((p, i) => (p ? `[${i + 1}]` : '[ ]')).join(' ');
      return {
        text: `Corn maze${mazeTry.haunted ? ' (haunted)' : ''} · ${mazeTry.time.toFixed(1)} s · card ${card}${all ? ' · Head back out!' : ''}`,
        target: { x: m.x0 + m.cols * m.cellSize + 1, z: m.entrance.z, label: all ? 'Exit' : 'Maze gate' },
      };
    }
    if (cannon) {
      const c = cannon;
      const degrees = (r: number) => Math.round((r * 180) / Math.PI);
      // Pressure as a percentage: the HUD's font has no block glyphs for a bar.
      const bar = `${Math.round(c.pressure * 100)}%`;
      const turn = degrees(c.yaw - chunkinRules.cannon.yaw);
      const aim = `${Math.abs(turn)}° ${turn > 0 ? 'left' : turn < 0 ? 'right' : 'ahead'}, ${degrees(c.elevation)}° up`;
      const landing = c.ready ? predictLanding(c.yaw, c.elevation, c.speed, terrainAt) : null;
      const shotNo = c.round ? ` · shot ${Math.min(chunkinRules.shots, c.results.length + 1)}/${chunkinRules.shots} · ${c.total} pts` : '';
      const target = landing ?? cannonPoint(0, -120);
      return {
        text: `Chunkin' · ${bar} ${Math.round(c.speed)} m/s · ${aim}${landing && c.pressure > 0 ? ` · ~${Math.round(landing.distance)} m` : ''}${shotNo}${lastShot ? ` · last ${lastShot}` : ''}`,
        target: { x: target.x, z: target.z, label: landing && c.pressure > 0 ? 'Lands here' : 'Field' },
      };
    }
    return null;
  };

  const canDropC130Pumpkin = () => {
    if (clock.season !== 'autumn' || !farm) return false;
    const cur = game.current;
    if (!cur || !hasHold(cur.model) || (cur.ramp ?? 0) <= 0.5) return false;
    return farm.loadedCount(cur.id) > 0;
  };

  const dropC130Pumpkin = () => {
    if (!canDropC130Pumpkin() || !farm) return false;
    const cur = game.current!;
    const b = cur.physics.body;
    const dropped = farm.dropFromRamp(cur.id, b.position, b.velocity, (v) => cur.physics.toWorld(v));
    if (!dropped) return false;
    game.message(`Dropped ${dropped.weight} kg pumpkin out the C-130 ramp! (${farm.loadedCount(cur.id)} left)`, 2.5);
    return true;
  };

  const inCornMaze = () => {
    if (clock.season !== 'autumn' || !farm || game.mode !== 'foot') return false;
    const w = game.walker;
    // Up on the lookout the camera's free to see over the stalks.
    if (w.y - world.terrain.heightAt(w.x, w.z) > 1) return false;
    return Boolean(mazeTry) && farm.maze.inside(w.x, w.z, 0.5);
  };

  return {
    frameAutumn,
    hitPiles,
    piles,
    birchAt,
    mtbBests,
    mtbObjective,
    mtbRunning: () => (mtbTry ? { kind: 'mtb' as const, name: mtbTry.run.name } : null),
    endMtb: () => {
      mtbTry = null;
    },
    halloweenBest: () => halloweenBest,
    // Alone only: in a shared town the server's clock is everyone's (specs/52-autumn.md#playing-together).
    duskOverride: () => (clock.season === 'autumn' && halloweenDuskHold && !serverSky() ? halloweenRules.duskHour : null),
    startTrickOrTreat,
    visitHaunted,
    haunted,
    /** The decorated houses (built on first ask) and the doors friends knocked at near you. */
    halloweenHouses: () => ensureHalloween().houses,
    friendKnocks: () => friendKnocks.slice(),
    halloweenObjective,
    bolinasFarm: () => farm,
    haulBest: () => haulBest,
    mazeBest: () => mazeBest,
    chunkinBest: () => chunkinBest,
    startChunkin,
    chunkinActive: () => Boolean(cannon),
    /** The farm's life, for tests and screenshots. */
    farmLife: () => ({ visitors: visitors?.visitors ?? [], hayride, haunts: haunts?.figures ?? [], cannon }),
    startPumpkinHaul,
    startCornMaze,
    bolinasObjective,
    carryingPumpkin: () => Boolean(farm?.carried),
    canDropC130Pumpkin,
    dropC130Pumpkin,
    inCornMaze,
    bolinasRunning: () =>
      haulTry ? { kind: 'haul' as const, name: 'Pumpkin haul' } : mazeTry ? { kind: 'maze' as const, name: 'Corn maze' } : cannon?.round ? { kind: 'chunkin' as const, name: "Pumpkin chunkin'" } : null,
    endBolinas: () => {
      haulTry = null;
      mazeTry = null;
      cannon = null;
    },
    /** Active autumn activity that X or fast travel can cancel cleanly. */
    running: () => {
      if (mtbTry) return { name: mtbTry.run.name, end: () => { mtbTry = null; } };
      if (halloweenRound) {
        const name = `Trick-or-treating · ${halloweenRules.neighborhoods[halloweenRound.neighborhood].name}`;
        return { name, end: () => { halloweenRound = null; releaseHalloweenDusk(); } };
      }
      if (haulTry) return { name: 'Pumpkin haul', end: () => { haulTry = null; } };
      if (mazeTry) return { name: 'Corn maze', end: () => { mazeTry = null; } };
      if (cannon?.round) return { name: "Pumpkin chunkin'", end: () => { cannon = null; } };
      return null;
    },
  };
}
