// Winter in the game (specs/48-seasons.md): snow and ice under wheels and feet, the bay's ice
// and what breaks through it, the snowplow and the streets it clears (shared in the lobby), the
// gear racks, snowmobiles and festive trees, Santa's rescue and the delivery rounds, Hal's plow
// routes and Birch's ski runs, and winter's cues. Installed by `startGame` (src/engine/game.ts),
// which calls `frameSnow` and `frameWinter` at their places in each frame.
import type { AppBase, Entity } from 'playcanvas';
import type { SoundSystem } from '../audio/sound';
import type { LobbyClient } from '../net/client';
import type { Simulation } from '../gameplay/simulation';
import type { Traffic } from '../gameplay/traffic';
import type { Weather } from '../gameplay/weather';
import type { GameClock } from '../gameplay/sky';
import type { Settings } from '../settings';
import type { MillValley } from '../world/map';
import type { Forest } from '../world/trees';
import type { Furniture } from '../gameplay/furniture';
import type { WaterRenderer } from './water';
import type { useRoadSnow, useSnow } from './meshes';
import type { browserStorage } from './settings-panel';
import { type CarSpec } from '../gameplay/vehicles';
import { Cover, Kind } from '../world/map';
import { CreekIce } from '../gameplay/creek-ice';
import { padName } from '../controls/pad-layout';
import { padId } from './say';
import { DeliveryRound, nearestWaiting, nextRound, outsideRound, roundBriefing, type RoundDef, roundTargets, SantaFarewell, SantaQuest, santaRules, throwingPresents } from '../gameplay/santa';
import { FestiveRenderer } from './festive-actors';
import { airfieldSleigh, airfieldSleighSpot, airfieldSwap } from '../gameplay/airfield-sleigh';
import { besidePlow, type GearRack, gearRacks, plowRules, plowSpot, snowmobileSpots } from '../gameplay/winter-gear';
import { type IceField, iceFor, IceWatch, type OnIce } from '../gameplay/ice';
import { PlowArrows } from './plow-arrows';
import { loadPlowBests, plowRoute, plowRouteDefs, plowRunRules, plowStormRules, PlowTry } from '../gameplay/plow-runs';
import { plowBatch, type PlowStroke } from '../net/protocol';
import { PlowedRoads, type RoadCell, roadSnow, type RoadWeather } from '../gameplay/snow-roads';
import { SantaRenderer } from './santa-actors';
import { SkiRenderer } from './ski-actors';
import { loadSkiBests, skiMedal, type SkiRun, skiRunRules, SkiTry, traceRuns } from '../gameplay/skiing';
import type { Running } from '../gameplay/mission-end';
import { V3 } from '../physics/math';
import { WinterGearRenderer } from './winter-gear-actors';
import { crowdOpen, festiveFirObstacles, festiveLights, festiveRules } from '../gameplay/festive';
import type { ObstacleSources } from '../world/obstacle-sources';
import { hasHolidayLights } from '../world/holiday-lights';
import { hash01 } from '../net/objects';
import { marinas } from '../gameplay/marinas';
import { type CarSnow, packSnow, snowShare, snowUnder, stepCarSnow } from '../gameplay/snow';
import { seasonDays } from '../net/town-clock';
import { windDrift } from '../gameplay/graphics';

/** What winter needs of the game around it. */
export interface WinterSetting {
  app: AppBase;
  world: MillValley;
  /** What `world.obstacles` asks, to add the festive firs to. */
  obstacles: ObstacleSources;
  game: Simulation;
  forest: Forest;
  furniture: Furniture;
  traffic: Traffic;
  storage: ReturnType<typeof browserStorage>;
  settings: Settings;
  weather: Weather;
  clock: GameClock;
  /** The weather's game hours, and seconds of frames drawn. */
  weatherClock: { hours: number };
  ticks: { elapsed: number };
  /** Whether the crowds are out round the trees: read by the town's people, set here each frame. */
  festiveNow: { crowd: boolean };
  audio: SoundSystem;
  water: WaterRenderer;
  roadLook: ReturnType<typeof useRoadSnow>;
  setSnow: ReturnType<typeof useSnow>;
  camera: Entity;
  keys: ReadonlySet<string>;
  /** The lobby's connection, if any. */
  client: () => LobbyClient | null;
}

