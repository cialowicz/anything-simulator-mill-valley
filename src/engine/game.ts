import { Furniture } from '../gameplay/furniture';
import { ParkScene } from './park';
import { stormRules } from '../gameplay/storm';
import { DinoRenderer } from './dinos';
import { Gore } from './gore';
import { fenceObstacles } from '../world/mesozoic';
import { parkedCars } from '../gameplay/parked';
import { JailRenderer, OfficerRenderer } from './police-actors';
import { Wanted, jailCell, roadsFrom } from '../gameplay/wanted';
import { streetlightSpots } from '../world/street';
import {
  AppBase,
  Quat,
  AppOptions,
  CameraComponentSystem,
  Color,
  createGraphicsDevice,
  DEVICETYPE_WEBGL2,
  Entity,
  FILLMODE_FILL_WINDOW,
  LightComponentSystem,
  RenderComponentSystem,
  RESOLUTION_AUTO,
  SHADOW_PCF3_32F,
  Vec3,
} from 'playcanvas';
import { bindControls } from '../controls/input';
import { TouchControls } from '../controls/touch';
import { showFrameStats } from './frame-stats';
import { LobbyPanel } from './lobby-panel';
import { ChatBar } from './chat-bar';
import { RemotePlayers, escortPoses, localPose } from './remote-players';
import { escortBlast, escortTargets, type CopHit } from '../gameplay/escort-hits';
import { ambientRules, ambientSounds, hoofBeats, ridingCalls } from '../gameplay/ambient';
import { OthersHeard } from '../gameplay/others-heard';
import { hash01 } from '../net/objects';
import type { NetCast } from '../net/outbox';
import { townNetRules } from '../net/town-net';
import { RemoteFx } from './remote-fx';
import { GroundShadows } from './ground-shadows';
import { FxOutbox } from '../net/outbox';
import { weaponStats } from '../gameplay/weapons';
import { shakeRules } from '../gameplay/shake';
import { breathe, type LoadingBar } from './startup';
import { rushRules } from '../gameplay/rush';
import { WindshieldView } from './windshield-view';
import { Emotes, emoteRules, emotes, type Emote } from '../gameplay/emotes';
import { Simulation } from '../gameplay/simulation';
import { frameSteps } from '../gameplay/timing';
import { millValleyLayout } from '../gameplay/fleet';
import { carChoices, loadCar, saveCar, takesTires } from '../gameplay/your-car';
import { gunOf, ridesInView, specs, type CarSpec, type ModelId } from '../gameplay/vehicles';
import { townSystems } from '../gameplay/town-setup';
import { SharedTown } from '../net/shared-town';
import { MatchPlay, pvpHit } from '../gameplay/match-play';
import { HelpUp } from '../gameplay/help-up';
import { arenaGeometry, type ArenaGeometry } from '../gameplay/arena';
import { FlagMarkers } from './flags';
import type { ArenaId } from '../net/lobby';
import type { LobbyClient } from '../net/client';
import { plowBatch, type PlowStroke } from '../net/protocol';
import { Cover, Kind, loadMap, type Place } from '../world/map';
import { loadStartPlace, saveStartPlace } from '../gameplay/start-place';
import { fillTravelMenus } from './travel-menu';
import { fillActivitiesMenu } from './activities-menu';
import { activityList } from '../gameplay/activity-list';
import { Forest } from '../world/trees';
import { ObstacleGrid, allAirfieldProps, launchProps, lookoutProps, stableProps, mesozoicProps } from '../world/solids';
import { propColliders } from '../world/models';
import { placeColliders } from '../physics/world';
import { ParkObstacles, layOutParks } from '../world/parks';
import { createHud } from './hud';
import { CameraRig, nearClip } from './camera';
import { NpcRenderer, PlayerVehicleActor, WalkerActor, headlightShadows } from './actors';
import { WorldRenderer } from './world-render';
import { GameClock, fogDistance, skyAt, nightVisionBrightness, nightVisionSky } from '../gameplay/sky';
import { dayOf } from '../gameplay/seasons';
import { moonlightDirection } from '../gameplay/night-sky';
import { NightSkyRenderer } from './night-sky';
import { PostEffects } from './post';
import { Wetness, hazeColor, postFor, windDrift } from '../gameplay/graphics';
import { mistColor, stormMist } from '../gameplay/park-night';
import { SurfaceEffects } from './surface-effects';
import { setNightGlow, useCameraRelativeProjection, useCloudShadows, useRoadSnow, useSnow } from './meshes';
import { CloudDrift, cloudRules, cloudShade, cloudShadows } from '../gameplay/cloud-shadows';
import { AnimalRenderer } from './animals';
import { HorseRenderer } from './horse-actors';
import { horseHerd, roadCreatures } from '../gameplay/town-setup';
import { MonsterRenderer } from './monsters';
import { SignalRenderer } from './signals';
import { SoundSystem } from '../audio/sound';
import { loadHero, saveHero, type Hero } from '../gameplay/character';
import { HeroPicker } from './hero-picker';
import { hangreenRules } from '../gameplay/hangreen';
import { personCocoon, townWebs, WebActors } from './webs';
import { shopSpots, shopTitle } from '../gameplay/shops';
import { Creator } from './creator';
import { GaragePanel } from './garage-panel';
import { garageSpots } from '../gameplay/garage';
import { Story, characterIds } from '../gameplay/story';
import { storyMap } from '../gameplay/story-map';
import { StoryRenderer } from './story-actors';
import { DialoguePanel, JournalPanel } from './story-ui';
import { Activities, giverIds, giverNames, type GiverId } from '../gameplay/activities';
import { SergeantMissions } from '../gameplay/missions';
import { Fires } from '../gameplay/fires';
import { FireRenderer } from './fire-actors';
import { BusStopRenderer } from './bus-stops';
import { activityMap } from '../gameplay/activity-map';
import { findRoute } from '../gameplay/navigation';
import { ActivityRenderer } from './activity-actors';
import { ChallengeRenderer } from './challenge-actors';
import { JetpackRenderer } from './jetpack-actors';
import { jetpackRules } from '../gameplay/jetpack';
import { Weather, weatherLabels } from '../gameplay/weather';
import { Snowfall } from './snowfall';
import { snowGround, snowShare, snowUnder } from '../gameplay/snow';
import { PlowedRoads, roadSnow, type RoadCell, type RoadWeather } from '../gameplay/snow-roads';
import { CreekIce } from '../gameplay/creek-ice';
import { IceWatch, iceFor, type IceField, type OnIce } from '../gameplay/ice';
import { marinas } from '../gameplay/marinas';
import { gearRacks, plowRules, plowSpot, snowmobileSpots, type GearRack } from '../gameplay/winter-gear';
import { WinterGearRenderer } from './winter-gear-actors';
import { FestiveRenderer } from './festive-actors';
import { crowdOpen, festiveLights, festiveRules } from '../gameplay/festive';
import { skyHazeStrength } from '../gameplay/graphics';
import { SantaRenderer } from './santa-actors';
import { SkiRenderer } from './ski-actors';
import { PlowArrows } from './plow-arrows';
import { PlowTry, loadPlowBests, plowRoute, plowRouteDefs, plowRunRules, type PlowRoute } from '../gameplay/plow-runs';
import { SkiTry, loadSkiBests, skiMedal, skiRun, skiRunDefs, skiRunRules, traceRun, type SkiRun } from '../gameplay/skiing';
import { DeliveryRound, SantaQuest, deliveryRounds, nextRound, roundTargets, roundUnlocked, santaRules, type RoundDef } from '../gameplay/santa';
import { hasHolidayLights } from '../world/holiday-lights';
import { Ripples, exposureAt, oceanField, pacificEdge, seaSurface, swellSet, waveSet, type Sea } from '../gameplay/water';
import { Wakes, wakeRules } from '../gameplay/wakes';
import { reefSpots, wreckSpot } from '../gameplay/sealife';
import { WaterRenderer } from './water';
import { SeaLifeRenderer } from './sealife';
import { Effects } from './effects';
import { V3, clamp } from '../physics/math';
import { playerStatus, poseDue, presenceRules } from '../net/presence';
import { punchTime, slashTime, type Punch, type Slash } from '../gameplay/animation';
import { animalCall, dogCry, personCry, voiceOf } from '../audio/events';
import { nearestEngine, rideSound, type EngineSource } from '../audio/remote-sound';
import { Gearbox, sirenRange, aircraftRange, boatRpm, cabinOf, engineForStyle, engineOf, engines, silentState, underRoof, hushOf, snowHush, type SoundState } from '../audio/mix';
import { surroundingsAt } from '../audio/surroundings';
import { rainWind } from '../audio/rain-dsp';
import { Motion, doppler, echoFor, survey, type AcousticWorld, type Heard } from '../audio/spatial';
import { Car } from '../physics/car';
import { Boat } from '../physics/boat';
import { flightMode, graphics, loadSettings, type Season, type Settings, type WeatherSetting } from '../settings';
import { bindSettingsPanel, browserStorage } from './settings-panel';
import { saveKeys } from '../gameplay/saves';
import { firstVisit, welcome } from '../gameplay/first-run';

const horizon = new Color(0.83, 0.9, 0.92);

