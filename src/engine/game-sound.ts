import { dinoModel } from '../gameplay/dino-motion';
// What you hear each frame (specs/10-sound.md): getting in and out, the town's honks, cries and
// calls, other players' steps and engines, the nearest traffic engine and aircraft, sirens and
// fires, the echo, the ambience, winter's sounds, your own vehicle's engine or your footsteps,
// strokes and landings, and crashes. Installed by `startGame` (src/engine/game.ts), which calls
// `listen` once a frame.
import { Callouts } from '../gameplay/cockpit-warnings';
import { rollingOn, tireSound } from '../gameplay/tire-effects';
import { radioSpeaker } from '../audio/radio';
import type { Entity, Vec3 } from 'playcanvas';
import type { SoundSystem } from '../audio/sound';
import type { Activities } from '../gameplay/activities';
import { OthersHeard } from '../gameplay/others-heard';
import type { Fires } from '../gameplay/fires';
import type { Furniture } from '../gameplay/furniture';
import type { SantaQuest } from '../gameplay/santa';
import type { Simulation } from '../gameplay/simulation';
import type { GameClock, skyAt } from '../gameplay/sky';
import type { townSystems } from '../gameplay/town-setup';
import type { OceanField } from '../gameplay/water';
import type { Weather } from '../gameplay/weather';
import type { LobbyClient } from '../net/client';
import type { FxOutbox } from '../net/outbox';
import { Cover, type MillValley } from '../world/map';
import { modelSize, type Forest } from '../world/trees';
import { autumnTreeTint } from '../world/autumn-foliage';
import type { NpcRenderer } from './actors';
import type { CameraRig } from './camera';
import type { DinoRenderer } from './dinos';
import type { installWinter } from './game-winter';
import type { RemoteFx } from './remote-fx';
import type { RemotePlayers } from './remote-players';
import { type AcousticWorld, doppler, echoFor, type Heard, survey, Motion } from '../audio/spatial';
import { Boat } from '../physics/boat';
import { Car } from '../physics/car';
import { EngineRevs, type EngineSource, loudestAircraft, nearestEngine, planeHeard, rideSound, topSpeedOf } from '../audio/remote-sound';
import { patternPlane, blipRules, boatRpm, cabinHeard, engineForStyle, engineOf, engines, engineUp, Gearbox, hushOf, silentState, sirenRange, snowHush, treadOf, type SoundState } from '../audio/mix';
import { type Spool, type Starter, spoolDown, spoolReached, spoolUp, starterOf } from '../audio/starters';
import { hornOf, type SirenKind, sirenOf, sirenOn, styleOf } from '../audio/horns';
import { ambientRules, ambientSounds, hoofBeats, ridingCalls } from '../gameplay/ambient';
import { dinoAmbient } from '../gameplay/dino-voice';
import { animalCall, dogCry, personCry, voiceOf } from '../audio/events';
import { exposureAt } from '../gameplay/water';
import { festiveRules } from '../gameplay/festive';
import { gunOf, type PlaneSpec, specs } from '../gameplay/vehicles';
import { hash01 } from '../net/objects';
import { jetpackRules } from '../gameplay/jetpack';
import { snowShare } from '../gameplay/snow';
import { surroundingsAt } from '../audio/surroundings';

/** What hearing needs of the game around it. */
export interface ListeningSetting {
  game: Simulation;
  world: MillValley;
  audio: SoundSystem;
  camera: Entity;
  town: ReturnType<typeof townSystems>;
  activities: Activities;
  npcs: NpcRenderer;
  remotes: RemotePlayers;
  othersFx: RemoteFx;
  sentFx: FxOutbox;
  fires: Fires;
  forest: Forest;
  furniture: Furniture;
  weather: Weather;
  clock: GameClock;
  ocean: OceanField;
  rig: CameraRig;
  /** Each herd's renderer: the park's and Bald Hill's. */
  dinoActors: DinoRenderer[];
  santa: SantaQuest;
  winter: ReturnType<typeof installWinter>;
  festiveNow: { crowd: boolean };
  ticks: { elapsed: number };
  /** The sky now, and when the F-16's Vulcan last fired (frames' seconds). */
  sky: () => ReturnType<typeof skyAt>;
  lastVulcan: () => number;
  /** The lobby's connection, if any, and the shared clock things are heard by. */
  client: () => LobbyClient | null;
  sharedClock: () => number;
}