export function installWinter(setting: WinterSetting) {
  const { app, world, game, forest, furniture, traffic, storage, settings, weather, clock, weatherClock, ticks, festiveNow, audio, water, roadLook, setSnow, camera, keys } = setting;
  const lobby = { get client() {
    return setting.client();
  } };
  /** How much snow the plow's blade is clearing now (0–1), for its scrape. */
  let plowing = 0;
  /** Plow strokes to send, where the next starts, and those heard from others so far. */
  const plowOut: PlowStroke[] = [];
  let plowFrom: { x: number; z: number } | null = null,
    plowSent = 0,
    plowHeard: { client: LobbyClient | null; round: number; read: number } = { client: null, round: 0, read: 0 };
  /** Winter's cues: when a ski or skate sound last played, a hockey stop under way, the sleigh up, Santa's step, the trees' lights, presents so far. */
  /** When a reindeer next snorts or mews, if one's near. */
  let nextReindeer = 0;
  let sleighUp = false,
    santaStep = '',
    treesLit = false,
    housesReached = 0,
    /** When a present last whooshed off and thumped down, so a spray of them doesn't drown everything. */
    lastWhoosh = 0,
    lastThump = 0,
    thrownHeard = 0;
  /** Where the carolers stand singing by Mill Valley's tree, if they're there (specs/48-seasons.md#people-around-them). */
  const festiveCarolers = () => {
    for (const p of traffic.people) if (p.bench?.phase === 'sit' && traffic.benches[p.bench.index]?.carol) return { x: p.x, z: p.z };
    return null;
  };
  // Snow, slush and ice under wheels and feet in winter (none while the town's snow is 0): the
  // roads by their own rule, with plowed cells kept (specs/48-seasons.md#snow-on-the-roads).
  const plowed = new PlowedRoads();
  /** When the plow run's storm began (game hours), while it lasts: the cells plowed since stay clear until it's over. */
  let stormFrom: number | null = null;
  /** Fresh snow the plow run's storm lays on the roads and the ground now (cm). */
  const stormSnow = () => (clock.season === 'winter' ? plowStormRules.deep * weather.plowStorm : 0);
  /** Snow fallen since each plowed time, worked out once per hundredth of a game hour. */
  let snowSinceCache = { hours: -1, by: new Map<number, number>() };
  const snowSince = (at: number) => {
    if (stormFrom !== null && at >= stormFrom) return 0;
    const hours = Math.floor(weatherClock.hours * 100) / 100;
    if (snowSinceCache.hours !== hours) snowSinceCache = { hours, by: new Map() };
    let v = snowSinceCache.by.get(at);
    if (v === undefined) snowSinceCache.by.set(at, (v = weather.snowfall(at, hours)));
    return v;
  };
  const roadWeather: RoadWeather = { town: 0, falling: 0, since: 48, hour: 12, deep: 0 };
  let creekIce: CreekIce | null = null;
  world.snowAt = (x, z, surface) => {
    if (world.snow <= 0) return null;
    if (surface === 'pavement') {
      const road = world.roadAt(x, z);
      if (road) {
        const n = world.terrain.normalAt(x, z);
        const cell: RoadCell = {
          share: snowShare(world.terrain, x, z),
          // North-facing, or under the trees' canopy.
          shaded: n.z < -0.12 || (world.terrain.coverAt(x, z) & 15) === Cover.wood,
          deck: !!road.deck,
          busy: road.kind <= Kind.Tertiary,
        };
        const p = plowed.at(x, z);
        return roadSnow(cell, roadWeather, p && { snowSince: snowSince(p.at) });
      }
    }
    // Frozen creeks are ice underfoot and under wheels (worked out the first time winter asks).
    if (surface !== 'water' && (creekIce ??= new CreekIce(world.streams, world.terrain, world.muirWoods?.thaw ?? null)).at(x, z)) return { condition: 'ice', depth: 0 };
    return snowUnder(world.terrain, x, z, surface, world.snow, weather.snow + weather.hail, roadWeather.deep);
  };
  let bayIce: IceField | null = null,
    iceWatch: IceWatch | null = null,
    iceShown: IceField | null = null,
    lastCreak = 0;
  /** Heavy things on thin ice: it creaks, and cracks through under what's too heavy for it (specs/48-seasons.md#how-ice-behaves). */
  const watchIce = (dt: number) => {
    const on: OnIce[] = [];
    const onIce = (x: number, z: number, y: number) => world.ground(x, z, y + 1).surface === 'ice' && Math.abs(world.ground(x, z, y + 1).y - y) < 1.5;
    const w = game.walker;
    if (game.mode === 'foot' && !w.swimming && onIce(w.x, w.z, w.y)) on.push({ id: 'you', x: w.x, z: w.z, mass: 80, light: true, size: 2 });
    for (const e of game.vehicles) {
      const b = e.physics.body;
      if (b.sleeping && e.id !== game.mode) continue;
      if (!onIce(b.position.x, b.position.z, b.position.y - 1)) continue;
      on.push({ id: e.id, x: b.position.x, z: b.position.z, mass: e.spec.mass, light: e.spec.kind === 'car' && !!e.spec.bike, size: e.spec.length });
    }
    const holes = bayIce!.holes.length;
    const { creaking, cracking, broke } = iceWatch!.step(dt, weatherClock.hours, on);
    // Cracks run as something heavy starts through thin ice; it shatters as it goes.
    for (const o of cracking) audio.iceCrack(o.id === game.mode || o.id === 'you' ? null : { x: o.x, y: world.waterLevel, z: o.z });
    for (const o of broke) {
      audio.iceBreak(o.id === game.mode || o.id === 'you' ? null : { x: o.x, y: world.waterLevel, z: o.z });
      game.vehicles.find((e) => e.id === o.id)?.physics.body.wake();
    }
    if (creaking.length && ticks.elapsed - lastCreak > 2.5) {
      lastCreak = ticks.elapsed;
      const near = creaking.includes(game.mode) ? null : on.find((o) => o.id === creaking[0]) ?? null;
      audio.iceCreak(near && { x: near.x, y: world.waterLevel, z: near.z });
    }
    if (broke.length || bayIce!.holes.length !== holes) water.setIce(bayIce);
  };
  const winterGear = new WinterGearRenderer(app, game);
  const festive = new FestiveRenderer(app, world, furniture.poles);
  // The festive firs are solid while they stand (winter): their lowest boughs, round the trunk.
  setting.obstacles.add(festiveFirObstacles((x, z) => world.terrain.heightAt(x, z), () => clock.season === 'winter'));
  // Santa's rescue and the delivery rounds (specs/48-seasons.md#santa).
  const santaDry = (x: number, z: number) => world.terrain.heightAt(x, z) > world.waterLevel + 1 && !world.buildingNear(x, z, 3) && !world.roadAt(x, z);
  // The sleigh lies in the open, with no trees within 20 m and a 40 m run clear ahead of it.
  // Hal stands by the plow, on the ground beside wherever it parks.
  const plowAt = plowSpot(world);
  // With the runners, Hal drives up and parks on the road nearest the crash.
  const santa = new SantaQuest(
    santaDry,
    storage,
    (x, z) => !forest.clutter(x, z, 20) && !forest.clutter(x - 4, z - 30, 12),
    plowAt ? besidePlow(plowAt) : undefined,
    (x, z) => !!world.roadAt(x, z),
  );
  const santaActors = new SantaRenderer(app, world, santa);
  let round: DeliveryRound | null = null;
  /** Which way a parked vehicle faces, as a yaw (its nose along (−sin, −cos)). */
  const sleighYaw = (e: { physics: { body: { position: V3 }; toWorld(v: V3): V3 } }) => {
    const b = e.physics.body.position;
    const ahead = e.physics.toWorld(new V3(0, 0, -1));
    return Math.atan2(-(ahead.x - b.x), -(ahead.z - b.z));
  };
  /** Presents flung just for fun, flying a sleigh outside a round. */
  const freeSack = DeliveryRound.free();
  /** Santa's drop-off after a round, and whether the last one has just ended (the night then gives way to dawn). */
  let farewell: SantaFarewell | null = null;
  let farewellDone = false;
  /** Target houses for a round: lit ones round the towns, a different set each round. */
  const litHouses = () => world.buildings.flatMap((b, i) => (hasHolidayLights(b, i) ? [{ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, base: b.base }] : []));
  /** The round being flown. */
  let roundDef: RoundDef | null = null;
  /** Santa's second line of the round's briefing, waiting for its round time; whether you're out of the round's town, and have been in it yet. */
  let briefing: { line: string; at: number } | null = null;
  let roundOut = true;
  let roundEntered = false;
  // Hal's snowplow routes, each driven from wherever the plow is when he's asked.
  let plowTry: PlowTry | null = null;
  const plowTruck = () => game.vehicles.find((e) => e.model === 'plow') ?? null;
  const plowedAt = (x: number, z: number) => !!plowed.at(x, z);
  /** The unit way the plow faces, on the ground. */
  const plowFacing = (truck: NonNullable<ReturnType<typeof plowTruck>>) => {
    const b = truck.physics.body.position;
    const ahead = truck.physics.toWorld(new V3(0, 0, -1));
    const fx = ahead.x - b.x,
      fz = ahead.z - b.z;
    const f = Math.hypot(fx, fz);
    return f > 1e-3 ? { x: fx / f, z: fz / f } : null;
  };
  const plowBests = loadPlowBests(storage);
  const plowArrows = new PlowArrows(app, world);
  // Birch's ski runs (specs/48-seasons.md#skiing): traced the first time winter comes.
  let skiRuns: SkiRun[] | null = null;
  let skiTry: SkiTry | null = null;
  /** Whether the runs' glades are cut through the woods (specs/48-seasons.md#skiing). */
  let gladesCut = false;
  const skiBests = loadSkiBests(storage);
  const skiActors = new SkiRenderer(app, world);
  const birchAt = world.lookout ? { x: world.lookout.wren.x + 3, z: world.lookout.wren.z + 2 } : null;
  const startRun = () => {
    const runs = skiRuns!.filter((r) => r.points.length);
    // The first run without gold, or round again from the first.
    const run = runs.find((r) => (skiBests[r.id] ?? 0) < 90) ?? runs[0];
    if (!run) return;
    const l = world.launches[run.launch];
    if (!game.travel({ x: run.points[0].x, z: run.points[0].z, yaw: l.yaw })) return;
    const rack = game.gearRacks.findIndex((r) => r.kind === 'skis' && Math.hypot(r.x - l.x, r.z - l.z) < 15);
    if (rack >= 0) game.wearGear(rack);
    skiTry = new SkiTry(run);
    game.message(`Birch: ${run.name}! ${run.gates.length} gates, par ${run.par} s. Lean down the hill, A and D to carve, S to slow. Go!`, 6);
  };
  game.extraAction = () => {
    if (game.mode !== 'foot') return null;
    const w = game.walker;
    // Birch and Hal give their distance, so a nearer door or person comes first (specs/08-player-and-carjacking.md#what-e-does).
    const birch = birchAt ? Math.hypot(w.x - birchAt.x, w.z - birchAt.z) : Infinity;
    if (clock.season === 'winter' && birchAt && skiRuns && !skiTry && birch <= 3) return { label: 'Talk to Birch', run: startRun, distance: birch };
    const a = santa.action(w, clock.season);
    if (a)
      return {
        label: a.label,
        run: () => {
          // A reindeer you reach snorts and shakes its bells as it falls in behind you.
          if (a.label === 'Lead the reindeer home') {
            audio.cue('reindeer', 0.5);
            audio.cue('bellsShake', 0.4);
          }
          game.message(a.run(), 7);
        },
      };
    // Hal's snowplow routes (specs/48-seasons.md#the-snowplow).
    // Only downtown: while he's up the mountain with the runners, he has none to offer.
    const hal = santa.places.hal;
    const toHal = Math.hypot(w.x - hal.x, w.z - hal.z);
    if (clock.season === 'winter' && !plowTry && !santa.halAway && toHal <= santaRules.reach)
      return {
        label: 'Talk to Hal',
        distance: toHal,
        run: () => {
          const def = plowRouteDefs.find((d) => (plowBests[d.id] ?? 0) < 90) ?? plowRouteDefs[0];
          const truck = plowTruck();
          const at = truck?.physics.body.position ?? plowAt ?? w;
          const route = plowRoute(def, world, { x: at.x, z: at.z }, truck ? plowFacing(truck) : null);
          plowTry = new PlowTry(route);
          // Always in a snowstorm, with the streets snowed over (specs/48-seasons.md#the-snowplow).
          plowed.forgetBefore(weatherClock.hours);
          stormFrom = weatherClock.hours;
          game.message(`Hal: ${route.name}! It's really coming down. Take the plow and clear those streets: follow the orange arrows. Par is ${Math.round(route.par / 60)} minutes.`, 7);
        },
      };
    // Ready: Santa sends you up with the presents (the night falls if it hasn't).
    const c = santa.home();
    if (clock.season === 'winter' && santa.progress.step === 'ready' && !round && !farewell && !santa.away && Math.hypot(w.x - c.x - 3, w.z - c.z - 2) <= santaRules.reach) {
      const def = nextRound(santa.progress);
      return {
        label: `Deliver presents with Santa: ${def.name}`,
        run: () => {
          roundDef = def;
          round = new DeliveryRound(roundTargets(def, litHouses()), def.time, def.goal);
          farewellDone = false;
          audio.cue('santaLaugh', 0.6);
          audio.cue('bellsShake', 0.5);
          // Where to deliver, then how (specs/48-seasons.md#the-delivery-challenge).
          const [where, how] = roundBriefing(def, document.body.classList.contains('touch-input'), padId() === undefined ? undefined : padName('b', padId()!));
          game.message(where, santaRules.briefingGap);
          briefing = { line: how, at: santaRules.briefingGap };
          // The sleigh waits out on the mountain: you start out of town, and are told the way.
          roundOut = true;
          roundEntered = false;
        },
      };
    }
    return null;
  };
  /** Winter's gear racks, placed the first time winter comes. */
  let racks: GearRack[] | null = null;
  let sledSpots: Parameters<Simulation['parkExtra']>[0][] | null = null,
    sledsOut = false,
    lastBlade: { x: number; z: number } | null = null;
  /** The next gate on a ski run, or its finish; or the nearest street left to plow. */
  const skiObjective = () => {
    if (plowTry) {
      const t = plowTry;
      const head = `${t.route.name}: ${Math.round(t.cleared * 100)}% cleared`;
      // Off the plow: take it.
      const truck = plowTruck();
      if (!truck || game.mode !== truck.id) {
        const b = truck?.physics.body.position;
        return { text: `${head} · get in the plow`, target: b ? { x: b.x, z: b.z, label: 'Plow' } : null };
      }
      // Away from the drive: back to where the guide has you.
      const at = game.active;
      const s = t.route.samples[t.cursor];
      if (!t.through && s && Math.hypot(s.x - at.x, s.z - at.z) > plowRunRules.onRoute) return { text: `${head} · drive to the route`, target: { x: s.x, z: s.z, label: 'Route' } };
      const p = t.target(at, plowedAt);
      if (!p) return { text: head, target: null };
      // Through the drive with spots left: the nearest of them, routed there as to any place.
      if (t.through) return { text: `${head} · a few spots left`, target: { x: p.x, z: p.z, label: 'Plow here' } };
      // On it: the directions follow the drive, and the maps trace the rest of it.
      return { text: `${head} · follow the arrows`, target: { x: p.x, z: p.z, label: 'Plow here' }, way: t.way(), trace: t.rest() };
    }
    if (!skiTry) return null;
    const g = skiTry.run.gates[skiTry.next] ?? skiTry.run.points[skiTry.run.points.length - 1];
    return { text: `${skiTry.run.name}: gate ${Math.min(skiTry.next + 1, skiTry.run.gates.length)} of ${skiTry.run.gates.length}`, target: { x: g.x, z: g.z, label: skiTry.next < skiTry.run.gates.length ? 'Gate' : 'Finish' } };
  };
  /** The airfield's sleigh, on the Iskra's spot: worked out the first time. */
  let airfieldSpot: ReturnType<typeof airfieldSleighSpot> | undefined;
  const swapAirfield = (winter: boolean) => {
    if ((airfieldSpot ??= airfieldSleighSpot(game.layout)) === null) return;
    const out = (id: string) => {
      const e = game.vehicles.find((v) => v.id === id);
      return e ? { e, x: e.physics.body.position.x, z: e.physics.body.position.z, aboard: game.mode === e.id || game.riding(e) } : null;
    };
    const jet = out(airfieldSleigh.jet),
      sleigh = out(airfieldSleigh.id);
    const swap = airfieldSwap(winter, jet, sleigh, game.active, airfieldSpot);
    if (swap.jet) game.lock(airfieldSleigh.jet, swap.jet === 'lock');
    if (swap.sleigh === 'park') game.parkExtra(airfieldSpot);
    else if (swap.sleigh === 'drop' && sleigh) game.dropVehicle(sleigh.e);
  };
  /** The snow vehicles wear (specs/48-seasons.md#snow-on-vehicles). */
  let carSnow: CarSnow = { amount: 0, snowingFor: 0 };
  /** The town's snow, the roads' state, the bay's ice, the racks, the snowmobiles and the plow's blade: before the ground's wetness. */
  const frameSnow = (dt: number) => {
    // The town's snow, from the weather's schedule alone (none in summer), on every surface facing up.
    world.snow = weather.snowDepth(Math.floor(weatherClock.hours * 100) / 100);
    // A plow run's storm lays fresh snow over the roads and the ground (specs/48-seasons.md#the-snowplow).
    const deep = world.snow > 0 ? stormSnow() : 0;
    // On vehicles it settles while it snows and melts after sunrise or under a sunny sky.
    const day = seasonDays[clock.season];
    carSnow = stepCarSnow(
      carSnow,
      { winter: world.snow > 0, falling: weather.snow > 0.1 || deep > 0, sunUp: clock.hour >= day.sunrise && clock.hour < day.sunset, sunny: weather.kind === 'sunny' },
      dt,
    );
    setSnow(world.snow, settings.quality !== 'low', deep, carSnow.amount);
    Object.assign(roadWeather, { town: world.snow, falling: weather.snow + weather.hail, since: weather.sinceSnow(weatherClock.hours), hour: clock.hour, deep });
    if (world.snow <= 0) plowed.clear();
    else {
      roadLook.weather(roadWeather.falling, roadWeather.since, roadWeather.hour);
      const eyeAt = camera.getPosition();
      // Redrawn as the cells change, and each game minute as snow refills them.
      roadLook.plowed(eyeAt, plowed.version * 10000 + Math.floor(weatherClock.hours * 60), () => plowed.open(snowSince));
    }
    // Ice on the bay in winter (specs/48-seasons.md#ice), worked out the first time winter comes.
    const winter = clock.season === 'winter';
    if (winter && !bayIce) {
      bayIce = iceFor(world, marinas);
      iceWatch = new IceWatch(bayIce);
    }
    const ice = winter ? bayIce : null;
    world.ice = ice;
    if (ice !== iceShown) water.setIce((iceShown = ice));
    if (world.ice && iceWatch && !game.paused) watchIce(dt);
    // Skates, snowshoes and skis on their racks in winter; in summer they're gone, and so is yours.
    if (winter) game.gearRacks = racks ??= gearRacks(world);
    else if (game.gearRacks.length) {
      game.gearRacks = [];
      game.gear = null;
    }
    // Snowmobiles come out in winter and go home in summer (but not from under you).
    // So does the snowplow, by the Westamerica Bank.
    // In a shared town too: every device parks the same ones, and the server's claims move them (specs/48-seasons.md#snowmobiles).
    if (winter && !sledsOut) {
      sledsOut = true;
      for (const s of (sledSpots ??= [...snowmobileSpots(world), ...[plowAt].filter((s) => s !== null)])) game.parkExtra(s);
    } else if (!winter && sledsOut) {
      sledsOut = false;
      for (const e of game.vehicles.filter((e) => (e.model === 'snowmobile' || e.model === 'plow') && e.id !== game.mode)) game.dropVehicle(e);
    }
    // The Iskra at the airfield gives way to a reindeer sleigh in winter (specs/48-seasons.md#the-sleigh-at-the-airfield).
    swapAirfield(winter);
    // The plow's blade clears the road cells under it (specs/48-seasons.md#the-snowplow).
    const plow = game.current?.model === 'plow' && game.mode === game.current.id ? game.current : null;
    plowing = 0;
    if (plow && world.snow > 0) {
      const p = plow.physics;
      const spec = plow.spec as CarSpec;
      const blade = p.toWorld(new V3(0, 0, -spec.wheelbase / 2 - spec.cgBehind - spec.frontOverhang + 0.3));
      const under = world.snowAt?.(blade.x, blade.z, world.ground(blade.x, blade.z, blade.y + 2).surface);
      if (Math.abs(p.speed) > plowRules.moving && under && under.depth > 0.02) plowing = Math.min(1, under.depth * 5);
      if (lastBlade && Math.abs(p.speed) > plowRules.moving && Math.hypot(blade.x - lastBlade.x, blade.z - lastBlade.z) < 20)
        plowed.plow(lastBlade.x, lastBlade.z, blade.x, blade.z, plowRules.width, weatherClock.hours, (x, z) => !!world.roadAt(x, z));
      lastBlade = { x: blade.x, z: blade.z };
      // In a shared town, everyone's streets clear (specs/48-seasons.md#snow-on-the-roads): a stroke every 4 m, sent once a second.
      if (lobby.client?.status === 'open' && Math.abs(p.speed) > plowRules.moving) {
        if (!plowFrom) plowFrom = { x: blade.x, z: blade.z };
        else if (Math.hypot(blade.x - plowFrom.x, blade.z - plowFrom.z) >= 4) {
          const r = (v: number) => Math.round(v * 10) / 10;
          plowOut.push([r(plowFrom.x), r(plowFrom.z), r(blade.x), r(blade.z), Math.round(weatherClock.hours * 100) / 100]);
          plowFrom = { x: blade.x, z: blade.z };
        }
      }
    } else {
      lastBlade = null;
      plowFrom = null;
    }
    if (plowOut.length && (game.time - plowSent >= 1 || plowOut.length >= plowBatch)) {
      plowSent = game.time;
      lobby.client?.send({ t: 'plow', list: plowOut.splice(0, plowBatch) });
    }
    // Streets others plowed.
    const plowClient = lobby.client;
    // A new connection, or a reconnect's welcome starting the list over: read it from the top.
    if (plowClient !== plowHeard.client || plowClient?.plowedRound !== plowHeard.round) plowHeard = { client: plowClient, round: plowClient?.plowedRound ?? 0, read: 0 };
    if (plowClient && world.snow > 0)
      for (; plowHeard.read < plowClient.plowed.length; plowHeard.read++) {
        const k = plowClient.plowed[plowHeard.read];
        plowed.plow(k[0], k[1], k[2], k[3], plowRules.width, k[4], (x, z) => !!world.roadAt(x, z));
      }
  };
  /** The trees, the crowds, the sleigh and its rounds, the reindeer, and the plow and ski challenges. */
  const frameWinter = (dt: number) => {
    const winter = clock.season === 'winter';
    winterGear.update();
    festive.update(clock.season, clock.hour);
    festiveNow.crowd = crowdOpen(clock.season, clock.hour);
    // The sleigh waits by the crash once its runners are on; a delivery round drops presents from it.
    const sleigh = game.vehicles.find((e) => e.id === 'sleigh');
    const sleighHome = santa.home();
    // Santa's away on his trip after a drop-off until you've been well away from Pantoll.
    if (!farewell) santa.comeBack(game.active);
    if (winter && santa.progress.step === 'ready' && !sleigh && !santa.away && !farewell) game.parkExtra({ id: 'sleigh', model: 'sleigh', x: sleighHome.x - 4, z: sleighHome.z + 6, yaw: 0.6 });
    else if (sleigh && game.mode !== sleigh.id && (!winter || (!round && !farewell && Math.hypot(sleigh.physics.body.position.x - sleighHome.x, sleigh.physics.body.position.z - sleighHome.z) > 60 && game.active && Math.hypot(game.active.x - sleigh.physics.body.position.x, game.active.z - sleigh.physics.body.position.z) > 150)))
      // Out of season, or left out after a round once you've walked away: it flies home.
      game.dropVehicle(sleigh);
    // Reindeer you've found follow you back to the sleigh, snorting and mewing now and then.
    if (winter && santa.herd.size && !game.paused) {
      const herded = santa.herd.size;
      const said = santa.step(dt, game.active, game.mode !== 'foot');
      if (said) game.message(said, 6);
      if (santa.herd.size < herded) audio.cue('bellsShake', 0.5);
    }
    if (winter && !game.paused && game.time >= nextReindeer) {
      // The nearest reindeer within 40 m: following you, waiting by the sleigh, out where it bolted, or the airfield sleigh's team.
      const a = game.active;
      const home = santa.home();
      const deer = [
        ...santa.herd.values(),
        ...(santa.progress.found.length && game.mode !== 'sleigh' ? [{ x: home.x - 6, z: home.z - 6 }] : []),
        ...(santa.progress.step === 'reindeer' ? santa.missing() : []),
        ...game.vehicles.filter((e) => e.id === airfieldSleigh.id).map((e) => e.physics.toWorld(new V3(0, 0, -6))),
      ].sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0];
      nextReindeer = game.time + (santa.herd.size ? 4 : 8) + hash01('reindeer', Math.round(game.time)) * 6;
      if (deer && Math.hypot(deer.x - a.x, deer.z - a.z) < 40) audio.cue('reindeer', 0.45, { x: deer.x, y: world.terrain.heightAt(deer.x, deer.z) + 1.2, z: deer.z });
    }
    // The reindeer's bells shake as a sleigh (Santa's or the airfield's) lifts off and lands; Santa laughs at each step of the rescue.
    const up = game.current?.model === 'sleigh' && game.plane?.airborne === true;
    if (up !== sleighUp) {
      audio.cue('bellsShake', 0.5);
      if (up) audio.cue('reindeer', 0.4);
    }
    sleighUp = up;
    if (santaStep && santa.progress.step !== santaStep) {
      const c = santa.places.crash;
      audio.cue('santaLaugh', 0.6, { x: c.x, y: world.terrain.heightAt(c.x, c.z) + 1.5, z: c.z });
    }
    santaStep = santa.progress.step;
    // The trees' lights coming on draw a cheer from the crowd, if you're there to hear it.
    const lit = festiveLights(clock.season, clock.hour).lit;
    if (lit && !treesLit)
      for (const t of festiveRules.trees) {
        const at = { x: t.at.x, y: world.terrain.heightAt(t.at.x, t.at.z) + 2, z: t.at.z };
        audio.cue('crowdCheer', 0.6, at);
        audio.cue('bellsShake', 0.45, at);
      }
    treesLit = lit;
    if (!round) housesReached = 0;
    const wind = windDrift(weather.wind, weather.direction);
    const ground = (x: number, z: number, y: number) => world.ground(x, z, y).y;
    if (round && !game.paused) {
      const riding = sleigh && game.mode === sleigh.id ? sleigh.physics.body : null;
      round.drop(dt, !!riding && game.plane?.airborne === true && throwingPresents(keys), riding ? riding.position : { x: 0, y: 0, z: 0 }, riding ? riding.velocity : { x: 0, y: 0, z: 0 });
      round.step(dt, ground, wind);
      // Santa laughs at every 25 houses reached.
      const reached = round.count;
      if (Math.floor(reached / santaRules.laughEvery) > Math.floor(housesReached / santaRules.laughEvery)) audio.cue('santaLaugh', 0.55);
      housesReached = reached;
      for (const k of round.fresh.splice(0)) santaActors.pop(round.targets[k]);
      if (briefing && round.time >= briefing.at) {
        game.message(briefing.line, 9);
        briefing = null;
      }
      // Gone past the town's ring: Santa turns you back, once each time you leave.
      const out = !!roundDef && !!game.active && outsideRound(roundDef, game.active, roundOut);
      if (out && !roundOut) game.message("Santa: Whoa there, Dasher! We've flown right out of town. Turn back: the houses are all inside the gold ring.", 6);
      roundOut = out;
      if (!out) roundEntered = true;
      if (round.done) {
        const score = round.score();
        santa.finishRound(score, roundDef?.id ?? 'millValley');
        const medal = score >= 90 ? ' · gold!' : score >= 70 ? ' · silver' : score >= 50 ? ' · bronze' : '';
        game.message(`Presents delivered to ${round.count} houses · ${score} points${medal} · Santa: Ho ho ho! Wonderful! Now set us down anywhere, and I'll be on my way.`, 9);
        round = null;
        roundDef = null;
        briefing = null;
        roundOut = true;
        roundEntered = false;
        farewell = new SantaFarewell();
      }
    }
    // Flying a sleigh outside a round, Space or the mouse button flings presents just for fun.
    if (winter && !game.paused) {
      const body = game.current?.model === 'sleigh' && game.mode === game.current.id ? game.current.physics.body : null;
      const own = round && sleigh && game.mode === sleigh.id;
      freeSack.drop(dt, !!body && !own && game.plane?.airborne === true && throwingPresents(keys), body ? body.position : { x: 0, y: 0, z: 0 }, body ? body.velocity : { x: 0, y: 0, z: 0 });
      if (freeSack.presents.length) freeSack.step(dt, ground, wind);
    } else if (!winter) freeSack.presents.length = 0;
    // Presents whooshing off the back and thumping down, a few at a time.
    if (!game.paused) {
      const thrown = (round?.thrown ?? 0) + freeSack.thrown;
      if (thrown > thrownHeard && game.time - lastWhoosh > 0.25) {
        lastWhoosh = game.time;
        audio.cue('presentDrop', 0.3);
      }
      thrownHeard = thrown;
      for (const sack of round ? [round, freeSack] : [freeSack])
        for (const p of sack.presents)
          if (p.landed && p.at === sack.time && game.time - lastThump > 0.12) {
            lastThump = game.time;
            audio.cue('presentLand', 0.5, { x: p.x, y: p.y, z: p.z });
          }
    }
    // Santa's drop-off: land, you're set down, and off he goes.
    if (farewell && !game.paused) {
      if (farewell.phase === 'land') {
        const aboard = !!sleigh && game.mode === sleigh.id;
        if (farewell.dropOff(dt, { aboard, airborne: game.plane?.airborne === true, speed: sleigh?.physics.speed ?? 0 })) {
          // Out you get: once you're down, the sleigh is his.
          if (aboard) game.interact(true);
          if (!sleigh || game.mode !== sleigh.id) {
            const b = sleigh?.physics.body;
            const home = santa.home();
            const from = b ? { x: b.position.x, y: b.position.y, z: b.position.z, yaw: sleighYaw(sleigh!) } : { x: home.x - 4, y: world.terrain.heightAt(home.x - 4, home.z + 6), z: home.z + 6, yaw: 0.6 };
            from.y = world.ground(from.x, from.z, from.y + 2).y;
            if (sleigh) game.dropVehicle(sleigh);
            farewell.leave(from);
            santa.away = true;
            const at = { x: from.x, y: from.y + 1.5, z: from.z };
            audio.cue('santaLaugh', 0.7, at);
            audio.cue('bellsShake', 0.6, at);
            game.message('Santa: Ho ho ho! Merry Christmas, Mill Valley!', 6);
          }
        }
      } else {
        farewell.fly(dt, (x, z) => world.terrain.heightAt(x, z));
        if (farewell.phase === 'gone') {
          farewell = null;
          farewellDone = true;
        }
      }
    }
    santaActors.update(dt, clock.season, camera.getPosition(), game.vehicles.some((e) => e.id === 'sleigh'), round, { free: freeSack, departing: farewell?.sleigh ?? null, out: !!round || !!farewell || santa.away });
    // The plow run's storm comes in with the run and eases out after it; then the streets it cleared refill from then.
    if (!winter) weather.plowStorm = 0;
    else if (!game.paused) weather.plowStorm = Math.max(0, Math.min(1, weather.plowStorm + (plowTry ? dt / plowStormRules.in : -dt / plowStormRules.out)));
    if (stormFrom !== null && !plowTry && weather.plowStorm <= 0) {
      plowed.restamp(stormFrom, weatherClock.hours);
      stormFrom = null;
    }
    if (plowTry && !game.paused) {
      if (!winter) plowTry = null;
      else {
        // The guide follows the plow along the drive, the way it's facing.
        const truck = plowTruck();
        if (truck && game.mode === truck.id) {
          const b = truck.physics.body.position;
          plowTry.guide({ x: b.x, z: b.z }, plowFacing(truck), plowedAt);
        }
        plowTry.step(dt, plowedAt);
        if (plowTry.done) {
          const score = plowTry.score();
          plowBests[plowTry.route.id] = Math.max(plowBests[plowTry.route.id] ?? 0, score);
          try {
            storage?.setItem(plowRunRules.storageKey, JSON.stringify(plowBests));
          } catch {
            // This session only.
          }
          const medal = skiMedal(score);
          game.message(`${plowTry.route.name}: ${Math.round(plowTry.cleared * 100)}% cleared in ${Math.round(plowTry.time / 60)} min · ${score} points${medal ? ` · ${medal}!` : ''}`, 7);
          plowTry = null;
        }
      }
    }
    plowArrows.update(plowTry?.route ?? null, plowTry?.along ?? 0);
    if (winter && !skiRuns) {
      skiRuns = traceRuns(world, (x, z, r) => forest.clutter(x, z, r));
      // Packed snow down each run, to its foot through the town's dusting.
      packSnow(world.terrain, skiRuns.map((r) => r.points), skiRunRules.piste.width / 2, skiRunRules.piste.share);
    }
    // The woods thinned down the runs in winter; in autumn game-autumn.ts owns the glades.
    if (winter !== gladesCut && skiRuns) {
      gladesCut = winter;
      if (winter) forest.setGlades(skiRuns.map((r) => r.points));
      else if (clock.season === 'summer') forest.setGlades(null);
    }
    skiActors.update(dt, clock.season, skiRuns, birchAt, camera.getPosition());
    if (skiTry && !game.paused) {
      if (!winter || game.mode !== 'foot' || game.gear?.kind !== 'skis') skiTry = null;
      else {
        skiTry.step(dt, game.walker);
        if (skiTry.done) {
          const score = skiTry.score();
          const id = skiTry.run.id;
          skiBests[id] = Math.max(skiBests[id] ?? 0, score);
          try {
            storage?.setItem(skiRunRules.storageKey, JSON.stringify(skiBests));
          } catch {
            // This session only.
          }
          const medal = skiMedal(score);
          game.message(`${skiTry.run.name}: ${skiTry.passed} of ${skiTry.run.gates.length} gates, ${Math.round(skiTry.time)} s · ${score} points${medal ? ` · ${medal}!` : ''}`, 7);
          skiTry = null;
        }
      }
    }
  };
  return {
    santa,
    plowed,
    frameSnow,
    frameWinter,
    skiObjective,
    skiRacing: () => !!skiTry,
    carolers: festiveCarolers,
    /** How much snow the plow's blade is clearing now (0–1). */
    plowing: () => plowing,
    birchAt,
    skiBests,
    plowBests,
    /** Birch's runs, once winter has come. */
    skiRuns: () => skiRuns,
    /** Santa's mission holds the night (specs/48-seasons.md#the-rescue): from Juniper's talk to his drop-off, and through any round. */
    santaNight: () => santa.nightHeld(clock.season, !!round || !!farewell),
    /** Santa has just flown off: the night gives way to dawn. */
    santaDawn: () => farewellDone,
    /** A round's tally, or the drop-off's ask to land. */
    santaObjective: (): { text: string; target: { x: number; z: number; label: string } | null } | null => {
      if (round) {
        const left = Math.max(0, Math.ceil(round.limit - round.time));
        const text = `Presents: ${round.count} houses · goal ${round.goal} · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left`;
        // Out of town, the way back to the nearest house still waiting.
        const back = roundOut && game.active ? nearestWaiting(round, game.active) : null;
        return back ? { text: `${text} · ${roundEntered ? 'turn back' : 'fly down'} to town`, target: { ...back, label: 'Lit houses' } } : { text, target: null };
      }
      if (farewell?.phase === 'land') return { text: 'Land the sleigh to drop Santa off', target: null };
      return null;
    },
    /** The round of presents being flown, and the drop-off after it. */
    round: () => round,
    /** Where to deliver, for the maps: the round's ring and its houses, each reached or not (specs/48-seasons.md#the-delivery-challenge). */
    deliveries: () => (round && roundDef ? { rings: roundDef.areas.map((a) => ({ x: a.at.x, z: a.at.z, radius: a.radius })), houses: round.targets, reached: round.reached } : null),
    farewell: () => farewell,
    /** Presents in the air or on the ground now, in a round and flung for fun. */
    presents: () => (round?.presents.length ?? 0) + freeSack.presents.length,
    /** A plow run, ski run or round of presents going on, to end once asked (gameplay/mission-end.ts). */
    running: (): Running | null => {
      if (plowTry) return { name: `the plow run (${plowTry.route.name})`, end: () => (plowTry = null) };
      if (skiTry) return { name: `the ski run (${skiTry.run.name})`, end: () => (skiTry = null) };
      if (round) {
        const end = () => {
          round = null;
          roundDef = null;
          briefing = null;
          roundOut = true;
          roundEntered = false;
        };
        return { name: roundDef ? `the round of presents (${roundDef.name})` : 'the round of presents', end };
      }
      return null;
    },
  };
}
