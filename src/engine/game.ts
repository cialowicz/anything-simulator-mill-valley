import { Companions } from './companions';
import { WashRenderer } from './car-wash';
import { carWashes, onWashLot } from '../world/wash-sites';
import { PlayerDino, DinoSnacks } from './player-dino';
import { outsideGear, racingGear } from '../gameplay/formula-gear';
import { formulaRainLight } from '../gameplay/formula-effects';
import { dressDriver, setFormulaLight } from './formula-actors';
import { RoadEffects, type Driven } from './formula-effects';
import { throwsFlames } from '../gameplay/exhaust-flames';
import { installFormula } from './game-formula';
import { installLaps } from './game-laps';
import { installPoints } from './game-points';
import { installPaceNotes } from './pace-notes';
import { LapGhostActor } from './lap-ghost';
import { TrialGhosts } from '../gameplay/trial-ghosts';
import { timedCar } from '../gameplay/hot-laps';
import type { GhostPose } from '../gameplay/ghost-path';
import { Furniture } from '../gameplay/furniture';
import { ParkScene } from './park';
import { stormRules } from '../gameplay/storm';
import { labOptions } from './render-lab';
import { DinoRenderer } from './dinos';
import { Gore } from './gore';
import { onIsland } from '../world/mesozoic';
import { lighthouseLayout } from '../world/lighthouse';
import { dockObstacles, fixedObstacles, installWorldObstacles, listed } from '../world/obstacle-sources';
import { LighthouseLight } from './lighthouse-light';
import { AirfieldLights } from './airfield-lights';
import { parkedCars } from '../gameplay/parked';
import { JailRenderer, OfficerRenderer } from './police-actors';
import { Wanted, jailCell, roadsFrom } from '../gameplay/wanted';
import { roadPoles } from '../world/street';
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
import { pressHandlers } from '../controls/bindings';
import { installCarRadio } from './car-radio';
import { installLiftPanel, liftKey } from './lift-panel';
import { GamepadControls } from '../controls/gamepad';
import { padName } from '../controls/pad-layout';
import { TouchControls } from '../controls/touch';
import { StartTitles } from '../gameplay/start-title';
import { showStartTitle } from './start-title';
import { showFrameStats } from './frame-stats';
import type { NetCast } from '../net/outbox';
import { townNetRules } from '../net/town-net';
import { seasonDays } from '../net/town-clock';
import { lastClutchTag } from '../gameplay/last-clutch';
import { GroundShadows, type ShadowCasters } from './ground-shadows';
import { breathe, type LoadingBar } from './startup';
import { rushRules } from '../gameplay/rush';
import { WindshieldView } from './windshield-view';
import { Emotes, emoteRules, emotes, type Emote } from '../gameplay/emotes';
import { Simulation } from '../gameplay/simulation';
import { loadStartPlace } from '../gameplay/start-place';
import { detailChoice, discovering, startHour } from '../url-options';
import { frameSteps } from '../gameplay/timing';
import { millValleyLayout } from '../gameplay/fleet';
import { loadCar, saveCar } from '../gameplay/your-car';
import { formulaRaceId, gunOf, looksThroughGlass, ridesInView, seatEye, specs } from '../gameplay/vehicles';
import { townSystems } from '../gameplay/town-setup';
import { loadMap } from '../world/map';
import { Forest } from '../world/trees';
import { propColliders, type PersonLook } from '../world/models';
import { placeColliders } from '../physics/world';
import { ParkObstacles, layOutParks } from '../world/parks';
import { createHud } from './hud';
import { CameraRig, nearClip } from './camera';
import { NpcRenderer, PlayerVehicleActor, WalkerActor, headlightShadows } from './actors';
import { WorldRenderer } from './world-render';
import { GameClock, HeldHour, skyAt, nightVisionBrightness, nightVisionSky } from '../gameplay/sky';
import { dayOf } from '../gameplay/seasons';
import { moonlightDirection } from '../gameplay/night-sky';
import { NightSkyRenderer } from './night-sky';
import { PostEffects } from './post';
import { usePaintSky } from './car-paint';
import { Wetness, flightHazeStart, hazeColor, postFor, rainInWind, smokySky, windDrift } from '../gameplay/graphics';
import { mistColor, nightRules, ParkNight, stormMist } from '../gameplay/park-night';
import { SurfaceEffects } from './surface-effects';
import { useHazeCulling } from './haze-culling';
import { setNightGlow, useCameraRelativeProjection, useCloudShadows, useRoadSnow, useSnow } from './meshes';
import { CloudDrift, cloudRules, cloudShade, cloudShadows, cloudsShowing, cloudTint } from '../gameplay/cloud-shadows';
import { cloudCover, deckShare, rainVisibility, starsSeen, stormDarkness } from '../gameplay/sky-cover';
import { AnimalRenderer } from './animals';
import { HorseRenderer } from './horse-actors';
import { horseHerd, roadCreatures } from '../gameplay/town-setup';
import { MonsterRenderer } from './monsters';
import { KeptOff } from '../gameplay/kept-off';
import { SignalRenderer } from './signals';
import { hornOf } from '../audio/horns';
import { SoundSystem } from '../audio/sound';
import { loadHero } from '../gameplay/character';
import { shopSpots } from '../gameplay/shops';
import { garageSpots } from '../gameplay/garage';
import { Story, characterIds, onMayoralBusiness, stepIds } from '../gameplay/story';
import { storyMap } from '../gameplay/story-map';
import { barricade } from '../gameplay/climb';
import { StoryRenderer } from './story-actors';
import { DialoguePanel, JournalPanel } from './story-ui';
import { Activities, activityRules, giverIds, giverNames, type GiverId } from '../gameplay/activities';
import { SergeantMissions, TailedCar } from '../gameplay/missions';
import { badges } from '../gameplay/garage';
import { lookCode } from '../gameplay/car-look';
import { pizzaScooter } from './pizza-scooter';
import { Fires } from '../gameplay/fires';
import { fireStoryRules } from '../gameplay/fire-story';
import { fireWeather, plumeHaze, plumeOf, smokeSlant } from '../gameplay/wildfire';
import { wildGround } from '../gameplay/wildfire-map';
import { dangerCloseRules } from '../gameplay/danger-close';
import { redFlagRules } from '../gameplay/red-flag';
import { DangerRenderer } from './danger-actors';
import { Cut } from './cut';
import { ClearedCourse, CourseKeeper } from '../gameplay/race-course';
import { FireRenderer, PlumeRenderer, ScorchRenderer } from './fire-actors';
import { BusStopRenderer } from './bus-stops';
import { activityMap } from '../gameplay/activity-map';
import { startDriveLog } from './drive-log-button';
import { startVehicleLab } from './vehicle-lab-panel';
import { labSearch, vehicleLabLayout, vehicleLabRules, wantsLab } from '../gameplay/vehicle-lab';
import { arrowsAhead, findRoute, routeArrows, type Route, type RouteArrow } from '../gameplay/navigation';
import { RouteArrows } from './plow-arrows';
import { ActivityRenderer } from './activity-actors';
import { ChallengeRenderer } from './challenge-actors';
import { ExhaustHeat } from './exhaust-heat';
import { FlightEffects } from './flight-effects';
import { JetpackRenderer } from './jetpack-actors';
import { jetpackRules } from '../gameplay/jetpack';
import { sheltered, Weather } from '../gameplay/weather';
import { ForecastStrip } from './forecast-strip';
import { useFogLayer } from './fog-layer';
import { fogAbove, fogColumn, fogLayer, fogOverhead, fogPaint, fogShare } from '../gameplay/fog';
import { aboardSailboat, sailingRules } from '../gameplay/sailing-wind';
import { Snowfall } from './snowfall';
import { snowGround } from '../gameplay/snow';
import { skyHazeStrength } from '../gameplay/graphics';
import { installWinter } from './game-winter';
import { installAutumn } from './game-autumn';
import { installRescues } from './game-rescues';
import { installDipsea } from './game-dipsea';
import { rescueJournal, rewardPaints } from '../gameplay/rescues';
import { installListening } from './game-sound';
import { installWeapons } from './game-weapons';
import { installMultiplayer } from './game-multiplayer';
import { installMenus } from './game-menus';
import { installCharacter } from './game-character';
import { photoAlbum } from './photo-album';
import { bindStoryButtons } from './story-buttons';
import { challengeCard } from './challenge-card';
import { Ripples, exposureAt, oceanField, pacificEdge, seaSurface, swellSet, waveSet, type Sea } from '../gameplay/water';
import { Wakes, wakeRules } from '../gameplay/wakes';
import { reefSpots, wreckSpot } from '../gameplay/sealife';
import { WaterRenderer } from './water';
import { SeaLifeRenderer } from './sealife';
import { V3 } from '../physics/math';
import { underRoof } from '../audio/mix';
import { rainWind } from '../audio/rain-dsp';
import { closeScale } from './close-models';
import { graphics, loadSettings } from '../settings';
import { browserStorage } from './settings-panel';
import { askAgain, EndKey, endRules, firstRunning, type Running } from '../gameplay/mission-end';
import { aircraftObjective } from '../gameplay/air-objective';
import { touchScreen } from '../controls/input-mode';

const horizon = new Color(0.83, 0.9, 0.92);