/** A turbine aircraft with its engines turning: which, at what throttle, how far up they've come (0–1) and where it is. */
interface Turning {
  plane: PlaneSpec['style'];
  spool: Spool;
  throttle: number;
  far: number;
  where: { x: number; y: number; z: number };
}

export function installListening(setting: ListeningSetting) {
  const { game, world, audio, camera, town, activities, npcs, remotes, othersFx, sentFx, fires, forest, furniture, weather, clock, ocean, rig, dinoActors, santa, winter, festiveNow, ticks } = setting;
  const { traffic, monsters, wildlife } = town;
  const lobby = { get client() {
    return setting.client();
  } };
  const sharedClock = setting.sharedClock;
  /** The shared clock when ambient calls were last heard. */
  let lastHeard = -Infinity;
  let nextAutumnCall = 12;
  /** Whether footsteps at (x, z) crunch on fallen autumn leaves (park, yard, or under a turned crown). */
  const leavesUnderfoot = (x: number, z: number) => {
    if (clock.season !== 'autumn') return false;
    const cover = world.terrain.coverAt(x, z) & 15;
    if (cover === Cover.park || cover === Cover.developed) return true;
    for (const t of forest.within(x - 10, z - 10, x + 10, z + 10)) {
      if (t.kind !== 'oak' && t.kind !== 'bush') continue;
      const r = modelSize(t.kind, t.variant).crown * t.spread + 1.5;
      if (Math.hypot(t.x - x, t.z - z) <= r && autumnTreeTint(world, t.kind, t.x, t.z).turns) return true;
    }
    return false;
  };
  let lastFlapNotch: number | undefined;
  let lastGear: boolean | undefined;
  const callouts = new Callouts();
  // Keyed by the vehicle itself: your car keeps its id when it changes model.
  let gearbox: { entry: object; box: Gearbox } | null = null,
    trafficBox: { key: string; box: EngineRevs } | null = null,
    passengerBox: { key: string; box: EngineRevs } | null = null;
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
  for (const actors of dinoActors)
    actors.onCall = (what, d, choice) => {
      if (what !== 'step') dinoVoiced.set(d.id, game.time);
      audio.dino(what, onGround(d), choice, d.species);
      if (what === 'step') rig.shake.footfall(Math.hypot(d.x - game.active.x, d.z - game.active.z));
    };
  /** When a ski or skate sound last played, and whether a hockey stop is under way. */
  let lastSkiCue = 0,
    wasStopping = false;
  /** Arrivals against a zip line's brake block heard so far. */
  let zipArrivals = game.zipArrivals.count;
  /** The aircraft heard last frame. */
  let heardAircraft: string | undefined;
  let lastSeatLaunch: Simulation['ejection'];
  /** The message showing last frame: a new radio call plays its chatter (specs/10-sound.md#the-radio). */
  let lastNotice = '';
  /** The seat you were in last frame: getting in or out sounds its doors and engine. */
  let lastSeat: { mode: string; door: boolean; engine: boolean; start: Starter | null } | null = null;
  /** When you sat down in an airplane, helicopter or tank and its engine started coming up; none, it's running. */
  let crankedAt: number | null = null;
  /** The turbine aircraft you fly: its throttle, and how far its engines have come up. And the one you got out of, winding down since `at`. */
  let flown: Turning | null = null;
  let winding: (Turning & { at: number }) | null = null;
  const listen = (eye: Vec3, dt: number) => {
    const c = game.current;
    // Getting in or out (specs/10-sound.md#your-vehicle): a car's doors (not a bike's), and the
    // engine starting or stopping if you're the one driving it (not a bicycle's).
    const seatSpec = game.mode === 'passenger' ? (game.passenger ? specs[game.passenger.model] : undefined) : game.mode !== 'foot' ? c?.spec : undefined;
    // An aircraft's pilot starts it up and shuts it down, but only on the ground: one taken over
    // in the air is already running, and bailing out leaves it running.
    const start = seatSpec && game.mode !== 'passenger' ? starterOf(seatSpec) : null;
    const parked = !!game.plane && !game.plane.airborne && !game.plane.crashed && game.plane.airspeed < 5;
    const seat =
      seatSpec?.kind === 'car'
        ? { mode: game.mode, door: !seatSpec.bike && seatSpec.style !== 'snowmobile', engine: start !== null, start }
        : start
          ? { mode: game.mode, door: false, engine: seatSpec!.kind === 'boat' || parked, start }
          : null;
    if ((seat?.mode ?? null) !== (lastSeat?.mode ?? null)) {
      if (lastSeat) audio.getOut(lastSeat);
      // Shut down on the ground, its running sound winds down too; back in one, it starts over.
      if (seat?.start?.spool) winding = null;
      else if (flown && lastSeat?.engine) winding = { ...flown, at: game.time };
      flown = null;
      if (seat) audio.getIn(seat);
      crankedAt = seat?.engine && (seat.start?.spool || seat.start?.how === 'prop') ? game.time : null;
    }
    // Kept up to date, so getting out knows whether the airplane is still on the ground.
    lastSeat = seat;
    // Where you hear from, and how you move, for every sound's place and Doppler shift: your
    // body's or vehicle's motion (a passenger's, their ride's), not the camera's swinging round you.
    const hearing = motion.velocity('listener', game.mode === 'passenger' && game.passenger ? game.passenger.eye : game.active, game.time);
    audio.listen(eye, camera.forward, hearing);
    for (const h of traffic.honks) {
      const by = traffic.cars.find((c) => c.id === h.car);
      // Each driver's horn is a touch off the next one's, and always its own.
      audio.honkAt(onGround(by ?? h), h.duration, hornOf(by?.style), 0.95 + 0.1 * hash01('horn', h.car));
    }
    traffic.honks.length = 0;
    if (game.notice !== lastNotice) {
      lastNotice = game.notice;
      const speaker = radioSpeaker(game.notice);
      if (speaker) audio.radio(speaker);
    }
    // Monsters: a sound with each attack, and now and then from those nearby.
    for (const e of monsters.events) audio.monster(e.kind, onGround(e), e.choice);
    monsters.events.length = 0;
    // Townspeople cry out, dogs yelp, and wild animals snort, snarl and cry.
    for (const c of traffic.cries.splice(0))
      audio.voice(c.who === 'dog' ? dogCry('yelp') : personCry(c.what === 'hurt' ? 'hurt' : 'startled', voiceOf(npcs.lookOf(c), c.child)), onGround(c), c.choice);
    for (const c of wildlife.calls.splice(0)) audio.voice(animalCall(c.species, c.what), onGround(c), c.choice);
    // Biscuit, lost: a bark you can hear across the search (specs/24-activities.md#lost-dog).
    for (const b of activities.barks.splice(0)) audio.voice({ ...dogCry('bark'), level: 0.7, range: 300 }, onGround(b));
    // Ranger Ash's jobs (specs/55-muir-woods.md#ranger-jobs): coho splashing on their redds, and the lost hiker calling out.
    for (const sp of activities.splashes.splice(0)) audio.splash(0.35, onGround(sp));
    for (const c of activities.hikerCalls.splice(0)) audio.voice({ sample: 'startledHigh', level: 0.7, pitch: 0.92, range: 300 }, onGround(c));
    // Dinosaur sounds: the renderer's as it sees each one's state change, and the simulation's
    // own calls (a roar at the fence, a pack's snarls, a bellow when hit again) unless that
    // dinosaur's voice just played for a change of state. Footfalls are the renderer's.
    for (const herd of [town.dinos, town.baldHill])
      for (const c of herd?.calls.splice(0) ?? []) {
        // A T. rex's bite into its kill throws blood, with gore on (specs/45-mesozoic-mountain.md#the-chase).
        if (c.what === 'bite') for (const actors of dinoActors) actors.bite(herd!, c.id, sharedClock());
        if (c.what === 'bite' && game.gore) game.bites.push({ by: 'rex', halved: false, x: c.x, y: world.ground(c.x, c.z, 1e4).y + 1.6, z: c.z, yaw: 0 });
        if (c.what === 'step' || (c.what !== 'bite' && game.time - (dinoVoiced.get(c.id) ?? -Infinity) < 0.6)) continue;
        audio.dino(c.what, onGround(herd!.dinos.find((d) => d.id === c.id) ?? c), c.choice, c.species);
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
      // Grazing plant eaters grunt now and then, and a T. rex out of its paddock cries from far off
      // (specs/45-mesozoic-mountain.md#calls).
      for (const herd of [town.dinos, town.baldHill]) {
        if (!herd?.dinos.length) continue;
        const strays = new Set(herd.strays());
        const things = herd.dinos.flatMap((d) => (d.state === 'asleep' ? [] : [{ key: `dino:${herd.name}:${d.id}`, x: d.x, z: d.z, species: d.species, state: d.state, out: d.paddock < 0 || strays.has(d), d }]));
        for (const s of dinoAmbient(heardFrom, heardTo, things, eye)) audio.dino(s.what, onGround(s.thing.d), hash01(s.thing.key, Math.round(s.at * 1000)), s.thing.species);
      }
      // Other players, where they're drawn: their footsteps, strokes, splashes, hard landings,
      // grunts and eye beam, worked out from their poses (specs/31-multiplayer.md#hearing-each-other).
      const present = new Set<string>();
      for (const m of remotes.markers()) {
        const pose = remotes.poseOf(m.id);
        if (pose?.k !== 'foot') continue;
        present.add(m.id);
        const sounds = othersHeard.update(m.id, pose, ticks.elapsed);
        // How they move, tracked every frame for the Doppler shift of what's heard of them.
        const v = motion.velocity(`player ${m.id}`, pose, game.time);
        if (!sounds.length) continue;
        const at: Heard = { x: pose.x, y: pose.y + 1, z: pose.z, v };
        for (const o of sounds)
          if (o.k === 'step') {
            const surface = world.ground(pose.x, pose.z, pose.y + 1).surface;
            audio.step(o.running, surface, { ...at, y: pose.y }, world.snowAt?.(pose.x, pose.z, surface) ?? null, false, leavesUnderfoot(pose.x, pose.z));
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
      if (setting.sky().lightsOn) {
        const coyotes = wildlife.animals.flatMap((a) => (a.species === 'coyote' && a.state !== 'down' && a.state !== 'defeated' ? [{ key: `animal:${a.id}`, x: a.x, z: a.z, a }] : []));
        for (const s of ambientSounds(heardFrom, heardTo, coyotes, eye, ambientRules.howl)) audio.voice(animalCall('coyote', 'howl'), onGround(s.thing.a), choice(s));
      }
    }
    // Echo from the surroundings, checked twice a second.
    if (ticks.elapsed - lastSurvey > 0.5) {
      lastSurvey = ticks.elapsed;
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
      sources.push({ key: `car ${car.id}`, x: car.x, y: car.y, z: car.z, speed: car.speed, throttle: car.speed > 0.5 ? 0.5 : 0, engine: engineForStyle(car.style), top: topSpeedOf(car.style) });
    for (const m of remotes.markers()) {
      const pose = remotes.poseOf(m.id);
      if (m.id === riding || pose?.k !== 'ride') continue;
      const heard = rideSound(pose.model, pose.speed, pose.th);
      if (heard?.mode === 'car') sources.push({ key: `player ${m.id}`, x: pose.x, y: pose.y, z: pose.z, speed: heard.speed, throttle: heard.throttle, engine: heard.engine, top: heard.top, boat: heard.boat });
    }
    // Other players' chasing cruisers.
    for (const { owner, pose } of othersFx.drawnEscorts()) {
      const heard = rideSound(pose.model, pose.speed, pose.th);
      if (heard?.mode === 'car') sources.push({ key: `escort ${owner} ${pose.vid}`, x: pose.x, y: pose.y, z: pose.z, speed: heard.speed, throttle: heard.throttle, engine: heard.engine, top: heard.top });
    }
    const near = nearestEngine(eye, sources, trafficBox?.key);
    let nearest: SoundState['traffic'] = null;
    if (near) {
      const box = trafficBox?.key === near.key ? trafficBox.box : new EngineRevs(near);
      trafficBox = { key: near.key, box };
      const rpm = box.update(near.speed, near.throttle, dt);
      const at = { x: near.x, y: near.y + 0.6, z: near.z };
      const shift = doppler(eye, hearing, at, motion.velocity(near.key, at, game.time));
      nearest = { distance: near.distance, speed: near.speed, rpm, engine: near.engine, doppler: shift, at };
    }
    // The loudest aircraft around: the pattern's airplanes drone overhead.
    let aircraft: SoundState['aircraft'] = null;
    // (One shot down and blown up is silent until it's back.)
    const planes = (traffic.air?.planes ?? []).flatMap((plane, i) => (plane.state === 'gone' ? [] : [{ key: `plane ${i}`, x: plane.x, y: plane.y, z: plane.z, voice: patternPlane }]));
    // Other players' too, each with its own engine (specs/10-sound.md#other-aircraft).
    for (const m of remotes.markers()) {
      const pose = remotes.poseOf(m.id);
      const voice = m.id !== riding && pose?.k === 'ride' ? planeHeard(pose) : null;
      if (voice && pose) planes.push({ key: `player plane ${m.id}`, x: pose.x, y: pose.y, z: pose.z, voice });
    }
    const plane = loudestAircraft(eye, planes, heardAircraft);
    heardAircraft = plane?.key;
    if (plane) {
      const at = { x: plane.x, y: plane.y, z: plane.z };
      aircraft = { distance: plane.distance, doppler: doppler(eye, hearing, at, motion.velocity(plane.key, at, game.time)), at, voice: plane.voice };
    }
    // Sirens wailing in town: NPC cruisers, and any cruiser of yours left with its siren on.
    const sirens: NonNullable<SoundState['sirens']> = [];
    const wailing = (key: string, at: { x: number; y: number; z: number }, kind: SirenKind | null = 'police') => {
      // (A school bus at its stop has its lights flashing, and no siren.)
      if (!kind) return;
      const d = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
      if (d < sirenRange) sirens.push({ kind, distance: d, doppler: doppler(eye, hearing, at, motion.velocity(key, at, game.time)), at });
    };
    for (const car of traffic.cars) if (car.siren) wailing(`car ${car.id}`, { x: car.x, y: car.y + 1, z: car.z }, sirenOf(car.style));
    for (const e of game.vehicles)
      if (e.siren && e !== game.current) {
        const p = e.physics.body.position;
        wailing(`siren ${e.id}`, { x: p.x, y: p.y + 1, z: p.z }, sirenOn(true, e.spec.kind === 'car' ? e.spec.style : undefined));
      }
    // Other players' cruisers with their lights on (yours, if you ride in one, wails as your own).
    const ridePose = riding ? remotes.poseOf(riding) : null;
    for (const m of remotes.markers()) {
      const pose = remotes.poseOf(m.id);
      if (m.id !== riding && pose?.k === 'ride' && pose.siren) wailing(`player siren ${m.id}`, { x: pose.x, y: pose.y + 1, z: pose.z }, sirenOn(true, styleOf(pose.model)));
    }
    // The police chasing other players.
    for (const s of othersFx.sirens()) wailing(s.key, s.at);
    const state: SoundState = { ...silentState, paused: game.paused, traffic: nearest, aircraft, sirens, siren: sirenOn(c?.siren, c?.spec.kind === 'car' ? c.spec.style : undefined) ?? (ridePose?.k === 'ride' ? sirenOn(ridePose.siren, styleOf(ridePose.model)) : null) };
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
    // The nearest other player's jet pack or Steelsuit's armor, roaring where they fly
    // (specs/31-multiplayer.md#hearing-each-other): the armor hovering at half burn, boosting at full.
    let jet: { at: Heard; burn: number; d: number } | null = null;
    for (const m of remotes.markers()) {
      const pose = remotes.poseOf(m.id);
      if (pose?.k !== 'foot' && pose?.k !== 'ride') continue;
      const burn = pose.k === 'ride' ? (pose.ab ?? 0) : pose.fl ? (pose.fl === 2 ? 1 : 0.5) : (pose.jp?.[0] ?? 0);
      if (burn <= 0.02) continue;
      const d = Math.hypot(pose.x - eye.x, pose.y - eye.y, pose.z - eye.z);
      if (!jet || d < jet.d) jet = { at: { x: pose.x, y: pose.y + 1.2, z: pose.z, v: motion.velocity(`jet ${m.id}`, pose, game.time) }, burn, d };
    }
    audio.thrusterAt(jet?.at ?? null, jet?.burn ?? 0);
    if (game.ejection && game.ejection !== lastSeatLaunch) audio.thump(18);
    lastSeatLaunch = game.ejection;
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
        plowing: winter.plowing(),
        crowd: festiveNow.crowd ? Math.max(0, 1 - nearTree / 80) : 0,
        // Reindeer trotting after you, their collar bells jingling.
        reindeer: [...santa.herd.values()].reduce((sum, f) => sum + Math.min(1, f.speed / 6), 0) / 3,
      };
      const carolers = festiveNow.crowd && nearTree < 90 ? winter.carolers() : null;
      if (carolers) void audio.carol({ x: carolers.x, y: world.terrain.heightAt(carolers.x, carolers.z) + 1.4, z: carolers.z });
    }
    if (clock.season === 'autumn') {
      const windLevel = Math.max(0, Math.min(1, (weather.wind - 5) / 11));
      audio.setAutumnWind(windLevel, weather.diabloGust);
      if (!game.paused && ticks.elapsed >= nextAutumnCall) {
        nextAutumnCall = ticks.elapsed + 14 + (hash01('autumn-call', Math.floor(ticks.elapsed)) * 18);
        const day = setting.sky().daylight > 0.5;
        if (day) {
          for (const t of forest.within(eye.x - 45, eye.z - 45, eye.x + 45, eye.z + 45)) {
            if (t.kind === 'bush') continue;
            audio.crow({ x: t.x, y: t.y + t.height * 0.8, z: t.z });
            break;
          }
        } else if ((world.terrain.coverAt(eye.x, eye.z) & 15) === Cover.wood || (world.terrain.coverAt(eye.x, eye.z) & 15) === Cover.wild) {
          audio.owl({ x: eye.x + 25, y: eye.y + 12, z: eye.z - 20 });
        }
      }
    } else {
      audio.setAutumnWind(0, 0);
    }
    // (specs/10-sound.md#ambience).
    const around = surroundingsAt(eye, { height: (x, z) => world.terrain.heightAt(x, z), waterLevel: world.waterLevel, exposure: (x, z) => exposureAt(ocean, x, z), cars: traffic.cars });
    state.surroundings = {
      daylight: setting.sky().daylight,
      rain: weather.rain,
      ...around,
      // Through the body of the vehicle you sit in, from its seat (a chase camera hears it from
      // outside), and fading the higher you are over the ground or the water (specs/10-sound.md#cabin, #height).
      cabin: cabinHeard(game.firstPerson, game.current?.spec ?? (game.passenger ? specs[game.passenger.model] : undefined), game.current?.ramp ?? (game.passenger ? game.rides?.get(game.passenger.driver)?.ramp : undefined) ?? 0),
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
    state.vulcan = ticks.elapsed - setting.lastVulcan() < 0.08 && !game.paused;
    state.seeker = game.seeker.state;
    // Just sat down: silent while the starter turns, coming in as the engine catches or spools up.
    if (crankedAt !== null) {
      const since = game.time - crankedAt,
        spool = lastSeat?.start?.spool;
      state.starting = spool ? spoolUp(since, spool) : engineUp(since);
    }
    if (winding) {
      const up = spoolDown(game.time - winding.at, winding.spool, winding.far);
      if (up > 0) state.stopping = { plane: winding.plane, throttle: winding.throttle, up, distance: Math.hypot(winding.where.x - eye.x, winding.where.y - eye.y, winding.where.z - eye.z) };
      else winding = null;
    }
    // Riding with someone: their vehicle's engine, as they hear it.
    const back = game.holdPlane;
    const ride = ridePose?.k === 'ride' ? rideSound(ridePose.model, ridePose.speed, ridePose.th) : null;
    if (c && p instanceof Car) {
      const engine = p.power > 0 ? engineOf(c.spec) : engines.none;
      if (gearbox?.entry !== c) gearbox = { entry: c, box: new Gearbox(c.spec.kind === 'car' ? c.spec.topSpeed : 30, engineOf(c.spec)) };
      const bicycle = c.spec.kind === 'car' && c.spec.bike === 'bicycle';
      // Braking on a bicycle isn't pedaling; reversing a car still revs the engine.
      const throttle = p.power > 0 ? (bicycle ? Math.max(0, p.controls.throttle) : Math.abs(p.controls.throttle)) * p.power : 0;
      const rpm = gearbox.box.update(p.speed, throttle, dt);
      Object.assign(state, {
        mode: 'car',
        speed: Math.abs(p.speed),
        throttle: gearbox.box.blipping > 0 ? Math.max(throttle, blipRules.gas) : throttle,
        rpm,
        engine,
        shift: gearbox.box.shifting > 0,
        ...(p.wheels[0]?.rotation ? tireSound(p.wheels, Math.abs(p.speed)) : { skid: p.wheels.filter((w) => w.skidding).length / 2, tires: tireSound(p.wheels, Math.abs(p.speed)).tires }),
        tread: c.spec.kind === 'car' ? treadOf(c.spec) : undefined,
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
      const spool = lastSeat?.start?.spool;
      flown = spool && c.spec.kind === 'plane' ? { plane: c.spec.style, spool, throttle: plane.engine, far: crankedAt === null ? 1 : spoolReached(game.time - crankedAt, spool).far, where: plane.body.position } : null;
      // The hang glider's variometer hears how fast it climbs (specs/43-flight-challenges.md).
      Object.assign(state, { mode: 'plane', speed: plane.airspeed, throttle: plane.engine, burner: plane.burner, buffet: plane.buffet, plane: c.spec.style, vario: plane.airborne ? plane.body.velocity.y : 0 });
    } else if (back) {
      // In the back of her: her engines, and the wind once the ramp's down (specs/63-fire-season.md#smokejumpers).
      Object.assign(state, { mode: 'plane', speed: back.plane.airspeed * (0.5 + 0.5 * back.ramp), throttle: back.plane.engine, plane: 'cargo' });
    } else if (ride && riding) {
      if (ride.mode === 'car') {
        if (passengerBox?.key !== riding) passengerBox = { key: riding, box: new EngineRevs(ride) };
        Object.assign(state, {
          mode: 'car',
          speed: ride.speed,
          throttle: ride.throttle,
          rpm: passengerBox.box.update(ride.speed, ride.throttle, dt),
          engine: ride.engine,
          shift: passengerBox.box.shifting,
          surface: ride.boat ? 'water' : game.surface,
          // What's under their tires isn't sent, but the road is: it drums as it would under yours.
          ...(ride.boat ? { boat: { slap: 0, luff: 0 } } : { tires: rollingOn(game.surface === 'pavement' && !game.snow), tread: ride.tread }),
          bike: ride.bike,
        });
      } else Object.assign(state, { mode: 'plane', speed: ride.speed, throttle: ride.throttle, plane: ride.plane });
    } else {
      const w = game.walker;
      state.speed = w.swimming || w.airborne ? 0 : w.speed;
      state.fall = w.tumble ? w.tumble.velocity.length() : Math.max(0, -w.vy);
      state.jetpack = game.ejection && game.ejection.age < 0.4 ? 1 : game.jetpack?.worn ? game.jetpack.pack.thrust / jetpackRules.full : 0;
      // Steelsuit's burners, by how hard he works, and lit with a whump taking off and boosting.
      const flight = w.flight;
      state.armor = flight ? { speed: flight.velocity.length(), climb: flight.velocity.y, boost: flight.boost } : undefined;
      if (!game.paused) audio.burners(Boolean(flight), flight?.boost ?? false);
      state.zip = w.zip ? w.zip.ride.v : undefined;
      // In against a zip line's spring block: a thunk, the harder you came in the louder.
      if (game.zipArrivals.count !== zipArrivals) {
        zipArrivals = game.zipArrivals.count;
        audio.land(0.25 + Math.min(0.75, game.zipArrivals.speed / 12));
      }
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
        const stride = game.dino ? dinoModel(game.dino).stride / 2 : w.speed > 5 ? 1.15 : 0.75;
        if (stepDistance >= stride) {
          stepDistance = 0;
          if (game.dino === 'rex' || game.dino === 'brachio') audio.dino('step', w);
          else audio.step(w.speed > 5, game.surface, null, game.snow, game.gear?.kind === 'snowshoes' || game.snowshoes, leavesUnderfoot(w.x, w.z));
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
    // The vehicle lab's plastic cones make no clang.
    for (const ev of furniture.events.splice(0)) if (ev.pole !== 'cone') audio.clang({ x: ev.x, y: world.terrain.heightAt(ev.x, ev.z) + 1, z: ev.z }, ev.speed);
    // Retractable gear: its motor when it starts moving, and the warning horn (specs/05-flight.md).
    const flying = game.plane;
    const gearGoing = flying?.spec.retract ? flying.gearDown : undefined;
    if (gearGoing !== undefined && lastGear !== undefined && gearGoing !== lastGear && flying)
      audio.gearMotor(flying.spec.retract! * Math.abs((gearGoing ? 1 : 0) - flying.gear));
    lastGear = gearGoing;
    // The cockpit warnings (specs/05-flight.md#cockpit-warnings): one spoken call at a time, and
    // the light airplanes' horn and clacker.
    const call = callouts.step(game.paused ? new Set() : game.cockpitCalls, game.time);
    if (call) audio.callout(call);
    const tones = game.paused ? { horn: false, clacker: false } : game.cockpitTones;
    audio.warningTones(tones.horn, tones.clacker);
    // Flaps: the motor when they're sent to a new notch, if it isn't a hand lever or pump, and the
    // caution while too fast for them (specs/05-flight.md#flaps).
    const flaps = flying?.spec.flaps;
    const flapNotch = flaps ? flying.flapNotch : undefined;
    if (flaps && flying && flapNotch !== undefined && lastFlapNotch !== undefined && flapNotch !== lastFlapNotch && flying.spec.style !== 'cub' && flying.spec.style !== 'beaver')
      audio.flapMotor(flaps.time * Math.abs(flaps.notches[flapNotch].share - flying.flaps), flying.spec.style === 'cargo');
    lastFlapNotch = flapNotch;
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
  return { listen };
}
