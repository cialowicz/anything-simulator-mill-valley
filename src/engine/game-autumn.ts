// Autumn in the game (specs/52-autumn.md): falling leaves and coastal monarchs, raked leaf piles
// and vehicle/rotor leaf wakes, Diablo wind buffeting on light aircraft, and (in phases 2–4)
// Mt. Tam downhill mountain biking, Halloween, and the Bolinas pumpkin patch and corn maze.
import type { AppBase, Entity } from 'playcanvas';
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
import { autumnTreeTint } from '../world/autumn-foliage';
import { windDrift } from '../gameplay/graphics';
import { LeafPiles, type LeafMover } from '../gameplay/leaf-piles';
import { loadMtbBests, MtbFeatureField, type MtbRun, MtbTry, saveMtbBests, traceMtbRuns } from '../gameplay/mtb';
import {
  buildHalloweenTown,
  HauntedHouse,
  halloweenRules,
  loadHalloweenBest,
  saveHalloweenBest,
  TrickOrTreatCrowd,
  TrickOrTreatRound,
  type NeighborhoodId,
} from '../gameplay/halloween';
import { halloweenShare } from '../gameplay/night-lights';
import { AutumnLeavesFx } from './leaves-fx';
import { LeafPilesRenderer } from './leaf-piles-actors';
import { MtbRenderer } from './mtb-actors';
import { HalloweenRenderer } from './halloween-actors';
import {
  buildBolinasFarm,
  carrySpeedFactor,
  CornMazeTry,
  loadCornMazeBest,
  loadPumpkinHaulBest,
  PumpkinHaulTry,
  saveCornMazeBest,
  savePumpkinHaulBest,
  tractorSpot,
  vehicleCargoSlots,
  type BolinasFarm,
} from '../gameplay/bolinas-patch';
import { BolinasRenderer } from './bolinas-actors';
import { V3 } from '../physics/math';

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

  // Phase 3: Halloween in autumn (Depot Plaza, Sycamore & Kay Park, trick-or-treaters, haunted house).
  let halloweenTown: ReturnType<typeof buildHalloweenTown> | null = null;
  let trickOrTreatCrowd: TrickOrTreatCrowd | null = null;
  let halloweenRound: TrickOrTreatRound | null = null;
  let halloweenBest = loadHalloweenBest(storage);
  let halloweenDuskHold = false;
  const haunted = new HauntedHouse();
  const halloweenRenderer = new HalloweenRenderer(app, world);

  // Phase 4: Bolinas pumpkin patch, farm tractor + hay-wagon, pumpkin haul & corn maze.
  let farm: BolinasFarm | null = null;
  let tractorOut = false;
  let haulTry: PumpkinHaulTry | null = null;
  let mazeTry: CornMazeTry | null = null;
  let haulBest = loadPumpkinHaulBest(storage);
  let mazeBest = loadCornMazeBest(storage);
  let lastPumpBlast = 0;
  const bolinasRenderer = new BolinasRenderer(app, world);

  const ensureFarm = () => {
    if (!farm) farm = buildBolinasFarm((x, z) => world.terrain.heightAt(x, z));
    return farm;
  };

  const startPumpkinHaul = () => {
    const f = ensureFarm();
    f.resetPumpkins((x, z) => world.terrain.heightAt(x, z));
    haulTry = new PumpkinHaulTry(f);
    mazeTry = null;
    game.message('Pumpkin haul started! Pick up pumpkins (E) or load them on the tractor & bring them to the stand!', 6);
  };

  const startCornMaze = () => {
    const f = ensureFarm();
    if (game.mode !== 'foot') game.interact();
    mazeTry = new CornMazeTry(f.maze);
    haulTry = null;
    game.message('Corn maze! Reach the golden banner in the middle and exit on foot. No vehicles or jumping over stalks!', 6);
  };

  const ensureHalloween = () => {
    if (!halloweenTown) {
      halloweenTown = buildHalloweenTown(world);
      trickOrTreatCrowd = new TrickOrTreatCrowd(halloweenTown.byNeighborhood);
    }
    return halloweenTown;
  };

  /** Shifts to dusk (~18:45) if clicked during daylight so trick-or-treating & haunted house are lively. */
  const holdHalloweenDusk = () => {
    if (clock.hour < 18.2 || clock.hour > 22.5) {
      halloweenDuskHold = true;
    }
  };

  const releaseHalloweenDusk = () => {
    halloweenDuskHold = false;
  };

  const startTrickOrTreat = (hood: NeighborhoodId) => {
    ensureHalloween();
    holdHalloweenDusk();
    halloweenRound = new TrickOrTreatRound(hood);
    audio.loadHalloween();
    game.message(`Trick-or-treating in ${halloweenRules.neighborhoods[hood].name}! Press E at lit doors to collect candy.`, 5);
  };

  const visitHaunted = () => {
    ensureHalloween();
    holdHalloweenDusk();
    audio.loadHalloween();
    game.message('Haunted House at Mountain Home Inn — walk through the front porch!', 5);
  };

  // Bypass solid OSM footprint for Mountain Home Inn in autumn & enforce solid Bolinas corn-maze walls.
  const baseSolid = world.solid.bind(world);
  world.solid = (x, z, r, bottom, top) => {
    if (clock.season === 'autumn') {
      if (haunted.inside(x, z)) return null;
      if (farm) {
        const hit = farm.maze.solidContact(x, z, r, bottom, top, (px, pz) => world.terrain.heightAt(px, pz));
        if (hit) return hit;
      }
    }
    return baseSolid(x, z, r, bottom, top);
  };

  // Integrate built trail features (tabletops, step-downs, berms, drops, rollers) into world.ground() in autumn only.
  const baseGround = world.ground.bind(world);
  world.ground = (x, z, fromY) => {
    const g = baseGround(x, z, fromY);
    if (clock.season !== 'autumn' || !mtbFeatures) return g;
    const delta = mtbFeatures.deltaAt(x, z);
    if (!delta) return g;
    const nx = g.normal.x + delta.nx;
    const nz = g.normal.z + delta.nz;
    const ny = g.normal.y;
    const len = Math.hypot(nx, ny, nz) || 1;
    return { ...g, y: g.y + delta.dy, normal: new V3(nx / len, ny / len, nz / len), surface: 'dirt' };
  };

  /** Mounts a mountain bike at `run`'s trailhead start (clear of the hang glider) and starts a timed downhill run. */
  const startMtbRun = (picked?: MtbRun) => {
    if (!mtbRuns?.length) return;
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
      if (birchAt && mtbRuns && !mtbTry && Math.hypot(w.x - birchAt.x, w.z - birchAt.z) <= 3.2) {
        return { label: 'Birch · Downhill MTB', run: () => startMtbRun() };
      }
      if (mtbRuns && !mtbTry) {
        for (const r of mtbRuns) {
          if (Math.hypot(w.x - r.rack.x, w.z - r.rack.z) <= 4.5) {
            return { label: `Ride ${r.name}`, run: () => startMtbRun(r) };
          }
        }
      }
      // Bolinas pumpkin patch: carry/set down/load/unload pumpkins, Mr. Hangreen hurl, haul & maze starts.
      if (farm) {
        if (farm.carried) {
          // Check nearby loadable vehicle (tractor, pickup, car trunk, or C-130 with open ramp).
          let loadTarget: { id: string; model: typeof game.vehicles[number]['model']; name: string; ramp: number } | null = null;
          for (const v of game.vehicles) {
            const slots = vehicleCargoSlots(v.model);
            if (!slots.length) continue;
            if (v.model === 'spooky' && (v.ramp ?? 0) <= 0.5) continue;
            const p = v.physics.body.position;
            const reach = v.model === 'spooky' ? 12 : Math.max(4.5, v.spec.length * 0.6);
            if (Math.hypot(w.x - p.x, w.z - p.z) <= reach && farm.loadedCount(v.id) < slots.length) {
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
          const p = v.physics.body.position;
          const reach = v.model === 'spooky' ? 12 : Math.max(4.5, v.spec.length * 0.6);
          if (Math.hypot(w.x - p.x, w.z - p.z) <= reach) {
            return {
              label: `Unload pumpkin from ${v.spec.name}`,
              run: () => {
                const u = farm!.unloadFromVehicle(v.id);
                if (u) game.message(`Carrying ${u.weight} kg pumpkin`, 2);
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
        if (!haulTry && Math.hypot(w.x - farm.stand.x, w.z - farm.stand.z) <= 4.5) {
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
        if (Math.hypot(w.x - haunted.candyBowl.x, w.z - haunted.candyBowl.z) <= 2.8 && !haunted.bowlClaimed) {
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
        if (haunted.skeleton.popped && !haunted.skeleton.knocked && Math.hypot(w.x - haunted.skeleton.x, w.z - haunted.skeleton.z) <= 3.5) {
          return {
            label: 'Knock over giant skeleton',
            run: () => {
              if (haunted.knockSkeleton()) {
                audio.halloweenCue('smash');
                setting.client()?.townEvent({ k: 'use', on: 'haunted', id: 99 });
                game.message('Timber! Giant skeleton knocked over!', 3);
              }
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
                audio.loadHalloween();
                audio.halloweenCue(h.id % 2 === 0 ? 'doorbell' : 'knock', { x: h.door.x, y: h.door.y + 1.2, z: h.door.z });
                audio.halloweenCue('houseDoorOpen', { x: h.door.x, y: h.door.y + 1.2, z: h.door.z });
                audio.halloweenCue('trickOrTreat');
                if (!halloweenRound && h.neighborhood) halloweenRound = new TrickOrTreatRound(h.neighborhood);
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
    const leafAmount = showFx ? Math.min(1, leafBase * windFactor) : 0;
    const monarchAmount = showFx && skyDaylight > 0.3 && weather.rain < 0.2 ? nearbyMonarchs * 0.7 : 0;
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
        if (halloweenTown) {
          for (const h of halloweenTown.houses) {
            if (!h.smashed && (Math.hypot(s.to.x - h.door.x, s.to.z - h.door.z) < 2.2 || Math.hypot(s.to.x - h.yard.x, s.to.z - h.yard.z) < 2.2)) {
              h.smashed = true;
              audio.halloweenCue('smash', { x: s.to.x, y: s.to.y, z: s.to.z });
              setting.client()?.townEvent({ k: 'use', on: 'halloween', id: h.id });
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
              setting.client()?.townEvent({ k: 'use', on: 'halloween', id: h.id });
            }
          }
        }
      }
      for (const b of piles.takeBursts()) {
        pilesRenderer.spawnBurst(b);
        audio.leafPile({ x: b.x, y: b.y + 0.5, z: b.z });
        if (b.local) setting.client()?.townEvent({ k: 'use', on: 'leafpile', id: b.id });
      }
    }
    pilesRenderer.update(dt, game.time, { x: eye.x, z: eye.z }, piles, autumn);
    buffetAircraft(dt);

    // Phase 2: Mt. Tam downhill mountain biking runs, glades, tricks, leaf spray & medals.
    if (autumn && !mtbRuns) {
      mtbRuns = traceMtbRuns(world, (x, z, r) => forest.clutter(x, z, r));
      mtbFeatures = new MtbFeatureField(mtbRuns);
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
      if (!game.paused && trickOrTreatCrowd) {
        trickOrTreatCrowd.step(dt, clock.season, clock.hour, focus, settings.quality, world);
        if (trickOrTreatCrowd.actors.length > 0) audio.loadHalloween();
        for (const a of trickOrTreatCrowd.actors) {
          if (a.justKnocked && Math.hypot(a.x - eye.x, a.z - eye.z) <= 25) {
            audio.halloweenCue(a.id % 2 === 0 ? 'doorbell' : 'knock', { x: a.x, y: a.y + 1, z: a.z });
            if (a.id % 3 === 0) audio.halloweenCue('kidsLaugh', { x: a.x, y: a.y + 1, z: a.z });
          }
        }
      }
      if (!game.paused && game.mode === 'foot') {
        const w = game.walker;
        // Haunted house scare triggers.
        if (Math.hypot(w.x - haunted.center.x, w.z - haunted.center.z) < 40) {
          audio.loadHalloween();
          const fired = haunted.step(game.time, w.x, w.z);
          for (const trig of fired) {
            audio.halloweenCue(trig.cue, { x: trig.x, y: w.y + 1.5, z: trig.z });
            setting.client()?.townEvent({ k: 'use', on: 'haunted', id: trig.id });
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
      halloweenRenderer.update(dt, game.time, true, duskLit, windSway, focus, hTown.houses, trickOrTreatCrowd?.actors ?? [], haunted);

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
            setting.client()?.townEvent({ k: 'use', on: 'pumpkin', id });
          }
        }
        if (game.blasts.length !== lastPumpBlast) {
          for (let i = lastPumpBlast; i < game.blasts.length; i++) {
            const b = game.blasts[i];
            const hits = f.strikeAt(b.at.x, b.at.z, b.big ? 14 : 7, 25, 1, game.time);
            for (const id of hits) {
              audio.halloweenCue('smash', { x: b.at.x, y: b.at.y, z: b.at.z });
              setting.client()?.townEvent({ k: 'use', on: 'pumpkin', id });
            }
          }
          lastPumpBlast = game.blasts.length;
        }
        const fallSmashed = f.stepPumpkins(dt, (x, z) => world.terrain.heightAt(x, z), game.time);
        for (const id of fallSmashed) {
          const p = f.pumpkins[id];
          if (p) audio.halloweenCue('smash', { x: p.x, y: p.y, z: p.z });
          setting.client()?.townEvent({ k: 'use', on: 'pumpkin', id });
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
          if (ev === 'center') {
            game.message(`Found the middle in ${mazeTry.time.toFixed(1)} s! Now head back out the entrance!`, 4);
          } else if (ev === 'finish') {
            if (mazeBest === null || mazeTry.time < mazeBest) {
              mazeBest = mazeTry.time;
              saveCornMazeBest(storage, mazeBest);
            }
            const m = mazeTry.medal();
            game.message(`Corn maze finished in ${mazeTry.time.toFixed(1)} s!${m ? ` · ${m} medal!` : ''}`, 6);
            mazeTry = null;
          } else if (ev === 'disqualified') {
            game.message(mazeTry.reason, 4);
            mazeTry = null;
          }
        }
      }
      bolinasRenderer.update('autumn', f);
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
        for (const e of game.vehicles.filter((e) => e.model === 'tractor' && e.id !== game.mode)) game.dropVehicle(e);
      }
      haulTry = null;
      mazeTry = null;
      halloweenRenderer.update(dt, game.time, false, false, 0, { x: eye.x, z: eye.z }, [], [], haunted);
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
      const dest = mazeTry.reachedCenter
        ? { x: mazeTry.maze.x0 + mazeTry.maze.cols * mazeTry.maze.cellSize + 1, z: mazeTry.maze.entrance.z, label: 'Exit' }
        : { x: mazeTry.maze.center.x, z: mazeTry.maze.center.z, label: 'Center' };
      return {
        text: `Corn maze · ${mazeTry.time.toFixed(1)} s · ${mazeTry.reachedCenter ? 'Head back out!' : 'Find the middle!'}`,
        target: dest,
      };
    }
    return null;
  };

  const canDropC130Pumpkin = () => {
    if (clock.season !== 'autumn' || !farm) return false;
    const cur = game.current;
    if (!cur || cur.model !== 'spooky' || (cur.ramp ?? 0) <= 0.5) return false;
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
    return Boolean(mazeTry) && farm.maze.inside(game.walker.x, game.walker.z, 0.5);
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
    duskOverride: () => (clock.season === 'autumn' && halloweenDuskHold ? halloweenRules.duskHour : null),
    startTrickOrTreat,
    visitHaunted,
    halloweenObjective,
    bolinasFarm: () => farm,
    haulBest: () => haulBest,
    mazeBest: () => mazeBest,
    startPumpkinHaul,
    startCornMaze,
    bolinasObjective,
    carryingPumpkin: () => Boolean(farm?.carried),
    canDropC130Pumpkin,
    dropC130Pumpkin,
    inCornMaze,
    bolinasRunning: () => (haulTry ? { kind: 'haul' as const, name: 'Pumpkin haul' } : mazeTry ? { kind: 'maze' as const, name: 'Corn maze' } : null),
    endBolinas: () => {
      haulTry = null;
      mazeTry = null;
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
      return null;
    },
  };
}
