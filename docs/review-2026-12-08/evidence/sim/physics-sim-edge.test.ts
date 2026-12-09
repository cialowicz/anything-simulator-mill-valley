import { createFullSim } from './real-world';
import { Car } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/physics/car';
import { Boat } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/physics/boat';
import { V3 } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/physics/math';
import { exportSave, importSave, resetProgress, saveKeys, type SaveStorage } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/gameplay/saves';

const DT = 1 / 60;

function memStorage(): SaveStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('Physics & Core Simulation Edge-Case Stress Harness (Real Mill Valley Map)', () => {
  it('tests high-speed collisions, car/boat/water transitions, entry/exit, blasts, NaN, fast travel, pause, and saves', () => {
    const { world, game, horses } = createFullSim({ cars: 25, people: 30 });
    const empty = new Set<string>();
    const results: Record<string, unknown> = {};

    // =========================================================================
    // 1. High-speed wall & vehicle collisions (NaN, tunneling, velocity spikes)
    // =========================================================================
    const sport = game.vehicles.find((v) => v.model === 'sport') ?? game.vehicles.find((v) => v.physics instanceof Car)!;
    // Find a building in downtown
    const bldg = world.buildings.find((b) => b.height > 5 && Math.hypot((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2) < 400)!;
    const bx = (bldg.minX + bldg.maxX) / 2,
      bz = (bldg.minZ + bldg.maxZ) / 2;
    // Place car 25m south of building heading straight north at 65 m/s
    sport.physics.place(world, bx, bz + 25, 0);
    sport.physics.body.wake();
    sport.physics.body.velocity = new V3(0, 0, -65);
    game.enterVehicle(sport.id);
    let maxSpeedAfter = 0,
      nanFound = false,
      tunneledPast = false,
      condBefore = sport.condition;
    for (let i = 0; i < 120; i++) {
      game.step(DT, empty);
      const pos = sport.physics.body.position;
      const vel = sport.physics.body.velocity;
      if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z) || !Number.isFinite(vel.x) || !Number.isFinite(vel.y) || !Number.isFinite(vel.z)) {
        nanFound = true;
      }
      if (i > 15 && vel.length() > maxSpeedAfter) maxSpeedAfter = vel.length();
      if (pos.z < bz - 15) tunneledPast = true;
    }
    results.highSpeedWallCrash = {
      initialSpeed: 65,
      nanFound,
      tunneledPast,
      maxSpeedAfterCollision: +maxSpeedAfter.toFixed(2),
      conditionBefore: condBefore,
      conditionAfter: +sport.condition.toFixed(1),
      playerHealthAfter: +game.health.toFixed(1),
      knockedOut: game.knockedOut > 0,
    };
    game.knockedOut = 0;
    game.health = 100;

    // Head-on car-to-car collision at 50 m/s each
    const pickup = game.vehicles.find((v) => v.physics instanceof Car && v !== sport)!;
    sport.condition = 100;
    pickup.condition = 100;
    const flatSpot = world.airfield.centerline[0];
    sport.physics.place(world, flatSpot.x, flatSpot.z + 20, 0);
    pickup.physics.place(world, flatSpot.x, flatSpot.z - 20, Math.PI);
    sport.physics.body.wake();
    pickup.physics.body.wake();
    sport.physics.body.velocity = new V3(0, 0, -50);
    pickup.physics.body.velocity = new V3(0, 0, 50);
    game.enterVehicle(sport.id);
    let headOnNan = false,
      maxVelHeadOn = 0;
    for (let i = 0; i < 90; i++) {
      game.step(DT, empty);
      for (const v of [sport, pickup]) {
        const p = v.physics.body.position,
          vel = v.physics.body.velocity;
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z) || !Number.isFinite(vel.length())) headOnNan = true;
        if (i > 25 && vel.length() > maxVelHeadOn) maxVelHeadOn = vel.length();
      }
    }
    results.highSpeedHeadOnCrash = {
      nanFound: headOnNan,
      maxVelPostImpact: +maxVelHeadOn.toFixed(2),
      sportCond: +sport.condition.toFixed(1),
      pickupCond: +pickup.condition.toFixed(1),
    };
    game.knockedOut = 0;
    game.health = 100;

    // =========================================================================
    // 2. Car -> Deep Water transition, flooding, exiting underwater
    // =========================================================================
    // Find deep water point in Richardson Bay
    let deepWater = { x: 1500, z: 1500 };
    for (let x = 500; x <= 3500; x += 50) {
      for (let z = 500; z <= 3500; z += 50) {
        if (world.ground(x, z, 1e4).y < world.waterLevel - 5) {
          deepWater = { x, z };
          break;
        }
      }
    }
    sport.condition = 100;
    (sport.physics as Car).resetState();
    sport.physics.place(world, deepWater.x, deepWater.z, 0);
    sport.physics.body.position.y = world.waterLevel + 1.5;
    sport.physics.body.wake();
    game.enterVehicle(sport.id);
    let floodedAtSec = -1;
    let sankBelowBed = false;
    const bedY = world.ground(deepWater.x, deepWater.z, 1e4).y;
    for (let i = 0; i < 600; i++) {
      game.step(DT, empty);
      if (floodedAtSec < 0 && (sport.physics as Car).flooded) floodedAtSec = +(i * DT).toFixed(2);
      if (sport.physics.body.position.y < bedY - 1.5) sankBelowBed = true;
    }
    // Exit car underwater
    game.interact();
    const exitedToFoot = game.mode === 'foot';
    const swimmingAfterExit = game.walker.swimming;
    const walkerYAfterExit = +game.walker.y.toFixed(2);
    results.carWaterTransition = {
      deepWater,
      bedY: +bedY.toFixed(2),
      waterLevel: world.waterLevel,
      floodedAtSec,
      finalCarY: +sport.physics.body.position.y.toFixed(2),
      sankBelowBed,
      exitedToFoot,
      swimmingAfterExit,
      walkerYAfterExit,
    };

    // =========================================================================
    // 3. Boat physics: waves, high-speed beaching, capsize & rightBoat, deck riding
    // =========================================================================
    const boatEntry = game.vehicles.find((v) => v.physics instanceof Boat);
    if (boatEntry) {
      const bp = boatEntry.physics as Boat;
      bp.place(world, deepWater.x, deepWater.z, 0);
      game.enterVehicle(boatEntry.id);
      let boatNan = false,
        maxBoatSpeed = 0;
      const throttleKeys = new Set(['KeyW']);
      for (let i = 0; i < 300; i++) {
        game.step(DT, throttleKeys);
        const p = bp.body.position,
          vel = bp.body.velocity;
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z) || !Number.isFinite(vel.length())) boatNan = true;
        if (Math.abs(bp.speed) > maxBoatSpeed) maxBoatSpeed = Math.abs(bp.speed);
      }
      // Slow down and stand up on boat deck
      for (let i = 0; i < 240; i++) game.step(DT, new Set(['KeyS']));
      game.interact();
      const onDeck = game.mode === 'foot' && game.walker.deck !== null;
      // Step while standing on deck
      let stayedOnDeck = true;
      for (let i = 0; i < 60; i++) {
        game.step(DT, empty);
        if (!game.walker.deck) stayedOnDeck = false;
      }
      // Test rightBoat() when capsized
      game.enterVehicle(boatEntry.id);
      bp.body.orientation = bp.body.orientation.multiply({ x: 1, y: 0, z: 0, w: 0 } as any);
      const righted = game.rightBoat();
      results.boatTransitions = {
        boatId: boatEntry.id,
        boatNan,
        maxBoatSpeed: +maxBoatSpeed.toFixed(2),
        onDeckAfterExit: onDeck,
        stayedOnDeck1s: stayedOnDeck,
        rightedCapsized: righted,
        upYAfterRight: +bp.body.up.y.toFixed(2),
      };
    }

    // =========================================================================
    // 4. Vehicle exit near solid walls / steep slopes / bailout at speed
    // =========================================================================
    // Place car tightly wedged right beside a building wall on both sides? Test 1 side blocked -> should exit other side!
    // And test bailing out at 25 m/s
    sport.condition = 100;
    (sport.physics as Car).resetState();
    sport.physics.place(world, flatSpot.x, flatSpot.z, 0);
    sport.physics.body.wake();
    sport.physics.body.velocity = new V3(0, 0, -25);
    game.enterVehicle(sport.id);
    game.interact();
    const bailedTumble = game.walker.tumble !== null;
    const bailedHealth = +game.health.toFixed(1);
    for (let i = 0; i < 300; i++) game.step(DT, empty);
    const recoveredFromTumble = game.walker.tumble === null && game.walker.getUp >= 1;
    results.highSpeedBailout = {
      bailedTumble,
      bailedHealth,
      recoveredFromTumble,
      carCoastedDist: +Math.hypot(sport.physics.body.position.x - flatSpot.x, sport.physics.body.position.z - flatSpot.z).toFixed(1),
    };
    game.knockedOut = 0;
    game.health = 100;

    // =========================================================================
    // 5. Fast-travel state leaks & Pause invariants
    // =========================================================================
    const dest = { x: flatSpot.x + 100, z: flatSpot.z + 100, yaw: 0.5 };
    const travelLeaks: Record<string, unknown> = {};

    // 5a: Travel while on horse
    if (horses) {
      const h = horses.horses[0];
      game.place({ x: h.x, z: h.z, yaw: 0 });
      horses.mount(h, game.walker);
      const ok = game.travel(dest);
      travelLeaks.horseReleasedOnTravel = ok && horses.riding === null;
    }

    // 5b: Travel while inside shelter
    if (world.mesozoic?.huts.length) {
      game.place({ x: world.mesozoic.huts[0].x, z: world.mesozoic.huts[0].z, yaw: 0 });
      game.takeShelter({ kind: 'hut', i: 0 });
      const ok = game.travel(dest);
      travelLeaks.shelterClearedOnTravel = ok && game.shelter === null;
    }

    // 5c: Travel while binoculars zoomed or weapon selected or night vision or snowshoes
    game.place({ x: flatSpot.x, z: flatSpot.z, yaw: 0 });
    game.armory.select('rifle');
    game.toggleBinoculars();
    const binoBefore = game.binoculars;
    game.travel(dest);
    travelLeaks.binoBeforeTravel = binoBefore;
    travelLeaks.binoAfterTravel = game.binoculars;

    // 5d: Travel while wearing skies/skates? Check stance / slide
    game.walker.stance = { gear: 'skis', turn: 1, brake: false, push: 1, scrub: 2 };
    game.travel(dest);
    travelLeaks.stanceLeakedAfterTravel = game.walker.stance != null;

    // 5e: Travel while in a burning / exploding vehicle
    sport.condition = 0;
    sport.burning = 1;
    sport.physics.place(world, flatSpot.x, flatSpot.z, 0);
    game.enterVehicle(sport.id);
    const travelFromBurning = game.travel(dest);
    travelLeaks.travelFromBurningOk = travelFromBurning && game.mode === 'foot';

    // 5f: Pause invariant — nothing moves when paused
    game.place({ x: flatSpot.x, z: flatSpot.z, yaw: 0 });
    const timeBefore = game.time;
    const car0 = game.npcs?.cars[0];
    const carPosBefore = car0 ? { x: car0.x, z: car0.z } : null;
    game.pause();
    for (let i = 0; i < 60; i++) game.step(DT, new Set(['KeyW', 'Space']));
    const timeAfter = game.time;
    const carPosAfter = car0 ? { x: car0.x, z: car0.z } : null;
    game.resume();
    results.travelAndPause = {
      travelLeaks,
      pauseHeldTime: timeBefore === timeAfter,
      pauseHeldNpcCar: !car0 || (carPosBefore!.x === carPosAfter!.x && carPosBefore!.z === carPosAfter!.z),
    };

    // =========================================================================
    // 6. Save/Load (saves.ts) edge cases & state leaks
    // =========================================================================
    const st = memStorage();
    st.setItem(saveKeys.story.key, '{"missions":1}');
    st.setItem(saveKeys.horses.key, '["comet"]');
    st.setItem(saveKeys.hero.key, 'webshot');
    st.setItem(saveKeys.lobbyToken.key, 'device-secret-token');

    const exported = exportSave(st);
    const parsedExport = JSON.parse(exported);
    const deviceLeakedInExport = saveKeys.lobbyToken.key in parsedExport.keys;

    // Prototype pollution / weird key / negative version / NaN version / array keys check!
    const badVersionNeg = importSave(st, JSON.stringify({ game: 'anything-simulator', version: -1, keys: {} }));
    const badVersionNaN = importSave(st, JSON.stringify({ game: 'anything-simulator', version: null, keys: {} }));
    const arrayKeys = importSave(st, JSON.stringify({ game: 'anything-simulator', version: 1, keys: [] }));
    const protoKeys = importSave(st, '{"game":"anything-simulator","version":1,"keys":{"__proto__":"evil"}}');

    // Import valid backup missing 'horses' key -> should clear progress key 'horses', keep 'hero' if missing?
    // Wait: what if a backup is missing a 'yours' key (e.g. hero/car/settings)? Does importSave clear it or leave stale?
    st.setItem(saveKeys.hero.key, 'hangreen');
    st.setItem(saveKeys.horses.key, '["comet","ember"]');
    const partialBackup = JSON.stringify({ game: 'anything-simulator', version: 1, keys: { [saveKeys.story.key]: '{"missions":5}' } });
    const partialImport = importSave(st, partialBackup);
    const horsesClearedOnPartialImport = st.getItem(saveKeys.horses.key) === null;
    const heroStaleOnPartialImport = st.getItem(saveKeys.hero.key);

    // Import with invalid JSON inside a known key (e.g., corrupted horses JSON string)
    const corruptInner = importSave(st, JSON.stringify({ game: 'anything-simulator', version: 1, keys: { [saveKeys.horses.key]: '{not-json' } }));

    // Check resetProgress preserves 'yours' and 'device'
    resetProgress(st);
    const storyClearedOnReset = st.getItem(saveKeys.story.key) === null;
    const deviceKeptOnReset = st.getItem(saveKeys.lobbyToken.key) === 'device-secret-token';

    results.savesAudit = {
      deviceLeakedInExport,
      badVersionNeg,
      badVersionNaN,
      arrayKeysAccepted: arrayKeys.ok,
      protoKeys,
      partialImport,
      horsesClearedOnPartialImport,
      heroStaleOnPartialImport,
      corruptInnerAccepted: corruptInner.ok,
      storyClearedOnReset,
      deviceKeptOnReset,
    };

    console.log('\n=== PHYSICS & CORE SIMULATION EDGE-CASE TELEMETRY ===');
    console.log(JSON.stringify(results, null, 2));
  });
});
