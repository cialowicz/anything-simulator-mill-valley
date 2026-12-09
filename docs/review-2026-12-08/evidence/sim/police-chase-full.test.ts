import { createFullSim } from './real-world';
import { Car } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/physics/car';
import { Helicopter } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/physics/helicopter';
import { strikeRules } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/gameplay/strike-force';

const DT = 1 / 60;

describe('Police & Wanted Full 1-5 Star Chase Stress Harness (Real Mill Valley Map)', () => {
  it('measures 1-5 star chase telemetry, spawn stacking, pathfinding stalls, roadblocks, military, and heli witness bug', () => {
    const { world, game, wanted, town } = createFullSim({ cars: 30, people: 40 });
    const empty = new Set<string>();

    const sport = game.vehicles.find((v) => v.model === 'sport') ?? game.vehicles.find((v) => v.spec.kind === 'car' && !v.spec.bike)!;
    // Start near downtown Mill Valley (Miller Ave)
    const miller = world.edges.find((e) => e.name === 'Miller Avenue' && e.length > 60)!;
    const p0 = miller.points[0],
      p1 = miller.points[1];
    const yaw0 = Math.atan2(-(p1.x - p0.x), -(p1.z - p0.z));
    sport.physics.place(world, p0.x, p0.z, yaw0);
    game.enterVehicle(sport.id);

    const seenPursuers = new Set<string>();
    const stuckTimers = new Map<string, number>();
    const wasReversing = new Map<string, boolean>();
    const floodedSet = new Set<string>();
    const stallCounted = new Set<string>();
    const inSightStuckCounted = new Set<string>();

    const telemetry = {
      spawnCount: 0,
      stackedSpawnsUnder6m: 0,
      stackedSpawnsExactUnder1m: 0,
      stackedSpawnSamples: [] as string[],
      spawnOnTopOfPlayerUnder30m: 0,
      pursuerSecTotal: 0,
      pursuerStuckSecUnder1ms: 0,
      pursuerStallEventsOver10s: 0,
      pursuerStuckInSightOver10s: 0,
      stuckInSightSamples: [] as string[],
      reverseLoopTransitions: 0,
      pursuerFloodedCount: 0,
      pursuerFlippedTicks: 0,
      pursuerSolidTicks_at6Hz: 0,
      roadblockCount: 0,
      roadblockInSolid: 0,
      roadblockInWater: 0,
      roadblockOverlapPair: 0,
      militaryAirSpawned: 0,
      militaryShotsFired: 0,
      starCounts: {} as Record<number, { maxPursuers: number; simSec: number }>,
      nanCount: 0,
    };

    wanted.startChase(game, 'police');

    // Drive slowly / circle around downtown streets so chase stays live across all 5 star levels (40s each = 200s)
    const phases = [
      { stars: 1, set: () => { wanted.chaseTime = 0; wanted.takedowns = 0; } },
      { stars: 2, set: () => { wanted.chaseTime = 50; wanted.takedowns = 0; } },
      { stars: 3, set: () => { wanted.takedowns = 1; } },
      { stars: 4, set: () => { wanted.takedowns = 2; } },
      { stars: 5, set: () => { wanted.takedowns = strikeRules.takedowns; } },
    ];

    for (const ph of phases) {
      ph.set();
      const steps = Math.round(40 / DT);
      for (let s = 0; s < steps; s++) {
        // Keep chase alive (don't time out unseen, don't get busted, don't die)
        wanted.unseen = 0;
        wanted.held = 0;
        game.health = 100;
        game.knockedOut = 0;
        sport.condition = 100;
        if (sport.physics instanceof Car) sport.physics.flooded = false;

        // Drive gently at ~8-12 m/s with mild turns so pursuers actively pathfind & chase
        const keys = new Set<string>();
        const spd = Math.abs(sport.physics.speed);
        if (spd < 10) keys.add('KeyW');
        if (s % 300 > 220 && s % 300 < 270) keys.add('KeyD');
        if (s % 450 > 370 && s % 450 < 410) keys.add('KeyA');

        game.step(DT, keys);

        const st = wanted.stars;
        if (st > 0) {
          telemetry.starCounts[st] ??= { maxPursuers: 0, simSec: 0 };
          telemetry.starCounts[st].simSec += DT;
          telemetry.starCounts[st].maxPursuers = Math.max(telemetry.starCounts[st].maxPursuers, wanted.pursuers.length);
        }
        if (wanted.strike) {
          telemetry.militaryAirSpawned = Math.max(telemetry.militaryAirSpawned, wanted.strike.air.length);
          telemetry.militaryShotsFired = Math.max(telemetry.militaryShotsFired, wanted.strike.fired);
        }

        // Check newly spawned pursuers
        for (const p of wanted.pursuers) {
          if (!seenPursuers.has(p.id)) {
            seenPursuers.add(p.id);
            telemetry.spawnCount++;
            const pos = p.physics.body.position;
            const dPlayer = Math.hypot(pos.x - game.active.x, pos.z - game.active.z);
            if (dPlayer < 30) telemetry.spawnOnTopOfPlayerUnder30m++;
            for (const other of wanted.pursuers) {
              if (other === p) continue;
              const op = other.physics.body.position;
              const dd = Math.hypot(pos.x - op.x, pos.z - op.z);
              if (dd < 6) {
                telemetry.stackedSpawnsUnder6m++;
                if (dd < 1) telemetry.stackedSpawnsExactUnder1m++;
                if (telemetry.stackedSpawnSamples.length < 10) {
                  telemetry.stackedSpawnSamples.push(
                    `[stars=${st} t=${game.time.toFixed(2)}s] ${p.id} spawned ${dd.toFixed(2)}m from ${other.id} at (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)})`,
                  );
                }
                break;
              }
            }
          }
        }

        // Check roadblock once placed
        if (wanted.roadblock.length && telemetry.roadblockCount === 0) {
          telemetry.roadblockCount = wanted.roadblock.length;
          for (const rb of wanted.roadblock) {
            const pos = rb.physics.body.position;
            if (world.solid(pos.x, pos.z, 1.0, pos.y - 0.3, pos.y + 1.2)) telemetry.roadblockInSolid++;
            if (world.ground(pos.x, pos.z, 1e4).y < world.waterLevel) telemetry.roadblockInWater++;
          }
          if (wanted.roadblock.length >= 2) {
            const a = wanted.roadblock[0].physics.body.position,
              b = wanted.roadblock[1].physics.body.position;
            if (Math.hypot(a.x - b.x, a.z - b.z) < 4.5) telemetry.roadblockOverlapPair++;
          }
        }

        // Track pursuer health/stalls/loops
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
              if (telemetry.stuckInSightSamples.length < 6) {
                telemetry.stuckInSightSamples.push(
                  `[stars=${st} t=${game.time.toFixed(1)}s] ${p.id} stuck ${prev.toFixed(1)}s in sight at (${b.position.x.toFixed(1)},${b.position.z.toFixed(1)}) dPlayer=${Math.hypot(b.position.x - game.active.x, b.position.z - game.active.z).toFixed(1)}m upY=${b.up.y.toFixed(2)}`,
                );
              }
            }
          } else {
            stuckTimers.set(p.id, 0);
          }

          if (p.physics instanceof Car) {
            const rev = p.physics.controls.throttle < 0;
            if (rev && !wasReversing.get(p.id)) telemetry.reverseLoopTransitions++;
            wasReversing.set(p.id, rev);
            if (p.physics.flooded && !floodedSet.has(p.id)) {
              floodedSet.add(p.id);
              telemetry.pursuerFloodedCount++;
            }
          }
          if (b.up.y < 0.5) telemetry.pursuerFlippedTicks++;
          if (s % 10 === 0 && world.solid(b.position.x, b.position.z, 0.9, b.position.y - 0.3, b.position.y + 1.1)) {
            telemetry.pursuerSolidTicks_at6Hz++;
          }
        }
      }
    }

    // Properly test Helicopter airborne witness bug:
    // Note: Helicopter extends Plane? Let's check instanceof!
    wanted.callOff(game);
    wanted.grace = 0;
    const heliEntry = game.vehicles.find((v) => v.physics instanceof Helicopter);
    let heliCheck: Record<string, unknown> = {};
    if (heliEntry && town.police.officers.length > 0) {
      const off = town.police.officers[0];
      const hp = heliEntry.physics as Helicopter;
      hp.place(world, off.x + 15, off.z, 0);
      hp.body.position.y = off.y + 30;
      hp.rotor = 1;
      hp.airborne = true;
      hp.body.wake();
      game.enterVehicle(heliEntry.id);
      const isPlaneInstance = hp instanceof Object.getPrototypeOf(Object.getPrototypeOf(hp)).constructor;
      // Report offense while flying 30m up in helicopter!
      wanted.report('person', game);
      heliCheck = {
        airborne: hp.airborne,
        altitudeAboveOfficer: +(hp.body.position.y - off.y).toFixed(1),
        chaseStartedWhileHeliAirborne: wanted.state === 'chase',
        wantedStateAfterReport: wanted.state,
        heliProtoChain: [hp.constructor.name, Object.getPrototypeOf(Object.getPrototypeOf(hp)).constructor.name],
      };
      wanted.callOff(game);
    }

    console.log('\n=== POLICE 1-5 STAR CHASE FULL TELEMETRY ===');
    console.log(
      JSON.stringify(
        {
          telemetry: {
            ...telemetry,
            pursuerSecTotal: +telemetry.pursuerSecTotal.toFixed(1),
            pursuerStuckSecUnder1ms: +telemetry.pursuerStuckSecUnder1ms.toFixed(1),
            pursuerStuckPct: +((telemetry.pursuerStuckSecUnder1ms / Math.max(1, telemetry.pursuerSecTotal)) * 100).toFixed(1),
          },
          heliCheck,
        },
        null,
        2,
      ),
    );
  });
});
