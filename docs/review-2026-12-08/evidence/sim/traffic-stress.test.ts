import { performance } from 'node:perf_hooks';
import { createFullSim } from './real-world';
import { Kind } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/world/map';

const DT = 1 / 60;

describe('Traffic Multi-Minute Stress Harness (Real Mill Valley Map)', () => {
  it('simulates 5+ minutes across downtown, intersections, coastal roads, stopped player car, and CPU profile', () => {
    const { world, game, town } = createFullSim({ cars: 40, people: 80, withParked: true });
    const traffic = town.traffic;
    const control = town.control;

    // Pick three distinct anchor regions:
    // 1) Downtown Lytton Square (start)
    // 2) Busy signalized intersection on Miller Ave / E Blithedale / Camino Alto
    // 3) Coastal road (Shore Drive / Shoreline Hwy / Redwood Hwy)
    const signalCluster = control.clusters.sort((a, b) => b.approaches.length - a.approaches.length)[0];
    const coastalEdge =
      world.edges.find((e) => e.name === 'Shore Drive' && e.length > 80) ??
      world.edges.find((e) => /Shoreline|Tamalpais|Redwood/i.test(e.name) && e.kind <= Kind.Tertiary && e.length > 80) ??
      world.edges.find((e) => e.kind === Kind.Primary && e.length > 80)!;
    const coastalPt = coastalEdge.points[Math.floor(coastalEdge.points.length / 2)];

    const zones = [
      { name: 'Downtown (Start)', x: game.walker.x, z: game.walker.z, duration: 120 },
      { name: `Busy Signal (${signalCluster.approaches.length} approaches)`, x: signalCluster.center.x, z: signalCluster.center.z, duration: 120 },
      { name: `Coastal (${coastalEdge.name})`, x: coastalPt.x, z: coastalPt.z, duration: 120 },
    ];

    interface CarTracker {
      stuckSec: number;
      maxStuckSec: number;
      countedStuck: boolean;
      prevX: number;
      prevZ: number;
      prevLane: number;
      laneFlips: number[];
      wasGhost: boolean;
      maxAvoid: number;
    }

    const trackers = new Map<number, CarTracker>();
    const stats = {
      totalSimSec: 0,
      steps: 0,
      avgCars: 0,
      stuckEventsOver15s: 0,
      maxStuckDuration: 0,
      stuckSamples: [] as string[],
      ghostActivations: 0,
      overlapTicksNonGhost: 0,
      overlapTicksGhost: 0,
      overlapPairsNonGhost: 0,
      overlapPairsGhost: 0,
      maxOverlapDepth: 0,
      overlapSamples: [] as string[],
      solidPenTicks: 0,
      solidPenCars: new Set<number>(),
      solidSamples: [] as string[],
      waterPenTicks: 0,
      waterPenCars: new Set<number>(),
      waterSamples: [] as string[],
      nearTeleports: 0,
      nearTeleportSamples: [] as string[],
      nearDespawns: 0,
      laneOscillations: 0,
      extremeSwerveTicks: 0,
      nanCount: 0,
      // CPU profiling
      townMs: 0,
      trafficStepMs: 0,
      fullStepMs: 0,
      townVehiclesCount: 0,
      townVehicleCirclesCount: 0,
    };

    const emptyKeys = new Set<string>();
    const prevIds = new Map<number, { x: number; z: number; dist: number; stranded: boolean }>();

    for (const zone of zones) {
      game.placeWalker({ x: zone.x, z: zone.z, yaw: 0 });
      // Reset tracker history on zone move so teleport doesn't count as car jump
      prevIds.clear();
      trackers.clear();
      const stepsInZone = Math.round(zone.duration / DT);

      for (let s = 0; s < stepsInZone; s++) {
        const t0 = performance.now();
        game.step(DT, emptyKeys);
        const t1 = performance.now();
        stats.fullStepMs += t1 - t0;
        stats.steps++;
        stats.totalSimSec += DT;
        stats.avgCars += traffic.cars.length;

        // Profile town() + traffic.step() every 60th step cleanly without double-stepping
        if (s % 60 === 30) {
          const mt0 = performance.now();
          const twn = game.town();
          const mt1 = performance.now();
          stats.townMs += mt1 - mt0;
          stats.townVehiclesCount = twn.vehicles.length;
          stats.townVehicleCirclesCount = twn.vehicles.reduce((acc, v) => acc + v.circles.length, 0);
        }

        const px = game.active.x,
          pz = game.active.z;
        const currIds = new Set<number>();

        for (const c of traffic.cars) {
          currIds.add(c.id);
          if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.z) || !Number.isFinite(c.speed) || !Number.isFinite(c.yaw)) {
            stats.nanCount++;
            continue;
          }
          const dPlayer = Math.hypot(c.x - px, c.z - pz);
          let tr = trackers.get(c.id);
          if (!tr) {
            tr = { stuckSec: 0, maxStuckSec: 0, countedStuck: false, prevX: c.x, prevZ: c.z, prevLane: c.laneIndex, laneFlips: [], wasGhost: false, maxAvoid: 0 };
            trackers.set(c.id, tr);
          }

          // Check abrupt teleport near player (< 120m)
          const jump = Math.hypot(c.x - tr.prevX, c.z - tr.prevZ);
          const prevD = Math.hypot(tr.prevX - px, tr.prevZ - pz);
          if (jump > 15 && Math.min(dPlayer, prevD) < 120) {
            stats.nearTeleports++;
            if (stats.nearTeleportSamples.length < 8) {
              stats.nearTeleportSamples.push(
                `[${zone.name} t=${stats.totalSimSec.toFixed(1)}s] car#${c.id} jumped ${jump.toFixed(1)}m (prevD=${prevD.toFixed(1)}m -> d=${dPlayer.toFixed(1)}m)`,
              );
            }
          }
          tr.prevX = c.x;
          tr.prevZ = c.z;

          // Ghost activations
          if (c.ghost > 0 && !tr.wasGhost) stats.ghostActivations++;
          tr.wasGhost = c.ghost > 0;

          // Lane oscillation
          if (c.laneIndex !== tr.prevLane) {
            tr.laneFlips.push(stats.totalSimSec);
            tr.laneFlips = tr.laneFlips.filter((t) => stats.totalSimSec - t <= 10);
            if (tr.laneFlips.length >= 4) {
              stats.laneOscillations++;
              tr.laneFlips = [];
            }
            tr.prevLane = c.laneIndex;
          }
          if (Math.abs(c.avoid) > 2.5) stats.extremeSwerveTicks++;

          // Stuck detection (>15s with speed < 0.1, NOT waiting at red light)
          const approach = control.approach(c.edge, c.forward);
          const atRed =
            approach &&
            approach.kind === 'signal' &&
            control.light(approach, traffic.time) === 'red' &&
            control.stopLine(approach) - (c.s + c.length / 2) > -2 &&
            control.stopLine(approach) - (c.s + c.length / 2) < 25;
          // Also check if queued behind someone at a red light (rough check: approach red within 60m)
          const queuedAtRed =
            approach &&
            approach.kind === 'signal' &&
            control.light(approach, traffic.time) === 'red' &&
            control.stopLine(approach) - (c.s + c.length / 2) > -2 &&
            control.stopLine(approach) - (c.s + c.length / 2) < 60;

          if (c.speed < 0.1 && !c.disabled && c.dwell <= 0 && !atRed && !queuedAtRed) {
            tr.stuckSec += DT;
            if (tr.stuckSec > tr.maxStuckSec) tr.maxStuckSec = tr.stuckSec;
            if (tr.stuckSec > stats.maxStuckDuration) stats.maxStuckDuration = tr.stuckSec;
            if (tr.stuckSec >= 15 && !tr.countedStuck) {
              tr.countedStuck = true;
              stats.stuckEventsOver15s++;
              if (stats.stuckSamples.length < 10) {
                stats.stuckSamples.push(
                  `[${zone.name} t=${stats.totalSimSec.toFixed(1)}s] car#${c.id} (${c.style}) stuck on "${c.edge.name}" turn=${!!c.turn} blockedBy=${c.blockedBy?.id ?? 'null'} wait=${c.waiting.toFixed(1)} yield=${c.yieldWait.toFixed(1)} cross=${c.crossWait.toFixed(1)} stop=${c.stopWait.toFixed(1)} parkedW=${c.parkedWait.toFixed(1)} pos=(${c.x.toFixed(0)},${c.z.toFixed(0)})`,
                );
              }
            }
          } else {
            tr.stuckSec = 0;
            tr.countedStuck = false;
          }

          // Sample geometry checks every 6 ticks (10Hz) for speed
          if (s % 6 === 0) {
            // Building / solid penetration
            const solid = world.solid(c.x, c.z, c.width * 0.42, c.y + 0.35, c.y + c.height);
            if (solid && solid.depth > 0.15) {
              stats.solidPenTicks++;
              stats.solidPenCars.add(c.id);
              if (stats.solidSamples.length < 10) {
                stats.solidSamples.push(
                  `[${zone.name} t=${stats.totalSimSec.toFixed(1)}s] car#${c.id} (${c.style}) solid depth=${solid.depth.toFixed(2)}m avoid=${c.avoid.toFixed(2)} turn=${!!c.turn} edge="${c.edge.name}" pos=(${c.x.toFixed(1)},${c.z.toFixed(1)})`,
                );
              }
            }
            // Water penetration
            if (c.y < world.waterLevel - 0.15 && !c.edge.deck) {
              stats.waterPenTicks++;
              stats.waterPenCars.add(c.id);
              if (stats.waterSamples.length < 6) {
                stats.waterSamples.push(
                  `[${zone.name} t=${stats.totalSimSec.toFixed(1)}s] car#${c.id} y=${c.y.toFixed(2)} < water=${world.waterLevel} edge="${c.edge.name}" pos=(${c.x.toFixed(1)},${c.z.toFixed(1)})`,
                );
              }
            }
          }
        }

        // Check abrupt despawn near player (< 120m)
        for (const [id, info] of prevIds) {
          if (!currIds.has(id) && info.dist < 120) {
            stats.nearDespawns++;
          }
        }
        prevIds.clear();
        for (const c of traffic.cars) {
          prevIds.set(c.id, { x: c.x, z: c.z, dist: Math.hypot(c.x - px, c.z - pz), stranded: c.stranded });
        }

        // Pairwise car-on-car overlap check (every 6 ticks = 10Hz)
        if (s % 6 === 0) {
          let tickNonGhost = false;
          let tickGhost = false;
          const boxes = traffic.boxes;
          for (let i = 0; i < boxes.length; i++) {
            const a = boxes[i];
            for (let j = i + 1; j < boxes.length; j++) {
              const b = boxes[j];
              if (Math.abs(a.car.x - b.car.x) > 16 || Math.abs(a.car.z - b.car.z) > 16) continue;
              let maxPen = 0;
              for (const ca of a.circles) {
                for (const cb of b.circles) {
                  if (ca.y1 < cb.y0 || cb.y1 < ca.y0) continue;
                  const pen = ca.radius + cb.radius - Math.hypot(ca.x - cb.x, ca.z - cb.z);
                  if (pen > maxPen) maxPen = pen;
                }
              }
              if (maxPen > 0.2) {
                const isGhost = a.car.ghost > 0 || b.car.ghost > 0;
                if (isGhost) {
                  tickGhost = true;
                  stats.overlapPairsGhost++;
                } else {
                  tickNonGhost = true;
                  stats.overlapPairsNonGhost++;
                }
                if (maxPen > stats.maxOverlapDepth) stats.maxOverlapDepth = maxPen;
                if (!isGhost && stats.overlapSamples.length < 10) {
                  stats.overlapSamples.push(
                    `[${zone.name} t=${stats.totalSimSec.toFixed(1)}s] car#${a.car.id}(v=${a.car.speed.toFixed(1)},turn=${!!a.car.turn},av=${a.car.avoid.toFixed(1)}) <-> car#${b.car.id}(v=${b.car.speed.toFixed(1)},turn=${!!b.car.turn},av=${b.car.avoid.toFixed(1)}) pen=${maxPen.toFixed(2)}m edge="${a.car.edge.name}"`,
                  );
                }
              }
            }
          }
          if (tickNonGhost) stats.overlapTicksNonGhost++;
          if (tickGhost) stats.overlapTicksGhost++;
        }
      }
    }

    // Separate pure Traffic.step() timing benchmark over 300 ticks in Downtown
    game.placeWalker({ x: zones[0].x, z: zones[0].z, yaw: 0 });
    const benchTown = game.town();
    const tBench0 = performance.now();
    for (let i = 0; i < 300; i++) {
      traffic.step(DT, benchTown);
    }
    const tBench1 = performance.now();
    const trafficMsPerFrame = (tBench1 - tBench0) / 300;
    const townMsPerFrame = stats.townMs / (stats.steps / 60);

    // Scenario B: Stopped player car squarely blocking a busy 2-lane road (Miller Ave) for 90s
    const miller = world.edges.find((e) => e.name === 'Miller Avenue' && !e.oneway && e.length > 60 && e.lanes[0] === 1 && e.lanes[1] === 1) ??
      world.edges.find((e) => e.name === 'Throckmorton Avenue' && !e.oneway && e.length > 50)!;
    const midPt = traffic.pointAt(miller, true, miller.length * 0.5, 1.8);
    const carEntry = game.vehicles.find((v) => v.spec.kind === 'car' && !v.spec.bike)!;
    carEntry.physics.place(world, midPt.x, midPt.z, Math.atan2(-midPt.dx, -midPt.dz));
    game.enterVehicle(carEntry.id);
    // Put a few NPC cars right behind on the same edge
    const spawnedIds: number[] = [];
    for (const temper of ['cautious', 'bold', 'reckless'] as const) {
      const nc = traffic.addCar(miller, true, Math.max(5, miller.length * 0.5 - 25 - spawnedIds.length * 14), temper);
      spawnedIds.push(nc.id);
    }
    const playerBlockStats = {
      passedBySwerve: 0,
      stuckOver15s: 0,
      clipPlayerCar: 0,
      clipSolidWhileSwerving: 0,
      honks: 0,
      maxAvoid: 0,
      strandedDespawned: 0,
    };
    const honksBefore = traffic.honks.length;
    const stuckPlayerMap = new Map<number, number>();
    const passedSet = new Set<number>();
    for (let s = 0; s < 90 / DT; s++) {
      game.step(DT, emptyKeys);
      for (const id of spawnedIds) {
        const c = traffic.cars.find((x) => x.id === id);
        if (!c) {
          continue;
        }
        if (Math.abs(c.avoid) > playerBlockStats.maxAvoid) playerBlockStats.maxAvoid = Math.abs(c.avoid);
        if (c.edge === miller && c.forward && c.s > miller.length * 0.5 + 6) passedSet.add(id);
        if (c.edge !== miller) passedSet.add(id);
        if (c.speed < 0.1) {
          stuckPlayerMap.set(id, (stuckPlayerMap.get(id) ?? 0) + DT);
        } else {
          stuckPlayerMap.set(id, 0);
        }
        if (s % 6 === 0) {
          const d = Math.hypot(c.x - midPt.x, c.z - midPt.z);
          if (d < 1.8) playerBlockStats.clipPlayerCar++;
          if (Math.abs(c.avoid) > 0.5) {
            const sol = world.solid(c.x, c.z, c.width * 0.42, c.y + 0.35, c.y + c.height);
            if (sol && sol.depth > 0.15) playerBlockStats.clipSolidWhileSwerving++;
          }
        }
      }
    }
    playerBlockStats.passedBySwerve = passedSet.size;
    playerBlockStats.honks = traffic.honks.length - honksBefore;
    for (const [, dur] of stuckPlayerMap) if (dur >= 15) playerBlockStats.stuckOver15s++;

    console.log('\n=== TRAFFIC STRESS TELEMETRY (6.0 SIMULATED MINUTES, 3 ZONES) ===');
    console.log(
      JSON.stringify(
        {
          totalSimSec: Math.round(stats.totalSimSec),
          avgActiveCars: +(stats.avgCars / stats.steps).toFixed(1),
          stuckEventsOver15s: stats.stuckEventsOver15s,
          maxStuckDurationSec: +stats.maxStuckDuration.toFixed(1),
          ghostActivations: stats.ghostActivations,
          overlapTicksNonGhost_at10Hz: stats.overlapTicksNonGhost,
          overlapPairsNonGhost_at10Hz: stats.overlapPairsNonGhost,
          overlapTicksGhost_at10Hz: stats.overlapTicksGhost,
          overlapPairsGhost_at10Hz: stats.overlapPairsGhost,
          maxOverlapDepthM: +stats.maxOverlapDepth.toFixed(2),
          solidPenTicks_at10Hz: stats.solidPenTicks,
          solidPenUniqueCars: stats.solidPenCars.size,
          waterPenTicks_at10Hz: stats.waterPenTicks,
          waterPenUniqueCars: stats.waterPenCars.size,
          nearTeleportsUnder120m: stats.nearTeleports,
          nearDespawnsUnder120m: stats.nearDespawns,
          laneOscillations: stats.laneOscillations,
          extremeSwerveTicks: stats.extremeSwerveTicks,
          nanCount: stats.nanCount,
          cpu: {
            fullStepMsPerFrame: +(stats.fullStepMs / stats.steps).toFixed(3),
            trafficStepMsPerFrame: +trafficMsPerFrame.toFixed(3),
            townBuildMsPerFrame: +townMsPerFrame.toFixed(3),
            townVehiclesCount: stats.townVehiclesCount,
            townVehicleCirclesCount: stats.townVehicleCirclesCount,
          },
          stoppedPlayerCarTest: {
            edge: miller.name,
            ...playerBlockStats,
          },
          stuckSamples: stats.stuckSamples,
          overlapSamples: stats.overlapSamples,
          solidSamples: stats.solidSamples,
          waterSamples: stats.waterSamples,
          nearTeleportSamples: stats.nearTeleportSamples,
        },
        null,
        2,
      ),
    );
  });
});
