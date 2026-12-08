import { createFullSim } from './real-world';
import { Dinosaurs } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/gameplay/dinosaurs';
import { baldHillSummit } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/gameplay/bald-hill';
import { island } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/world/mesozoic';
import { monsterRules } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/gameplay/monsters';

const DT = 1 / 60;

describe('Dinosaurs, Predators, Wildlife, Horses & Monsters Stress Harness (Real Mill Valley Map)', () => {
  it('stress-tests Mesozoic Mountain & Bald Hill dinosaurs, Wildlife, Horses, and Monsters over multiple minutes', () => {
    const { world, game, town, horses, setNight } = createFullSim({ cars: 10, people: 20 });
    const empty = new Set<string>();

    // =========================================================================
    // 1. MESOZOIC MOUNTAIN DINOSAURS (2 min fenced + 2 min escaped/power-out)
    // =========================================================================
    const dinos = town.dinos!;
    const parkStats = {
      count: dinos.dinos.length,
      simSec: 0,
      waterViolations: 0,
      waterSamples: [] as string[],
      solidPenTicks: 0,
      solidSamples: [] as string[],
      steepCliffTicks_over45deg: 0,
      maxSlopeDeg: 0,
      overlapPairs_at10Hz: 0,
      overlapSamples: [] as string[],
      stallEventsOver10s: 0,
      stallSamples: [] as string[],
      mosaBeachedTicks: 0,
      pteroUnderGroundTicks: 0,
      nanCount: 0,
    };

    const parkStall = new Map<number, number>();
    const parkStallCounted = new Set<number>();

    // Place player on Angel Island (Mesozoic Mountain)
    const islandSpot = { x: island.x, z: island.z, yaw: 0 };
    game.placeWalker(islandSpot);

    for (let phase = 0; phase < 2; phase++) {
      if (phase === 1) {
        dinos.fenced = false;
        dinos.escape([{ x: game.walker.x, z: game.walker.z }], { x: island.x + 200, z: island.z + 200 });
      }
      const steps = Math.round(120 / DT);
      for (let s = 0; s < steps; s++) {
        game.health = 100;
        game.knockedOut = 0;
        game.step(DT, empty);
        parkStats.simSec += DT;

        if (s % 6 === 0) {
          for (const d of dinos.dinos) {
            if (!Number.isFinite(d.x) || !Number.isFinite(d.y) || !Number.isFinite(d.z)) {
              parkStats.nanCount++;
              continue;
            }
            const g = world.ground(d.x, d.z, 1e4);
            if (d.species === 'mosa') {
              if (g.y > world.waterLevel - 2.5) parkStats.mosaBeachedTicks++;
              continue;
            }
            if (d.species === 'ptero') {
              if (d.y < g.y - 0.5) parkStats.pteroUnderGroundTicks++;
              continue;
            }
            // Terrestrial dino checks
            if (g.y < world.waterLevel) {
              parkStats.waterViolations++;
              if (parkStats.waterSamples.length < 6) {
                parkStats.waterSamples.push(`[phase=${phase} t=${parkStats.simSec.toFixed(1)}s] ${d.species}#${d.id} g.y=${g.y.toFixed(2)} < water`);
              }
            }
            const slopeDeg = (Math.acos(Math.max(-1, Math.min(1, g.normal.y))) * 180) / Math.PI;
            if (slopeDeg > parkStats.maxSlopeDeg) parkStats.maxSlopeDeg = slopeDeg;
            if (slopeDeg > 45) parkStats.steepCliffTicks_over45deg++;

            const sz = Dinosaurs.size(d);
            const sol = world.solid(d.x, d.z, sz.radius * 0.7, d.y + 0.3, d.y + sz.height);
            if (sol && sol.depth > 0.2) {
              parkStats.solidPenTicks++;
              if (parkStats.solidSamples.length < 6) {
                parkStats.solidSamples.push(`[phase=${phase} t=${parkStats.simSec.toFixed(1)}s] ${d.species}#${d.id} state=${d.state} solid depth=${sol.depth.toFixed(2)}m`);
              }
            }

            // Stall check in active movement states
            if ((d.state === 'walk' || d.state === 'hunt' || d.state === 'charge') && d.speed < 0.05) {
              const prev = (parkStall.get(d.id) ?? 0) + DT * 6;
              parkStall.set(d.id, prev);
              if (prev >= 10 && !parkStallCounted.has(d.id)) {
                parkStallCounted.add(d.id);
                parkStats.stallEventsOver10s++;
                if (parkStats.stallSamples.length < 6) {
                  parkStats.stallSamples.push(`[phase=${phase} t=${parkStats.simSec.toFixed(1)}s] ${d.species}#${d.id} stalled ${prev.toFixed(1)}s in ${d.state}`);
                }
              }
            } else {
              parkStall.set(d.id, 0);
            }
          }

          // Pairwise dino overlap
          for (let i = 0; i < dinos.dinos.length; i++) {
            const a = dinos.dinos[i];
            if (a.species === 'ptero' || a.species === 'mosa') continue;
            const ra = Dinosaurs.size(a).radius;
            for (let j = i + 1; j < dinos.dinos.length; j++) {
              const b = dinos.dinos[j];
              if (b.species === 'ptero' || b.species === 'mosa') continue;
              const rb = Dinosaurs.size(b).radius;
              const dd = Math.hypot(a.x - b.x, a.z - b.z);
              if (dd < (ra + rb) * 0.65) {
                parkStats.overlapPairs_at10Hz++;
                if (parkStats.overlapSamples.length < 6) {
                  parkStats.overlapSamples.push(
                    `[phase=${phase} t=${parkStats.simSec.toFixed(1)}s] ${a.species}#${a.id} <-> ${b.species}#${b.id} dist=${dd.toFixed(2)}m (sumR=${(ra + rb).toFixed(2)})`,
                  );
                }
              }
            }
          }
        }
      }
    }

    // =========================================================================
    // 2. BALD HILL WILD DINOSAURS (4 simulated minutes + retire() crash + respawn teleport bug)
    // =========================================================================
    const baldHill = town.baldHill!;
    const baldStats = {
      count: baldHill.dinos.length,
      simSec: 0,
      waterViolations: 0,
      solidPenTicks: 0,
      steepCliffTicks_over45deg: 0,
      maxSlopeDeg: 0,
      overlapPairs_at10Hz: 0,
      stallEventsOver10s: 0,
      huntsObserved: 0,
      knockoutsObserved: 0,
      hauntMoves: 0,
      nanCount: 0,
      retireCrashError: null as string | null,
      baldHillKnockoutWakeupDistKm: 0,
      baldHillWakeupPos: null as { x: number; z: number } | null,
    };

    // Place player at Bald Hill summit (hidden in shelter or far enough to watch wild ecosystem)
    game.placeWalker({ x: baldHillSummit.x + 120, z: baldHillSummit.z + 120, yaw: 0 });
    const baldStall = new Map<number, number>();
    const baldStallCounted = new Set<number>();
    const prevHaunts = new Map<string, number>();
    if (baldHill.wild) for (const [sp, g] of baldHill.wild.groups) prevHaunts.set(sp, g.haunt);
    const seenHunts = new Set<string>();
    const seenSleeps = new Set<string>();

    const baldSteps = Math.round(240 / DT);
    for (let s = 0; s < baldSteps; s++) {
      game.health = 100;
      game.knockedOut = 0;
      game.step(DT, empty);
      baldStats.simSec += DT;

      if (s % 6 === 0) {
        if (baldHill.wild) {
          for (const [sp, g] of baldHill.wild.groups) {
            if (prevHaunts.get(sp) !== g.haunt) {
              baldStats.hauntMoves++;
              prevHaunts.set(sp, g.haunt);
            }
          }
        }
        for (const d of baldHill.dinos) {
          if (!Number.isFinite(d.x) || !Number.isFinite(d.y) || !Number.isFinite(d.z)) {
            baldStats.nanCount++;
            continue;
          }
          if (d.quarry != null) seenHunts.add(`${d.id}->${d.quarry}@${Math.floor(baldStats.simSec / 20)}`);
          if (d.state === 'asleep') seenSleeps.add(`${d.id}@${Math.floor(baldStats.simSec / 40)}`);
          const g = world.ground(d.x, d.z, 1e4);
          if (g.y < world.waterLevel) baldStats.waterViolations++;
          const slopeDeg = (Math.acos(Math.max(-1, Math.min(1, g.normal.y))) * 180) / Math.PI;
          if (slopeDeg > baldStats.maxSlopeDeg) baldStats.maxSlopeDeg = slopeDeg;
          if (slopeDeg > 45) baldStats.steepCliffTicks_over45deg++;
          const sz = Dinosaurs.size(d);
          const sol = world.solid(d.x, d.z, sz.radius * 0.7, d.y + 0.3, d.y + sz.height);
          if (sol && sol.depth > 0.2) baldStats.solidPenTicks++;
          if ((d.state === 'walk' || d.state === 'hunt' || d.state === 'charge') && d.speed < 0.05) {
            const prev = (baldStall.get(d.id) ?? 0) + DT * 6;
            baldStall.set(d.id, prev);
            if (prev >= 10 && !baldStallCounted.has(d.id)) {
              baldStallCounted.add(d.id);
              baldStats.stallEventsOver10s++;
            }
          } else baldStall.set(d.id, 0);
        }
        for (let i = 0; i < baldHill.dinos.length; i++) {
          const a = baldHill.dinos[i];
          const ra = Dinosaurs.size(a).radius;
          for (let j = i + 1; j < baldHill.dinos.length; j++) {
            const b = baldHill.dinos[j];
            const rb = Dinosaurs.size(b).radius;
            if (Math.hypot(a.x - b.x, a.z - b.z) < (ra + rb) * 0.65) baldStats.overlapPairs_at10Hz++;
          }
        }
      }
    }
    baldStats.huntsObserved = seenHunts.size;
    baldStats.knockoutsObserved = seenSleeps.size;

    // Test Bald Hill knockout respawn teleport bug!
    game.placeWalker({ x: baldHillSummit.x, z: baldHillSummit.z, yaw: 0 });
    game.health = 50;
    game.bitten('rex', 100);
    // Step through knockout timer (3.5s)
    for (let i = 0; i < 240; i++) game.step(DT, empty);
    baldStats.baldHillWakeupPos = { x: Math.round(game.walker.x), z: Math.round(game.walker.z) };
    baldStats.baldHillKnockoutWakeupDistKm = +(Math.hypot(game.walker.x - baldHillSummit.x, game.walker.z - baldHillSummit.z) / 1000).toFixed(2);

    // Test Bald Hill retire() -> homeward() -> home = null -> roam() TypeError crash!
    game.placeWalker({ x: baldHillSummit.x + 200, z: baldHillSummit.z + 200, yaw: 0 });
    try {
      const rex = baldHill.dinos.find((d) => d.species === 'rex')!;
      rex.quarry = null;
      rex.prey = null;
      baldHill.retire(rex);
      // Put rex close to its lured target so homeward() completes on next step
      if (rex.lured) {
        rex.x = rex.lured.x;
        rex.z = rex.lured.z;
      }
      // Step until roam() is called (after 6s graze)
      for (let i = 0; i < 600; i++) {
        baldHill.step(DT, game.town());
      }
    } catch (err) {
      baldStats.retireCrashError = String(err);
    }

    // =========================================================================
    // 3. WILDLIFE & MONSTERS (3 simulated minutes: day + night on Mt. Tam / woods)
    // =========================================================================
    const wildlife = town.wildlife;
    const monsters = town.monsters;
    const wildSpot = { x: -1200, z: -800, yaw: 0 }; // wooded slopes outside town
    game.placeWalker(wildSpot);
    wildlife.spawnAll(game.active);
    monsters.spawnAll(game.active);

    const wildlifeStats = {
      simSec: 0,
      avgAnimals: 0,
      waterViolations: 0,
      solidPenTicks: 0,
      overlapPairs_at10Hz: 0,
      steepCliffTicks_over45deg: 0,
      nanCount: 0,
    };
    const monsterStats = {
      simSec: 0,
      avgMonsters: 0,
      waterViolations: 0,
      safeAreaViolations: 0,
      solidPenTicks: 0,
      overlapPairs_at10Hz: 0,
      balkResets: 0,
      nanCount: 0,
    };

    const stepsWM = Math.round(180 / DT);
    for (let s = 0; s < stepsWM; s++) {
      if (s === Math.round(90 / DT)) setNight(true);
      game.health = 100;
      game.knockedOut = 0;
      game.step(DT, empty);
      wildlifeStats.simSec += DT;
      monsterStats.simSec += DT;
      wildlifeStats.avgAnimals += wildlife.animals.length;
      monsterStats.avgMonsters += monsters.monsters.length;

      if (s % 6 === 0) {
        for (const a of wildlife.animals) {
          if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(a.z)) {
            wildlifeStats.nanCount++;
            continue;
          }
          const g = world.ground(a.x, a.z, 1e4);
          if (g.y < world.waterLevel) wildlifeStats.waterViolations++;
          const slopeDeg = (Math.acos(Math.max(-1, Math.min(1, g.normal.y))) * 180) / Math.PI;
          if (slopeDeg > 45) wildlifeStats.steepCliffTicks_over45deg++;
          const sol = world.solid(a.x, a.z, a.radius * 0.7, a.y + 0.2, a.y + 1.0);
          if (sol && sol.depth > 0.2) wildlifeStats.solidPenTicks++;
        }
        for (let i = 0; i < wildlife.animals.length; i++) {
          const a = wildlife.animals[i];
          for (let j = i + 1; j < wildlife.animals.length; j++) {
            const b = wildlife.animals[j];
            if (Math.hypot(a.x - b.x, a.z - b.z) < (a.radius + b.radius) * 0.6) wildlifeStats.overlapPairs_at10Hz++;
          }
        }

        for (const m of monsters.monsters) {
          if (m.state === 'defeated') continue;
          if (!Number.isFinite(m.x) || !Number.isFinite(m.y) || !Number.isFinite(m.z)) {
            monsterStats.nanCount++;
            continue;
          }
          const r = monsterRules.kinds[m.kind];
          const g = world.ground(m.x, m.z, 1e4);
          if (!r.swims && !r.wades && g.y < world.waterLevel) monsterStats.waterViolations++;
          if (monsters.isSafe(m.x, m.z)) monsterStats.safeAreaViolations++;
          const sol = world.solid(m.x, m.z, r.radius * 0.7, m.y + 0.2, m.y + Math.min(2, r.height));
          if (sol && sol.depth > 0.2) monsterStats.solidPenTicks++;
          if ((m.wary ?? 0) > 9.8) monsterStats.balkResets++;
        }
        for (let i = 0; i < monsters.monsters.length; i++) {
          const a = monsters.monsters[i];
          if (a.state === 'defeated') continue;
          const ra = monsterRules.kinds[a.kind].radius;
          for (let j = i + 1; j < monsters.monsters.length; j++) {
            const b = monsters.monsters[j];
            if (b.state === 'defeated') continue;
            const rb = monsterRules.kinds[b.kind].radius;
            if (Math.hypot(a.x - b.x, a.z - b.z) < (ra + rb) * 0.6) monsterStats.overlapPairs_at10Hz++;
          }
        }
      }
    }
    wildlifeStats.avgAnimals = +(wildlifeStats.avgAnimals / stepsWM).toFixed(1);
    monsterStats.avgMonsters = +(monsterStats.avgMonsters / stepsWM).toFixed(1);

    // =========================================================================
    // 4. HORSES (3 min grazing + wild horse bucking downhill float + dismount edge cases)
    // =========================================================================
    const horseStats = {
      count: horses?.horses.length ?? 0,
      simSec: 0,
      waterViolations: 0,
      solidPenTicks: 0,
      overlapPairs_at10Hz: 0,
      floatOverGroundMaxM: 0,
      wildBuckFloatMaxM: 0,
      wildBuckEndAirborne: false,
      dismountInSolidCount: 0,
      nanCount: 0,
    };

    if (horses) {
      const h0 = horses.horses[0];
      game.placeWalker({ x: h0.x + 20, z: h0.z + 20, yaw: 0 });
      const stepsH = Math.round(180 / DT);
      for (let s = 0; s < stepsH; s++) {
        game.step(DT, empty);
        horseStats.simSec += DT;
        if (s % 6 === 0) {
          for (const h of horses.horses) {
            if (!Number.isFinite(h.x) || !Number.isFinite(h.y) || !Number.isFinite(h.z)) {
              horseStats.nanCount++;
              continue;
            }
            const g = world.ground(h.x, h.z, 1e4);
            if (g.y < world.waterLevel) horseStats.waterViolations++;
            const fl = Math.abs(h.y - g.y);
            if (fl > horseStats.floatOverGroundMaxM) horseStats.floatOverGroundMaxM = fl;
            const sol = world.solid(h.x, h.z, 0.5, h.y + 0.3, h.y + 1.6);
            if (sol && sol.depth > 0.2) horseStats.solidPenTicks++;
          }
          for (let i = 0; i < horses.horses.length; i++) {
            for (let j = i + 1; j < horses.horses.length; j++) {
              if (Math.hypot(horses.horses[i].x - horses.horses[j].x, horses.horses[i].z - horses.horses[j].z) < 0.8) horseStats.overlapPairs_at10Hz++;
            }
          }
        }
      }

      // Test wild horse bucking downhill floating bug (hold() never lowers h.y!)
      const wildHorse = horses.horses.find((h) => horses.wild(h));
      if (wildHorse) {
        // Put wild horse on a slope on Horse Hill facing downhill
        const gx = wildHorse.x,
          gz = wildHorse.z;
        const g0 = world.ground(gx, gz, 1e4);
        // Find steepest downhill direction
        let bestYaw = 0,
          bestDrop = -Infinity;
        for (let a = 0; a < Math.PI * 2; a += 0.2) {
          const drop = g0.y - world.ground(gx - Math.sin(a) * 15, gz - Math.cos(a) * 15, 1e4).y;
          if (drop > bestDrop) {
            bestDrop = drop;
            bestYaw = a;
          }
        }
        wildHorse.yaw = bestYaw;
        wildHorse.y = g0.y;
        game.placeWalker({ x: wildHorse.x, z: wildHorse.z, yaw: bestYaw });
        horses.mount(wildHorse, game.walker);
        for (let i = 0; i < 360; i++) {
          if (!horses.riding) break;
          game.step(DT, empty);
          const curG = world.ground(wildHorse.x, wildHorse.z, wildHorse.y + 2).y;
          const above = wildHorse.y - curG;
          if (above > horseStats.wildBuckFloatMaxM) horseStats.wildBuckFloatMaxM = above;
          horseStats.wildBuckEndAirborne = game.walker.airborne;
        }
        horses.release();
      }
      horseStats.floatOverGroundMaxM = +horseStats.floatOverGroundMaxM.toFixed(2);
      horseStats.wildBuckFloatMaxM = +horseStats.wildBuckFloatMaxM.toFixed(2);
    }

    parkStats.maxSlopeDeg = +parkStats.maxSlopeDeg.toFixed(1);
    baldStats.maxSlopeDeg = +baldStats.maxSlopeDeg.toFixed(1);

    console.log('\n=== CREATURES & DINOSAURS STRESS TELEMETRY ===');
    console.log(
      JSON.stringify(
        {
          mesozoicPark: parkStats,
          baldHillWild: baldStats,
          wildlife: wildlifeStats,
          monsters: monsterStats,
          horses: horseStats,
        },
        null,
        2,
      ),
    );
  });
});