/** Starts the game on `canvas`; `status` and `loading` say how far along it is (specs/41-menus.md#loading). */
export async function startGame(canvas: HTMLCanvasElement, status?: (text: string) => void, loading?: LoadingBar) {
  const storage = browserStorage();
  /** Seconds of frames drawn, paused or not. */
  const ticks = { elapsed: 0 };
  // A touch screen means a tablet or phone, which starts on Medium (specs/09-settings.md). Touch
  // points count too: an iPad that supports the Apple Pencil can report a fine pointer.
  const touch = touchScreen(location.search, navigator.maxTouchPoints, (q) => matchMedia(q).matches);
  const settings = loadSettings(storage, location.search, { touch });
  /** The graphics level's numbers, changed from the Settings tab. */
  const gfx = { quality: graphics[settings.quality] };
  status?.('Loading Mill Valley…');
  const device = await createGraphicsDevice(canvas, import.meta.env.MODE === 'render-lab' ? labOptions(location.search) : { deviceTypes: [DEVICETYPE_WEBGL2] });
  device.maxPixelRatio = Math.min(window.devicePixelRatio, gfx.quality.pixelRatio);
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
  // What stands solid besides the buildings, each source added as it's made (src/world/obstacle-sources.ts).
  const obstacles = installWorldObstacles(world);
  obstacles.add(listed((x, z, r) => forest.trunks(x, z, r)));
  // Pitches, playgrounds and park benches; their equipment is solid too.
  const parks = layOutParks(world);
  const parkSolid = new ParkObstacles(parks, (x, z) => world.terrain.heightAt(x, z));
  obstacles.add(listed((x, z, r) => parkSolid.near(x, z, r)));
  const layout = millValleyLayout(world, forest);
  // ?lab: every wheeled vehicle in a row at Bolinas Mesa Air Base, with cones on its runway (specs/67-dynamics-lab.md#the-drivable-lab-lab).
  const labBase = wantsLab(location.search) ? world.airfields.find((f) => f.military) : undefined;
  const vehicleLab = labBase ? vehicleLabLayout(labBase) : null;
  if (vehicleLab) {
    layout.vehicles.push(...vehicleLab.vehicles);
    layout.places.push({ name: vehicleLabRules.place, place: vehicleLab.place });
  }
  const game = new Simulation(world, layout);
  const tables = parks.pieces.filter((p) => p.kind === 'picnicTable');
  game.tableTop = (x, z) => {
    for (const t of tables) {
      const dx = x - t.x,
        dz = z - t.z;
      if (Math.abs(dx) > 1.4 || Math.abs(dz) > 1.4) continue;
      const c = Math.cos(t.yaw),
        s = Math.sin(t.yaw);
      if (Math.abs(dx * c - dz * s) <= 0.95 && Math.abs(dx * s + dz * c) <= 0.86) return world.terrain.heightAt(t.x, t.z) + 0.8;
    }
    return undefined;
  };
  game.drivingModel = settings.drivingModel;
  // Your car, as the browser remembers it, waits at the start.
  const savedCar = loadCar(storage);
  if (savedCar) game.chooseCar(savedCar);
  const rememberCar = () => {
    const choice = game.yourCar();
    if (choice) saveCar(storage, choice);
    // The pause menu's Your car (src/engine/game-menus.ts) shows it.
    (document.getElementById('your-car') as HTMLSelectElement).value = choice?.model ?? '';
  };
  // Traffic, townspeople, wildlife, monsters and the police, built as the server's shared town builds them.
  // Winter's crowds round the festive trees, kept up to date each frame (the clock comes later).
  const festiveNow = { crowd: false };
  const town = townSystems(world, {
    cars: gfx.quality.cars,
    people: 80,
    benches: parks.pieces.filter((p) => p.kind === 'bench').map(({ x, z, yaw }) => ({ x, z, yaw })),
    night: () => sky.lightsOn,
    crowd: () => festiveNow.crowd,
  });
  const { traffic, control, wildlife, monsters, police, station } = town;
  // Street furniture: streetlights, stop signs, signal poles, and the shops' and garages'
  // signs. All solid; most get knocked flat by a fast car.
  const shops = shopSpots(world);
  const garageList = garageSpots(world);
  const furniture = new Furniture(
    [
      ...roadPoles(world, control).filter(p => !onWashLot(p.x, p.z, 1)),
      ...shops.filter(s => s.kind !== 'pet').map((s) => ({ kind: s.kind === 'barber' ? ('barberPole' as const) : ('clothesRack' as const), x: s.x, z: s.z, yaw: s.yaw })),
      ...garageList.map((g) => ({ kind: 'garageSign' as const, x: g.sign.x, z: g.sign.z, yaw: g.yaw })),
      ...(vehicleLab?.cones ?? []).map((c) => ({ kind: 'cone' as const, ...c })),
    ],
    (x, z) => world.terrain.heightAt(x, z),
  );
  // The airfields' buildings and the rest built into the map, the same on the home network's server.
  const fixedSolid = fixedObstacles(world);
  const lighthouse = world.lighthouse ? lighthouseLayout(world.lighthouse, (x, z) => world.terrain.heightAt(x, z)) : null;
  obstacles.add(listed((x, z, r) => furniture.near(x, z, r)));
  obstacles.add(listed((x, z, r) => fixedSolid.near(x, z, r)));
  const dockSolid = dockObstacles(world);
  obstacles.add(listed((x, z, r) => dockSolid.near(x, z, r)));
  game.furniture = furniture;
  // Trees Mr. Hangreen can fell (specs/37-superheroes.md).
  game.trees = forest;
  // Bushes to hide from the police in (specs/32-wanted.md#hiding-in-the-bushes).
  game.bushes = forest;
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
  // And Bald Hill's wild ones (specs/45-mesozoic-mountain.md#bald-hills-wild-dinosaurs).
  game.baldHill = town.baldHill ?? undefined;
  game.sheltersAt = world.mesozoic ?? undefined;
  game.gore = settings.gore;
  game.sensitivity = settings.mouse;
  game.yoke = settings.yoke;
  // Flying by the yoke or by mouse aim: touch screens always aim (applied each frame below).
  const flightPick = { plane: settings.planeFlight, heli: settings.heliFlight };

  app.scene.fog.type = 'linear';
  app.scene.fog.color = horizon;
  // And the fog that lies on the low ground some mornings (specs/12-day-and-night.md#fog).
  const layFog = useFogLayer(app);
  // Warm, bright fill so walls in shade keep their paint colors.
  app.scene.ambientLight = new Color(0.6, 0.6, 0.58);
  const camera = new Entity('Camera');
  camera.addComponent('camera', { clearColor: horizon, nearClip: nearClip.thirdPerson, farClip: gfx.quality.view, fov: 60 });
  app.root.addChild(camera);
  useCameraRelativeProjection(app, camera);
  useHazeCulling(app, camera);
  const shadeClouds = useCloudShadows(app);
  const ellipses: number[] = [], shadowDistances: number[] = [];
  const setSnow = useSnow(app);
  const setPaintSky = usePaintSky(device);
  const roadLook = useRoadSnow(app);
  const cloudDrift = new CloudDrift(world.terrain);
  /** The cloud shadows' darkness and the sky's cloud cover now, for checking them in the browser. */
  const cloudsNow = { drift: cloudDrift, shade: 0, cover: 0, showing: 0, deck: 0, dark: 0, visibility: Infinity };
  const sun = new Entity('Sun');
  sun.addComponent('light', {
    type: 'directional',
    intensity: 1.6,
    color: new Color(1, 0.95, 0.84),
    castShadows: gfx.quality.shadows > 0,
    shadowDistance: 75,
    shadowResolution: gfx.quality.shadows || 1024,
    shadowType: SHADOW_PCF3_32F,
    numCascades: 2,
    shadowBias: 0.3,
    normalOffsetBias: 0.05,
  });
  app.root.addChild(sun);
  const post = new PostEffects(app, camera, sun, detailChoice(location.search));
  post.setQuality(settings.quality);
  headlightShadows.size = postFor(settings.quality).headlightShadows;
  const moon = new Entity('Moon');
  moon.addComponent('light', { type: 'directional', intensity: 0, color: new Color(0.55, 0.65, 0.95), castShadows: false });
  app.root.addChild(moon);
  const clock = new GameClock();
  // The season first, so a pinned Sunset holds the season's sunset (specs/48-seasons.md).
  clock.season = settings.season;
  clock.setting = settings.time;
  // `?hour=` starts a running clock there rather than 2 pm (specs/09-settings.md#saving).
  const firstHour = startHour(location.search);
  if (firstHour !== null) clock.morning(firstHour);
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
  /** Game hours of weather so far: the schedule's clock, the server's in the lobby. */
  const weatherClock = { hours: 0 };
  /** A story's own night and dawn have no fog; the Dipsea's morning has the town's. */
  const fogHeldOff = () => clock.override !== null && dipsea.day.hour() === null && weather.breaking === 0;
  /** The fog lying now, how thick (0–1, eased so nothing that moves the clock snaps it in), and how much of it is over the camera. */
  const fogNow = { layer: fogLayer(0, 0), thickness: 0, overhead: 0, above: 0, top: 0, settled: false };
  /** Following the lobby's shared clock last frame. */
  let followingSky = false;
  const fogLook = { layer: fogNow.layer, drift: cloudDrift, eye: 0, above: 0, paint: [0, 0, 0] as [number, number, number] };
  const skyline = new Color(), layerColor = new Color(), fogColor = new Color();
  const deckColor: [number, number, number] = [0, 0, 0];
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
    // The wind the sailboat sails on: the way it blows, with a sailor's gusts and shifts (specs/40-watercraft.md#sailing-weather).
    wind: () => weather.felt(),
  };
  const sealife = town.sealife;
  game.sealife = sealife;
  let sky = skyAt(clock.hour, dayOf(clock.season));
  /** How hard anything falls from the sky, 0–1: rain in summer (as it was), snow and hail in winter. */
  const falling = () => Math.max(weather.rain, weather.snow * 0.7, weather.hail);
  /** Looking through night vision goggles now (specs/16-character.md#night-vision). */
  let seeingNight = false;
  /** How orange Fire Season's smoke has turned the daylight, 0–1 (specs/63-fire-season.md#the-story). */
  let smoky = 0;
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
      // Under the fog the sunlight comes through soft.
      sunIntensity: sky.sunIntensity * (1 - weather.haze * 0.6) * (1 - 0.65 * fogNow.overhead),
      skyTint: gray(sky.skyTint, weather.haze * 0.75).map((v) => v * (1 - falling() * 0.3)) as [number, number, number],
    };
    // The strongest storms darken the sky and the light (specs/35-graphics.md#cloud-cover); the
    // island story's storm, below, has its own darkening instead.
    const storming = Math.min(1, weather.storm / stormRules.gather[2]);
    const dark = stormDarkness(falling()) * (1 - storming);
    if (dark > 0) {
      const dim = (c: [number, number, number], k: number) => c.map((v) => v * (1 - k)) as [number, number, number];
      sky = {
        ...sky,
        horizon: dim(sky.horizon, 0.45 * dark),
        skyTint: dim(sky.skyTint, 0.45 * dark),
        ambient: dim(sky.ambient, 0.3 * dark * sky.daylight),
        sunIntensity: sky.sunIntensity * (1 - 0.5 * dark),
      };
    }
    // The island story's storm darkens the sky as it gathers, so the park's lamps stand out.
    // Only by day: a stormy night is dark enough.
    const gathered = storming * sky.daylight;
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
    if (smoky > 0) sky = smokySky(sky, smoky);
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
  // Worked out once: it also places the activities, below (specs/35-graphics.md#memory).
  const activitySpots = activityMap(world, layout);
  const trialStarts = activitySpots.trials.map((t) => t.start);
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
  const scenery = new WorldRenderer(app, world, forest, gfx.quality, parks, furniture, {
    spots: game.parked,
    live: game.parkedLive,
    changed: game.parkedChanged,
  });
  // Far scenery doesn't cast the sun's shadows: 250 m past where they're drawn (specs/35-graphics.md#frame-rate).
  scenery.shadowReach = () => (sun.light!.castShadows ? sun.light!.shadowDistance + 250 : Infinity);
  const water = new WaterRenderer(app, world.terrain, gfx.quality.detail, ocean);
  water.setCreekThaw(world.muirWoods?.thaw ?? null);
  const snowfall = new Snowfall(app);
  const nightSky = new NightSkyRenderer(app);
  nightSky.setReach(gfx.quality.view);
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
  const animals = new AnimalRenderer(app, wildlife, traffic, (x, z) => world.terrain.heightAt(x, z));
  // People and animals throw short shadows: 50 m past where they're drawn.
  const nearShadows = () => (sun.light!.castShadows ? sun.light!.shadowDistance + 50 : Infinity);
  animals.shadowReach = nearShadows;
  // Each herd drawn by its own renderer: the park's and Bald Hill's.
  const playerDino = new PlayerDino(app);
  const snacks = new DinoSnacks(app);
  const dinoActors = [town.dinos, town.baldHill].flatMap((herd) => (herd ? [new DinoRenderer(app, herd, (x, z) => world.terrain.heightAt(x, z))] : []));
  const lighthouseLight = lighthouse ? new LighthouseLight(app, lighthouse) : null;
  const airfieldLights = new AirfieldLights(app, world);
  const gore = new Gore(app, world);
  const horseActors = horses ? new HorseRenderer(app, horses, (x, z) => world.terrain.heightAt(x, z)) : null;
  const monsterActors = new MonsterRenderer(app, monsters);
  wildlife.spawnAll(game.active);
  monsters.spawnAll(game.active);
  sealife.spawnAll(game.active);
  applySky();
  scenery.setSky(sky);
  // Barber poles and clothing racks outside the real shops, and garages at the repair shops,
  // tire shops and car dealers, each with a wrench sign (all street furniture, above).
  game.spots = shops;
  const companions = new Companions(app, game);
  game.garages = garageList;
  game.wash.sites = carWashes;
  const washRenderer = new WashRenderer(app, carWashes, world.terrain);
  // Around where you start: the saved Start at place, which the menus then take you to
  // (specs/13-navigation.md#where-you-start), so it isn't built around downtown first.
  const startIndex = loadStartPlace(storage, layout.places.map((p) => p.name), labSearch(location.search));
  const startPoint = startIndex > 0 ? layout.places[startIndex].place : layout.start;
  // In its season from the start, so nothing's built for summer and then again (specs/35-graphics.md#memory).
  scenery.setSeason(clock.season);
  await scenery.primeInSteps(new Vec3(startPoint.x, 0, startPoint.z));
  // Player vehicles come and go as cars are taken from traffic.
  const vehicles = new Map<string, PlayerVehicleActor>();
  const syncVehicles = () => {
    for (const e of game.vehicles) {
      if (e.id === formulaRaceId) continue;
      // A new coat of paint rebuilds the car's model.
      const actor = vehicles.get(e.id);
      if (actor && (actor.paint !== e.paint || actor.look !== lookCode(e.look) || actor.entry !== e)) {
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
  game.pet = hero.pet;
  if (hero.dino && game.changeDino(hero.dino)) hero = { ...hero, dino: undefined };
  /** Goggles come with your clothes, which a superhero's suit replaces. */
  const goggled = () => !hero.dino && hero.look.nvg === 'goggles' && !hero.look.suit && outsideGear(hero.look).helmet === undefined;
  game.wearGoggles(goggled());
  game.wearSnowshoes(!hero.dino && hero.look.boots === 'snowshoes' && !hero.look.suit && outsideGear(hero.look).suit === undefined);
  // The story: missions from the town's people, pickups and discoveries, saved as you go.
  const story = new Story(storyMap(world, layout, game.garages, monsters.options.safe), { storage, monsters });
  story.heroName = hero.name;
  story.discovering = discovering(location.search);
  // The nest cracks open, and swells before it slams (specs/22-story.md#the-nest-fight).
  monsterActors.nestOpen = () => (story.boss()?.stage ?? 1) >= 2;
  monsterActors.nestSwell = () => story.nestFx.swelling(story.clockTime);
  // The climb up the grade (specs/22-story.md#the-climb): the Wreck's barricade stands solid
  // until it's won, and the Goo's slicks are slippery.
  obstacles.add((x, z, r, out) => {
    const w = story.map.climb[0];
    if (story.progress.step === 'nest' && w && Math.hypot(w.x - x, w.z - z) < r + 12) for (const o of barricade(story.map, story.progress, (gx, gz) => world.ground(gx, gz, 1e4).y)) out.push(o);
  });
  world.gripAt = (x, z) => story.gripAt(x, z);
  // Activities: time trials, Biscuit, pizza deliveries and photo spots, alongside the story.
  const activities = new Activities(activitySpots, { storage, playerName: () => hero.name, route: (a, b) => findRoute(world, a, b, 'drive')?.length ?? null });
  // Read when asked, so set once rather than a new closure every frame.
  activities.clutch = () => story.lastClutch;
  activities.frozen = (x, z) => world.ice?.frozen(x, z) ?? false;
  // Fires for Chief Ruiz's engine to put out (specs/42-jobs.md#fires).
  const fires = new Fires();
  game.fires = fires;
  activities.fires = fires;
  const fireActors = new FireRenderer(app, fires);
  // Captain Hollis's wildfires: over the grass and scrub, only in fire weather, the burned ground blackened (specs/42-jobs.md#wildfires).
  activities.wildGround = wildGround(world);
  activities.fireWeather = () => fireWeather(weather);
  // The tanker's retardant coats a wildfire's ground where it lands (specs/27-cargo-plane.md#retardant).
  game.onRetardant = (x, z, radius) => activities.retardant(x, z, radius);
  // Red Flag Day has six fires at once, the others one (specs/63-fire-season.md#red-flag-day).
  const scorches = Array.from({ length: redFlagRules.fires }, (_, i) => new ScorchRenderer(app, () => activities.blazes()[i]?.cells() ?? (activities.blazes().length ? [] : null), (x, z) => world.terrain.heightAt(x, z)));
  // Its column of smoke, seen from miles off (specs/42-jobs.md#wildfires).
  const plumes = Array.from({ length: redFlagRules.fires }, (_, i) => new PlumeRenderer(
    app,
    () => {
      const fire = activities.blazes()[i];
      return fire && !fire.done ? plumeOf(fire.burning, game.wind, activities.burnover?.column(game.wind)) : null;
    },
    (x, z) => world.terrain.heightAt(x, z),
  ));
  const plume = plumes[0];
  // Danger Close's crew, line and smoke, and the ring where the tanker's retardant would land (specs/63-fire-season.md#danger-close).
  const dangerActors = new DangerRenderer(app, (x, z) => world.ground(x, z, 1e4).y);
  const cut = new Cut(() => game.cutOver());
  game.onCut = (title, quick) => cut.show(title, quick);
  // E in a time trial's or rally stage's start gate, on a road cleared for you (specs/24-activities.md#time-trials).
  const cleared = new ClearedCourse({ world, game, activities, keeper: new CourseKeeper({ traffic, monsters, wildlife }), send: (id) => lobby.client?.townEvent({ k: 'course', id }) });
  activities.clearRoad = (trial) => cleared.begin(trial);
  game.raceOffer = () => activities.raceOffer(game);
  game.raceAct = () => void activities.race(game);
  game.gridHold = () => activities.onGrid;
  // Your best run drives with you (specs/24-activities.md#ghosts).
  activities.ghosts = new TrialGhosts(activitySpots.trials, storage, () => timedCar(game));
  const trialGhost = new LapGhostActor(app);
  const groundSlope = ({ x, y, z, yaw }: GhostPose) => {
    const at = (d: number) => world.ground(x - Math.sin(yaw) * d, z - Math.cos(yaw) * d, y + 1).y;
    return (at(1.3) - at(-1.3)) / 2.6;
  };
  const busStops = new BusStopRenderer(app, world, traffic.busStops);
  // Sergeant Ogden's missions, driving their cars on the police's roads (specs/42-jobs.md#the-sergeants-missions).
  const fireGround = new KeptOff(monsters, wildlife);
  const sergeant = new SergeantMissions(wanted.roads, monsters);
  activities.missions = {
    start: (id) => sergeant.start(id, game),
    step: (dt) => sergeant.step(dt, game),
    objective: () => sergeant.objective(),
    stop: () => sergeant.stop(game),
  };
  // The car a fare wants followed, on the same roads (specs/42-jobs.md#regulars).
  const tailed = new TailedCar(wanted.roads);
  activities.tail = {
    start: () => tailed.start(game),
    step: (dt) => tailed.step(dt, game),
    at: () => tailed.at(),
    stop: () => tailed.stop(game),
    tidy: () => tailed.tidy(game),
  };
  // Gio's scooter, once it's earned (specs/42-jobs.md#what-stars-earn).
  const parkScooter = pizzaScooter(game, activities);
  // Time trial gates are solid while they stand (specs/24-activities.md).
  const gateSolid = propColliders('raceGate');
  obstacles.add((x, z, r, out) => {
    for (const g of activities.shownGates(game))
      if (Math.hypot(g.x - x, g.z - z) < r + 8) for (const o of placeColliders(gateSolid, g.x, g.z, Math.atan2(-g.dx, -g.dz), world.ground(g.x, g.z, 1e4).y)) out.push(o);
  });
  // Mesozoic Mountain's story and storm (specs/45-mesozoic-mountain.md#the-story-blackout).
  /** The park's cast with you, for your next pose. */
  const parkOut: { cast: NetCast | null } = { cast: null };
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
            send: (cast) => void (parkOut.cast = cast),
          },
          storage,
          (x, z, r) => {
            let n = 0;
            for (const t of forest.within(x - r, z - r, x + r, z + r)) if (Math.hypot(t.x - x, t.z - z) < r) n++;
            return n;
          },
        )
      : null;
  if (park) {
    park.discovering = story.discovering;
    game.onFed = () => park.extras.fedOne();
    game.parkOffer = () => park.offer();
    game.parkAct = () => park.act();
    obstacles.add(listed((x, z, r) => park.obstacles(x, z, r)));
  }
  // The main story's held night, and whether it was dark last frame.
  const heldHour = new HeldHour();
  const storyNight = new ParkNight();
  let storyDark = false;
  const santaNight = new ParkNight();
  // A night rescue's held dark (specs/57-rescues.md#the-brooding-benevolent-billionaire--gliding-grappling-and-wingblades).
  const rescueNight = new ParkNight();
  // A foggy rescue's mist, 0–1, eased in and out.
  let rescueMist = 0;
  let santaDarkWas = false;
  // Co-op: Pilot Frank rides with one player at a time on Glow Watch (specs/49-the-tide-things.md#glow-watch).
  story.frankLink = {
    taken: () => {
      const c = lobby.client;
      const holder = game.shared && c ? c.state['story:frank'] : '';
      return typeof holder === 'string' && holder !== '' && holder !== c?.id;
    },
    hold: (mine) => {
      const c = lobby.client;
      if (game.shared && c?.id) c.send({ t: 'ask', name: 'story:frank', value: mine ? c.id : '' });
    },
  };
  // Co-op: Dee rides with one player at a time on The Dive (specs/49-the-tide-things.md#the-dive).
  story.deeLink = {
    taken: () => {
      const c = lobby.client;
      const holder = game.shared && c ? c.state['story:dee'] : '';
      return typeof holder === 'string' && holder !== '' && holder !== c?.id;
    },
    hold: (mine) => {
      const c = lobby.client;
      if (game.shared && c?.id) c.send({ t: 'ask', name: 'story:dee', value: mine ? c.id : '' });
    },
  };
  // Co-op: Ranger Kai rides with one player at a time (specs/22-story.md#ranger-kai-rides-along).
  story.kaiLink = {
    taken: () => {
      const c = lobby.client;
      const holder = game.shared && c ? c.state['story:kai'] : '';
      return typeof holder === 'string' && holder !== '' && holder !== c?.id;
    },
    hold: (mine) => {
      const c = lobby.client;
      if (game.shared && c?.id) c.send({ t: 'ask', name: 'story:kai', value: mine ? c.id : '' });
    },
  };
  const activityActors = new ActivityRenderer(app, world, activities);
  // A flight challenge's rings, balloons, target and thermals (specs/43-flight-challenges.md).
  const challengeActors = new ChallengeRenderer(app, world, activities);
  // The jet pack's rack, and the pack on it or set down (specs/43-flight-challenges.md#the-jet-pack).
  const flightEffects = new FlightEffects(app);
  const exhaustHeat = new ExhaustHeat(app, camera);
  const jetpackActors = new JetpackRenderer(app, game);
  wanted.onBusted = () => {
    activities.quit(game, 'Busted!');
    // Officers who were with you go back to the station.
    police.dismissAll();
  };
  game.story = {
    step: (dt, sim) => {
      story.step(dt, sim);
      activities.step(dt, sim);
      parkScooter();
      cleared.step();
      fireGround.hold(activities.quietGround());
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
  // On a story mission, a honk lets you off with the police (specs/32-wanted.md#official-mayoral-business).
  game.mayoral = () => onMayoralBusiness(story.progress.step);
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
  const photos = photoAlbum(app, canvas, storage, activities);
  // The first visit's choices, and starting the story over.
  const openFirstTab = bindStoryButtons(storage, story, game, () => lobby.client);
  /** Seeing through night vision goggles, or not: the sky and the scenery change with it. */
  const seeNight = (seeing: boolean) => {
    if (seeing === seeingNight) return;
    seeingNight = seeing;
    document.body.classList.toggle('nightvision', seeing);
    applySky();
    scenery.setSky(sky);
  };
  // Your character: the creator, the shops, the hero picker and the garage.
  /** What you're wearing over your own look: your runner's kit in the Dipsea (specs/60-dipsea.md). */
  let costume: PersonLook | null = null;
  const { creator, dress, setGear, garage } = installCharacter({
    game,
    world,
    layout,
    story,
    storage,
    walker,
    hero: () => hero,
    setHero: (changed) => (hero = changed),
    goggled,
    costume: () => costume,
    seeNight,
    rememberCar,
    signs: () => badges.filter((b) => activities.earned(b)),
    controls: () => controls,
    lobby: () => lobby,
  });
  loading?.stage('people');
  await breathe();
  const npcs = new NpcRenderer(app, traffic, traffic.air);
  npcs.shadowReach = nearShadows;
  const groundShadows = new GroundShadows(app, world);
  const noShadowCasters: ShadowCasters = { walker: null, people: [], cars: [], vehicles: [], animals: [], monsters: [], horses: [], standing: [] };
  // The story's people and the job givers stand still: their shadows' spots, found once.
  const standingPeople = [...characterIds.map((id) => story.map.characters[id]), ...characterIds.map((id) => story.map.gathering[id]), ...giverIds.map((id) => activities.map[id])];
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
  const liftPanel = installLiftPanel(game);
  // Hero Headquarters' elevator cabins: under you while you ride, and under anyone else in its tube.
  scenery.liftRiders = () => {
    const others: { x: number; y: number; z: number }[] = [];
    for (const m of remotes.markers()) {
      const pose = remotes.poseOf(m.id);
      if (pose?.k === 'foot') others.push({ x: pose.x, y: pose.y, z: pose.z });
    }
    return { others, yours: game.lift && world.hq ? game.walker.y - world.hq.plaza : null };
  };
  storyActors.players = playersOnFoot;
  storyActors.talking = () => dialogue.speaking();
  storyActors.night = () => sky.lightsOn;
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
    if (formula.intercept(code) || laps.intercept(code)) return true;
    // Delete starts a time trial or challenge again while one can be (specs/24-activities.md#time-trials);
    // otherwise it resets, in input.ts. Even when the start is blocked: it says so, and doesn't tow you home.
    if ((code === 'Backspace' || code === 'Delete') && !game.paused && dipsea.day.canRetry()) {
      dipsea.day.retry(game);
      return true;
    }
    if ((code === 'Backspace' || code === 'Delete') && !game.paused && activities.canRetry(game)) {
      activities.retry(game);
      return true;
    }
    // Hero Headquarters' elevator panel, while it's open, takes 1–3 for its stops.
    const stop = game.liftPanel ? liftKey(code) : null;
    if (stop !== null) {
      game.chooseLift(stop);
      return true;
    }
    const n = /^Digit([1-4])$/.exec(code);
    if (!n || !emoting.picking) return false;
    emote(emotes[Number(n[1]) - 1]);
    return true;
  });
  // The tabs are bound now: open the menu on Stories for a first visit, Locations after (specs/41-menus.md#tabs).
  openFirstTab();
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

  const forecastStrip = new ForecastStrip(document.getElementById('forecast')!);
  const showForecast = () => forecastStrip.update(weather, weatherClock.hours, { hour: clock.hour, held: clock.override !== null || clock.setting !== 'cycle', noFog: fogHeldOff() });

  // The big map pauses the game while it's open (specs/13-navigation.md#the-big-map).
  hud.mapClosed = backToGame;
  extraKeys.Tab = () => {
    if (!game.paused) pauseFor(() => hud.openMap());
  };
  extraKeys.KeyP = () => {
    if (game.paused) return;
    const eye = camera.getPosition(),
      ahead = camera.forward;
    // On Mesozoic Mountain, a dinosaur in front of you comes first.
    if (park?.photo({ x: eye.x, z: eye.z }, { x: ahead.x, z: ahead.z })) return;
    // On Ranger Ash's salmon count, a redd you're facing from the bank (specs/55-muir-woods.md#salmon-count-winter-only).
    if (activities.countRedd(game, { x: eye.x, y: eye.y, z: eye.z, dx: ahead.x, dz: ahead.z })) return;
    const spot = activities.snap(game, { x: eye.x, z: eye.z, dx: ahead.x, dz: ahead.z });
    if (spot) photos.snap(spot.id);
  };
  /**
   * What's running that X, the pause menu's End button or fast travel would end, once asked
   * (specs/24-activities.md#ending-early): an activity, the island story, or a winter run.
   */
  const running = (): Running | null => {
    const name = activities.runningName();
    return firstRunning([formula.running(),name ? { name, end: () => activities.quit(game, `Ended ${name}`) } : null, rescues.running(), park?.running(), winter.running(), autumn.running(), dipsea.day.running(game)]);
  };
  game.dinoBusy = () => !!running();
  /** Ends it, saying so. */
  const endRunning = (r: Running) => {
    r.end();
    game.message(`Ended ${r.name}`, 3);
  };
  // X twice ends it: the first press says so.
  const endKey = new EndKey();
  extraKeys.KeyX = () => {
    const r = running();
    if (endKey.press(game.time, r && { name: r.name, end: () => endRunning(r) }) === 'asked') game.message(askAgain(r!.name, document.body.classList.contains('touch-input'), gamepad.active ? padName('a', gamepad.id) : undefined), endRules.again);
  };
  // R turns a capsized boat back upright (specs/40-watercraft.md#riding), and a car on its side
  // or roof (specs/04-driving-physics.md). With a gun in hand it reloads, in input.ts; racing again is Delete's.
  extraKeys.KeyR = () => {
    if (!game.paused && !game.rightBoat()) game.rightCar();
  };
  // The story's next stop is far off with nothing on the way, and it's what the HUD shows (specs/22-story.md#skipping-a-dull-drive).
  const dullDrive = () => !game.paused && !game.dino && !game.handsOff && !activities.running && !activities.nextLeg && story.trip(game) !== null && goal()?.text === story.objective(game).text;
  hud.dullDrive = dullDrive;
  // Fire Season's next mission, while it's what the HUD shows (specs/63-fire-season.md#the-story).
  const goOn = () => {
    const offer = game.paused || game.dino || game.handsOff || game.helpless ? null : activities.storyOffer;
    if (!offer || goal()?.text !== activities.objective(game)?.text) return null;
    return offer.again ? { key: 'Try again', touch: 'Try again' } : { key: 'Go on', touch: 'Next mission' };
  };
  hud.goOn = goOn;
  extraKeys.KeyY = () => {
    const next = activities.nextLeg;
    if (!next && goOn()) return void activities.goOn(game);
    if (!next && dullDrive()) return void story.skip(game);
    if (game.paused || !next || game.mode !== next.vehicle) return;
    pauseFor(() => dialogue.showLines(giverNames.dot, [{
      text: activities.tripBriefing(next),
      choices: [{ label: "Let's go!", next: 1 }, { label: 'Stay here', next: -1 }],
    }], agreed => {
      if (agreed) activities.continueTrip(game, next);
    }));
  };
  hud.retry = () => !activities.running && activities.canRetry(game);
  // A flight challenge's results card, while it shows (specs/43-flight-challenges.md#scoring).
  const showCard = challengeCard(activities, () => dipsea.day.card());
  journal.extras = () => {
    const album = photos.load();
    return {
      ...activities.journal(),
      album: activities.map.photos.filter((p) => activities.progress.photos.includes(p.id)).map((p) => ({ name: `${p.subject.name} from ${p.name}`, image: album[p.id] ?? null })),
      ...(park ? park.extras.lines() : { guide: [], jobs: [] }),
      heroes: rescueJournal(rescues.rescues.progress),
    };
  };
  extraKeys.KeyL = () => game.toggleSiren();
  extraKeys.KeyN = () => {
    game.toggleNightVision();
    dress();
  };
  extraKeys.KeyJ = () => {
    if (!game.paused) pauseFor(() => journal.show());
  };
  const goal = () =>
    wanted.objective() ??
    winter.santaObjective() ??
    // In an aircraft: a flying job's goal from the runway on; otherwise the take-off hints on the
    // ground, and the story's or park's objective, with its beacon, once in the air (specs/05-flight.md#the-hud-in-the-air).
    aircraftObjective(game.plane, activities.flying(), () => dipsea.day.objective() ?? winter.skiObjective() ?? autumn.mtbObjective() ?? autumn.halloweenObjective() ?? autumn.bolinasObjective() ?? rescues.objective() ?? activities.objective(game) ?? park?.objective() ?? santa.objective(clock.season) ?? story.objective(game));
  // The motion tracker's blips, or the runners round you in the Dipsea (specs/60-dipsea.md).
  hud.motion = () => dipsea.day.race?.field.filter((r) => r.near) ?? park?.motion() ?? [];
  hud.speech = () => dipsea.day.speech() ?? park?.speech() ?? null;
  hud.objective = goal;
  // Santa's round on the maps: the town's ring and its houses.
  hud.deliveries = () => winter.deliveries();
  // What's said over the radio comes first, in the same place, until there's no time left to wait (specs/63-fire-season.md#smokejumpers).
  hud.dropReady = () => (activities.canDrop(game) && !(activities.fireRun && !activities.fireRun.urgent && game.notice)) || autumn.canDropC130Pumpkin();
  hud.dropDoes = () => (activities.fireRun ? (activities.fireRun.word?.() ?? 'Go') : 'Drop the crate');
  // The police station on the maps, beside the activities.
  const stationMark = station ? [{ x: station.x, z: station.z, kind: 'police' as const, done: false }] : [];
  hud.places = () => [...activities.places(), ...stationMark];
  hud.people = () => characterIds.map((id) => ({ ...story.placeOf(id), news: story.hasNews(id) }));
  // Not the Last Clutch: nothing in it fights, and finding it up the creek is the point (specs/55-muir-woods.md#the-last-clutch).
  hud.monsters = () => monsters.monsters;
  hud.threats = () => monsters.monsters.filter((m) => m.state !== 'defeated' && m.tag !== lastClutchTag);
  // Sound starts with the Play click, since browsers only allow audio after one.
  const audio = new SoundSystem();
  audio.volume = settings.volume;
  audio.radioVolume = settings.radioVolume;
  document.getElementById('play')!.addEventListener('click', () => audio.start());
  document.addEventListener('visibilitychange', () => audio.hidden(document.hidden));
  // With the LAN server, Join game opens the lobby; its Enter game starts the game as Play does.
  const enterGame = (pointerType: string | undefined) => {
    audio.start();
    controls.play(pointerType);
  };
  // Playing together (specs/31-multiplayer.md): the lobby and chat, the shared town, other
  // players and what they fire, matches, co-op, and what you send them.
  const multiplayer = installMultiplayer({ app, world, game, storage, settings, clock, weatherClock, hero: () => hero, enterGame, audio, camera, rig, fromEye, hud, town, horses, horseActors, gore, story, santa: () => santa, vehicles, extraKeys, ticks, emoting, wanted, activities, parkOut, hold: () => weapons.hold() });
  const { lobby, remotes, effects, sentFx, othersFx, matchPlay } = multiplayer;
  const roadEffects = new RoadEffects(app);
  const formula = installFormula(app, game, world.lagunitas, storage, () => lobby.client, pauseFor, {
    look: () => hero.look, creating: () => creator.open, setGear, liveDialog: controls.liveDialog,
  });
  // Lap times in anything with wheels, and a ghost of each vehicle's best (specs/83-ridge-lap-times.md).
  const laps = installLaps(app, game, world.lagunitas, storage, {
    pauseFor, busy: () => game.inMatch || !!running(),
    cheer: (at) => void audio.cue('crowdCheer', 0.6, at),
  });
  // Points for slides, near misses and jumps, except in a job or a mission (specs/84-driving-points.md#when).
  const points = installPoints(game, storage, () => game.inMatch || (activities.running?.kind !== 'trial' && !!running()));
  const pace = installPaceNotes(game, activities);
  // Who rides with you, unseen inside (specs/08-player-and-carjacking.md#whos-aboard).
  hud.aboard = () =>
    game.mode === 'foot'
      ? []
      : [
          // Other players: in multiplayer, the driver you ride with and the passengers.
          ...remotes.aboard(game.mode === 'passenger' ? (game.passenger?.driver ?? null) : game.current ? remotes.me : null),
          ...activities.passengers(game),
          ...police.recruits().filter((o) => o.riding).map((o) => ({ name: o.name, color: '#8fd0ff' })),
          ...(park?.passengers() ?? []),
          // Ranger Kai, up the grade (specs/22-story.md#ranger-kai-rides-along).
          ...(story.kai.with && story.kai.aboard === game.current?.id ? [{ name: 'Ranger Kai', color: '#a8c070' }] : []),
          // Pilot Frank, on Glow Watch (specs/49-the-tide-things.md#glow-watch).
          ...(story.frank.with && story.frank.aboard === game.current?.id ? [{ name: 'Pilot Frank', color: '#8fc0ff' }] : []),
          // Dee, holding the boat on The Dive (specs/49-the-tide-things.md#the-dive).
          ...(story.dee.with && story.dee.aboard === game.current?.id ? [{ name: 'Dee', color: '#f0b060' }] : []),
        ];
  // Touch controls, like Minecraft on the iPad: shown while playing with touch.
  const touchControls = new TouchControls(game, controls, {
    lobby: () => lobby.client?.status === 'open',
    usable: () => document.getElementById('prompt')!.textContent!.startsWith('Use ·'),
    nextLeg: () => !!activities.nextLeg,
    dullDrive,
    goOn: () => goOn()?.touch,
    retry: () => !!formula.running() || dipsea.day.canRetry() || activities.canRetry(game),
    drop: () => activities.canDrop(game) || autumn.canDropC130Pumpkin(),
    // At the chunkin' cannon, Fire rather than Punch (specs/52-autumn.md).
    cannon: () => autumn.chunkinActive(),
    radio: () => carRadio.now(),
  });
  // A gamepad, whenever one's button is pressed (specs/87-gamepad.md).
  const gamepad = new GamepadControls(game, controls, () => touchControls.now());
  hud.touch = () => document.body.classList.contains('touch-play') && !gamepad.active;
  hud.padKeys = () => gamepad.strip();
  // Browsers let sound start only from a click, a tap or a key: begun by the gamepad, it waits for one.
  const soundAllowed = () => (navigator as { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true;
  for (const type of ['pointerdown', 'keydown'] as const) document.addEventListener(type, () => played && audio.start(), { once: true });
  // The car radio (specs/89-car-radio.md).
  const carRadio = installCarRadio({
    game, audio, storage,
    by: () => (gamepad.active ? { with: 'pad', more: padName('left', gamepad.id) } : { with: document.body.classList.contains('touch-play') ? 'touch' : 'keys' }),
  });
  Object.assign(extraKeys, carRadio.picks);
  // What's just started, and where (specs/88-starting-titles.md).
  const startTitles = new StartTitles();
  // Actions done by a press, on the keys the bindings give them (specs/59-flight-controls.md#bindings).
  Object.assign(
    extraKeys,
    pressHandlers({
      ...carRadio.handlers,
      throttleUp: () => (game.pressPower(), true),
      // A pilot's ramp, or on foot the binoculars.
      ramp: () => (game.current ? (game.toggleRamp(), true) : false),
      binoculars: () => (game.toggleBinoculars(), true),
      gear: () => (game.toggleGear(), true),
      flaps: () => game.cycleFlaps(),
      gunner: () => (game.toggleGunner(), true),
      // A crate out of the C-130's open ramp on a cargo drop (specs/42-jobs.md#cargo-drops), or a pumpkin.
      drop: () => activities.drop(game) || autumn.dropC130Pumpkin(),
      // Brooding Benevolent Billionaire calls the Nightcar, Webshot the Webcar (specs/37-superheroes.md).
      heroCar: () => {
        if (game.callCar()) audio.honk(false, hornOf(game.heroCar));
        return true;
      },
    }),
  );
  extraKeys.Afterburner = () => game.pressPower(true);
  extraKeys.KeyM = () => {
    audio.muted = !audio.muted;
  };
  let wasAirborne = false,
    lastVy = 0;
  // Weapons and powers on screen and in your ears.
  const weapons = installWeapons({ app, game, audio, effects, sentFx, othersFx, rig, fromEye, officers, park, story, remotes, forest, walker, ticks, town, client: () => lobby.client });
  // The sugar left when it last puffed out of its sacks.
  let spilled = 1;
  // Winter (specs/48-seasons.md): installed once the sound, the lobby and the controls are up.
  const winter = installWinter({ app, world, obstacles, game, forest, furniture, traffic, storage, settings, weather, clock, weatherClock, ticks, festiveNow, audio, water, roadLook, setSnow, camera, keys, client: () => lobby.client });
  const autumn = installAutumn({ app, world, game, forest, traffic, storage, settings, weather, clock, audio, camera, ticks, client: () => lobby.client });
  const { santa } = winter;
  // E at Ranger Ash's lost hiker helps them up (specs/55-muir-woods.md#lost-hiker), before the seasons' own.
  {
    const prevExtra = game.extraAction;
    game.extraAction = () => {
      const label = activities.hikerAction(game);
      return label ? { label, run: () => activities.helpHiker(game) } : (prevExtra?.() ?? null);
    };
  }
  // Rescues from Vindicators Viewtower's Mission Room (specs/57-rescues.md).
  const rescues = installRescues({ app, world, game, storage, pauseFor, backToGame, shake: (s) => rig.shake.quake(s) });
  // Chrome and Neon at the Suit Station for a hero with gold in all his rescues (specs/57-rescues.md#rewards).
  creator.crewHelmet = () => activities.progress.fireStory?.helmet === true;
  creator.rewards = (id) => rewardPaints(rescues.rescues.progress, id);
  // The Dipsea, on summer mornings (specs/60-dipsea.md). Last, so a race has E to itself.
  const dipsea = installDipsea({
    app, world, game, forest, traffic, wildlife, monsters, storage, clock, pauseFor, backToGame,
    busy: () => running()?.name ?? null,
    wear: (look) => {
      costume = look;
      // Yourself again: the hero you've picked, who may have changed meanwhile.
      if (!look) game.hero = hero.look.suit ?? null;
      dress();
    },
    detail: () => gfx.quality.detail,
    player: () => walker.person,
    people: standingPeople,
    client: () => lobby.client,
    match: () => multiplayer.currentMatch() !== null,
    sharedTown: multiplayer.sharedTown,
    remotes,
    cheer: (at, level = 0.5) => void (at ? audio.cue('crowdCheer', level, at) : audio.loadCheer()),
  });
  /**
   * The shared clock things are drawn and heard by (docs/object-model-design.md): in the shared
   * town, the server's, as late as the town is drawn; alone, the game's own.
   */
  const sharedClock = () => (game.shared && lobby.client ? lobby.client.serverNow() - townNetRules.delay : game.time);
  const { listen } = installListening({ game, world, audio, camera, town, activities, npcs, remotes, othersFx, sentFx, fires, forest, furniture, weather, clock, ocean, rig, dinoActors, santa, winter, festiveNow, ticks, sky: () => sky, lastVulcan: weapons.lastVulcan, client: () => lobby.client, sharedClock });
  // The pause menu and the Settings tab: directions, your car, fast travel, the Activities tab,
  // where you start, and settings that apply at once.
  game.timedRace = () => !!formula.running() || activities.running?.kind === 'trial' || activities.running?.kind === 'challenge' || winter.skiRacing() || !!autumn.mtbRunning();
  game.timedLap = () => laps.laps?.running ?? false;
  const menus = installMenus({ formula:formula.open, laps, points, app, device, world, layout, game, storage, settings, gfx, flightPick, clock, weather, audio, camera, sun, post, nightSky, scenery, town, hud, activities, story, forest, parks, park, santa, winter, autumn, horses, rescues: rescues.rescues, dipsea: dipsea.day, toMissionRoom: rescues.toRoom, rememberCar, running, endRunning, client: () => lobby.client });

  // Arrows on the road to the island story's next step (specs/45-mesozoic-mountain.md#directions):
  // laid once along each route the directions find, and the stretch ahead shown.
  const storyArrows = new RouteArrows(app, world, 'Story route arrows');
  const laid = new WeakMap<Route, { id: number; arrows: RouteArrow[] }>();
  let routesLaid = 0;
  const showStoryArrows = () => {
    const drive = hud.roadArrows();
    if (!drive) return storyArrows.show('', []);
    let l = laid.get(drive.route);
    if (!l) laid.set(drive.route, (l = { id: ++routesLaid, arrows: routeArrows(drive.route) }));
    storyArrows.show(String(l.id), arrowsAhead(l.arrows, drive.along));
  };

  // ?drivelog: records how you drive, for playtesting the controls (specs/30-touch-controls.md#drive-log).
  const driveLog = new URLSearchParams(location.search).has('drivelog') ? startDriveLog(game, activities, touchControls) : null;
  // ?lab: O steps through the driving models for this visit. The strip shows the setting and telemetry.
  const labPanel = vehicleLab ? startVehicleLab(game) : null;
  if (labPanel) extraKeys.KeyO = () => void labPanel.cycle();
  let played = false,
    hudTime = 0,
    skyTime = 0;
  function frame(dt: number) {
    gamepad.update(dt);
    touchControls.update();
    game.flight = flightPick.plane;
    game.heliFlight = flightPick.heli;
    game.touch = controls.touch && !gamepad.active;
    multiplayer.sync();
    // Standing on an elevator stop's square as another player's ride leaves it, you go too.
    if (!game.paused && world.hq && !game.lift)
      for (const m of remotes.markers()) {
        const p = remotes.poseOf(m.id);
        if (p?.k === 'foot' && p.lf && game.joinLift(p.lf[0], p.lf[1], p.lf[2])) break;
      }
    if (!game.paused) {
      if (!played && gamepad.active && !soundAllowed()) game.message('Press a key or click once for sound', 6);
      played = true;
      const title = startTitles.step({ now: ticks.elapsed, running: running()?.name ?? null, mission: story.progress.step, cutting: cut.up, place: hud.place(game.active.x, game.active.z) });
      if (title) showStartTitle(title);
      // Shots go where the camera (and its crosshair) points.
      const eyePos = camera.getPosition(),
        look = camera.forward;
      // On foot, at a turret's gun (specs/39-military-vehicles.md), and riding with the pistol out.
      const spec = game.current?.spec;
      const turret = Boolean(spec && gunOf(spec)) && game.mode === game.current?.id;
      const riding = Boolean(game.armory.current && game.rider);
      game.aimRay = game.mode === 'foot' || turret || riding || game.gunnerSeat ? { origin: new V3(eyePos.x, eyePos.y, eyePos.z), dir: new V3(look.x, look.y, look.z) } : null;
      // What you can see decides when left vehicles go home.
      const flat = Math.hypot(look.x, look.z) || 1;
      game.eye = { x: eyePos.x, y: eyePos.y, z: eyePos.z, dx: look.x / flat, dz: look.z / flat };
      for (const h of frameSteps(dt)) {
        game.step(h, keys);
        formula.step();
        if (game.current?.model === 'formula' && game.car) roadEffects.step(game.car);
        laps.step();
        points.step();
        driveLog?.step(h, keys);
        labPanel?.step(h);
        stepped();
      }
      multiplayer.step(dt);
    }
    ticks.elapsed += dt;
    // In the lobby, the town clock and weather are everyone's, run by the server's time even
    // while paused; otherwise they're this player's own.
    const shared = lobby.client?.skyNow() ?? null;
    if (shared) {
      clock.season = shared.season;
      clock.follow(shared.hour, shared.time);
      weatherClock.hours = shared.hours;
      weather.setting = shared.weather;
      weather.season = shared.season;
    } else if (followingSky) {
      clock.season = settings.season;
      clock.setting = settings.time;
      weather.setting = settings.weather;
      weather.season = settings.season;
    }
    menus.labelWeather(clock.season);
    if (shared || followingSky) document.body.classList.toggle('sky-by-host', !!shared && !lobby.client?.host);
    followingSky = !!shared;
    // The island story and its storm, over whatever the weather is.
    if (park) {
      const look = camera.forward;
      park.update(dt, camera.getPosition(), { x: look.x, z: look.z }, sharedClock());
      park.light(dt, clock, weather);
      weather.storm = park.storm.strength;
      for (const t of park.thunder.splice(0)) audio.thunder(t.distance, t.bearing);
      // The storm's thunder and the plant eaters' grunts, loaded the first time the island or its storm is near.
      if (park.storm.strength > 0 || onIsland(game.active.x, game.active.z)) audio.loadPark();
    }
    // The main story's night: Glow Watch, from Frank's briefing until the glows are found
    // (specs/49-the-tide-things.md#the-missions). The island's night, if it's on, comes first.
    {
      const dark = story.nightHeld;
      const over = !dark && stepIds.indexOf(story.progress.step) > stepIds.indexOf('glow');
      // Alone, the clock moves on to morning as the watch ends; together, the sky eases back to the town's.
      if (storyDark && over && !shared) clock.morning(nightRules.dawnHour);
      storyDark = dark;
      const hour = storyNight.hold(game.paused ? 0 : dt, clock.base, dark, over);
      // Santa's mission is at night from start to finish (specs/48-seasons.md#the-rescue); dawn once he's flown off.
      const santaDark = winter.santaNight();
      const santaOver = !santaDark && winter.santaDawn();
      if (santaDarkWas && santaOver && !shared) clock.morning(nightRules.dawnHour);
      santaDarkWas = santaDark;
      const santaHour = santaNight.hold(game.paused ? 0 : dt, clock.base, santaDark, santaOver);
      // Ash's lost hiker is searched for at dusk: alone, a cycling clock moves on to it if it's still day.
      if (activities.takeDusk() && !shared) {
        const day = seasonDays[clock.season],
          dusk = day.sunset - activityRules.lostHiker.dusk;
        if (clock.base >= day.sunrise && clock.base < dusk) clock.morning(dusk);
      }
      const halloweenHour = autumn.duskOverride();
      const rescueDark = rescues.rescues.night();
      const rescueHour = rescueNight.hold(game.paused ? 0 : dt, clock.base, rescueDark, false);
      // Fire Season's, going on from there once it's over.
      const mine = !shared && clock.setting === 'cycle';
      const jobHour = heldHour.update(game.paused ? 0 : dt, activities.heldHour(seasonDays[clock.season].sunset, !mine), clock, mine);
      if (!park?.nightActive) clock.override = storyNight.active ? hour : santaNight.active ? santaHour : rescueNight.active ? rescueHour : (dipsea.day.hour() ?? jobHour ?? halloweenHour);
    }
    // The shared weather changes even while this player is paused.
    if (shared && game.paused) weather.update(weatherClock.hours);
    if (!game.paused) {
      if (!shared) {
        clock.step(dt);
        weatherClock.hours += dt / 60;
      }
      // Aboard a sailboat the weather turns livelier for you (specs/40-watercraft.md#sailing-weather).
      const r = sailingRules;
      weather.sailing = Math.max(0, Math.min(1, weather.sailing + (aboardSailboat(game) ? dt / r.in : -dt / r.out)));
      // Fire Season's own weather, at once behind its cut, and away again slowly (specs/63-fire-season.md#the-story).
      const held = activities.storyWeather;
      const away = dt / fireStoryRules.ease;
      weather.dry = held ? 1 : Math.max(0, weather.dry - away);
      weather.breaking = held === 'home' ? activities.breaking : Math.max(0, weather.breaking - away);
      smoky = held ? activities.storySmoke : Math.max(0, smoky - away);
      weather.update(weatherClock.hours);
      // A thunderstorm's lightning, the same moments for everyone, all around (specs/20-water.md#thunderstorms).
      const bolts = weather.lightning.update(dt, weather.thunder, stormRules.rollOut, { now: sharedClock(), x: 0, z: 0 });
      for (const t of bolts.thunder) audio.thunder(t.distance, t.bearing);
      if (weather.thunder > 0) audio.loadThunder();
      waves = bay.waves = waveSet(weather.wind, weather.direction);
      swell = bay.swell = swellSet(weather.wind);
      // Vehicles stir the water; raindrops patter on it. Boats and floatplanes going faster
      // leave a wake instead (the game drops it, specs/20-water.md#wakes).
      for (const e of game.vehicles) {
        const hull = e.spec.kind === 'boat' || (e.spec.kind === 'plane' && !!e.spec.floats);
        if (hull && Math.abs(e.physics.speed) >= wakeRules.minSpeed) continue;
        if (e.physics.wet && Math.abs(e.physics.speed) > 1 && Math.floor(ticks.elapsed / 0.25) !== Math.floor((ticks.elapsed - dt) / 0.25))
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
    const rainLight = formulaRainLight(sharedClock(), sky.lightsOn, weather.rain, world.wetness);
    const raceBang = formula.frame(dt, rainLight);
    laps.frame(dt);
    points.frame(dt);
    pace.frame(dt);
    trialGhost.draw(game.paused ? 0 : dt, activities.ghosts!.ghost?.model ?? 'sport', activities.ghostPose, game.active, groundSlope);
    const viewer = camera.getPosition();
    const richScale = closeScale(camera.camera!.fov);
    let driven: Driven | null = null;
    for (const v of vehicles.values()) {
      v.update(dt, viewer, richScale);
      // The creator orbits up to five metres out. Keep nearby cars from
      // covering the outfit, including when standing beside a parked car.
      const at = v.entry.physics.body.position;
      v.root.enabled = !creator.open || (v.entry.id !== game.mode &&
        Math.hypot(at.x - game.walker.x, at.z - game.walker.z) > 6);
      v.lights(v.entry.id === game.mode);
      if (v.entry.model === 'formula') {
        const driving = v.entry.id === game.mode;
        dressDriver(app, v.root, driving ? racingGear(hero.look, 0) : null, game.firstPerson);
        setFormulaLight(app, v.root, rainLight && driving && !v.entry.burnt);
      }
      if (v.entry.id === game.mode && !v.entry.burnt && game.car && throwsFlames(v.entry.model)) driven = { id: v.entry.id, model: v.entry.model, root: v.root, car: game.car };
      // From your own seat, in first person, its glass isn't drawn (specs/58-seat-view.md#glass).
      v.seatView(!creator.open && !garage.open && game.firstPerson && v.entry.id === game.mode);
    }
    audio.backfire(Math.max(raceBang, roadEffects.draw(game.paused ? 0 : dt, driven)), !!game.car?.spec.formula);
    // The herd first, so riders (you and others) sit on it as drawn.
    horseActors?.update(dt, camera.getPosition(), gfx.quality.detail > 1000 ? 500 : 280, richScale);
    // Others in the town, and where you are for them, 15 times a second.
    remotes.update(dt, camera.getPosition(), rainLight);
    // A friend in your gunner's seat aims your gun (specs/49-the-tide-things.md#dees-boat).
    const gunner = game.current && game.mode === game.current.id ? gunOf(game.current.spec)?.gunner : undefined;
    const crew = gunner !== undefined ? remotes.crew.find((c) => c.seat === gunner) : undefined;
    game.crewAim = crew ? { yaw: crew.tu[0], pitch: crew.tu[1] } : null;
    game.refreshRide();
    if (!game.paused || !formula.running()) multiplayer.sendPose(dt);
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
    // On a Canopy Line zip line: the trolley along the cable over your head (specs/55-muir-woods.md#riding).
    const zip = game.mode === 'foot' ? game.walker.zip : null;
    const zipLine = zip ? world.muirWoods?.course?.lines[zip.line] : undefined;
    const zipAlong = zip && zipLine ? zipLine.cable.tangent(zip.ride.d) : null;
    walker.zipline = zip && zipAlong ? { yaw: Math.atan2(-zipAlong.x, -zipAlong.z), pitch: Math.asin(zipAlong.y), tuck: zip.ride.tuck } : null;
    walker.feet = game.mode === 'foot' ? (game.gear?.kind ?? null) : null;
    walker.crouch = game.mode === 'foot' ? (game.walker.sneaking ? 0.6 : Math.min(1, game.walker.crouch ?? 0)) : 0;
    const mount = game.mode === 'foot' && game.horses?.riding ? (horseActors?.saddle(game.horses.riding.id) ?? null) : null;
    walker.lifting = game.held !== null || game.carrying !== null || autumn.carryingPumpkin() || dipsea.day.trophy === 'you';
    walker.grapple = game.mode === 'foot' ? (game.walker.grapple?.hook ?? null) : null;
    // Eyeblast's eye beam: fingers to his visor, head turned along the beam, a crackle and sparks.
    weapons.pose();
    const harness = bike?.spec.kind === 'plane' && saddle ? vehicles.get(bike.id)?.harness : null;
    const glider = bike && harness ? game.plane : undefined;
    if (glider && harness) walker.hang(dt, harness, glider.airborne || !glider.onGround, glider.speed);
    else if (bike && saddle && bike.spec.kind !== 'plane') walker.ride(dt, saddle, bike.spec.style, weapons.hold());
    // In a gyrocopter's open front seat (specs/43-flight-challenges.md#the-gyrocopter).
    else if (bike && saddle && bike.spec.kind === 'plane' && bike.spec.gyro) walker.ride(dt, saddle, 'gyro');
    else if (pillion) walker.ride(dt, pillion.seat, pillion.style);
    // On horseback, seen from outside.
    else if (mount && !creator.open && !game.firstPerson && !game.binoculars) walker.astride(dt, mount.point, mount.rotation, weapons.hold());
    else walker.update(dt, game.walker, creator.open || (game.mode === 'foot' && ((!game.firstPerson && !game.lift && !game.binoculars) || tumbling || !played)), weapons.hold(), weapons.punch(), weapons.slash());
    // Inside a hut, or bitten in half, there's nobody to draw.
    if (!creator.open && (game.shelter?.kind === 'hut' || (game.halved && game.knockedOut > 0))) walker.person.visible = false;
    if (game.dino && !creator.open) walker.person.visible = false;
    playerDino.draw(game.walker, creator.open ? undefined : game.dinoFrame, game.time, richScale > 0);
    snacks.update(game.paused ? 0 : dt, game.dinoTown, playerDino, game.walker, audio, rig.shake);
    walker.detail(richScale, viewer);
    // An emote plays while you stand there, hands free.
    const w0 = game.walker;
    liftPanel.update();
    emoting.update(dt, { free: game.mode === 'foot' && !game.helpless && !w0.swimming && !w0.airborne && !game.binoculars && !game.armory.current, moving: Math.hypot(w0.forward, w0.side) > 0.6 });
    walker.gesture = emoting.shown;
    walker.climbing = dipsea.day.race?.you.walking ?? false;
    // Landing hard on foot jolts the view.
    if (game.mode === 'foot' && wasAirborne && !game.walker.airborne && !game.walker.swimming) {
      rig.shake.landing(-lastVy);
      // Coming down hard: a thud (specs/10-sound.md#impacts).
      if (-lastVy > 7) audio.land(Math.min(1, (-lastVy - 7) / 10));
    }
    wasAirborne = game.walker.airborne;
    lastVy = game.walker.vy;
    if (creator.open) rig.showcase(dt, game);
    else if (garage.open && game.current) rig.showroom(dt, game.current);
    else rig.update(dt, game, !played);
    // Keep camera low inside the tall corn-stalk rows during a Bolinas corn maze run.
    if (!creator.open && autumn.inCornMaze()) {
      const p = camera.getPosition();
      const capY = world.terrain.heightAt(game.walker.x, game.walker.z) + 1.95;
      if (p.y > capY) camera.setPosition(p.x, capY, p.z);
    }
    // Rain on the windshield from the seat of a closed car or a cockpit; a car's wipers sweep it.
    const seat = game.current;
    const wash = game.wash.ride;
    audio.carWash(game.paused || wash?.blocked ? undefined : wash?.elapsed, game.wash.completed);
    windshield.update(game.paused || wash?.blocked ? 0 : dt, {
      wash: wash?.elapsed,
      inside: !creator.open && game.firstPerson && !!seat && looksThroughGlass(seat.spec),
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
    scenery.swayTrees(game.time, weather.wind, weather.direction);
    cloudsNow.shade = cloudShade(sky, Math.max(weather.rain, fogNow.overhead, Math.min(1, weather.storm / stormRules.gather[2])));
    // How much of the sky is cloud (specs/35-graphics.md#cloud-cover): only the clouds showing throw shadows.
    const cover = cloudCover(weather.haze, falling());
    const showing = cloudsShowing(scenery.clouds, cover);
    Object.assign(cloudsNow, { cover, showing: showing.length, deck: deckShare(cover), dark: stormDarkness(falling()) });
    if (cloudsNow.shade > 0) cloudShadows(showing, cloudDrift, sky.sunDirection, eye, cloudRules.nearest, ellipses, shadowDistances);
    shadeClouds(cloudsNow.shade, ellipses);
    // See farther from the air, keep the haze close on the ground.
    const altitude = Math.max(0, eye.y - world.terrain.heightAt(eye.x, eye.z));
    const reach = played ? Math.min(1, altitude / 600) : 0;
    const seen = {
      start: flightHazeStart(reach, sky.daylight, Math.max(weather.haze, falling())),
      end: Math.min(gfx.quality.view - 500, gfx.quality.haze + reach * (gfx.quality.airHaze - gfx.quality.haze)),
    };
    // The fog on the low ground: a layer of its own, not a distance (specs/12-day-and-night.md#fog).
    const fogWant = played && !fogHeldOff() ? weather.fog * weather.fogHours(clock.hour) : 0;
    // Switched off, it goes with its top where it was; another fog's top is taken up at 15 m/s.
    if (!fogNow.settled || fogNow.thickness === 0) fogNow.top = weather.fogHeight;
    else if (fogWant > 0) fogNow.top += Math.max(-15 * dt, Math.min(15 * dt, weather.fogHeight - fogNow.top));
    // Lying there already as you start to play.
    fogNow.thickness = fogNow.settled ? fogNow.thickness + Math.max(-dt / 4, Math.min(dt / 4, fogWant - fogNow.thickness)) : fogWant;
    fogNow.settled = played;
    // Storms close the fog in, and falling rain or snow caps the view on every level, Ultra too.
    const visibility = rainVisibility(falling(), reach);
    cloudsNow.visibility = visibility;
    const hazeEnd = Math.min(seen.end * (1 - weather.haze * 0.45), visibility);
    const clearView = { start: Math.min(seen.start * (1 - weather.haze * 0.4), hazeEnd * 0.4), end: hazeEnd };
    // A foggy rescue's mist comes in over a few seconds and lifts after (specs/57-rescues.md#eyeblast--beam-work-and-careful-aim).
    const mistWant = played ? rescues.rescues.fog() : 0;
    rescueMist += Math.max(-dt / 6, Math.min(dt / 4, mistWant - rescueMist));
    // The island story's mist is its own distance, whatever the graphics setting or the weather's haze.
    const mist = Math.max(park && played ? park.storm.strength : 0, rescueMist);
    const fog = (park && played) || rescueMist > 0.001 ? stormMist(mist, altitude, clearView) : clearView;
    // Under water it closes in to about 25 m, blue-green.
    const under = eye.y < game.surfaceAt(eye.x, eye.z) - 0.02;
    // Under a roof (the Viewtower's lobby, garage, lounge) nothing falls round you, and the rain's heard on the roof.
    const roofed = sheltered(world.ceiling(eye.x, eye.z, eye.y), eye.y);
    app.scene.fog.start = under ? 0 : fog.start;
    app.scene.fog.end = under ? 25 : fog.end;
    // The clouds fade into the haze toward the edge of what's drawn, not within a few kilometers,
    // though never past three times the fog's distance: a storm still hides them.
    // Grayer as the sky thickens and darker in the strongest storms; the deck behind them darker still.
    const tint = cloudTint(sky).map((v) => v * (1 - 0.12 * cloudsNow.deck) * (1 - 0.45 * cloudsNow.dark)) as [number, number, number];
    const cloudReach = under ? 1 : Math.min(3, (gfx.quality.view - 500) / Math.max(1, app.scene.fog.end));
    scenery.tintClouds(tint, cloudReach, cover);
    for (const p of plumes) p.update(dt, eye, (d) => plumeHaze(d, app.scene.fog, cloudReach));
    // Far hills fade into a blue haze by day.
    if (under) fogColor.set(0.1, 0.34, 0.4);
    else fogColor.set(...((park && played) || rescueMist > 0.001 ? mistColor(mist, sky.daylight, hazeColor(sky)) : hazeColor(sky)));
    // Lightning lights the whole sky and land for an instant: the island story's storm's, or a thunderstorm's.
    const lightning = park && park.storm.strength > 0 ? park.storm : weather.lightning;
    if (lightning.strength > 0) {
      const flash = under ? 0 : lightning.flash;
      fogColor.lerp(fogColor, new Color(0.92, 0.94, 1), flash * 0.75);
      // A far strike lights up the sky and mist, hardly the land around you.
      app.scene.ambientLight = new Color(...(sky.ambient.map((v) => v + flash * lightning.glow ** 2 * 0.9) as [number, number, number]));
    }
    app.scene.fog.color = fogColor;
    const low = fogLayer(under ? 0 : fogNow.thickness, fogNow.top, fogNow.layer);
    flightEffects.update(game, game.paused ? 0 : dt, falling(), fogNow.thickness, low, eye);
    fogNow.above = fogAbove(low, eye.y);
    fogNow.overhead = fogOverhead(low, eye.y);
    const paint = fogPaint(sky, fogNow.above, fogLook.paint);
    fogLook.eye = eye.y;
    fogLook.above = fogNow.above;
    layFog(fogLook);
    // In it, the sky closes over, down to the horizon in the fog's own color: twice as fast as what's
    // in it fades, or a thin fog let the Milky Way through.
    const overhead = 2 * low.density * fogColumn(low, eye.y);
    scenery.setSkyFog(paint, overhead);
    const closed = fogShare(overhead * 4);
    skyline.lerp(fogColor, layerColor.set(...paint), closed);
    setPaintSky(skyline.r, skyline.g, skyline.b, Math.max(closed, cloudsNow.deck));
    // The overcast deck behind the clouds: mostly the haze they fade into far off, with a little
    // of their own gray undersides, so the gaps read as more cloud.
    const deckBlend = 0.3 + 0.2 * sky.daylight;
    deckColor[0] = fogColor.r + (tint[0] * 0.77 - fogColor.r) * deckBlend;
    deckColor[1] = fogColor.g + (tint[1] * 0.8 - fogColor.g) * deckBlend;
    deckColor[2] = fogColor.b + (tint[2] * 0.82 - fogColor.b) * deckBlend;
    scenery.setSkyDeck(deckColor, under ? 0 : cloudsNow.deck);
    // A band of the fog's color low on the sky fades the horizon, more in haze, rain and snow (specs/35-graphics.md#distance-haze).
    // In the island storm's thick mist the low sky goes the mist's gray too, so no far ridge shows against it.
    const misted = park && played && fog.end < 600 ? 1 : 0;
    scenery.setSkyHaze(skyline, under ? 0 : Math.max(misted, closed, skyHazeStrength(weather.haze, falling())));
    camera.camera!.clearColor = skyline;
    // Haze and rain hide the stars and the moon.
    nightSky.update(eye, clock.hour, under ? 0 : sky.stars * (1 - weather.haze * 0.9) * (1 - falling()) * starsSeen(cover) * (1 - fogShare(overhead)) ** 2, skyline, dayOf(clock.season));
    scenery.lights.update(clock.hour, clock.season);
    scenery.setSeason(clock.season);
    hud.setSeason(clock.season);
    activities.season = clock.season;
    npcs.setSeason(clock.season);
    winter.frameSnow(dt);
    if (!game.paused) {
      wetness.step(dt, weather.rain);
      // The rain wets the ground the tires grip as well as the roads' look; in winter bare ground is always damp.
      world.wetness = world.snow > 0 ? Math.max(wetness.level, snowGround.damp) : wetness.level;
      surfaceEffects.update(dt, game, game.time, { wetness: wetness.level, wind: windDrift(weather.wind, weather.direction) });
      scenery.setWetness(wetness.look());
    }
    document.body.classList.toggle('underwater', under);
    // Rain in the wind: leaning with it, and in a high wind sweeping through in waves with the gusts (specs/20-water.md#weather).
    const rainy = rainInWind(weather.rain, weather.wind, weather.direction, weather.gust);
    audio.surroundings(rainy.amount, under, rainWind(weather.wind), roofed || underRoof(game.firstPerson, game.current?.spec ?? (game.passenger ? specs[game.passenger.model] : undefined)), {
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
      rain: under || roofed ? 0 : weather.rain,
      rainDrift: rainy.drift,
      rainShown: weather.rain > 0 ? rainy.amount / weather.rain : 1,
      sunDirection: sky.sunIntensity > 0.05 ? [sky.sunDirection.x, sky.sunDirection.y, sky.sunDirection.z] : [0.3, 0.8, 0.2],
      sunColor: sky.sunIntensity > 0.05 ? (sky.sunColor.map((v) => v * Math.min(1, sky.sunIntensity / 1.6)) as [number, number, number]) : [0.12, 0.14, 0.2],
      ambient: sky.ambient,
      sky: sky.horizon.map((v, i) => v + (paint[i] - v) * fogNow.overhead) as [number, number, number],
      fogColor: [fogColor.r, fogColor.g, fogColor.b],
      fog: [app.scene.fog.start, app.scene.fog.end],
      doubleGamma: post.active,
    });
    const focalPixels = device.height / (2 * Math.tan(((camera.camera!.fov ?? 60) * Math.PI) / 360));
    companions.update(game.paused ? 0 : dt, walker, remotes, audio, sky.lightsOn, richScale > 0, creator.open);
    washRenderer.update(game.wash, vehicles.get(game.mode)?.root, eye, focalPixels, settings.quality === 'low');
    exhaustHeat.update(settings.quality, game.time, vehicles.values(), remotes);
    sea.update(game.paused ? 0 : dt, eye, 150, focalPixels);
    snowfall.update({
      time: game.time,
      snow: under || roofed ? 0 : weather.snow,
      hail: under || roofed ? 0 : weather.hail,
      wind: windDrift(weather.wind, weather.direction),
      pixels: focalPixels,
      light: Math.max(sky.daylight, 0.15),
    });
    storyActors.update(dt, eye, goal()?.target ?? null);
    activityActors.update(dt, eye, game);
    const drops = activities.drops();
    dangerActors.update(dt, eye, activities.scene(), smokeSlant(game.wind), (d) => plumeHaze(d, app.scene.fog, 1), (x, z) => game.holdPoint(x, z));
    dangerActors.torch(dt, game.tool === 'torch' && game.mode === 'foot' ? walker.rightHand() : null, game.walker.yaw, game.toolOn);
    const overFire = game.plane && activities.blazes().some((f) => Math.hypot(game.active.x - f.origin.x, game.active.z - f.origin.z) < dangerCloseRules.aim);
    // Marker smoke in hand, where it would land (specs/63-fire-season.md#you-have-the-radio).
    const thrown = game.tool === 'smoke' && activities.fireRun?.ready ? game.throwAim() : null;
    const aim = thrown ? { ...thrown, radius: 4 } : overFire && !game.tanksDry ? game.retardantAim() : null;
    dangerActors.aim(aim, (aim && drops?.aimAt?.(aim)) || 'off');
    rig.dropRun = aim !== null;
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
    winter.frameWinter(dt);
    autumn.frameAutumn(dt, sky.daylight, under);
    rescues.frameRescues(dt, eye);
    dipsea.frameDipsea(dt, eye);
    showCard();
    fireActors.update(dt, eye, smokeSlant(game.wind));
    // No grass stands on what's burned.
    if (scorches.filter((s) => s.update()).length) scenery.tufts?.setBurned(scorches.flatMap((s) => s.patches));
    busStops.update(eye);
    scenery.update(eye, 2);
    scenery.updateFar(eye);
    signals.update(eye, traffic.time);
    listen(eye, dt);
    carRadio.update(dt);
    othersFx.update(dt, eye);
    weapons.fireworks();
    effects.update(dt);
    monsterActors.update(dt, eye, gfx.quality.detail > 1000 ? 400 : 250);
    npcs.update(dt, eye, gfx.quality.detail > 1000 ? 650 : 250, game.npcs !== undefined, richScale);
    // With no shadow map (Low), soft shadows on the ground under whatever stands near. Only then
    // is the list of what casts them gathered: it was built every frame on every level.
    const groundShadowsOn = gfx.quality.shadows === 0;
    groundShadows.update(groundShadowsOn, eye, !groundShadowsOn ? noShadowCasters : {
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
      animals: companions.shadows.length ? [...wildlife.animals, ...companions.shadows] : wildlife.animals,
      monsters: monsters.monsters,
      horses: horses?.horses ?? [],
      standing: standingPeople,
    });
    // After the townsfolk, so leashes start at this frame's hands.
    animals.update(dt, eye, gfx.quality.detail > 1000 ? 400 : 220, game.npcs !== undefined, richScale);
    for (const actors of dinoActors) actors.update(game.paused ? 0 : dt, eye, gfx.quality.detail > 1000 ? 600 : 350, sharedClock(), richScale);
    if (game.grabbed) for (const herd of dinoActors) herd.attach(game.grabbed.on, game.grabbed.id, walker.person);
    if (game.shared) remotes.attachCaptives(dinoActors);
    lighthouseLight?.update(sharedClock());
    // The PAPIs show what the pilot sees, in every camera view (specs/61-airfield-lights.md#whose-eye).
    const flown = game.current?.spec.kind === 'plane' ? game.current : null;
    airfieldLights.update({
      eye,
      pilot: flown ? flown.physics.toWorld(new V3(...seatEye(flown.spec))) : null,
      time: sharedClock(),
      on: sky.lightsOn,
      glow: sky.glow,
      pixels: focalPixels,
      haze: app.scene.fog.end,
      linear: post.active,
    });
    for (const b of game.bites.splice(0)) gore.bite(b, b.halved ? hero.look : null);
    gore.update(game.paused ? 0 : dt);
    officers.update(dt, eye, 250);
    weapons.drawWebs(dt);
    jail?.update(dt);
    hud.reticle();
    hudTime += dt;
    if (hudTime >= 0.07) {
      hud.text();
      formula.hint();
      laps.hint();
      labPanel?.frame();
      showForecast();
      showStoryArrows();
      hudTime = 0;
    }
    hud.stepMap();
  }
  frame(0);
  hud.text();
  showForecast();
  app.on('update', frame);
  if (new URLSearchParams(location.search).has('stats')) showFrameStats(app);
  app.start();
  if (import.meta.env.MODE === 'render-lab') Object.assign(window, { dinoActors });
  Object.assign(window, { simulator: { formula, laps, trialGhost, points, airfieldLights, dipsea, santa, santaPresents: winter.presents, santaRound: winter.round, santaFarewell: winter.farewell, plowed: winter.plowed, skiRuns: winter.skiRuns, autumn, park, horseActors, groundShadows, fires, fireActors, dangerActors, plume, plumes, clouds: cloudsNow, fog: fogNow, weatherClock, windshield, cameraRig: rig, exhaustHeat, post, nightSky, surfaceEffects, headlightShadows, matchPlay, carRadio, game, walker, effects, animals, npcs, world, forest, furniture, traffic, control, scenery, app, settings, clock, ocean, wakes, swell: () => swell, sky: () => sky, nav: hud.nav, mapPictures: hud.pictures, remotes, othersFx, lobby, vehicles, audio, wildlife, monsters, sealife, weather, story, activities, hero: () => hero, creator, driveLog, labPanel, rescues: rescues.rescues } });
}
