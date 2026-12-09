import { createFullSim } from './real-world';
import { Car } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/physics/car';
import { Helicopter } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/physics/helicopter';

const DT = 1 / 60;

describe('Police & Wanted Multi-Minute Stress Harness (Real Mill Valley Map)', () => {
  it('tests wanted levels 1-5 chase telemetry, spawn stacking, pathfinding stalls, roadblocks, and edge cases', () => {
    const { world, game, wanted, town, horses } = createFullSim({ cars: 30, people: 40 });
    const empty = new Set<string>();

    // Drive a fast car along Mill Valley roads during the chase
    const sport = game.vehicles.find((v) => v.model === 'sport') ?? game.vehicles.find((v) => v.spec.kind === 'car' && !v.spec.bike)!;
    // Place on Miller Ave heading SE
    const miller = world.edges.find((e) => e.name === 'Miller Avenue' && e.length > 60)!;
    const p0 = miller.points[0],
      p1 = miller.points[1];
    const yaw0 = Math.atan2(-(p1.x - p0.x), -(p1.z - p0.z));
    sport.physics.place(world, p0.x, p0.z, yaw0);
    game.enterVehicle(sport.id);

    const seenPursuers = new Set<string>();
    const stuckTimers = new Map<string, number>();
    const reverseCounts = new Map<string, number>();
    const wasReversing = new Map<string, boolean>();

    const telemetry = {
      spawnCount: 0,
      stackedSpawnsUnder6m: 0,
      stackedSpawnsExactUnder1m: 0,
      stackedSpawnSamples: [] as string[],
      spawnOnTopOfPlayerUnder30m: 0,
      spawnFarOver350m: 0,
      pursuerSecTotal: 0,
      pursuerStuckSecUnder1ms: 0,
      pursuerStallEventsOver10s: 0,
      pursuerStuckInSightOver10s: 0,
      reverseLoopTransitions: 0,
      pursuerFloodedCount: 0,
      pursuerFlippedTicks: 0,
      pursuerSolidTicks: 0,
      roadblockPlaced: 0,
      roadblockInSolid: 0,
      roadblockInWater: 0,
      maxStarsReached: 0,
      starCounts: {} as Record<number, { maxPursuers: number; simSec: number }>,
      nanCount: 0,
    };

    const floodedSet = new Set<string>();
    const stallCounted = new Set<string>();
    const inSightStuckCounted = new Set<string>();

    // Trigger 1-star chase immediately
    wanted.startChase(game, 'police');

    // Run 5 phases of 50s each (250s total), escalating stars 1 -> 2 -> 3 -> 4 -> 5
    for (let phase = 1; phase <= 5; phase++) {
      if (phase === 2) wanted.chaseTime = 50; // 2 stars
      if (phase === 3) wanted.takedowns = 1; // 3 stars
      if (phase === 4) wanted.takedowns = 2; // 4 stars (jumps 3 -> 6 pursuers!)
      if (phase === 5) wanted.takedowns = 3; // 5 stars (military)

      const steps = Math.round(50 / DT);
      for (let s = 0; s < steps; s++) {
        // Keep player moving gently along road / turning periodically so pursuers have to chase
        const keys = new Set<string>();
        const spd = Math.abs(sport.physics.speed);
        if (spd < 14) keys.add('KeyW');
        if (s % 420 > 300 && s % 420 < 350) keys.add('KeyD');
        if (s % 600 > 480 && s % 600 < 530) keys.add('KeyA');
        // Prevent getting busted so we complete the full stress test
        wanted.held = 0;
        game.health = 100;
        sport.condition = 100;
        if (sport.physics instanceof Car) sport.physics.flooded = false;

        game.step(DT, keys);

        const st = wanted.stars;
        if (st > telemetry.maxStarsReached) telemetry.maxStarsReached = st;
        if (st > 0) {
          telemetry.starCounts[st] ??= { maxPursuers: 0, simSec: 0 };
          telemetry.starCounts[st].simSec += DT;
          telemetry.starCounts[st].maxPursuers = Math.max(telemetry.starCounts[st].maxPursuers, wanted.pursuers.length);
        }

        // Check newly spawned pursuers
        for (const p of wanted.pursuers) {
          if (!seenPursuers.has(p.id)) {
            seenPursuers.add(p.id);
            telemetry.spawnCount++;
            const pos = p.physics.body.position;
            const dPlayer = Math.hypot(pos.x - game.active.x, pos.z - game.active.z);
            if (dPlayer < 30) telemetry.spawnOnTopOfPlayerUnder30m++;
            if (dPlayer > 350) telemetry.spawnFarOver350m++;
            for (const other of wanted.pursuers) {
              if (other === p) continue;
              const op = other.physics.body.position;
              const dd = Math.hypot(pos.x - op.x, pos.z - op.z);
              if (dd < 6) {
                telemetry.stackedSpawnsUnder6m++;
                if (dd < 1) telemetry.stackedSpawnsExactUnder1m++;
                if (telemetry.stackedSpawnSamples.length < 8) {
                  telemetry.stackedSpawnSamples.push(
                    `[phase=${phase} stars=${st} t=${game.time.toFixed(2)}s] ${p.id} spawned ${dd.toFixed(2)}m from ${other.id} at (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)})`,
                  );
                }
                break;
              }
            }
          }
        }

        // Check roadblock once placed
        if (wanted.roadblock.length && telemetry.roadblockPlaced === 0) {
          telemetry.roadblockPlaced = wanted.roadblock.length;
          for (const rb of wanted.roadblock) {
            const pos = rb.physics.body.position;
            if (world.solid(pos.x, pos.z, 1.0, pos.y - 0.3, pos.y + 1.2)) telemetry.roadblockInSolid++;
            if (world.ground(pos.x, pos.z, 1e4).y < world.waterLevel) telemetry.roadblockInWater++;
          }
        }

        // Measure pursuer behavior
        for (const p of wanted.pursuers) {
          const b = p.physics.body;
          if (!Number.isFinite(b.position.x) || !Number.isFinite(b.position.y) || !Number.isFinite(b.position.z)) {
            telemetry.nanCount++;
            continue;
          }
          telemetry.pursuerSecTotal += DT;
          const spdP = Math.abs(p.physics.speed);
          if (spdP < 1.0) {
            telemetry.pursuerStuckSecUnder1ms += DT;
            const prev = (stuckTimers.get(p.id) ?? 0) + DT;
            stuckTimers.set(p.id, prev);
            if (prev >= 10 && !stallCounted.has(p.id)) {
              stallCounted.add(p.id);
              telemetry.pursuerStallEventsOver10s++;
            }
            if (prev >= 10 && !game.outOfSight(b.position.x, b.position.z) && !inSightStuckCounted.has(p.id)) {
              inSightStuckCounted.add(p.id);
              telemetry.pursuerStuckInSightOver10s++;
            }
          } else {
            stuckTimers.set(p.id, 0);
          }

          if (p.physics instanceof Car) {
            const rev = p.physics.controls.throttle < 0;
            if (rev && !wasReversing.get(p.id)) {
              telemetry.reverseLoopTransitions++;
              reverseCounts.set(p.id, (reverseCounts.get(p.id) ?? 0) + 1);
            }
            wasReversing.set(p.id, rev);
            if (p.physics.flooded && !floodedSet.has(p.id)) {
              floodedSet.add(p.id);
              telemetry.pursuerFloodedCount++;
            }
          }

          if (b.up.y < 0.5) telemetry.pursuerFlippedTicks++;
          if (s % 10 === 0 && world.solid(b.position.x, b.position.z, 0.9, b.position.y - 0.3, b.position.y + 1.1)) {
            telemetry.pursuerSolidTicks++;
          }
        }
      }
    }

    // === Targeted Edge-Case Repros ===
    wanted.callOff(game);
    wanted.grace = 0;

    // Edge Case 1: Helicopter airborne NOT recognized as flying() by Wanted!
    const heliEntry = game.vehicles.find((v) => v.physics instanceof Helicopter);
    let heliWitnessBug = { tested: false, airborne: false, altitude: 0, chaseStartedWhileAirborne: false };
    if (heliEntry && town.police.officers.length > 0) {
      const off = town.police.officers[0];
      heliEntry.physics.place(world, off.x + 15, off.z, 0);
      heliEntry.physics.body.position.y = off.y + 25;
      heliEntry.physics.body.wake();
      game.enterVehicle(heliEntry.id);
      game.step(DT, empty);
      wanted.report('person', game);
      heliWitnessBug = {
        tested: true,
        airborne: (heliEntry.physics as Helicopter).airborne,
        altitude: +(heliEntry.physics.body.position.y - off.y).toFixed(1),
        chaseStartedWhileAirborne: wanted.state === 'chase',
      };
      wanted.callOff(game);
    }

    // Edge Case 2: Riding police officer dismissed at altitude stays floating at that Y forever!
    let officerDismissYBug = { tested: false, postGroundY: 0, afterDismissY: 0, stuckFloating: false };
    if (heliEntry && town.police.officers.length > 0) {
      const off = town.police.officers[0];
      const postGroundY = world.ground(off.post.x, off.post.z, 1e4).y;
      town.police.recruit(off.id);
      heliEntry.physics.place(world, off.x + 2, off.z, 0);
      game.enterVehicle(heliEntry.id);
      // Step once so officer boards (riding = true)
      game.step(DT, empty);
      // Move helicopter up 120m
      heliEntry.physics.body.position.y = postGroundY + 120;
      game.step(DT, empty);
      // Dismiss while riding
      town.police.dismiss(off.id);
      // Step 2 full seconds
      for (let i = 0; i < 120; i++) game.step(DT, empty);
      officerDismissYBug = {
        tested: true,
        postGroundY: +postGroundY.toFixed(2),
        afterDismissY: +off.y.toFixed(2),
        stuckFloating: off.y - postGroundY > 50,
      };
    }

    // Edge Case 3: Busted while riding a horse — does bust() release horse?
    let bustedOnHorseBug = { tested: false, ridingBeforeBust: false, ridingImmediatelyAfterBust: false, ridingAfter1StepInJail: false, horseLeftAtJail: false };
    if (horses && wanted.cell) {
      const h = horses.horses[0];
      game.place({ x: h.x, z: h.z, yaw: 0 });
      horses.mount(h, game.walker);
      const ridingBefore = horses.riding === h;
      wanted.grace = 0;
      wanted.startChase(game, 'police');
      // Put a pursuer right beside player to bust
      if (wanted.pursuers[0]) {
        wanted.pursuers[0].physics.place(world, h.x + 2, h.z, 0);
      }
      wanted.held = 10; // trigger bust on next step
      game.step(DT, empty);
      const ridingAfter = horses.riding !== null;
      game.step(DT, empty);
      const ridingAfter2 = horses.riding !== null;
      const dHorseToJail = Math.hypot(h.x - wanted.cell.x, h.z - wanted.cell.z);
      bustedOnHorseBug = {
        tested: true,
        ridingBeforeBust: ridingBefore,
        ridingImmediatelyAfterBust: ridingAfter,
        ridingAfter1StepInJail: ridingAfter2,
        horseLeftAtJail: dHorseToJail < 10,
      };
      wanted.callOff(game);
    }

    console.log('\n=== POLICE & WANTED STRESS TELEMETRY ===');
    console.log(
      JSON.stringify(
        {
          telemetry,
          edgeCases: {
            heliWitnessBug,
            officerDismissYBug,
            bustedOnHorseBug,
          },
        },
        null,
        2,
      ),
    );
  });
});