/** Starts the game on `canvas`; `status` and `loading` say how far along it is (specs/41-menus.md#loading). */
export async function startGame(canvas: HTMLCanvasElement, status?: (text: string) => void, loading?: LoadingBar) {
  const storage = browserStorage();
  // A touch screen means a tablet or phone, which starts on Low (specs/09-settings.md). Touch
  // points count too: an iPad that supports the Apple Pencil can report a fine pointer.
  const touch = navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
  const settings = loadSettings(storage, location.search, { touch });
  let quality = graphics[settings.quality];
  status?.('Loading Mill Valley…');
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2] });
  device.maxPixelRatio = Math.min(window.devicePixelRatio, quality.pixelRatio);
  const app = new AppBase(canvas);
  const options = new AppOptions();
  options.graphicsDevice = device;
  options.componentSystems = [CameraComponentSystem, LightComponentSystem, RenderComponentSystem];
  app.init(options);
  app.setCanvasFillMode(FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(RESOLUTION_AUTO);
  window.addEventListener('resize', () => app.resizeCanvas());

  const world = await loadMap(
    import.meta.env.BASE_URL,
    loading ? (received, total) => loading.downloaded(received, total) : undefined,
    async () => {
      loading?.stage('read');
      await breathe();
    },
  );
  const forest = new Forest(world);
  world.obstacles = (x, z, r) => forest.trunks(x, z, r);
  // Pitches, playgrounds and park benches; their equipment is solid too.
  const parks = layOutParks(world);
  const parkSolid = new ParkObstacles(parks, (x, z) => world.terrain.heightAt(x, z));
  world.obstacles = (x, z, r) => [...forest.trunks(x, z, r), ...parkSolid.near(x, z, r)];
  const layout = millValleyLayout(world, forest);
  const game = new Simulation(world, layout);
  // Your car, as the browser remembers it, waits at the start.
  const savedCar = loadCar(storage);
  if (savedCar) game.chooseCar(savedCar);
  const rememberCar = () => {
    const choice = game.yourCar();
    if (choice) saveCar(storage, choice);
    yourCar.value = choice?.model ?? '';
  };
  // Traffic, townspeople, wildlife, monsters and the police, built as the server's shared town builds them.
  // Winter's crowds round the festive trees, kept up to date each frame (the clock comes later).
  let crowdOut = false;
  /** How much snow the plow's blade is clearing now (0–1), for its scrape. */
  let plowing = 0;
  /** Plow strokes to send, where the next starts, and those heard from others so far. */
  const plowOut: PlowStroke[] = [];
  let plowFrom: { x: number; z: number } | null = null,
    plowSent = 0,
    plowHeard: { client: LobbyClient | null; read: number } = { client: null, read: 0 };
  /** Winter's cues: when a ski or skate sound last played, a hockey stop under way, the sleigh up, Santa's step, the trees' lights, presents so far. */
  /** When a reindeer next snorts or mews, if one's near. */
  let nextReindeer = 0;
  let lastSkiCue = 0,
    wasStopping = false,
    sleighUp = false,
    santaStep = '',
    treesLit = false,
    presentsOut = 0,
    housesReached = 0;
  const landedHeard = new WeakSet<object>();
  const town = townSystems(world, {
    cars: quality.cars,
    people: 80,
    benches: parks.pieces.filter((p) => p.kind === 'bench').map(({ x, z, yaw }) => ({ x, z, yaw })),
    night: () => sky.lightsOn,
    crowd: () => crowdOut,
  });
  const { traffic, control, wildlife, monsters, police, station } = town;
  /** Where the carolers stand singing by Mill Valley's tree, if they're there (specs/48-seasons.md#people-around-them). */
  const festiveCarolers = () => {
    for (const p of traffic.people) if (p.bench?.phase === 'sit' && traffic.benches[p.bench.index]?.carol) return { x: p.x, z: p.z };
    return null;
  };
  // Street furniture: streetlights, stop signs, signal poles, and the shops' and garages'
  // signs. All solid; most get knocked flat by a fast car.
  const shops = shopSpots(world);
  const garageList = garageSpots(world);
  const furniture = new Furniture(
    [
      ...streetlightSpots(world).map((l) => ({ kind: 'streetlight' as const, ...l })),
      ...control.approaches.map((a) => {
        const p = control.post(a);
        return { kind: a.kind === 'stop' ? ('stopSign' as const) : ('signal' as const), x: p.x, z: p.z, yaw: Math.atan2(p.dx, p.dz) };
      }),
      ...shops.map((s) => ({ kind: s.kind === 'barber' ? ('barberPole' as const) : ('clothesRack' as const), x: s.x, z: s.z, yaw: s.yaw })),
      ...garageList.map((g) => ({ kind: 'garageSign' as const, x: g.sign.x, z: g.sign.z, yaw: g.yaw })),
    ],
    (x, z) => world.terrain.heightAt(x, z),
  );
  // The airfields' buildings are solid too.
  const fixedSolid = ObstacleGrid.ofProps([
    ...allAirfieldProps(world),
    ...(world.lookout ? lookoutProps(world.lookout, (x, z) => world.terrain.heightAt(x, z)) : []),
    ...(world.mayorsLaunch ? launchProps(world.mayorsLaunch, (x, z) => world.terrain.heightAt(x, z)) : []),
    ...(world.stable ? stableProps(world.stable, (x, z) => world.terrain.heightAt(x, z)) : []),
    ...(world.mesozoic ? mesozoicProps(world.mesozoic, (x, z) => world.terrain.heightAt(x, z)) : []),
  ]);
  // Mesozoic Mountain's fences (specs/45-mesozoic-mountain.md#paddocks-and-fences).
  for (const runs of world.mesozoic?.fences ?? []) for (const o of fenceObstacles(runs, (x, z) => world.terrain.heightAt(x, z))) fixedSolid.add(o);
  world.obstacles = (x, z, r) => [...forest.trunks(x, z, r), ...parkSolid.near(x, z, r), ...furniture.near(x, z, r), ...fixedSolid.near(x, z, r)];
  game.furniture = furniture;
  // Trees Mr. Hangreen can fell (specs/37-superheroes.md).
  game.trees = forest;
  if (settings.traffic) {
    game.npcs = traffic;
    traffic.spawnAll(game.active, 25, 700);
  }
  game.wildlife = wildlife;
  // Horse Hill's herd, each browser's own, with the horses it has tamed (specs/44-horses.md).
  const horses = horseHerd(world, storage);
  if (horses) game.horses = horses;
  // Drivers stop for a horse loose in the road too.
  traffic.creatures.push(roadCreatures({ horses }));
  game.monsters = monsters;
  // Mesozoic Mountain's dinosaurs and shelters (specs/45-mesozoic-mountain.md).
  game.dinos = town.dinos ?? undefined;
  game.sheltersAt = world.mesozoic ?? undefined;
  game.gore = settings.gore;
  game.sensitivity = settings.mouse;
  game.yoke = settings.yoke;
  // Flying by the yoke or by mouse aim: touch screens always aim (applied each frame below).
  let flightSetting = settings.flight;

  app.scene.fog.type = 'linear';
  app.scene.fog.color = horizon;
  // Warm, bright fill so walls in shade keep their paint colors.
  app.scene.ambientLight = new Color(0.6, 0.6, 0.58);
  const camera = new Entity('Camera');
  camera.addComponent('camera', { clearColor: horizon, nearClip: nearClip.thirdPerson, farClip: quality.view, fov: 60 });
  app.root.addChild(camera);
  useCameraRelativeProjection(app, camera);
  const shadeClouds = useCloudShadows(app);
  const setSnow = useSnow(app);
  const roadLook = useRoadSnow(app);
  // Snow, slush and ice under wheels and feet in winter (none while the town's snow is 0): the
  // roads by their own rule, with plowed cells kept (specs/48-seasons.md#snow-on-the-roads).
  const plowed = new PlowedRoads();
  /** Snow fallen since each plowed time, worked out once per hundredth of a game hour. */
  let snowSinceCache = { hours: -1, by: new Map<number, number>() };
  const snowSince = (at: number) => {
    const hours = Math.floor(weatherHours * 100) / 100;
    if (snowSinceCache.hours !== hours) snowSinceCache = { hours, by: new Map() };
    let v = snowSinceCache.by.get(at);
    if (v === undefined) snowSinceCache.by.set(at, (v = weather.snowfall(at, hours)));
    return v;
  };
  const roadWeather: RoadWeather = { town: 0, falling: 0, since: 48, hour: 12 };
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
    if (surface !== 'water' && (creekIce ??= new CreekIce(world.streams, world.terrain)).at(x, z)) return { condition: 'ice', depth: 0 };
    return snowUnder(world.terrain, x, z, surface, world.snow, weather.snow + weather.hail);
  };
  const cloudDrift = new CloudDrift(world.terrain);
  /** The cloud shadows' darkness now, for checking it in the browser. */
  const cloudsNow = { drift: cloudDrift, shade: 0 };
  const sun = new Entity('Sun');
  sun.addComponent('light', {
    type: 'directional',
    intensity: 1.6,
    color: new Color(1, 0.95, 0.84),
    castShadows: quality.shadows > 0,
    shadowDistance: 75,
    shadowResolution: quality.shadows || 1024,
    shadowType: SHADOW_PCF3_32F,
    numCascades: 2,
    shadowBias: 0.3,
    normalOffsetBias: 0.05,
  });
  app.root.addChild(sun);
  const post = new PostEffects(app, camera, sun);
  post.setQuality(settings.quality);
  headlightShadows.size = postFor(settings.quality, 0).headlightShadows;
  const moon = new Entity('Moon');
  moon.addComponent('light', { type: 'directional', intensity: 0, color: new Color(0.55, 0.65, 0.95), castShadows: false });
  app.root.addChild(moon);
  const clock = new GameClock();
  // The season first, so a pinned Sunset holds the season's sunset (specs/48-seasons.md).
  clock.season = settings.season;
  clock.setting = settings.time;
  /** Points a directional light's -y axis away from `toward` (the light comes from there). */
  const aim = (light: Entity, toward: { x: number; y: number; z: number }) => {
    const axis = new Vec3(toward.z, 0, -toward.x);
    const angle = (Math.acos(Math.max(-1, Math.min(1, toward.y))) * 180) / Math.PI;
    light.setRotation(axis.length() > 1e-6 ? new Quat().setFromAxisAngle(axis.normalize(), angle) : new Quat());
  };
  // Weather and the bay: waves from the wind, ripples from anything moving in the water, and wakes from boats.
  const weather = new Weather(31);
  weather.setting = settings.weather;
  weather.season = clock.season;
  let weatherHours = 0;
  /** Following the lobby's shared clock last frame. */
  let followingSky = false;
  let waves = waveSet(weather.wind, weather.direction);
  let swell = swellSet(weather.wind);
  // The Pacific: open water west of the Marin Headlands takes the swell.
  const ocean = oceanField(world.terrain, { openSea: pacificEdge });
  const ripples = new Ripples();
  const wakes = new Wakes();
  const depthAt = (x: number, z: number) => world.waterLevel - world.terrain.heightAt(x, z);
  const bay: Sea = { waves, swell, depth: depthAt, exposure: (x, z) => exposureAt(ocean, x, z), wakes };
  game.water = {
    surface: (x, z, t, owner) => world.waterLevel + seaSurface(bay, x, z, t, owner).height + ripples.height(x, z, t),
    ripple: (x, z, strength) => ripples.add(x, z, game.time, strength),
    wake: (owner, x, z, speed, mass) => wakes.trail(owner, x, z, speed, mass, game.time),
    // The wind the sailboat sails on: the way it blows (specs/40-watercraft.md#sailing).
    wind: () => ({ x: Math.cos(weather.direction) * weather.wind, z: Math.sin(weather.direction) * weather.wind }),
  };
  const sealife = town.sealife;
  game.sealife = sealife;
  let sky = skyAt(clock.hour, dayOf(clock.season));
  /** How hard anything falls from the sky, 0–1: rain in summer (as it was), snow and hail in winter. */
  const falling = () => Math.max(weather.rain, weather.snow * 0.7, weather.hail);
  /** Looking through night vision goggles now (specs/16-character.md#night-vision). */
  let seeingNight = false;
  const applySky = () => {
    sky = skyAt(clock.hour, dayOf(clock.season));
    // Haze and rain gray the sky and dim the sun.
    const gray = (c: [number, number, number], k: number): [number, number, number] => {
      const l = (c[0] + c[1] + c[2]) / 3;
      return [c[0] + (l * 0.9 - c[0]) * k, c[1] + (l * 0.92 - c[1]) * k, c[2] + (l * 0.95 - c[2]) * k];
    };
    sky = {
      ...sky,
      horizon: gray(sky.horizon, weather.haze * 0.7),
      ambient: gray(sky.ambient, weather.haze * 0.4).map((v) => v * (1 - falling() * 0.25)) as [number, number, number],
      sunIntensity: sky.sunIntensity * (1 - weather.haze * 0.6),
      skyTint: gray(sky.skyTint, weather.haze * 0.75).map((v) => v * (1 - falling() * 0.3)) as [number, number, number],
    };
    // The island story's storm darkens the sky as it gathers, so the park's lamps stand out.
    // Only by day: a stormy night is dark enough.
    const gathered = Math.min(1, weather.storm / stormRules.gather[1]) * sky.daylight;
    if (gathered > 0) {
      // Darker and bluer, as under heavy cloud.
      const dim = ([r, g, b]: [number, number, number], k: number): [number, number, number] => [r * (1 - k * 1.15), g * (1 - k), b * (1 - k * 0.8)];
      const k = 0.4 * gathered;
      sky = { ...sky, horizon: dim(sky.horizon, k), ambient: dim(sky.ambient, k * 0.6), sunIntensity: sky.sunIntensity * (1 - 0.5 * gathered), skyTint: dim(sky.skyTint, k) };
    }
    // A bright moon through the island story's night, so the dinosaurs can be made out.
    if (clock.override !== null && sky.daylight < 1) {
      const lift = 1 + 0.6 * (1 - sky.daylight);
      sky = { ...sky, ambient: sky.ambient.map((v) => v * lift) as [number, number, number], moonIntensity: sky.moonIntensity * lift };
    }
    if (seeingNight) sky = nightVisionSky(sky);
    document.body.style.setProperty('--nightvision-brightness', nightVisionBrightness(sky.daylight).toFixed(2));
    const d = sky.sunDirection;
    aim(sun, d);
    aim(moon, moonlightDirection(clock.hour, dayOf(clock.season)));
    sun.light!.color = new Color(...sky.sunColor);
    sun.light!.intensity = sky.sunIntensity;
    sun.enabled = sky.sunIntensity > 0.01;
    moon.light!.intensity = sky.moonIntensity;
    moon.enabled = sky.moonIntensity > 0.01;
    app.scene.ambientLight = new Color(...sky.ambient);
    const horizon = new Color(...sky.horizon);
    app.scene.fog.color = horizon;
    camera.camera!.clearColor = horizon;
    setNightGlow(sky.lightsOn, sky.glow);
    post.update(1 - sky.daylight);
  };

  // The Mill Valley Police Department: two officers on duty at its door.
  game.police = police;
  // Pull-overs, chases and the cell at the station (specs/32-wanted.md).
  const wanted = new Wanted(roadsFrom(world), station ? jailCell(station, world, game.layout.vehicles) : null);
  game.wanted = wanted;
  status?.('Building the town…');
  loading?.stage('town');
  await breathe();
  // Parked cars at the curbs and in driveways, kept clear of where things happen.
  const trialStarts = activityMap(world).trials.map((t) => t.start);
  game.parked = parkedCars(world, {
    plants: forest,
    keepClear: [
      ...layout.places.map(({ place }) => ({ x: place.x, z: place.z, r: 30 })),
      ...garageList.map((g) => ({ x: g.x, z: g.z, r: 30 })),
      ...layout.vehicles.map((v) => ({ x: v.x, z: v.z, r: 8 })),
      ...(layout.jetpackRacks ?? []).map((r) => ({ x: r.x, z: r.z, r: 8 })),
      ...trialStarts.map((g) => ({ x: g.x, z: g.z, r: 30 })),
    ],
  });
  const scenery = new WorldRenderer(app, world, forest, quality, parks, furniture, {
    spots: game.parked,
    live: game.parkedLive,
    changed: game.parkedChanged,
  });
  const water = new WaterRenderer(app, world.terrain, quality.detail, ocean);
  const snowfall = new Snowfall(app);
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
    const { creaking, cracking, broke } = iceWatch!.step(dt, weatherHours, on);
    // Cracks run as something heavy starts through thin ice; it shatters as it goes.
    for (const o of cracking) audio.iceCrack(o.id === game.mode || o.id === 'you' ? null : { x: o.x, y: world.waterLevel, z: o.z });
    for (const o of broke) {
      audio.iceBreak(o.id === game.mode || o.id === 'you' ? null : { x: o.x, y: world.waterLevel, z: o.z });
      game.vehicles.find((e) => e.id === o.id)?.physics.body.wake();
    }
    if (creaking.length && elapsed - lastCreak > 2.5) {
      lastCreak = elapsed;
      const near = creaking.includes(game.mode) ? null : on.find((o) => o.id === creaking[0]) ?? null;
      audio.iceCreak(near && { x: near.x, y: world.waterLevel, z: near.z });
    }
    if (broke.length || bayIce!.holes.length !== holes) water.setIce(bayIce);
  };
  const nightSky = new NightSkyRenderer(app);
  nightSky.setReach(quality.view);
  const surfaceEffects = new SurfaceEffects(app);
  const wetness = new Wetness();
  scenery.creekMaterial = water.creeks;
  const sea = new SeaLifeRenderer(app, sealife);
  // Reefs, kelp and the sunken sailboat on the bay floor.
  const t = world.terrain;
  const bounds = { minX: t.minX, minZ: t.minZ, maxX: t.maxX, maxZ: t.maxZ };
  for (const r of reefSpots(world, bounds, 5)) scenery.addProp(r.kind, r.x, r.z, r.yaw);
  // The sailboat sank in Richardson Bay, east of downtown, not out in the Pacific.
  const wreck = wreckSpot(world, { ...bounds, minX: Math.max(bounds.minX, 0) });
  scenery.addProp('wreck', wreck.x, wreck.z, 0.7);
  const signals = new SignalRenderer(app, world, control);
  const animals = new AnimalRenderer(app, wildlife, traffic);
  const dinoActors = town.dinos ? new DinoRenderer(app, town.dinos) : null;
  const gore = new Gore(app, world);
  const horseActors = horses ? new HorseRenderer(app, horses) : null;
  const monsterActors = new MonsterRenderer(app, monsters);
  wildlife.spawnAll(game.active);
  monsters.spawnAll(game.active);
  sealife.spawnAll(game.active);
  applySky();
  scenery.setSky(sky);
  // Barber poles and clothing racks outside the real shops, and garages at the repair shops,
  // tire shops and car dealers, each with a wrench sign (all street furniture, above).
  game.spots = shops;
  game.garages = garageList;
  scenery.prime(new Vec3(layout.start.x, 0, layout.start.z));
  // Player vehicles come and go as cars are taken from traffic.
  const vehicles = new Map<string, PlayerVehicleActor>();
  const syncVehicles = () => {
    for (const e of game.vehicles) {
      // A new coat of paint rebuilds the car's model.
      const actor = vehicles.get(e.id);
      if (actor && (actor.paint !== e.paint || actor.entry !== e)) {
        actor.destroy();
        vehicles.delete(e.id);
      }
      if (!vehicles.has(e.id)) vehicles.set(e.id, new PlayerVehicleActor(app, e));
    }
    for (const [id, actor] of vehicles)
      if (!game.entry(id)) {
        actor.destroy();
        vehicles.delete(id);
      }
  };
  syncVehicles();
  // Your character, from the creator or the shops, saved in the browser.
  let hero = loadHero(storage);
  const walker = new WalkerActor(app, world, hero.look);
  // Playing as a superhero, picked in the menu (specs/37-superheroes.md).
  game.hero = hero.look.suit ?? null;
  /** Goggles come with your clothes, which a superhero's suit replaces. */
  const goggled = () => hero.look.nvg === 'goggles' && !hero.look.suit;
  game.wearGoggles(goggled());
  game.wearSnowshoes(hero.look.boots === 'snowshoes' && !hero.look.suit);
  // The story: missions from the town's people, pickups and discoveries, saved as you go.
  const story = new Story(storyMap(world, layout, game.garages, monsters.options.safe), { storage, monsters });
  story.heroName = hero.name;
  // Activities: time trials, Biscuit, pizza deliveries and photo spots, alongside the story.
  const activities = new Activities(activityMap(world, layout), { storage, route: (a, b) => findRoute(world, a, b, 'drive')?.length ?? null });
  // Fires for Chief Ruiz's engine to put out (specs/42-jobs.md#fires).
  const fires = new Fires();
  game.fires = fires;
  activities.fires = fires;
  const fireActors = new FireRenderer(app, fires);
  const busStops = new BusStopRenderer(app, world, traffic.busStops);
  // Sergeant Ogden's missions, driving their cars on the police's roads (specs/42-jobs.md#the-sergeants-missions).
  const sergeant = new SergeantMissions(wanted.roads, monsters);
  activities.missions = {
    start: (id) => sergeant.start(id, game),
    step: (dt) => sergeant.step(dt, game),
    objective: () => sergeant.objective(),
    stop: () => sergeant.stop(game),
  };
  // Time trial gates are solid while they stand (specs/24-activities.md).
  const gateSolid = propColliders('raceGate');
  const withGates = world.obstacles;
  world.obstacles = (x, z, r) => {
    const out = withGates(x, z, r);
    for (const g of activities.shownGates(game))
      if (Math.hypot(g.x - x, g.z - z) < r + 8) out.push(...placeColliders(gateSolid, g.x, g.z, Math.atan2(-g.dx, -g.dz), world.ground(g.x, g.z, 1e4).y));
    return out;
  };
  // Mesozoic Mountain's story and storm (specs/45-mesozoic-mountain.md#the-story-blackout).
  /** The park's cast with you, for your next pose. */
  let parkCast: NetCast | null = null;
  const park =
    world.mesozoic && town.dinos
      ? new ParkScene(
          app,
          world,
          game,
          town.dinos,
          {
            values: () => (game.shared && lobby.client ? lobby.client.state : null),
            use: (id) => game.shared?.use?.({ on: 'story', id }),
            // The park's cast, each with one player (src/gameplay/park-cast.ts).
            me: () => lobby.client?.id ?? null,
            host: () => !!lobby.client && lobby.client.view?.host === lobby.client.id,
            others: () =>
              remotes.markers().flatMap((m) => {
                const pose = remotes.poseOf(m.id);
                return pose ? [{ id: m.id, x: pose.x, z: pose.z }] : [];
              }),
            ask: (name, value) => lobby.client?.send({ t: 'ask', name, value }),
            cast: (owner) => lobby.client?.casts.get(owner)?.cast ?? null,
            send: (cast) => void (parkCast = cast),
          },
          storage,
        )
      : null;
  if (park) {
    game.onFed = () => park.extras.fedOne();
    game.parkOffer = () => park.offer();
    game.parkAct = () => park.act();
    const withPark = world.obstacles;
    world.obstacles = (x, z, r) => [...withPark(x, z, r), ...park.obstacles(x, z, r)];
  }
  const activityActors = new ActivityRenderer(app, world, activities);
  // A flight challenge's rings, balloons, target and thermals (specs/43-flight-challenges.md).
  const challengeActors = new ChallengeRenderer(app, world, activities);
  // The jet pack's rack, and the pack on it or set down (specs/43-flight-challenges.md#the-jet-pack).
  const jetpackActors = new JetpackRenderer(app, game);
  const winterGear = new WinterGearRenderer(app, game);
  const festive = new FestiveRenderer(app, world, furniture.poles);
  // The festive firs are solid while they stand (winter): their lowest boughs, round the trunk.
  const withFirs = world.obstacles;
  world.obstacles = (x, z, r) => {
    const out = withFirs(x, z, r);
    if (clock.season === 'winter')
      for (const t of festiveRules.trees)
        if (Math.hypot(t.at.x - x, t.at.z - z) < r + t.height) out.push({ x: t.at.x, z: t.at.z, radius: t.height * festiveRules.solid, height: world.terrain.heightAt(t.at.x, t.at.z) + t.height });
    return out;
  };
  // Santa's rescue and the delivery rounds (specs/48-seasons.md#santa).
  const santaDry = (x: number, z: number) => world.terrain.heightAt(x, z) > world.waterLevel + 1 && !world.buildingNear(x, z, 3) && !world.roadAt(x, z);
  // The sleigh lies in the open, with no trees within 20 m and a 40 m run clear ahead of it.
  const santa = new SantaQuest(santaDry, storage, (x, z) => !forest.clutter(x, z, 20) && !forest.clutter(x - 4, z - 30, 12));
  const santaActors = new SantaRenderer(app, world, santa);
  let round: DeliveryRound | null = null;
  /** Target houses for a round: lit ones round the towns, a different set each round. */
  const litHouses = () => world.buildings.flatMap((b, i) => (hasHolidayLights(b, i) ? [{ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, base: b.base }] : []));
  /** The round being flown. */
  let roundDef: RoundDef | null = null;
  // Hal's snowplow routes, worked out the first time he's asked.
  let plowRoutes: PlowRoute[] | null = null;
  let plowTry: PlowTry | null = null;
  const plowBests = loadPlowBests(storage);
  const plowArrows = new PlowArrows(app, world);
  // Birch's ski runs (specs/48-seasons.md#skiing): traced the first time winter comes.
  let skiRuns: SkiRun[] | null = null;
  let skiTry: SkiTry | null = null;
  const skiBests = loadSkiBests(storage);
  const skiActors = new SkiRenderer(app, world);
  const birchAt = world.lookout ? { x: world.lookout.wren.x + 3, z: world.lookout.wren.z + 2 } : null;
  const startRun = () => {
    const runs = skiRuns!.filter((r) => r.points.length);
    // The first run without gold, or round again from the first.
    const run = runs.find((r) => (skiBests[r.id] ?? 0) < 90) ?? runs[0];
    if (!run) return;
    const l = world.launches[run.launch];
    game.travel({ x: run.points[0].x, z: run.points[0].z, yaw: l.yaw });
    const rack = game.gearRacks.findIndex((r) => r.kind === 'skis' && Math.hypot(r.x - l.x, r.z - l.z) < 15);
    if (rack >= 0) game.wearGear(rack);
    skiTry = new SkiTry(run);
    game.message(`Birch: ${run.name}! ${run.gates.length} gates, par ${run.par} s. Lean down the hill, A and D to carve, S to slow. Go!`, 6);
  };
  game.extraAction = () => {
    if (game.mode !== 'foot') return null;
    const w = game.walker;
    if (clock.season === 'winter' && birchAt && skiRuns && !skiTry && Math.hypot(w.x - birchAt.x, w.z - birchAt.z) <= 3)
      return { label: 'Talk to Birch', run: startRun };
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
    const hal = santa.places.hal;
    if (clock.season === 'winter' && !plowTry && Math.hypot(w.x - hal.x, w.z - hal.z) <= santaRules.reach)
      return {
        label: 'Talk to Hal',
        run: () => {
          plowRoutes ??= plowRouteDefs.map((d) => plowRoute(d, world.edges));
          const route = plowRoutes.find((r) => (plowBests[r.id] ?? 0) < 90) ?? plowRoutes[0];
          plowTry = new PlowTry(route);
          game.message(`Hal: ${route.name}! Take the plow and clear those streets. Par is ${Math.round(route.par / 60)} minutes. Follow the orange arrows: they go as you clear them.`, 7);
        },
      };
    // Ready, after sunset: Santa sends you up with the presents, on the next round he has.
    const c = santa.home();
    if (clock.season === 'winter' && santa.progress.step === 'ready' && !round && Math.hypot(w.x - c.x - 3, w.z - c.z - 2) <= santaRules.reach && !skyAt(clock.hour, dayOf(clock.season)).daylight) {
      const def = nextRound(santa.progress);
      return {
        label: `Deliver presents with Santa: ${def.name}`,
        run: () => {
          roundDef = def;
          round = new DeliveryRound(roundTargets(def, litHouses(), santa.progress.rounds), def.time);
          audio.cue('santaLaugh', 0.6);
          audio.cue('bellsShake', 0.5);
          game.message(`Santa: ${def.name}! ${round.targets.length} houses are waiting, marked with stars${def.wind ? ', and a storm is blowing, so drop early' : ''}. Take the sleigh up, and hold Space over them to drop presents!`, 8);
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
  wanted.onBusted = () => {
    activities.quit(game, 'Busted!');
    // Officers who were with you go back to the station.
    police.dismissAll();
  };
  game.story = {
    step: (dt, sim) => {
      story.step(dt, sim);
      activities.step(dt, sim);
    },
    talkable: (sim) => {
      const person = story.talkable(sim),
        giver = activities.talkable(sim);
      return !giver || (person && person.distance <= giver.distance) ? person : giver;
    },
    // A knockout mid-fight wakes you there, and fast travel mid-fight brings your armed car.
    checkpoint: (sim) => story.checkpoint(sim),
    ride: (sim) => story.ride(sim),
  };
  game.onDuty = () => activities.onDuty;
  const storyActors = new StoryRenderer(app, world, story);
  // The game resumes once the mouse is captured (or touch controls are back): resumed here, a
  // refused capture left it running behind the menu.
  const backToGame = () => controls.capture();
  const dialogue = new DialoguePanel(story, game, backToGame);
  const journal = new JournalPanel(story, game, backToGame);
  const pauseFor = (open: () => void) => {
    game.pause();
    controls.release();
    open();
  };
  game.onTalk = (id) =>
    pauseFor(() => {
      if (id in giverNames) {
        const giver = id as GiverId;
        dialogue.showLines(giverNames[giver], activities.conversation(giver, hero.name), (agreed, from) => activities.finishTalk(giver, game, agreed, from));
      } else dialogue.show(id as Parameters<DialoguePanel['show']>[0]);
    });
  // Photos: a small picture of the view, saved in the browser.
  const photoKey = saveKeys.photos.key;
  const loadPhotos = (): Record<string, string> => {
    try {
      const raw = JSON.parse(storage?.getItem(photoKey) ?? '{}');
      const out: Record<string, string> = {};
      for (const [id, v] of Object.entries(raw ?? {}))
        if (typeof v === 'string' && v.startsWith('data:image/') && activities.map.photos.some((p) => p.id === id)) out[id] = v;
      return out;
    } catch {
      return {};
    }
  };
  const snapPhoto = (id: string) =>
    app.once('frameend', () => {
      try {
        const small = document.createElement('canvas');
        small.width = 256;
        small.height = 144;
        const g = small.getContext('2d')!;
        const w = canvas.width,
          h = canvas.height;
        const cw = Math.min(w, (h * 16) / 9),
          ch = (cw * 9) / 16;
        g.drawImage(canvas, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, 256, 144);
        const photos = loadPhotos();
        photos[id] = small.toDataURL('image/jpeg', 0.72);
        storage?.setItem(photoKey, JSON.stringify(photos));
      } catch {
        // No picture this time; the photo still counts.
      }
    });
  // The first visit: how to start, for someone who hasn't begun the story (specs/41-menus.md#the-first-visit).
  const firstRun = document.getElementById('first-run')!;
  firstRun.hidden = !firstVisit(storage, story.progress.step);
  const welcomed = () => {
    welcome(storage);
    firstRun.hidden = true;
  };
  document.getElementById('play')!.addEventListener('click', welcomed);
  for (const button of firstRun.querySelectorAll<HTMLButtonElement>('[data-start]'))
    button.addEventListener('click', () => {
      const start = button.dataset.start;
      welcomed();
      if (start === 'jobs') return document.getElementById('tab-activities')!.click();
      // Exploring: no directions to the story's next step.
      const directions = document.getElementById('directions') as HTMLSelectElement;
      directions.value = start === 'explore' ? 'off' : 'auto';
      directions.dispatchEvent(new Event('input'));
      document.getElementById('play')!.click();
    });
  document.getElementById('new-story')!.addEventListener('click', () => {
    // In co-op the party's story is the host's to restart, for everyone.
    if (story.inParty) {
      const client = lobby.client;
      if (!client?.host) return game.message('Only the host can do that', 2.5);
      if (confirm("Start the party's story over, for everyone?")) client.send({ t: 'restart' });
      return;
    }
    if (confirm('Start the story over? Your missions and items start again; your discoveries and golden acorns stay.')) story.reset();
  });
  /**
   * In the creator you see yourself out of costume; otherwise in your hero's suit, or with your
   * night vision goggles where they are. Their view is off while the creator shows you.
   */
  const dress = () => {
    const { suit: _suit, ...plain } = hero.look;
    walker.setLook(creator.open ? plain : game.nightVision ? { ...hero.look, nvgDown: true } : hero.look);
    const seeing = game.nightVision && !creator.open;
    if (seeing === seeingNight) return;
    seeingNight = seeing;
    document.body.classList.toggle('nightvision', seeing);
    applySky();
    scenery.setSky(sky);
  };
  /** Your character changed: kept, shown, saved and shared. */
  const heroChanged = (changed: Hero) => {
    hero = changed;
    story.heroName = hero.name;
    game.hero = hero.look.suit ?? null;
    game.wearGoggles(goggled());
    game.wearSnowshoes(hero.look.boots === 'snowshoes' && !hero.look.suit);
    dress();
    saveHero(storage, hero);
    lobby.lookChanged();
  };
  // Say how to use goggles once you've put them on.
  let hadGoggles = game.goggles;
  const creator = new Creator(
    hero,
    // The creator edits your own look; your hero choice stays.
    (changed) => heroChanged({ ...changed, look: { ...changed.look, ...(game.hero ? { suit: game.hero } : {}) } }),
    (resume) => {
      dress();
      if (game.goggles && !hadGoggles) game.message('Press N for night vision', 6);
      hadGoggles = game.goggles;
      if (resume) controls.capture();
    },
  );
  new HeroPicker(game.hero, (suit) => {
    const { suit: _old, ...look } = hero.look;
    heroChanged({ ...hero, look: suit ? { ...look, suit } : look });
  });
  document.getElementById('character')!.addEventListener('click', () => {
    // In a vehicle, show your character standing at the driver's door.
    const c = game.current;
    if (c) {
      const door = game.entryPoint(c.id, -1);
      Object.assign(game.walker, { x: door.x, z: door.z, y: world.ground(door.x, door.z, door.y + 1).y, yaw: c.physics.body.yaw + Math.PI / 2 });
    }
    creator.show('all', 'Your character', false);
    dress();
  });
  const garage = new GaragePanel(
    (change) => {
      const c = game.current;
      if (c) game.fit(c, change);
    },
    () => {
      // New paint or fittings on your car are remembered.
      if (game.mode === layout.yours) rememberCar();
      controls.capture();
    },
    () => {
      if (game.makeMine()) rememberCar();
    },
  );
  game.onGarage = (g, e) => {
    const spec = e.spec;
    garage.show(
      g.name || 'Garage',
      e.loadout,
      e.paint ?? (spec.kind === 'car' ? spec.paint : undefined),
      spec.kind === 'car' && Boolean(spec.bike),
      story.unlockedPaints(),
      e.id === layout.yours,
      takesTires(spec) ? e.physics.tires : null,
    );
    game.pause();
    controls.release();
  };
  game.onVisit = (spot) => {
    creator.show(spot.kind === 'barber' ? 'hair' : 'clothes', spot.kind === 'barber' ? `Haircut at ${shopTitle(spot)}` : `Clothes at ${shopTitle(spot)}`, true);
    dress();
    game.pause();
    controls.release();
  };
  loading?.stage('people');
  await breathe();
  const npcs = new NpcRenderer(app, traffic, traffic.air);
  const groundShadows = new GroundShadows(app, world);
  // The story's people and the job givers stand still: their shadows' spots, found once.
  const standingPeople = [...characterIds.map((id) => story.map.characters[id]), ...giverIds.map((id) => activities.map[id])];
  animals.hands = (id) => npcs.handOf(id);
  // Townspeople and story characters notice you on foot; story characters gesture as you talk.
  // Every player on foot (you and the others), so each notices the nearest and every screen agrees.
  const heroOnFoot = () => (game.mode === 'foot' && !game.walker.tumble ? game.walker : null);
  const playersOnFoot = () => {
    const out: { x: number; y: number; z: number }[] = [];
    const me = heroOnFoot();
    if (me) out.push(me);
    for (const m of remotes.markers()) {
      const pose = remotes.poseOf(m.id);
      if (pose?.k === 'foot' && pose.tq === null) out.push({ x: pose.x, y: pose.y, z: pose.z });
    }
    return out;
  };
  npcs.players = playersOnFoot;
  storyActors.players = playersOnFoot;
  storyActors.talking = () => dialogue.speaking();
  const officers = new OfficerRenderer(app, police);
  const jail = wanted.cell ? new JailRenderer(app, wanted.cell, world.ground(wanted.cell.x, wanted.cell.z, 1e4).y, wanted) : null;
  const rig = new CameraRig(camera, world);
  const speedLines = document.getElementById('speedlines')!;
  // Rain on the glass, looking out of a closed car or a cockpit.
  const windshield = new WindshieldView(document.getElementById('hud')!);
  let shownLines = 0;
  // Less motion asked for in the browser or system settings: no camera shake.
  rig.shake.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** How far `at` is from the camera, for how hard a blast shakes it. */
  const fromEye = (at: { x: number; y: number; z: number }) => {
    const e = camera.getPosition();
    return Math.hypot(at.x - e.x, at.y - e.y, at.z - e.z);
  };
  const extraKeys: Record<string, () => void> = {};
  // Emotes (specs/31-multiplayer.md#emotes): Z opens the picker and 1–4 picks; touch menus send Emote:<name>.
  const emoting = new Emotes();
  const emote = (kind: Emote) => {
    if (game.mode !== 'foot' || game.helpless) return;
    game.selectWeapon(null);
    emoting.play(kind);
    game.message('', 0);
  };
  extraKeys.KeyZ = () => {
    if (game.mode !== 'foot' || game.helpless) return;
    emoting.open();
    game.message(Emotes.menuText(), emoteRules.menu);
  };
  for (const e of emotes) extraKeys['Emote:' + e] = () => emote(e);
  const controls = bindControls(canvas, game, extraKeys, (code) => {
    const n = /^Digit([1-4])$/.exec(code);
    if (!n || !emoting.picking) return false;
    emote(emotes[Number(n[1]) - 1]);
    return true;
  });
  const { keys, stepped } = controls;
  const projected = new Vec3();
  const hud = createHud(game, world, () => clock.hour, (x, y, z) => {
    const cam = camera.camera!;
    // Points behind the camera project mirrored; report them with a negative depth.
    const toPoint = new Vec3(x, y, z).sub(camera.getPosition());
    if (toPoint.dot(camera.forward) <= 0) return null;
    cam.worldToScreen(new Vec3(x, y, z), projected);
    return { x: projected.x, y: projected.y, z: 1 };
  });

  extraKeys.Tab = () => hud.toggleMap();
  extraKeys.KeyP = () => {
    if (game.paused) return;
    const eye = camera.getPosition(),
      ahead = camera.forward;
    // On Mesozoic Mountain, a dinosaur in front of you comes first.
    if (park?.photo({ x: eye.x, z: eye.z }, { x: ahead.x, z: ahead.z })) return;
    const spot = activities.snap(game, { x: eye.x, z: eye.z, dx: ahead.x, dz: ahead.z });
    if (spot) snapPhoto(spot.id);
  };
  extraKeys.KeyX = () => {
    if (!activities.running && park?.quit()) return;
    activities.quit(game, 'Activity ended');
  };
  // R in a car races the time trial again (on foot it reloads, in input.ts).
  extraKeys.KeyR = () => {
    // A capsized boat turns back upright (specs/40-watercraft.md#riding).
    // So does a car on its side or roof (specs/04-driving-physics.md).
    if (!game.paused && !game.rightBoat() && !game.rightCar()) activities.retry(game);
  };
  hud.retry = () => !activities.running && activities.canRetry(game);
  // A flight challenge's results card, while it shows (specs/43-flight-challenges.md#scoring).
  const card = document.getElementById('challenge-card')!;
  let cardFor: object | null = null;
  const showCard = () => {
    const r = activities.result;
    card.hidden = !r;
    if (!r || cardFor === r) return;
    cardFor = r;
    const { ended, course } = r;
    const medal = ended.medal ? ended.medal[0].toUpperCase() + ended.medal.slice(1) : 'No medal';
    const reason = { landed: 'Landed', crashed: course.craft === 'speedboat' ? 'Capsized' : 'Crashed', climbed: 'Climbed', time: 'Out of time', finished: 'Finished', delivered: 'Delivered' }[ended.reason];
    card.querySelector('.title')!.textContent = `${course.name} · ${reason}`;
    const parts = card.querySelector('.parts')!;
    const rows: [string, number, number][] = [
      [course.craft === 'speedboat' ? 'Gates' : 'Rings', ended.parts.rings, course.parts.rings],
      ['Sugar', ended.parts.sugar, course.parts.sugar ?? 0],
      ['Balloons', ended.parts.balloons, course.parts.balloons],
      ['Climb', ended.parts.climb, course.parts.climb],
      ['Time', ended.parts.time, course.parts.time],
      ['Landing', ended.parts.landing, course.parts.landing],
    ];
    parts.replaceChildren(
      ...rows
        .filter(([, , of]) => of > 0)
        .map(([name, got, of]) => {
          const li = document.createElement('li');
          const a = document.createElement('span'),
            b = document.createElement('span');
          a.textContent = name;
          b.textContent = `${got} / ${of}`;
          li.append(a, b);
          return li;
        }),
    );
    const total = card.querySelector('.total')!;
    total.textContent = `${ended.total} points · ${medal}`;
    total.className = `total ${ended.medal ?? ''}`;
    card.querySelector('.compare')!.textContent = `${r.compare.replace(/^ · /, '')}${r.compare ? ' · ' : ''}R to ${course.craft === 'speedboat' ? 'go' : 'fly'} again`;
  };
  journal.extras = () => {
    const photos = loadPhotos();
    return {
      ...activities.journal(),
      album: activities.map.photos.filter((p) => activities.progress.photos.includes(p.id)).map((p) => ({ name: `${p.subject.name} from ${p.name}`, image: photos[p.id] ?? null })),
      ...(park ? park.extras.lines() : { guide: [], jobs: [] }),
    };
  };
  // B: a pilot's ramp, or on foot the binoculars.
  extraKeys.KeyB = () => (game.current ? game.toggleRamp() : game.toggleBinoculars());
  extraKeys.KeyL = () => game.toggleSiren();
  extraKeys.KeyN = () => {
    game.toggleNightVision();
    dress();
  };
  extraKeys.KeyG = () => game.toggleGear();
  extraKeys.KeyK = () => game.toggleGunner();
  extraKeys.KeyJ = () => {
    if (!game.paused) pauseFor(() => journal.show());
  };
  /** The next gate on a ski run, or its finish; or the nearest street left to plow. */
  const skiObjective = () => {
    if (plowTry) {
      const at = game.active;
      const p = plowTry.next(at, (x, z) => !!plowed.at(x, z));
      return p ? { text: `${plowTry.route.name}: ${Math.round(plowTry.cleared * 100)}% cleared`, target: { x: p.x, z: p.z, label: 'Plow here' } } : null;
    }
    if (!skiTry) return null;
    const g = skiTry.run.gates[skiTry.next] ?? skiTry.run.points[skiTry.run.points.length - 1];
    return { text: `${skiTry.run.name}: gate ${Math.min(skiTry.next + 1, skiTry.run.gates.length)} of ${skiTry.run.gates.length}`, target: { x: g.x, z: g.z, label: skiTry.next < skiTry.run.gates.length ? 'Gate' : 'Finish' } };
  };
  const goal = () =>
    wanted.objective() ??
    (game.plane && !activities.flying() ? null : (skiObjective() ?? activities.objective(game) ?? park?.objective() ?? santa.objective(clock.season) ?? story.objective(game)));
  hud.motion = () => park?.motion() ?? [];
  hud.speech = () => park?.speech() ?? null;
  // Who rides with you, unseen inside (specs/08-player-and-carjacking.md#whos-aboard).
  hud.aboard = () =>
    game.mode === 'foot'
      ? []
      : [
          ...activities.passengers(game),
          ...police.recruits().filter((o) => o.riding).map((o) => ({ name: o.name, color: '#8fd0ff' })),
          ...(park?.passengers() ?? []),
        ];
  hud.objective = goal;
  hud.dropReady = () => activities.canDrop(game);
  // The police station on the maps, beside the activities.
  const stationMark = station ? [{ x: station.x, z: station.z, kind: 'police' as const, done: false }] : [];
  hud.places = () => [...activities.places(), ...stationMark];
  hud.people = () => Object.entries(story.map.characters).map(([id, c]) => ({ x: c.x, z: c.z, news: story.hasNews(id as Parameters<Story['hasNews']>[0]) }));
  hud.threats = () => monsters.monsters.filter((m) => m.state !== 'defeated');
  // Sound starts with the Play click, since browsers only allow audio after one.
  const audio = new SoundSystem();
  audio.volume = settings.volume;
  document.getElementById('play')!.addEventListener('click', () => audio.start());
  document.addEventListener('visibilitychange', () => audio.hidden(document.hidden));
  // With the LAN server, Join game opens the lobby; its Enter game starts the game as Play does.
  const enterGame = (pointerType: string | undefined) => {
    audio.start();
    controls.play(pointerType);
  };
  const chatBar = new ChatBar((text) => lobby.client?.send({ t: 'chat', text }));
  const lobby = new LobbyPanel(storage, () => hero.name, enterGame, {
    look: () => hero.look,
    sky: () => ({ time: settings.time, weather: settings.weather, season: settings.season, hour: clock.base, hours: weatherHours }),
    chat: (line) => chatBar.add(line),
    goTo: (id, pointerType) => {
      const p = remotes.poseOf(id);
      if (p) {
        // 3 m behind them, facing their way, on the ground or the water's surface under them.
        const x = p.x + Math.sin(p.yaw) * 3,
          z = p.z + Math.cos(p.yaw) * 3;
        const from = { x: game.walker.x, z: game.walker.z };
        game.travel({ x, z, yaw: p.yaw });
        if (game.walker.x !== from.x || game.walker.z !== from.z) {
          const surface = game.water?.surface(x, z, game.time);
          if (surface !== undefined && surface > game.walker.y) game.walker.y = surface;
          lobby.client?.send({ t: 'went', to: id });
        }
      }
      enterGame(pointerType);
    },
  });
  void lobby.probe();
  // The town's vehicles others drive are theirs: the copy here goes until they leave it, where they left it.
  const leftAt = new Map<string, string>();
  const applyClaims = (client: LobbyClient | null) => {
    const me = client?.status === 'open' ? client.id : null;
    const list = me ? (client!.view?.vehicles ?? []) : [];
    const listed = new Set<string>();
    // Those the server keeps somewhere or damaged stay as it says (docs/object-model-design.md).
    game.recorded.clear();
    for (const v of list) {
      // A player's own vehicle: theirs to keep (src/engine/remote-players.ts draws others').
      if (v.own !== undefined) continue;
      listed.add(v.id);
      if (!v.by && (v.at || v.dm)) game.recorded.add(v.id);
      if (!v.by && v.dm) game.applyRecord(v.id, v.dm);
      if (v.by && v.by !== me) {
        if (!game.isElsewhere(v.id)) game.driveElsewhere(v.id);
        leftAt.delete(v.id);
      } else if (!v.by) {
        const key = v.at ? v.at.join(',') : '';
        if (game.isElsewhere(v.id) || leftAt.get(v.id) !== key) {
          game.leftElsewhere(v.id, v.at);
          leftAt.set(v.id, key);
        }
      }
    }
    // Out of the lobby (or forgotten by it): everything set aside comes back.
    for (const e of game.allVehicleIds()) if (!listed.has(e) && game.isElsewhere(e)) game.leftElsewhere(e);
  };
  let wrecksSent = -Infinity;
  const sendWrecks = (client: LobbyClient | null) => {
    if (!game.wrecked.size || game.time - wrecksSent < 0.25) return;
    wrecksSent = game.time;
    if (client?.status === 'open')
      for (const id of game.wrecked) {
        const e = game.entry(id);
        if (!e) continue;
        const dm = { cd: Math.round(e.condition), ...(e.burning !== undefined ? { fi: 1 as const } : {}), ...(e.burnt ? { bt: 1 as const } : {}) };
        if (!game.isOwnVehicle(e)) {
          client.send({ t: 'wreck', vid: id, ...dm });
          continue;
        }
        // A car of your own, left standing and hit: where it stands now too (its model's origin
        // and rotation), told again while it's still moving.
        const b = e.physics.body;
        const o = b.position.add(b.up.scale(-e.physics.cgHeight));
        const r2 = (v: number) => Math.round(v * 100) / 100;
        const r4 = (v: number) => Math.round(v * 10000) / 10000;
        client.send({ t: 'wreck', vid: id, ...dm, ow: 1, at: [r2(o.x), r2(o.y), r2(o.z), r4(b.orientation.x), r4(b.orientation.y), r4(b.orientation.z), r4(b.orientation.w)] });
      }
    const moving = [...game.wrecked].filter((id) => {
      const e = game.entry(id);
      return !!e && game.isOwnVehicle(e) && e.physics.body.velocity.length() > 0.2;
    });
    game.wrecked.clear();
    for (const id of moving) game.wrecked.add(id);
  };
  // In the lobby, the server runs the town: this device mirrors it (src/net/shared-town.ts).
  const sharedTown = new SharedTown({ traffic, wildlife, monsters, police, dinos: town.dinos, sealife, horses }, () => lobby.client, game);
  const syncSharedTown = () => {
    const client = lobby.client;
    if (client) {
      client.onEffects ??= (list) => {
        sharedTown.apply(list);
        for (const e of list) {
          if (e.k === 'shot') matchPlay.shot(e.by, e.n, e.push, e.w);
          // A friend is helping you up (specs/31-multiplayer.md#helping-each-other-up).
          if (e.k === 'help') game.helpUp?.helped(client.view?.players.find((p) => p.id === e.by)?.name ?? 'A friend', { x: e.at[0], z: e.at[1] });
        }
      };
      client.onTook ??= (id, car) => sharedTown.took(id, car);
    }
    applyClaims(client);
    // Town vehicles damaged here while they stood idle: the server keeps the worst anyone saw.
    sendWrecks(client);
    staleBanner.hidden = !client?.stale;
    const sharing = !!client?.sharedTown;
    if (sharing === !!game.shared) return;
    sharedTown.clear();
    if (sharing) {
      game.shared = sharedTown;
      game.npcs = sharedTown;
    } else {
      // Back to this device's own town.
      game.shared = undefined;
      game.npcs = settings.traffic ? traffic : undefined;
      if (settings.traffic) traffic.spawnAll(game.active, 25, 700);
    }
  };
  const remotes = new RemotePlayers(app, world, () => lobby.client, (x, y, z) => {
    const cam = camera.camera!;
    const toPoint = new Vec3(x, y, z).sub(camera.getPosition());
    if (toPoint.dot(camera.forward) <= 0) return null;
    const screen = cam.worldToScreen(new Vec3(x, y, z), new Vec3());
    return { x: screen.x, y: screen.y };
  });
  hud.players = () => remotes.markers();
  // Where something in the shared town holds a player (specs/31-multiplayer.md#held-players), yours or another's.
  game.grips = (on, id) => (game.shared ? sharedTown.grip(on, id) : on === 'dino' ? (town.dinos?.grip(id) ?? null) : null);
  remotes.grips = game.grips;
  remotes.onBitten = (p, look) => {
    if (game.gore) gore.bite({ x: p.x, y: p.y, z: p.z, yaw: p.yaw }, p.bt === 2 ? look : null);
  };
  remotes.horses = horses;
  remotes.saddle = (id) => horseActors?.saddle(id) ?? null;
  // Other players' vehicles are solid where they're drawn; not the one you ride in.
  // Other players' vehicles, and the police cars chasing them, are solid where they're drawn.
  game.others = { obstacles: (x, z, r) => [...remotes.obstacles(x, z, r, game.mode === 'passenger' ? game.passenger?.driver : undefined), ...othersFx.obstacles(x, z, r)] };
  // A page older than the game the Mac serves says so, with a reload.
  const staleBanner = document.getElementById('stale-build')!;
  staleBanner.querySelector('button')!.addEventListener('click', () => location.reload());

  // Deathmatch and capture the flag (specs/31-multiplayer.md#matches): the server keeps the
  // score and the flags; this device plays its part.
  const matchPlay = new MatchPlay(game, (m) => lobby.client?.send(m), () => remotes.markers());
  // Co-op: a knockout waits for a friend, and friends lying down can be helped up (specs/31-multiplayer.md#helping-each-other-up).
  const inCoop = () => {
    const v = lobby.client?.status === 'open' ? lobby.client.view : null;
    return !!v?.playing && v.mode === 'coop';
  };
  game.helpUp = new HelpUp(
    game,
    (to) => lobby.client?.send({ t: 'help', to }),
    () => (inCoop() ? remotes.downed() : []),
    () => inCoop() && remotes.markers().length > 0,
  );
  const flagMarkers = new FlagMarkers(app);
  const arenas = new Map<ArenaId, ArenaGeometry>();
  const arenaOf = (id: ArenaId) => {
    let a = arenas.get(id);
    if (!a) arenas.set(id, (a = arenaGeometry(world, id)));
    return a;
  };
  /** The match on now, as the lobby has it. */
  const currentMatch = () => {
    const client = lobby.client;
    // Through a blip too: ending the match here and starting it again would respawn you healed.
    const v = client?.status === 'open' || client?.reconnecting ? client.view : null;
    return v?.playing && v.match ? { client: client!, view: v, match: v.match } : null;
  };
  /** Where player `id` is drawn: you, or another player. */
  const playerAt = (id: string) => {
    if (id === lobby.client?.id) return game.active;
    return remotes.poseOf(id);
  };
  const flagsNow = () => {
    const m = currentMatch();
    return m ? FlagMarkers.where(m.match, arenaOf(m.match.arena), playerAt) : null;
  };
  hud.arena = () => {
    const m = currentMatch();
    if (!m) return null;
    const a = arenaOf(m.match.arena);
    const where = flagsNow();
    const flags = where ? (['red', 'blue'] as const).flatMap((t) => (where[t] ? [{ x: where[t]!.x, z: where[t]!.z, color: presenceRules.teamColors[t] }] : [])) : [];
    return { x: a.center.x, z: a.center.z, radius: a.radius, flags };
  };
  const scoreboard = document.getElementById('scoreboard')!;
  let scoreText = '';
  /** Starts and ends this device's part in a match, and keeps the scoreboard. */
  const syncMatch = () => {
    const m = currentMatch();
    const on = !!m && !m.match.over;
    if (on && !matchPlay.active) {
      const client = m!.client;
      const team = m!.match.mode === 'ctf' ? (m!.view.players.find((p) => p.id === client.id)?.team ?? null) : null;
      matchPlay.start(arenaOf(m!.match.arena), team);
      game.rivals = {
        targets: (x, z, range) =>
          remotes.rivalTargets(x, z, range, (to, n, push, w) => {
            const hit = pvpHit(game, n, w);
            client.pvp(to, hit.n, [push.x, push.z], hit.w);
          }),
      };
    } else if (!on && matchPlay.active) {
      matchPlay.end();
      game.rivals = undefined;
    }
    document.body.classList.toggle('in-match', !!m);
    scoreboard.hidden = !m;
    if (!m) return;
    const { match, view, client } = m;
    const left = Math.max(0, Math.ceil(match.endsAt - client.serverNow()));
    const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const name = (id: string) => view.players.find((p) => p.id === id)?.name ?? 'Someone';
    let score: [string, string][] = [];
    let flags = '';
    if (match.mode === 'ctf') {
      score = [
        [`Red ${match.score.red ?? 0}`, 'red'],
        ['–', ''],
        [`${match.score.blue ?? 0} Blue`, 'blue'],
      ];
      const said = (t: 'red' | 'blue') => {
        const f = match.flags![t];
        return f.at === 'home' ? 'home' : f.at === 'dropped' ? 'dropped' : `with ${name(f.by)}`;
      };
      flags = `Red flag ${said('red')} · Blue flag ${said('blue')}`;
    } else {
      const ranked = Object.entries(match.score).sort((a, b) => b[1] - a[1]);
      const top = ranked.slice(0, 3);
      score = top.map(([id, n]) => [`${name(id)} ${n}`, '']);
      if (client.id && !top.some(([id]) => id === client.id)) score.push([`You ${match.score[client.id] ?? 0}`, '']);
      if (!score.length) score = [['No knockouts yet', '']];
    }
    const text = JSON.stringify([clock, score, flags, match.over?.text ?? '']);
    if (text === scoreText) return;
    scoreText = text;
    (scoreboard.querySelector('.clock') as HTMLElement).textContent = clock;
    const s = scoreboard.querySelector('.score') as HTMLElement;
    s.replaceChildren(
      ...score.map(([t, team], i) => {
        const b = document.createElement('b');
        b.textContent = (i && match.mode !== 'ctf' ? ' · ' : ' ') + t;
        if (team) b.className = team;
        return b;
      }),
    );
    (scoreboard.querySelector('.flags') as HTMLElement).textContent = flags;
    (scoreboard.querySelector('.result') as HTMLElement).textContent = match.over?.text ?? '';
  };
  // Co-op (specs/31-multiplayer.md#co-op): the party's story, shared through the server.
  let lastParty: unknown;
  const syncParty = () => {
    const client = lobby.client;
    const v = client?.status === 'open' ? client.view : null;
    const party = v?.playing && v.mode === 'coop' ? v.party : undefined;
    if (party && client) {
      if (!story.inParty) story.joinParty(party.progress, { send: (p) => client.send({ t: 'story', p }), takeGoo: (id) => client.send({ t: 'goo', id }) });
      // Santa's rescue is the party's too (specs/48-seasons.md#santa).
      if (!santa.inParty) santa.joinParty(party.progress.santa, { send: (s) => client.send({ t: 'santa', s }) });
      if (party === lastParty) return;
      lastParty = party;
      // With the shared town, the server runs the story's monsters.
      const world = client.sharedTown ? (party.world ?? { wave: false, left: 0, nest: null, goo: [] }) : null;
      if (story.partyUpdate(party.progress, world)) game.message(`New mission: ${story.objective(game).text}`, 4);
      const rescue = santa.partyUpdate(party.progress.santa);
      if (rescue && clock.season === 'winter') game.message(rescue, 4);
    } else if (story.inParty || santa.inParty) {
      story.leaveParty();
      santa.leaveParty();
      lastParty = undefined;
    }
  };
  /** Each other player your vehicle runs into, at most once a second each. */
  const runOver = new Map<string, number>();
  const hitWithVehicle = () => {
    const e = game.current;
    const client = lobby.client;
    if (!matchPlay.active || !e || !client) return;
    const speed = Math.abs(e.physics.speed);
    if (speed <= 4) return;
    const v = e.physics.body.velocity;
    const circles = e.physics.footprint();
    for (const o of remotes.onFoot()) {
      if (elapsed - (runOver.get(o.id) ?? -Infinity) < 1) continue;
      if (!circles.some((c) => Math.hypot(c.x - o.x, c.z - o.z) < c.radius + 0.4 && o.y < c.y1 && o.y + 1.8 > c.y0)) continue;
      runOver.set(o.id, elapsed);
      client.send({ t: 'hit', to: o.id, on: 'player', n: Math.min(200, Math.round(12 * (speed - 4))), push: [clamp(v.x, -50, 50), clamp(v.z, -50, 50)], w: 'runover' });
    }
  };
  // Riding along in others' vehicles, and others riding in yours.
  game.rides = remotes;
  remotes.own = () => {
    const c = game.current;
    const v = c && vehicles.get(c.id);
    return c && v ? { root: v.entity, built: v.built, model: c.model, speed: c.physics.speed } : null;
  };
  remotes.onBoard = (name) => game.message(`${name} hopped in`);
  // Touch controls, like Minecraft on the iPad: shown while playing with touch.
  const touchControls = new TouchControls(game, controls, {
    lobby: () => lobby.client?.status === 'open',
    usable: () => document.getElementById('prompt')!.textContent!.startsWith('Use ·'),
    retry: () => activities.canRetry(game),
    drop: () => activities.canDrop(game),
  });
  hud.touch = () => document.body.classList.contains('touch-play');
  const openChat = () => {
    if (lobby.client?.status === 'open') chatBar.show();
  };
  extraKeys.Enter = openChat;
  extraKeys.NumpadEnter = openChat;
  extraKeys.KeyT = openChat;
  let poseTime = 0;
  let lastGear: boolean | undefined,
    lastGearHorn = -Infinity;
  const drawnVehicle = (id: string) => {
    const v = vehicles.get(id);
    return v ? { position: v.entity.getPosition(), rotation: v.entity.getRotation() } : null;
  };
  extraKeys.KeyH = () => {
    const spec = game.current?.spec;
    if (!game.car) return;
    const bell = spec?.kind === 'car' && spec.bike === 'bicycle';
    audio.honk(bell);
    if (lobby.client?.status === 'open') sentFx.honk(bell);
    // A horn sends the island's raptors and compys running.
    if (!bell) {
      if (game.shared) lobby.client?.townEvent({ k: 'alarm', x: game.active.x, z: game.active.z, r: 30 });
      else town.dinos?.scare(game.active.x, game.active.z);
    }
  };
  // Brooding Benevolent Billionaire calls the Nightcar, Webshot the Webcar (specs/37-superheroes.md).
  extraKeys.KeyF = () => {
    // A crate out of the C-130's open ramp on a cargo drop (specs/42-jobs.md#cargo-drops).
    if (activities.drop(game)) return;
    if (game.callCar()) audio.honk();
  };
  extraKeys.KeyM = () => {
    audio.muted = !audio.muted;
  };
  // Weapons: shots and swings become tracers, puffs and sounds; the hero holds the weapon.
  const effects = new Effects(app);
  // In the lobby, what you fire and set off goes out with your pose, and others' plays here
  // (specs/31-multiplayer.md#what-everyone-sees-and-hears).
  const sentFx = new FxOutbox();
  const othersFx = new RemoteFx(app, world, () => lobby.client, effects, audio, (id) => remotes.poseOf(id), (id, a) => remotes.act(id, a));
  othersFx.onBlast = (at, big) => rig.shake.blast(fromEye(at), big);
  othersFx.dented = (id, d) => remotes.dent(id, d);
  // Other players' chasing cruisers can be hit: each hit goes to the player whose device drives them.
  const copHit: CopHit = (owner, vid, n, push) => lobby.client?.cop(owner, vid, n, [push.x, push.z]);
  othersFx.onEscortHit = copHit;
  // Their cars left standing too, without it being an offense: each hit goes to its owner.
  const carHit: CopHit = (owner, vid, n, push) => lobby.client?.car(owner, vid, n, [push.x, push.z]);
  remotes.onLeftHit = carHit;
  game.escorts = {
    targets: (x, z, range) => [...escortTargets(othersFx.drawnEscorts(), x, z, range, copHit), ...escortTargets(remotes.leftDrawn(), x, z, range, carHit, false)],
    blast: (point, power) => {
      escortBlast(remotes.leftDrawn(), point, power, carHit);
      return escortBlast(othersFx.drawnEscorts(), point, power, copHit);
    },
  };
  /** The dents of the vehicle you drive that others have been sent. */
  let sentDents: { entry: object; count: number } | null = null;
  let wasAirborne = false,
    lastVy = 0;
  let lastShot = -Infinity,
    lastSwing = -Infinity,
    wasReloading = false;
  let lastPunch: { hand: 'left' | 'right'; at: number } | null = null;
  let lastSlash: { move: 'swipe' | 'jab'; hand: 'left' | 'right'; at: number } | null = null;
  // Webshot's webs (specs/37-superheroes.md): cocoons, webbed cars, swing lines and strands.
  const webs = new WebActors(app);
  let lastWeb: { at: number; pitch: number } | null = null;
  let lastBeam = -Infinity;
  const fireworks = () => {
    const fired = new Set<string>();
    const sharing = lobby.client?.status === 'open';
    for (const shot of game.shots) {
      if (shot.weapon === 'web') {
        // A web from Webshot's hand: a strand for a moment, his arm out, and a thwip.
        webs.shot({ from: walker.rightHand(), to: shot.to });
        lastWeb = { at: elapsed, pitch: game.lookPitch };
        audio.swing(shot.hit !== null && shot.hit !== 'world');
        continue;
      }
      if (shot.weapon === 'wingblade' || shot.weapon === 'grapple') {
        // A wingblade thrown, or the grappling gun's line firing out.
        audio.swing(false);
        if (shot.weapon === 'grapple') audio.click();
        lastWeb = { at: elapsed, pitch: game.lookPitch };
        continue;
      }
      if (shot.weapon === 'blaster') {
        // From Steelsuit's palm, his arm thrown out after it.
        effects.shot({ ...shot, from: walker.rightHand() });
        lastWeb = { at: elapsed, pitch: game.lookPitch };
        audio.blaster();
        continue;
      }
      // The fire engine's water: a stream of droplets arcing out, splashing where it lands.
      if (shot.weapon === 'water') {
        effects.water(shot.from, shot.to, shot.time ?? 0.7);
        continue;
      }
      // A hand gun's flash starts at its drawn muzzle (in first person the hero isn't drawn).
      const muzzle = shot.weapon === 'pistol' || shot.weapon === 'shotgun' || shot.weapon === 'rifle' || shot.weapon === 'rpg' ? walker.muzzle() : null;
      effects.shot(muzzle ? { ...shot, from: muzzle } : shot);
      if (sharing) sentFx.shot(muzzle ? { ...shot, from: muzzle } : shot);
      if (shot.weapon !== 'bat' && !fired.has(shot.weapon)) {
        fired.add(shot.weapon);
        // The tank's cannon jolts the view as it fires.
        if (shot.weapon === 'cannon') rig.shake.blast(shakeRules.smallReach * 0.4, false);
        audio.gunshot(shot.weapon === 'howitzer' ? 'cannon' : shot.weapon);
        if (shot.weapon === 'vulcan') lastVulcan = elapsed;
        lastShot = elapsed;
      }
      // Then where the bullet strikes (specs/10-sound.md#impacts): metal, flesh, or the world.
      if (shot.hit && shot.weapon !== 'bat' && shot.weapon !== 'rpg')
        audio.impact(shot.hit === 'car' || shot.hit === 'vehicle' ? 'metal' : shot.hit === 'world' ? 'world' : 'flesh', shot.to);
    }
    game.shots.length = 0;
    // Your recruits' pistols at monsters (specs/29-police.md#recruits).
    for (const s of police.shots) {
      effects.shot({ weapon: 'pistol', from: s.from, to: s.to, hit: s.hit });
      audio.shotAt('pistol', s.from);
      officers.fired(s.by);
    }
    police.shots.length = 0;
    // Officer Brooks' tranquilizer darts on Mesozoic Mountain.
    for (const s of park?.shots ?? []) {
      effects.shot({ weapon: 'pistol', from: s.from, to: s.to, hit: s.hit ? 'monster' : 'world' });
      audio.shotAt('pistol', s.from);
    }
    if (park) park.shots.length = 0;
    // Rockets in flight, their bursts, and an empty mount's click.
    effects.rockets([...game.rockets, ...othersFx.rockets()], 1 / 60);
    for (const b of game.blasts) {
      if (sharing) sentFx.blast(b);
      rig.shake.blast(fromEye(b.at), Boolean(b.big || b.shell));
      if (b.big || b.shell) effects.explosion(b.at);
      else effects.blast(b.at);
      audio.boom(b.at, b.big, b.shell);
    }
    game.blasts.length = 0;
    // Mr. Hangreen's pounds, his own and other players': dust rolling out and a deep boom.
    for (const p of [...game.pounds, ...remotes.pounds.map((q) => ({ ...q, radius: hangreenRules.pound.radius }))]) {
      effects.pound(p, p.radius);
      audio.boom(p, false);
      rig.shake.blast(fromEye(p), false);
    }
    game.pounds.length = 0;
    remotes.pounds.length = 0;
    // Felled trees stand again once nobody's near.
    forest.now = game.time;
    forest.standAgain(hangreenRules.fell.back, hangreenRules.fell.away, [game.active, ...remotes.markers()]);
    if (game.dryFire) {
      audio.click();
      game.dryFire = false;
    }
    for (const swing of game.swings) {
      audio.swing(swing.hit);
      if (swing.hit) effects.thwack(swing.at);
      // Others see each swing of a bat, punch and claw (a wingblade's or a smash's thwack is theirs to see in the town).
      const move = swing.move ?? (swing.hand ? 'punch' : game.armory.current === 'bat' ? 'bat' : null);
      if (sharing && move) sentFx.swing({ move, hand: swing.hand, at: swing.hit ? swing.at : undefined });
      if (swing.move && swing.hand) lastSlash = { move: swing.move, hand: swing.hand, at: elapsed };
      else if (swing.hand) lastPunch = { hand: swing.hand, at: elapsed };
      else lastSwing = elapsed;
    }
    game.swings.length = 0;
    // A reload starts with the magazine (or the shotgun's pump), and ends with a click.
    const reloading = game.armory.reloading > 0;
    if (reloading && !wasReloading && game.armory.current) audio.reload(game.armory.current);
    else if (reloading !== wasReloading) audio.click();
    wasReloading = reloading;
  };
  const hold = () => {
    const weapon = game.armory.current;
    if (!weapon) return undefined;
    const swing = elapsed - lastSwing;
    const reload = weaponStats[weapon].reload;
    return {
      weapon,
      pitch: game.lookPitch,
      swing: swing < 0.45 ? swing / 0.45 : -1,
      recoil: Math.max(0, 1 - (elapsed - lastShot) / 0.15),
      ...(game.armory.reloading > 0 && reload ? { reload: Math.min(0.999, Math.max(0.001, 1 - game.armory.reloading / reload)) } : {}),
      ...(game.armory.aiming ? { aim: true } : {}),
      ...(game.rider ? { turn: game.lookYaw } : {}),
    };
  };
  /** Wolfclaw's swipe or jab under way, for his arms and legs. */
  const slash = (): Slash | undefined => {
    if (!lastSlash || game.powers.current !== 'claws') return undefined;
    const t = (elapsed - lastSlash.at) / slashTime;
    return t < 1 ? { move: lastSlash.move, hand: lastSlash.hand, t } : undefined;
  };
  /** A punch being thrown, for the hero's arms. */
  const punch = (): Punch | undefined => {
    if (!lastPunch || game.armory.current) return undefined;
    const t = (elapsed - lastPunch.at) / punchTime;
    return t < 1 ? { hand: lastPunch.hand, t } : undefined;
  };
  // Keyed by the vehicle itself: your car keeps its id when it changes model.
  let gearbox: { entry: object; box: Gearbox } | null = null,
    trafficBox: { key: string; box: Gearbox } | null = null,
    passengerBox: { key: string; box: Gearbox } | null = null;
  // The sugar left when it last puffed out of its sacks.
  let spilled = 1;
  // When the F-16's Vulcan last fired, to keep its buzz going while it does.
  let lastVulcan = -Infinity;
  // Your turret's aim a frame ago, to hear how fast its motor turns it.
  let lastTurret: { entry: object; yaw: number; pitch: number } | null = null;
  // Into the water and swimming (specs/20-water.md): were you swimming last frame, how fast you
  // were falling, and how far you've swum since the last stroke.
  /** Other players' sounds, from their poses. */
  const othersHeard = new OthersHeard();
  /** When each dinosaur's voice last played for a change of state (game seconds). */
  const dinoVoiced = new Map<number, number>();
  /** Each ridden horse's gait when last heard, for its hoofbeats. */
  const lastGaits = new Map<string, number>();
  let wasSwimming = false,
    lastFall = 0,
    strokeDistance = 0,
    lastHurtHeard = -Infinity;
  let stepDistance = 0,
    lastThump = -Infinity,
    lastSurvey = -Infinity;
  const motion = new Motion();
  const acoustics: AcousticWorld = { heightAt: (x, z) => world.terrain.heightAt(x, z), buildingNear: (x, z, m) => world.buildingNear(x, z, m) };
  /** A point on the ground in town, at about head height. */
  /**
   * Where something heard stands, at head height, and how it moves (forward is (−sin yaw, −cos
   * yaw) for everything that goes by a heading): for its sound's place and Doppler shift.
   */
  const onGround = (p: { x: number; z: number; speed?: number; yaw?: number }): Heard => ({
    x: p.x,
    y: world.terrain.heightAt(p.x, p.z) + 1.2,
    z: p.z,
    ...(p.speed && p.yaw !== undefined ? { v: { x: -Math.sin(p.yaw) * p.speed, y: 0, z: -Math.cos(p.yaw) * p.speed } } : {}),
  });
  if (dinoActors)
    dinoActors.onCall = (what, d, choice) => {
      if (what !== 'step') dinoVoiced.set(d.id, game.time);
      audio.dino(what, onGround(d), choice);
      if (what === 'step') rig.shake.footfall(Math.hypot(d.x - game.active.x, d.z - game.active.z));
    };
  /** The seat you were in last frame: getting in or out sounds its doors and engine. */
  let lastSeat: { mode: string; door: boolean; engine: boolean; kick: boolean } | null = null;
  const listen = (eye: Vec3, dt: number) => {
    const c = game.current;
    // Getting in or out (specs/10-sound.md#your-vehicle): a car's doors (not a bike's), and the
    // engine starting or stopping if you're the one driving it (not a bicycle's).
    const seatSpec = game.mode === 'passenger' ? (game.passenger ? specs[game.passenger.model] : undefined) : game.mode !== 'foot' ? c?.spec : undefined;
    const seat =
      seatSpec?.kind === 'car'
        ? { mode: game.mode, door: !seatSpec.bike && seatSpec.style !== 'snowmobile', engine: game.mode !== 'passenger' && seatSpec.bike !== 'bicycle', kick: seatSpec.style === 'dirtBike' || seatSpec.style === 'snowmobile' }
        : null;
    if ((seat?.mode ?? null) !== (lastSeat?.mode ?? null)) {
      if (lastSeat) audio.getOut(lastSeat);
      if (seat) audio.getIn(seat);
      lastSeat = seat;
    }
    // Where you hear from, and how you move, for every sound's place and Doppler shift: your
    // body's or vehicle's motion (a passenger's, their ride's), not the camera's swinging round you.
    const hearing = motion.velocity('listener', game.mode === 'passenger' && game.passenger ? game.passenger.eye : game.active, game.time);
    audio.listen(eye, camera.forward, hearing);
    for (const h of traffic.honks) audio.honkAt(onGround(traffic.cars.find((c) => c.id === h.car) ?? h), h.duration);
    traffic.honks.length = 0;
    // Monsters: a sound with each attack, and now and then from those nearby.
    for (const e of monsters.events) audio.monster(e.kind, onGround(e), e.choice);
    monsters.events.length = 0;
    // Townspeople cry out, dogs yelp, and wild animals snort, snarl and cry.
    for (const c of traffic.cries.splice(0))
      audio.voice(c.who === 'dog' ? dogCry('yelp') : personCry(c.what === 'hurt' ? 'hurt' : 'startled', voiceOf(npcs.lookOf(c), c.child)), onGround(c), c.choice);
    for (const c of wildlife.calls.splice(0)) audio.voice(animalCall(c.species, c.what), onGround(c), c.choice);
    // Biscuit, lost: a bark you can hear across the search (specs/24-activities.md#lost-dog).
    for (const b of activities.barks.splice(0)) audio.voice({ ...dogCry('bark'), level: 0.7, range: 300 }, onGround(b));
    // Dinosaur sounds: the renderer's as it sees each one's state change, and the simulation's
    // own calls (a roar at the fence, a pack's snarls, a bellow when hit again) unless that
    // dinosaur's voice just played for a change of state. Footfalls are the renderer's.
    for (const c of town.dinos?.calls.splice(0) ?? []) {
      if (c.what === 'step' || game.time - (dinoVoiced.get(c.id) ?? -Infinity) < 0.6) continue;
      audio.dino(c.what, onGround(town.dinos!.dinos.find((d) => d.id === c.id) ?? c), c.choice);
    }
    // Now and then a dog out for a walk barks, a monster nearby growls, and coyotes howl in the
    // distance at night: each from its key and the shared clock, so every player hears the same
    // animal at the same moment (docs/object-model-design.md). After a pause or a jump in the
    // clock (joining the shared town), they start afresh rather than all at once.
    const heardTo = sharedClock();
    const heardFrom = heardTo > lastHeard && heardTo - lastHeard < 1 ? lastHeard : heardTo;
    lastHeard = heardTo;
    if (!game.paused) {
      const dogs = traffic.people.flatMap((p) => (p.dog && p.dog.down <= 0 ? [{ key: `dog:${p.id}`, x: p.dog.x, z: p.dog.z, dog: p.dog }] : []));
      // Each the same recording at the same pitch everywhere, from the animal and the moment.
      const choice = (s: { key: string; at: number }) => hash01(s.key, Math.round(s.at * 1000));
      for (const s of ambientSounds(heardFrom, heardTo, dogs, eye, ambientRules.bark)) audio.voice(dogCry('bark'), onGround(s.thing.dog), choice(s));
      const growlers = monsters.monsters.flatMap((m) => (m.state !== 'defeated' ? [{ key: `monster:${m.id}`, x: m.x, z: m.z, m }] : []));
      for (const s of ambientSounds(heardFrom, heardTo, growlers, eye, ambientRules.growl)) audio.monster(s.thing.m.kind, onGround(s.thing.m), choice(s));
      // Other players, where they're drawn: their footsteps, strokes, splashes, hard landings,
      // grunts and eye beam, worked out from their poses (specs/31-multiplayer.md#hearing-each-other).
      const present = new Set<string>();
      for (const m of remotes.markers()) {
        const pose = remotes.poseOf(m.id);
        if (pose?.k !== 'foot') continue;
        present.add(m.id);
        const sounds = othersHeard.update(m.id, pose, elapsed);
        // How they move, tracked every frame for the Doppler shift of what's heard of them.
        const v = motion.velocity(`player ${m.id}`, pose, game.time);
        if (!sounds.length) continue;
        const at: Heard = { x: pose.x, y: pose.y + 1, z: pose.z, v };
        for (const o of sounds)
          if (o.k === 'step') {
            const surface = world.ground(pose.x, pose.z, pose.y + 1).surface;
            audio.step(o.running, surface, { ...at, y: pose.y }, world.snowAt?.(pose.x, pose.z, surface) ?? null);
          }
          else if (o.k === 'stroke') audio.stroke(at);
          else if (o.k === 'splash') audio.splash(o.strength, at);
          else if (o.k === 'land') audio.land(o.strength, { ...at, y: pose.y });
          else if (o.k === 'grunt') audio.grunt(at);
          else audio.beam({ ...at, y: pose.y + 1.7 });
      }
      othersHeard.keep(present);
      // Ridden horses, yours and others': a snort or whinny now and then, and hoofbeats with their
      // gait, quicker as they go, a whole stride's at a gallop (specs/44-horses.md#riding).
      const herd = game.horses;
      for (const h of herd?.horses ?? []) {
        const mine = h === herd!.riding;
        if (!mine && h.state !== 'remote') {
          lastGaits.delete(h.id);
          continue;
        }
        const at = mine ? null : onGround(h);
        for (const c of ridingCalls(`horse:${h.id}`, heardFrom, heardTo)) audio.horseCall(c.kind, at, hash01(`horse:${h.id}`, Math.round(c.at * 1000)));
        const was = lastGaits.get(h.id),
          gait = h.gait ?? 0;
        lastGaits.set(h.id, gait);
        if (was === undefined || Math.abs(h.speed) <= 0.5 || (mine && game.walker.airborne)) continue;
        const fast = Math.abs(h.speed) > 7;
        const surface = mine ? game.surface : world.ground(h.x, h.z, h.y + 1).surface;
        for (let k = Math.min(2, hoofBeats(was, gait, fast)); k > 0; k--) audio.hoof(surface, fast, at);
      }
      if (sky.lightsOn) {
        const coyotes = wildlife.animals.flatMap((a) => (a.species === 'coyote' && a.state !== 'down' && a.state !== 'defeated' ? [{ key: `animal:${a.id}`, x: a.x, z: a.z, a }] : []));
        for (const s of ambientSounds(heardFrom, heardTo, coyotes, eye, ambientRules.howl)) audio.voice(animalCall('coyote', 'howl'), onGround(s.thing.a), choice(s));
      }
    }
    // Echo from the surroundings, checked twice a second.
    if (elapsed - lastSurvey > 0.5) {
      lastSurvey = elapsed;
      const echo = echoFor(survey(acoustics, eye), eye.y < game.surfaceAt(eye.x, eye.z) - 0.02);
      // Snow soaks up the echo (specs/48-seasons.md#sound).
      const soak = world.snow > 0 ? 1 - snowHush.echo * hushOf(snowShare(world.terrain, eye.x, eye.z) * world.snow) : 1;
      audio.echo(soak < 1 ? { street: echo.street * soak, canyon: echo.canyon * soak } : echo);
    }
    // The nearest car plays its own engine, through its own gearbox: one in traffic, or one
    // another player drives (at their throttle). Not the one you ride in: that's your engine.
    const riding = game.mode === 'passenger' ? game.passenger?.driver : undefined;
    const sources: EngineSource[] = [];
    for (const car of game.npcs ? traffic.cars : [])
      sources.push({ key: `car ${car.id}`, x: car.x, y: car.y, z: car.z, speed: car.speed, throttle: car.speed > 0.5 ? 0.5 : 0, engine: engineForStyle(car.style) });
    for (const m of remotes.markers()) {
      const pose = remotes.poseOf(m.id);
      if (m.id === riding || pose?.k !== 'ride') continue;
      const heard = rideSound(pose.model, pose.speed, pose.th);
      if (heard?.mode === 'car') sources.push({ key: `player ${m.id}`, x: pose.x, y: pose.y, z: pose.z, speed: heard.speed, throttle: heard.throttle, engine: heard.engine });
    }
    // Other players' chasing cruisers.
    for (const { owner, pose } of othersFx.drawnEscorts()) {
      const heard = rideSound(pose.model, pose.speed, pose.th);
      if (heard?.mode === 'car') sources.push({ key: `escort ${owner} ${pose.vid}`, x: pose.x, y: pose.y, z: pose.z, speed: heard.speed, throttle: heard.throttle, engine: heard.engine });
    }
    const near = nearestEngine(eye, sources, trafficBox?.key);
    let nearest: SoundState['traffic'] = null;
    if (near) {
      const box = trafficBox?.key === near.key ? trafficBox.box : new Gearbox(45, near.engine);
      trafficBox = { key: near.key, box };
      const rpm = box.update(near.speed, near.throttle, dt);
      const at = { x: near.x, y: near.y + 0.6, z: near.z };
      const shift = doppler(eye, hearing, at, motion.velocity(near.key, at, game.time));
      nearest = { distance: near.distance, speed: near.speed, rpm, engine: near.engine, doppler: shift, at };
    }
    // The nearest airplane in the pattern drones overhead.
    let aircraft: SoundState['aircraft'] = null;
    // (One shot down and blown up is silent until it's back.)
    const planes = (traffic.air?.planes ?? []).flatMap((plane, i) => (plane.state === 'gone' ? [] : [{ key: `plane ${i}`, x: plane.x, y: plane.y, z: plane.z }]));
    // Other players' airplanes too.
    for (const m of remotes.markers()) {
      const pose = remotes.poseOf(m.id);
      // A hang glider has no engine to hear.
      if (m.id !== riding && pose?.k === 'ride' && rideSound(pose.model, pose.speed, pose.th)?.mode === 'plane' && pose.model !== 'glider')
        planes.push({ key: `player plane ${m.id}`, x: pose.x, y: pose.y, z: pose.z });
    }
    for (const plane of planes) {
      const d = Math.hypot(plane.x - eye.x, plane.y - eye.y, plane.z - eye.z);
      if (d >= aircraftRange || (aircraft && d >= aircraft.distance)) continue;
      const at = { x: plane.x, y: plane.y, z: plane.z };
      aircraft = { distance: d, doppler: doppler(eye, hearing, at, motion.velocity(plane.key, at, game.time)), at };
    }
    // Sirens wailing in town: NPC cruisers, and any cruiser of yours left with its siren on.
    const sirens: NonNullable<SoundState['sirens']> = [];
    const wailing = (key: string, at: { x: number; y: number; z: number }) => {
      const d = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
      if (d < sirenRange) sirens.push({ distance: d, doppler: doppler(eye, hearing, at, motion.velocity(key, at, game.time)), at });
    };
    for (const car of traffic.cars) if (car.siren) wailing(`car ${car.id}`, { x: car.x, y: car.y + 1, z: car.z });
    for (const e of game.vehicles)
      if (e.siren && e !== game.current) {
        const p = e.physics.body.position;
        wailing(`siren ${e.id}`, { x: p.x, y: p.y + 1, z: p.z });
      }
    // Other players' cruisers with their lights on (yours, if you ride in one, wails as your own).
    const ridePose = riding ? remotes.poseOf(riding) : null;
    for (const m of remotes.markers()) {
      const pose = remotes.poseOf(m.id);
      if (m.id !== riding && pose?.k === 'ride' && pose.siren) wailing(`player siren ${m.id}`, { x: pose.x, y: pose.y + 1, z: pose.z });
    }
    // The police chasing other players.
    for (const s of othersFx.sirens()) wailing(s.key, s.at);
    const state: SoundState = { ...silentState, paused: game.paused, traffic: nearest, aircraft, sirens, siren: !!c?.siren || (ridePose?.k === 'ride' && ridePose.siren) };
    // The nearest fire roars where it burns (specs/10-sound.md#the-town): a burning vehicle, in
    // traffic or not, or a patch of burning ground by its heat.
    let fire: SoundState['fire'];
    const burning = (x: number, y: number, z: number, heat: number) => {
      const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
      if (heat > 0 && d < 90 && (!fire || d < fire.distance)) fire = { distance: d, heat, at: { x, y: y + 1, z } };
    };
    for (const car of traffic.cars) if (car.fire > 0) burning(car.x, car.y, car.z, 1);
    for (const e of game.vehicles)
      if (e.burning !== undefined) {
        const p = e.physics.body.position;
        burning(p.x, p.y, p.z, 1);
      }
    for (const f of fires.burning) burning(f.x, f.y, f.z, f.heat / 100);
    // Other players' vehicles on fire, driven or left.
    for (const p of remotes.burning()) burning(p.x, p.y, p.z, 1);
    // The nearest other player's jet pack, roaring where they fly (specs/31-multiplayer.md#hearing-each-other).
    let jet: { at: Heard; burn: number; d: number } | null = null;
    for (const m of remotes.markers()) {
      const pose = remotes.poseOf(m.id);
      if (pose?.k !== 'foot' || !pose.jp || pose.jp[0] <= 0.02) continue;
      const d = Math.hypot(pose.x - eye.x, pose.y - eye.y, pose.z - eye.z);
      if (!jet || d < jet.d) jet = { at: { x: pose.x, y: pose.y + 1.2, z: pose.z, v: motion.velocity(`jet ${m.id}`, pose, game.time) }, burn: pose.jp[0], d };
    }
    audio.jetpackAt(jet?.at ?? null, jet?.burn ?? 0);
    state.fire = fire;
    // Winter (specs/48-seasons.md#sound): skis and skates gliding, tires in snow, the plow's blade,
    // and the crowds murmuring round the trees; the carolers' handbells by Mill Valley's.
    void audio.setSeason(clock.season);
    if (clock.season === 'winter') {
      const st = game.mode === 'foot' ? game.walker.stance : null;
      const nearTree = Math.min(...festiveRules.trees.map((t) => Math.hypot(t.at.x - eye.x, t.at.z - eye.z)));
      state.winter = {
        stance: st ? { gear: st.gear, speed: Math.hypot(game.walker.slide?.vx ?? 0, game.walker.slide?.vz ?? 0), scrub: st.scrub } : undefined,
        snow: game.mode !== 'foot' ? game.snow : null,
        plowing: plowing,
        crowd: crowdOut ? Math.max(0, 1 - nearTree / 80) : 0,
        // Reindeer trotting after you, their collar bells jingling.
        reindeer: [...santa.herd.values()].reduce((sum, f) => sum + Math.min(1, f.speed / 6), 0) / 3,
      };
      const carolers = crowdOut && nearTree < 90 ? festiveCarolers() : null;
      if (carolers) void audio.carol({ x: carolers.x, y: world.terrain.heightAt(carolers.x, carolers.z) + 1.4, z: carolers.z });
    }
    // The ambience: birds or crickets, the town's hum and the surf, by where you hear from
    // (specs/10-sound.md#ambience).
    const around = surroundingsAt(eye, { height: (x, z) => world.terrain.heightAt(x, z), waterLevel: world.waterLevel, exposure: (x, z) => exposureAt(ocean, x, z), cars: traffic.cars });
    state.surroundings = {
      daylight: sky.daylight,
      rain: weather.rain,
      ...around,
      // Through the body of the vehicle you sit in, from either camera, and fading the higher you
      // are over the ground or the water (specs/10-sound.md#cabin, #height).
      cabin: cabinOf(game.current?.spec ?? (game.passenger ? specs[game.passenger.model] : undefined)),
      height: eye.y - Math.max(world.terrain.heightAt(eye.x, eye.z), world.waterLevel),
      underwater: eye.y < game.surfaceAt(eye.x, eye.z) - 0.02,
      ...(world.snow > 0 ? { snow: snowShare(world.terrain, eye.x, eye.z) * world.snow } : {}),
    };
    const p = c?.physics;
    // A turret's motor, by how fast it's turning (specs/39-military-vehicles.md#sounds).
    const gun = c ? gunOf(c.spec) : undefined;
    const aim = c?.turret;
    if (c && gun?.motor && aim && game.mode === c.id && lastTurret?.entry === c && dt > 0) {
      const turned = Math.hypot(Math.atan2(Math.sin(aim.yaw - lastTurret.yaw), Math.cos(aim.yaw - lastTurret.yaw)), aim.pitch - lastTurret.pitch);
      state.turret = { motor: gun.motor, speed: turned / (gun.slew * dt) };
    }
    lastTurret = c && aim ? { entry: c, yaw: aim.yaw, pitch: aim.pitch } : null;
    // The F-16's guns and seeker (specs/39-military-vehicles.md#sounds).
    state.vulcan = elapsed - lastVulcan < 0.08 && !game.paused;
    state.seeker = game.seeker.state;
    // Riding with someone: their vehicle's engine, as they hear it.
    const ride = ridePose?.k === 'ride' ? rideSound(ridePose.model, ridePose.speed, ridePose.th) : null;
    if (c && p instanceof Car) {
      const engine = p.power > 0 ? engineOf(c.spec) : engines.none;
      if (gearbox?.entry !== c) gearbox = { entry: c, box: new Gearbox(c.spec.kind === 'car' ? c.spec.topSpeed : 30, engineOf(c.spec)) };
      const bicycle = c.spec.kind === 'car' && c.spec.bike === 'bicycle';
      // Braking on a bicycle isn't pedaling; reversing a car still revs the engine.
      const throttle = p.power > 0 ? (bicycle ? Math.max(0, p.controls.throttle) : Math.abs(p.controls.throttle)) * p.power : 0;
      Object.assign(state, {
        mode: 'car',
        speed: Math.abs(p.speed),
        throttle,
        rpm: gearbox.box.update(p.speed, throttle, dt),
        engine,
        shift: gearbox.box.shifting > 0,
        skid: p.wheels.filter((w) => w.skidding).length / 2,
        surface: game.surface,
        bike: c.spec.kind === 'car' ? c.spec.bike : undefined,
      });
    } else if (c && p instanceof Boat) {
      // A boat (specs/40-watercraft.md#sounds): its engine's revs follow the throttle, and the
      // water hisses past, slaps the hull, and flaps luffing sails.
      const sail = p.spec.drive === 'sail';
      const running = p.power > 0 && (!sail || p.controls.motor);
      const engine = running ? engineOf(c.spec) : engines.none;
      const v = p.body.velocity;
      Object.assign(state, {
        mode: 'car',
        speed: Math.hypot(v.x, v.z),
        throttle: running ? (sail ? 1 : Math.abs(p.controls.throttle)) : 0,
        rpm: boatRpm(engineOf(c.spec), p.revs),
        engine,
        shift: false,
        skid: 0,
        surface: 'water',
        boat: { slap: p.slap, luff: sail && p.luffing ? Math.min(1, p.apparent.length() / 8) : 0 },
      });
    } else if (c && game.plane) {
      const plane = game.plane;
      // The hang glider's variometer hears how fast it climbs (specs/43-flight-challenges.md).
      Object.assign(state, { mode: 'plane', speed: plane.airspeed, throttle: plane.engine, plane: c.spec.style, vario: plane.airborne ? plane.body.velocity.y : 0 });
    } else if (ride && riding) {
      if (ride.mode === 'car') {
        if (passengerBox?.key !== riding) passengerBox = { key: riding, box: new Gearbox(45, ride.engine) };
        Object.assign(state, {
          mode: 'car',
          speed: ride.speed,
          throttle: ride.throttle,
          rpm: passengerBox.box.update(ride.speed, ride.throttle, dt),
          engine: ride.engine,
          shift: passengerBox.box.shifting > 0,
          surface: game.surface,
          bike: ride.bike,
        });
      } else Object.assign(state, { mode: 'plane', speed: ride.speed, throttle: ride.throttle, plane: ride.plane });
    } else {
      const w = game.walker;
      state.speed = w.swimming || w.airborne ? 0 : w.speed;
      state.fall = w.tumble ? w.tumble.velocity.length() : Math.max(0, -w.vy);
      state.jetpack = game.jetpack?.worn ? game.jetpack.pack.thrust / jetpackRules.full : 0;
      // On horseback, hoofbeats instead of footsteps, quicker as it goes; at a gallop, a whole
      // stride's beats once a stride (about 6.5 m).
      const ridden = game.horses?.riding;
      // Into the water: a splash, louder the harder you came down; then a stroke every 1.6 m swum
      // at the surface.
      if (w.swimming && !wasSwimming && !game.paused) audio.splash(Math.min(1, lastFall / 10));
      wasSwimming = w.swimming;
      // Hurt: a grunt (specs/10-sound.md#impacts).
      if (game.lastHurt > lastHurtHeard) {
        lastHurtHeard = game.lastHurt;
        if (!game.paused) audio.grunt();
      }
      if (!w.swimming) lastFall = state.fall;
      else if (!w.underwater && !game.paused && w.speed > 0.3) {
        strokeDistance += w.speed * dt;
        if (strokeDistance >= 1.6) {
          strokeDistance = 0;
          audio.stroke();
        }
      }
      // A tap per step; on skis or skates the glide plays instead (below).
      if (!ridden && !game.paused && !w.airborne && !w.tumble && !w.swimming && w.speed > 0.5 && !w.stance) {
        stepDistance += w.speed * dt;
        const stride = w.speed > 5 ? 1.15 : 0.75;
        if (stepDistance >= stride) {
          stepDistance = 0;
          audio.step(w.speed > 5, game.surface, null, game.snow, game.gear?.kind === 'snowshoes' || game.snowshoes);
        }
      }
      // Winter's cues (specs/48-seasons.md#sound): a hard carve's spray, a skate's push and stop.
      const st = !game.paused && !w.tumble ? w.stance : null;
      if (st?.gear === 'skis' && st.scrub > 8 && game.time - lastSkiCue > 0.9) {
        lastSkiCue = game.time;
        audio.cue('skiTurn', Math.min(0.6, 0.2 + st.scrub * 0.02));
      }
      if (st?.gear === 'skates') {
        if (st.push > 0 && game.time - lastSkiCue > 0.7) {
          lastSkiCue = game.time;
          audio.cue('skatePush', 0.35);
        }
        if (st.brake && !wasStopping && w.speed > 3) audio.cue('skateStop', 0.45);
      }
      wasStopping = !!st?.brake;
    }
    // Leaves brushing past in a bush, on foot or on wheels.
    if (state.mode !== 'plane') {
      const a = game.active;
      state.brush = forest.brush(a.x, a.z, c ? Math.min(1.2, c.spec.kind === 'car' ? c.spec.width / 2 : 1) : 0.3);
    }
    // Poles knocked over since last time.
    for (const ev of furniture.events.splice(0)) audio.clang({ x: ev.x, y: world.terrain.heightAt(ev.x, ev.z) + 1, z: ev.z }, ev.speed);
    // Retractable gear: its motor when it starts moving, and the warning horn (specs/05-flight.md).
    const flying = game.plane;
    const gearGoing = flying?.spec.retract ? flying.gearDown : undefined;
    if (gearGoing !== undefined && lastGear !== undefined && gearGoing !== lastGear && flying)
      audio.gearMotor(flying.spec.retract! * Math.abs((gearGoing ? 1 : 0) - flying.gear));
    lastGear = gearGoing;
    if (game.gearWarning && game.time - lastGearHorn > 0.5) {
      lastGearHorn = game.time;
      audio.gearHorn();
    }
    // As loud as the crash was; a jolt as hard as you felt it (a fire engine barely feels a car).
    if (game.crashSpeed > 5 && game.time - lastThump > 0.3) {
      lastThump = game.time;
      audio.thump(game.crashSpeed);
      // The plow's blade clanging into a curb or a car.
      if (game.current?.model === 'plow') audio.cue('plowClunk', Math.min(0.8, 0.3 + game.crashSpeed * 0.03));
      rig.shake.crash(game.impact);
    }
    // Crashes where they happen: each with its choice of recordings, sent so others hear it the same.
    for (const k of game.crashes.splice(0)) {
      const choice = hash01(`${Math.round(k.x)},${Math.round(k.z)}`, Math.round(k.time * 100));
      audio.crashAt(k, k.impact, choice);
      if (lobby.client?.status === 'open') sentFx.crash({ at: k, impact: k.impact, choice });
    }
    audio.update(state);
  };
  // Directions to a chosen place, picked in the pause menu.
  const directions = document.getElementById('directions') as HTMLSelectElement;
  directions.addEventListener('input', () => hud.setDirections(directions.value, () => (directions.value = 'auto')));
  directions.addEventListener('keydown', (e) => e.stopPropagation());
  // Your car, picked from the pause menu.
  const yourCar = document.getElementById('your-car') as HTMLSelectElement;
  const yourCarNote = document.getElementById('your-car-note')!;
  for (const { model, name } of carChoices()) {
    const option = document.createElement('option');
    option.value = model;
    option.textContent = name;
    yourCar.appendChild(option);
  }
  yourCar.value = game.yourCar()?.model ?? '';
  yourCar.addEventListener('input', () => {
    yourCarNote.textContent = '';
    if (game.chooseCar({ model: yourCar.value as ModelId })) rememberCar();
    else {
      yourCar.value = game.yourCar()?.model ?? '';
      yourCarNote.textContent = 'Step out of your car first';
    }
  });
  yourCar.addEventListener('keydown', (e) => e.stopPropagation());
  /** On foot to a place, with the town filled in around it; false where fast travel isn't allowed. */
  const goTo = (place: Place) => {
    if (!game.travel(place)) return false;
    scenery.prime(new Vec3(place.x, 0, place.z));
    if (game.npcs) traffic.spawnAll(game.active, 25, 700);
    wildlife.spawnAll(game.active);
    monsters.spawnAll(game.active);
    return true;
  };
  // The Activities tab's buttons: there, as by fast travel, with whatever was running quit
  // and, for a time trial, its car waiting (specs/46-activities-tab.md#going-there).
  const parkProgress = park ? { story: () => park.progress(), lines: () => park.extras.lines() } : undefined;
  fillActivitiesMenu(activityList({ world, layout, activities, story, objective: () => story.objective(game).target, plants: forest, pieces: parks.pieces, park: parkProgress, santa, ski: birchAt ? { birch: birchAt, bests: skiBests } : undefined, plow: { hal: santa.places.hal, bests: plowBests }, horses: horses ? { tamed: () => horses.tamed.length, total: horses.horses.filter((h) => h.presses !== undefined).length } : undefined }), (row) => {
    const to = row.go(game.active);
    if (!to) return;
    if (goTo(to)) {
      activities.quit(game, 'Activity ended');
      if (row.vehicle) game.bringHome(row.vehicle);
    }
    document.getElementById('play')!.click();
  });
  // Fast travel from the pause menu, and the places in Start at and Directions, all grouped.
  fillTravelMenus(
    layout.places,
    (layout.marinas ?? []).map((m) => m.name),
    (i) => {
      goTo(layout.places[i].place);
      document.getElementById('play')!.click();
    },
  );
  // Where you start, picked in the start menu (and remembered): you go there at once, so the
  // town loads around it while the menu is up.
  const startAt = document.getElementById('start-at') as HTMLSelectElement;
  const startIndex = loadStartPlace(storage, layout.places.map((p) => p.name));
  startAt.value = String(startIndex);
  if (startIndex > 0) goTo(layout.places[startIndex].place);
  startAt.addEventListener('input', () => {
    const { name, place } = layout.places[Number(startAt.value)];
    saveStartPlace(storage, name);
    goTo(place);
  });
  startAt.addEventListener('keydown', (e) => e.stopPropagation());

  // Settings apply immediately from the menu.
  /** Names the Weather setting's choices for the season: Sunny, Snowy and Stormy in winter. */
  let labeledFor: Season | null = null;
  const labelWeather = (season: Season) => {
    if (season === labeledFor) return;
    labeledFor = season;
    const labels = weatherLabels(season);
    for (const option of document.querySelectorAll<HTMLOptionElement>('#settings select[name="weather"] option')) option.textContent = labels[option.value as WeatherSetting] ?? option.textContent;
  };
  labelWeather(clock.season);
  const applySetting = (s: Settings, changed: keyof Settings) => {
    if (changed === 'quality') {
      quality = graphics[s.quality];
      device.maxPixelRatio = Math.min(window.devicePixelRatio, quality.pixelRatio);
      app.resizeCanvas();
      scenery.setQuality(quality);
      camera.camera!.farClip = quality.view;
      nightSky.setReach(quality.view);
      sun.light!.castShadows = quality.shadows > 0;
      if (quality.shadows) sun.light!.shadowResolution = quality.shadows;
      post.setQuality(s.quality);
      headlightShadows.size = postFor(s.quality, 0).headlightShadows;
      traffic.resize(quality.cars, game.active);
    } else if (changed === 'traffic') {
      // The shared town's traffic is everyone's: the setting waits for single player.
      if (game.shared) return;
      if (s.traffic && !game.npcs) {
        game.npcs = traffic;
        traffic.spawnAll(game.active, 25, 700);
      } else if (!s.traffic) {
        game.npcs = undefined;
        traffic.clear();
      }
    } else if (changed === 'mouse') game.sensitivity = s.mouse;
    else if (changed === 'yoke') game.yoke = s.yoke;
    else if (changed === 'gore') game.gore = s.gore;
    else if (changed === 'flight') flightSetting = s.flight;
    else if (changed === 'time' || changed === 'weather' || changed === 'season') {
      clock.season = s.season;
      clock.setting = s.time;
      weather.setting = s.weather;
      weather.season = s.season;
      labelWeather(s.season);
      // The host's choice is everyone's.
      if (lobby.client?.host) lobby.client.sendSky(s);
    }
    else if (changed === 'volume') audio.volume = s.volume;
  };
  // Ultra is for computers: a touch screen doesn't list it, unless the URL asked for it (specs/09-settings.md).
  if (touch && settings.quality !== 'ultra') document.querySelector('#settings option[value="ultra"]')?.remove();
  bindSettingsPanel(document.getElementById('settings') as HTMLFormElement, settings, storage, applySetting);

  /**
   * The shared clock things are drawn and heard by (docs/object-model-design.md): in the shared
   * town, the server's, as late as the town is drawn; alone, the game's own.
   */
  const sharedClock = () => (game.shared && lobby.client ? lobby.client.serverNow() - townNetRules.delay : game.time);
  /** The shared clock when ambient calls were last heard. */
  let lastHeard = -Infinity;
  let played = false,
    hudTime = 0,
    elapsed = 0,
    skyTime = 0;
  function frame(dt: number) {
    touchControls.update();
    game.flight = flightMode(flightSetting, controls.touch);
    syncSharedTown();
    syncMatch();
    syncParty();
    if (!game.paused) {
      played = true;
      // Shots go where the camera (and its crosshair) points.
      const eyePos = camera.getPosition(),
        look = camera.forward;
      // On foot, at a turret's gun (specs/39-military-vehicles.md), and riding with the pistol out.
      const spec = game.current?.spec;
      const turret = Boolean(spec && gunOf(spec)) && game.mode === game.current?.id;
      const riding = Boolean(game.armory.current && game.rider);
      game.aimRay = game.mode === 'foot' || turret || riding ? { origin: new V3(eyePos.x, eyePos.y, eyePos.z), dir: new V3(look.x, look.y, look.z) } : null;
      // What you can see decides when left vehicles go home.
      const flat = Math.hypot(look.x, look.z) || 1;
      game.eye = { x: eyePos.x, y: eyePos.y, z: eyePos.z, dx: look.x / flat, dz: look.z / flat };
      for (const h of frameSteps(dt)) {
        game.step(h, keys);
        stepped();
      }
      matchPlay.step(dt);
      hitWithVehicle();
      flagMarkers.update(flagsNow(), elapsed);
    }
    elapsed += dt;
    // In the lobby, the town clock and weather are everyone's, run by the server's time even
    // while paused; otherwise they're this player's own.
    const shared = lobby.client?.skyNow() ?? null;
    if (shared) {
      clock.season = shared.season;
      clock.follow(shared.hour, shared.time);
      weatherHours = shared.hours;
      weather.setting = shared.weather;
      weather.season = shared.season;
    } else if (followingSky) {
      clock.season = settings.season;
      clock.setting = settings.time;
      weather.setting = settings.weather;
      weather.season = settings.season;
    }
    labelWeather(clock.season);
    if (shared || followingSky) document.body.classList.toggle('sky-by-host', !!shared && !lobby.client?.host);
    followingSky = !!shared;
    // The island story and its storm, over whatever the weather is.
    if (park) {
      const look = camera.forward;
      park.update(dt, camera.getPosition(), { x: look.x, z: look.z }, sharedClock());
      park.light(dt, clock, weather);
      weather.storm = park.storm.strength;
      for (const d of park.thunder.splice(0)) audio.thunder(d);
    }
    // The shared weather changes even while this player is paused.
    if (shared && game.paused) weather.update(weatherHours);
    if (!game.paused) {
      if (!shared) {
        clock.step(dt);
        weatherHours += dt / 60;
      }
      weather.update(weatherHours);
      waves = bay.waves = waveSet(weather.wind, weather.direction);
      swell = bay.swell = swellSet(weather.wind);
      // Vehicles stir the water; raindrops patter on it. Boats and floatplanes going faster
      // leave a wake instead (the game drops it, specs/20-water.md#wakes).
      for (const e of game.vehicles) {
        const hull = e.spec.kind === 'boat' || (e.spec.kind === 'plane' && !!e.spec.floats);
        if (hull && Math.abs(e.physics.speed) >= wakeRules.minSpeed) continue;
        if (e.physics.wet && Math.abs(e.physics.speed) > 1 && Math.floor(elapsed / 0.25) !== Math.floor((elapsed - dt) / 0.25))
          ripples.add(e.physics.body.position.x, e.physics.body.position.z, game.time, 0.8);
      }
      // Other players' boats and floatplanes leave wakes where this device draws them.
      for (const r of remotes.all()) {
        const spec = specs[r.model];
        if (spec.kind !== 'boat' && !(spec.kind === 'plane' && spec.floats && !r.airborne)) continue;
        const back = spec.kind === 'boat' ? spec.length * 0.45 : spec.floats!.back;
        const ahead = r.orientation.rotate(new V3(0, 0, -1));
        const onWater = r.position.y < game.surfaceAt(r.position.x, r.position.z) + 3;
        const speed = onWater ? Math.hypot(r.velocity.x, r.velocity.z) : 0;
        wakes.trail(`remote:${r.driver}`, r.position.x - ahead.x * back, r.position.z - ahead.z * back, speed, spec.mass, game.time);
      }
      wakes.prune(game.time);
      // eslint-disable-next-line no-restricted-properties -- raindrops round your own eye
      if (weather.rain > 0.3 && Math.random() < dt / 0.15) {
        const eye = camera.getPosition();
        // eslint-disable-next-line no-restricted-properties -- raindrops round your own eye
        const x = eye.x + (Math.random() - 0.5) * 30,
          // eslint-disable-next-line no-restricted-properties -- raindrops round your own eye
          z = eye.z + (Math.random() - 0.5) * 30;
        if (depthAt(x, z) > 0.5) ripples.add(x, z, game.time, 0.3);
      }
    }
    skyTime += dt;
    if (skyTime > 0.25) {
      skyTime = 0;
      applySky();
      scenery.setSky(sky);
    }
    syncVehicles();
    const viewer = camera.getPosition();
    for (const v of vehicles.values()) {
      v.update(dt, viewer);
      v.lights(v.entry.id === game.mode);
    }
    // The herd first, so riders (you and others) sit on it as drawn.
    horseActors?.update(dt, camera.getPosition(), quality.detail > 1000 ? 500 : 280);
    // Others in the town, and where you are for them, 15 times a second.
    remotes.update(dt, camera.getPosition());
    game.refreshRide();
    const due = poseDue(poseTime, dt);
    poseTime = due.timer;
    if (due.send && lobby.client?.status === 'open') {
      // New dents in what you drive go to the others, who press them into their copy of it.
      // Getting into one already dented sends its last dozen.
      const driven = game.current;
      if (!driven) sentDents = null;
      else {
        if (sentDents?.entry !== driven) sentDents = { entry: driven, count: Math.max(0, driven.dents.length - 12) };
        for (let i = sentDents.count; i < driven.dents.length; i++) sentFx.dent(driven.dents[i]);
        sentDents.count = driven.dents.length;
      }
      const sent = localPose(game, drawnVehicle, hold());
      const pose = sent?.k === 'foot' && emoting.shown ? { ...sent, em: emoting.shown } : sent;
      // What you're up to, shown before your name on others' screens.
      const st = playerStatus({ jailed: wanted.jailed, down: game.knockedOut > 0, wanted: wanted.stars > 0, activity: activities.running !== null, typing: chatBar.open });
      if (pose) lobby.client.sendPose(st ? { ...pose, st } : pose, { fx: sentFx.take(), rockets: game.rockets, escorts: escortPoses(game, drawnVehicle), cast: parkCast });
    }
    const tumbling = game.walker.tumble !== null || game.walker.getUp < 1 || game.walker.help !== undefined;
    // On a bike, at a boat's helm or in an open car your character rides it, seen from outside.
    const bike = game.current && ridesInView(game.current.spec) ? game.current : undefined;
    const saddle = bike && !creator.open && !game.firstPerson ? vehicles.get(bike.id)?.saddle : null;
    // On someone else's motorcycle, you sit on the pillion behind them.
    const pillion = game.passenger && !game.firstPerson ? remotes.pillionOf(game.passenger.driver) : null;
    walker.claws = game.powers.current === 'claws';
    walker.web = game.mode === 'foot' ? (game.walker.swing?.anchor ?? null) : null;
    walker.webbed = game.webbed > 0;
    walker.flying = game.mode === 'foot' && game.walker.flight ? game.walker.flight : null;
    const pack = game.mode === 'foot' && game.jetpack?.worn ? game.jetpack.pack : null;
    walker.jetpack = pack ? { thrust: pack.thrust / jetpackRules.full, pitch: pack.pitch, roll: pack.roll, flying: Boolean(game.walker.jet) } : null;
    walker.gliding = game.mode === 'foot' && Boolean(game.walker.glide);
    walker.feet = game.mode === 'foot' ? (game.gear?.kind ?? null) : null;
    walker.crouch = game.mode === 'foot' ? (game.walker.sneaking ? 0.6 : Math.min(1, game.walker.crouch ?? 0)) : 0;
    const mount = game.mode === 'foot' && game.horses?.riding ? (horseActors?.saddle(game.horses.riding.id) ?? null) : null;
    walker.lifting = game.held !== null || game.carrying !== null;
    walker.grapple = game.mode === 'foot' ? (game.walker.grapple?.hook ?? null) : null;
    // Eyeblast's eye beam: fingers to his visor, head turned along the beam, a crackle and sparks.
    walker.visor = game.beam !== null;
    walker.gaze = game.beam ? new V3(0, 1.6 + Math.sin(game.lookPitch) * 10, -Math.cos(game.lookPitch) * 10) : null;
    if (game.beam && elapsed - lastBeam >= 0.15) {
      lastBeam = elapsed;
      audio.beam();
      if (game.beam.hit) effects.thwack(game.beam.to);
    }
    // The arm out toward a web just shot.
    walker.reach = lastWeb && elapsed - lastWeb.at < 0.3 ? new V3(0, Math.sin(lastWeb.pitch), -Math.cos(lastWeb.pitch)) : null;
    const harness = bike?.spec.kind === 'plane' && saddle ? vehicles.get(bike.id)?.harness : null;
    const glider = bike && harness ? game.plane : undefined;
    if (glider && harness) walker.hang(dt, harness, glider.airborne || !glider.onGround, glider.speed);
    else if (bike && saddle && bike.spec.kind !== 'plane') walker.ride(dt, saddle, bike.spec.style, bike.physics.speed, bike.spec.kind === 'car' ? bike.spec.wheelRadius : 1, hold());
    // In a gyrocopter's open front seat (specs/43-flight-challenges.md#the-gyrocopter).
    else if (bike && saddle && bike.spec.kind === 'plane' && bike.spec.gyro) walker.ride(dt, saddle, 'gyro', 0, 1);
    else if (pillion) walker.ride(dt, pillion.seat, pillion.style, pillion.speed, pillion.wheelRadius);
    // On horseback, seen from outside.
    else if (mount && !creator.open && !game.firstPerson && !game.binoculars) walker.astride(dt, mount.point, mount.rotation, hold());
    else walker.update(dt, game.walker, creator.open || (game.mode === 'foot' && ((!game.firstPerson && !game.binoculars) || tumbling || !played)), hold(), punch(), slash());
    // Inside a hut, or bitten in half, there's nobody to draw.
    if (!creator.open && (game.shelter?.kind === 'hut' || (game.halved && game.knockedOut > 0))) walker.person.visible = false;
    // An emote plays while you stand there, hands free.
    const w0 = game.walker;
    emoting.update(dt, { free: game.mode === 'foot' && !game.helpless && !w0.swimming && !w0.airborne && !game.binoculars && !game.armory.current, moving: Math.hypot(w0.forward, w0.side) > 0.6 });
    walker.gesture = emoting.shown;
    // Landing hard on foot jolts the view.
    if (game.mode === 'foot' && wasAirborne && !game.walker.airborne && !game.walker.swimming) {
      rig.shake.landing(-lastVy);
      // Coming down hard: a thud (specs/10-sound.md#impacts).
      if (-lastVy > 7) audio.land(Math.min(1, (-lastVy - 7) / 10));
    }
    wasAirborne = game.walker.airborne;
    lastVy = game.walker.vy;
    if (creator.open) rig.showcase(dt, game);
    else rig.update(dt, game, !played);
    // Rain on the windshield from the seat of a closed car or a cockpit; a car's wipers sweep it.
    const seat = game.current;
    windshield.update(game.paused ? 0 : dt, {
      inside: !creator.open && game.firstPerson && !!seat && seat.spec.kind !== 'boat' && !ridesInView(seat.spec),
      rain: weather.rain,
      speed: seat?.physics.speed ?? 0,
      wipers: seat?.spec.kind === 'car',
    });
    // Speed lines at the edges, flying fast.
    const lines = creator.open ? 0 : Math.round(Math.max(0, (rig.rush - rushRules.lines) / (1 - rushRules.lines)) * 50) / 50;
    if (lines !== shownLines) speedLines.style.opacity = String((shownLines = lines));
    const eye = camera.getPosition();
    // The clouds drift with the wind, and their shadows slide over the town below.
    cloudDrift.step(game.paused ? 0 : dt, weather.wind, weather.direction);
    scenery.driftClouds(cloudDrift.x, cloudDrift.z);
    cloudsNow.shade = cloudShade(sky, Math.max(weather.rain, Math.min(1, weather.storm / stormRules.gather[1])));
    shadeClouds(cloudsNow.shade, cloudShadows(scenery.clouds, cloudDrift, sky.sunDirection, eye, cloudRules.nearest));
    // See farther from the air, keep the haze close on the ground.
    const altitude = Math.max(0, eye.y - world.terrain.heightAt(eye.x, eye.z));
    const reach = played ? Math.min(1, altitude / 600) : 0;
    // No marine layer through the island story's night and dawn, but its storm brings a mist.
    const clearView = fogDistance(played && clock.override === null ? sky.fog : 0, altitude, {
      start: 700 + reach * 2200,
      end: Math.min(quality.view - 500, quality.haze + reach * (quality.airHaze - quality.haze)),
    });
    const fog = park && played ? stormMist(park.storm.strength, altitude, clearView) : clearView;
    // Storms close the fog in; under water it closes in to about 25 m, blue-green.
    const under = eye.y < game.surfaceAt(eye.x, eye.z) - 0.02;
    app.scene.fog.start = under ? 0 : fog.start * (1 - weather.haze * 0.4);
    app.scene.fog.end = under ? 25 : fog.end * (1 - weather.haze * 0.45);
    // Far hills fade into a blue haze by day.
    const fogColor = under ? new Color(0.1, 0.34, 0.4) : new Color(...(park && played ? mistColor(park.storm.strength, sky.daylight, hazeColor(sky)) : hazeColor(sky)));
    // Lightning lights the whole sky and land for an instant.
    if (park && park.storm.strength > 0) {
      const flash = under ? 0 : park.storm.flash;
      fogColor.lerp(fogColor, new Color(0.92, 0.94, 1), flash * 0.75);
      app.scene.ambientLight = new Color(...(sky.ambient.map((v) => v + flash * 0.9) as [number, number, number]));
    }
    app.scene.fog.color = fogColor;
    // A band of the fog's color low on the sky fades the horizon, more in haze, rain and snow (specs/35-graphics.md#distance-haze).
    scenery.setSkyHaze(fogColor, under ? 0 : skyHazeStrength(weather.haze, falling()));
    camera.camera!.clearColor = fogColor;
    // Haze and rain hide the stars and the moon.
    nightSky.update(eye, clock.hour, under ? 0 : sky.stars * (1 - weather.haze * 0.9) * (1 - falling()), fogColor, dayOf(clock.season));
    scenery.lights.update(clock.hour, clock.season);
    activities.season = clock.season;
    npcs.setSeason(clock.season);
    activities.frozen = (x, z) => world.ice?.frozen(x, z) ?? false;
    // The town's snow, from the weather's schedule alone (none in summer), on every surface facing up.
    world.snow = weather.snowDepth(Math.floor(weatherHours * 100) / 100);
    setSnow(world.snow, settings.quality !== 'low');
    Object.assign(roadWeather, { town: world.snow, falling: weather.snow + weather.hail, since: weather.sinceSnow(weatherHours), hour: clock.hour });
    if (world.snow <= 0) plowed.clear();
    else {
      roadLook.weather(roadWeather.falling, roadWeather.since, roadWeather.hour);
      const eyeAt = camera.getPosition();
      // Redrawn as the cells change, and each game minute as snow refills them.
      roadLook.plowed(eyeAt, plowed.version * 10000 + Math.floor(weatherHours * 60), () => plowed.open(snowSince));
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
      for (const s of (sledSpots ??= [...snowmobileSpots(world), ...[plowSpot(world)].filter((s) => s !== null)])) game.parkExtra(s);
    } else if (!winter && sledsOut) {
      sledsOut = false;
      for (const e of game.vehicles.filter((e) => (e.model === 'snowmobile' || e.model === 'plow') && e.id !== game.mode)) game.dropVehicle(e);
    }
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
        plowed.plow(lastBlade.x, lastBlade.z, blade.x, blade.z, plowRules.width, weatherHours, (x, z) => !!world.roadAt(x, z));
      lastBlade = { x: blade.x, z: blade.z };
      // In a shared town, everyone's streets clear (specs/48-seasons.md#snow-on-the-roads): a stroke every 4 m, sent once a second.
      if (lobby.client?.status === 'open' && Math.abs(p.speed) > plowRules.moving) {
        if (!plowFrom) plowFrom = { x: blade.x, z: blade.z };
        else if (Math.hypot(blade.x - plowFrom.x, blade.z - plowFrom.z) >= 4) {
          const r = (v: number) => Math.round(v * 10) / 10;
          plowOut.push([r(plowFrom.x), r(plowFrom.z), r(blade.x), r(blade.z), Math.round(weatherHours * 100) / 100]);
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
    if (plowClient !== plowHeard.client) plowHeard = { client: plowClient, read: 0 };
    if (plowClient && world.snow > 0)
      for (; plowHeard.read < plowClient.plowed.length; plowHeard.read++) {
        const k = plowClient.plowed[plowHeard.read];
        plowed.plow(k[0], k[1], k[2], k[3], plowRules.width, k[4], (x, z) => !!world.roadAt(x, z));
      }
    if (!game.paused) {
      wetness.step(dt, weather.rain);
      // The rain wets the ground the tires grip as well as the roads' look; in winter bare ground is always damp.
      world.wetness = world.snow > 0 ? Math.max(wetness.level, snowGround.damp) : wetness.level;
      surfaceEffects.update(dt, game, game.time, { wetness: wetness.level, wind: windDrift(weather.wind, weather.direction) });
      scenery.setWetness(wetness.look());
    }
    document.body.classList.toggle('underwater', under);
    audio.surroundings(weather.rain, under, rainWind(weather.wind), underRoof(game.firstPerson, game.current?.spec ?? (game.passenger ? specs[game.passenger.model] : undefined)), {
      hail: weather.hail,
      // Winter's wind is heard on its own (specs/48-seasons.md#sound): a breeze on a sunny day, a gale in a hailstorm.
      howl: weather.season === 'winter' ? 0.25 + 0.75 * rainWind(weather.wind) : 0,
    });
    water.update(eye, {
      time: game.time,
      waves,
      swell,
      ripples: ripples.active(game.time),
      wakes: wakes.uniforms(game.time, eye),
      wind: weather.wind,
      rain: under ? 0 : weather.rain,
      sunDirection: sky.sunIntensity > 0.05 ? [sky.sunDirection.x, sky.sunDirection.y, sky.sunDirection.z] : [0.3, 0.8, 0.2],
      sunColor: sky.sunIntensity > 0.05 ? (sky.sunColor.map((v) => v * Math.min(1, sky.sunIntensity / 1.6)) as [number, number, number]) : [0.12, 0.14, 0.2],
      ambient: sky.ambient,
      sky: sky.horizon,
      fogColor: [fogColor.r, fogColor.g, fogColor.b],
      fog: [app.scene.fog.start, app.scene.fog.end],
      doubleGamma: post.active,
    });
    sea.update(dt, eye, 150);
    snowfall.update({
      time: game.time,
      snow: under ? 0 : weather.snow,
      hail: under ? 0 : weather.hail,
      wind: windDrift(weather.wind, weather.direction),
      pixels: app.graphicsDevice.height / (2 * Math.tan(((camera.camera!.fov ?? 60) * Math.PI) / 360)),
      light: Math.max(sky.daylight, 0.15),
    });
    storyActors.update(dt, eye, goal()?.target ?? null);
    activityActors.update(dt, eye, game);
    // A speedboat challenge: buoys on the water, sacks in the boat, and a puff as sugar spills.
    const run = activities.running?.kind === 'challenge' ? activities.running : null;
    const sugarBoat = run ? activities.map.courses[run.course].vehicle : undefined;
    challengeActors.update(dt, eye, (x, z) => game.surfaceAt(x, z), sugarBoat ? (vehicles.get(sugarBoat)?.root ?? null) : null);
    const left = run?.run.sugar ?? 1;
    if (run && left < spilled - 0.004 && game.boat) {
      const at = game.boat.toWorld(new V3(0, 1.4, 2.4));
      effects.spill(at);
      spilled = left;
    } else if (left > spilled || !run) spilled = left;
    jetpackActors.update();
    winterGear.update();
    festive.update(clock.season, clock.hour);
    crowdOut = crowdOpen(clock.season, clock.hour);
    // The sleigh waits by the crash once its runners are on; a delivery round drops presents from it.
    const sleigh = game.vehicles.find((e) => e.model === 'sleigh');
    const sleighHome = santa.home();
    if (winter && santa.progress.step === 'ready' && !sleigh) game.parkExtra({ id: 'sleigh', model: 'sleigh', x: sleighHome.x - 4, z: sleighHome.z + 6, yaw: 0.6 });
    else if (sleigh && game.mode !== sleigh.id && (!winter || (!round && Math.hypot(sleigh.physics.body.position.x - sleighHome.x, sleigh.physics.body.position.z - sleighHome.z) > 60 && game.active && Math.hypot(game.active.x - sleigh.physics.body.position.x, game.active.z - sleigh.physics.body.position.z) > 150)))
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
      // The nearest reindeer within 40 m: following you, waiting by the sleigh, or out where it bolted.
      const a = game.active;
      const home = santa.home();
      const deer = [
        ...santa.herd.values(),
        ...(santa.progress.found.length && !game.vehicles.some((e) => e.model === 'sleigh' && e.id === game.mode) ? [{ x: home.x - 6, z: home.z - 6 }] : []),
        ...(santa.progress.step === 'reindeer' ? santa.missing() : []),
      ].sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0];
      nextReindeer = game.time + (santa.herd.size ? 4 : 8) + hash01('reindeer', Math.round(game.time)) * 6;
      if (deer && Math.hypot(deer.x - a.x, deer.z - a.z) < 40) audio.cue('reindeer', 0.45, { x: deer.x, y: world.terrain.heightAt(deer.x, deer.z) + 1.2, z: deer.z });
    }
    // The reindeer's bells shake as the sleigh lifts off and lands; Santa laughs at each step of the rescue.
    const up = !!sleigh && game.mode === sleigh.id && game.plane?.airborne === true;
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
    if (!round) presentsOut = housesReached = 0;
    if (round && !game.paused) {
      const riding = sleigh && game.mode === sleigh.id ? sleigh.physics.body : null;
      round.drop(dt, !!riding && game.plane?.airborne === true && keys.has('Space'), riding ? riding.position : { x: 0, y: 0, z: 0 }, riding ? riding.velocity : { x: 0, y: 0, z: 0 });
      // The storm round blows hard, gusting.
      const gale = roundDef?.wind ? roundDef.wind * (0.8 + 0.3 * Math.sin(game.time * 0.7)) : 0;
      round.step(dt, (x, z, y) => world.ground(x, z, y).y, windDrift(Math.max(weather.wind, gale), weather.direction));
      // Presents whooshing off the back, thumping down, and Santa's laugh for each house reached.
      if (round.presents.length > presentsOut && round.presents.length % 2 === 0) audio.cue('presentDrop', 0.3);
      presentsOut = round.presents.length;
      for (const p of round.presents)
        if (p.landed && !landedHeard.has(p)) {
          landedHeard.add(p);
          audio.cue('presentLand', 0.5, { x: p.x, y: p.y, z: p.z });
        }
      const reached = round.reached.filter(Boolean).length;
      if (reached > housesReached) audio.cue('santaLaugh', 0.55);
      housesReached = reached;
      if (round.done) {
        const score = round.score();
        const first = santa.progress.rounds === 0;
        const was = nextRound(santa.progress);
        santa.finishRound(score, roundDef?.id ?? 'millValley');
        const opened = deliveryRounds.find((d) => d.id !== was.id && roundUnlocked(santa.progress, d.id) && santa.progress.bests[d.id] === undefined);
        game.message(
          `Presents delivered: ${round.reached.filter(Boolean).length} of ${round.targets.length} houses · ${score} points${score >= 90 ? ' · gold!' : score >= 70 ? ' · silver' : score >= 50 ? ' · bronze' : ''}${opened ? ` · Next: ${opened.name}` : ''}${first ? ' · The sleigh waits at Pantoll now' : ''}`,
          9,
        );
        round = null;
        roundDef = null;
      }
    }
    santaActors.update(dt, clock.season, camera.getPosition(), !!game.vehicles.find((e) => e.model === 'sleigh'), round);
    if (plowTry && !game.paused) {
      if (!winter) plowTry = null;
      else {
        plowTry.step(dt, (x, z) => !!plowed.at(x, z));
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
    plowArrows.update(dt, plowTry?.route ?? null, (x, z) => !!plowed.at(x, z));
    if (winter && !skiRuns) skiRuns = skiRunDefs.flatMap((d) => (world.launches[d.launch] ? [skiRun(d, traceRun(world, world.launches[d.launch], (x, z, r) => forest.clutter(x, z, r)))] : []));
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
    showCard();
    fireActors.update(dt, eye);
    busStops.update(eye);
    scenery.update(eye, 2);
    scenery.updateFar(eye);
    signals.update(eye, traffic.time);
    listen(eye, dt);
    othersFx.update(dt, eye);
    fireworks();
    effects.update(dt);
    monsterActors.update(dt, eye, quality.detail > 1000 ? 400 : 250);
    npcs.update(dt, eye, quality.detail > 1000 ? 650 : 250, game.npcs !== undefined);
    // With no shadow map (Low), soft shadows on the ground under whatever stands near.
    groundShadows.update(quality.shadows === 0, eye, {
      walker: game.mode === 'foot' && !game.walker.swimming ? game.walker : null,
      people: game.npcs ? traffic.people : [],
      cars: game.npcs ? traffic.cars : [],
      vehicles: game.vehicles
        .filter((e) => e.spec.kind !== 'boat')
        .map((e) => {
          const b = e.physics.body;
          const s = e.spec;
          return {
            x: b.position.x,
            y: b.position.y,
            z: b.position.z,
            yaw: Math.atan2(-b.forward.x, -b.forward.z),
            length: s.length,
            width: s.kind === 'plane' ? s.wingspan * 0.6 : s.width,
            rest: s.kind === 'car' ? s.height * 0.5 : 1.8,
          };
        }),
      animals: wildlife.animals,
      monsters: monsters.monsters,
      horses: horses?.horses ?? [],
      standing: standingPeople,
    });
    // After the townsfolk, so leashes start at this frame's hands.
    animals.update(dt, eye, quality.detail > 1000 ? 400 : 220, game.npcs !== undefined);
    dinoActors?.update(game.paused ? 0 : dt, eye, quality.detail > 1000 ? 600 : 350, sharedClock());
    for (const b of game.bites.splice(0)) gore.bite(b, b.halved ? hero.look : null);
    gore.update(game.paused ? 0 : dt);
    officers.update(dt, eye, 250);
    {
      // Everything tied up in a web, you and other players too, and the swing lines.
      const town = townWebs({ traffic, wildlife, monsters, police });
      const others = remotes.webs();
      const w = game.walker;
      if (game.webbed > 0 && game.mode === 'foot') town.cocoons.push(personCocoon(w.x, w.y, w.z, w.yaw));
      for (const o of others.stuck) town.cocoons.push(personCocoon(o.x, o.y, o.z, o.yaw));
      const lines = [...others.lines];
      if (walker.web && !game.firstPerson) lines.push({ from: walker.rightHand(), to: walker.web });
      const beams = [...others.beams];
      if (game.beam) beams.push({ from: game.beam.from, to: game.beam.to });
      const cables = [...others.cables];
      if (walker.grapple && !game.firstPerson) cables.push({ from: walker.rightHand(), to: walker.grapple });
      webs.update(dt, town.cocoons, town.cars, lines, beams, cables, game.wingblades);
    }
    jail?.update(dt);
    hud.reticle();
    hudTime += dt;
    if (hudTime >= 0.07) {
      hud.text();
      hudTime = 0;
    }
  }
  frame(0);
  hud.text();
  app.on('update', frame);
  if (new URLSearchParams(location.search).has('stats')) showFrameStats(app);
  app.start();
  Object.assign(window, { simulator: { santa, plowed, park, horseActors, groundShadows, fires, fireActors, clouds: cloudsNow, windshield, cameraRig: rig, post, nightSky, surfaceEffects, headlightShadows, matchPlay, game, walker, effects, animals, npcs, world, forest, furniture, traffic, control, scenery, app, settings, clock, ocean, wakes, swell: () => swell, sky: () => sky, nav: hud.nav, mapPictures: hud.pictures, remotes, othersFx, lobby, vehicles, audio, wildlife, monsters, sealife, weather, story, activities, hero: () => hero, creator } });
}
