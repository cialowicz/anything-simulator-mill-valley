import { performance } from 'node:perf_hooks';
import { createFullSim } from './real-world';
import { Car } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/physics/car';
import { Quat, V3 } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/physics/math';

const DT = 1 / 60;

describe('Deep-Dive Root Cause & Minimal Repro Verification', () => {
  it('isolates Traffic near-player teleport cause, downtown bus deadlock cause, CPU breakdown, car underwater flood, and wild horse steep-slope bucking', () => {
    const { world, game, town, horses } = createFullSim({ cars: 40, people: 80, withParked: true });
    const traffic = town.traffic;
    const empty = new Set<string>();

    // -------------------------------------------------------------------------
    // 1. Trace EXACT cause of Downtown 67m teleports & bus deadlock
    // -------------------------------------------------------------------------
    const prev = new Map<number, { x: number; z: number; stranded: boolean; parkedWait: number; parkAt: boolean; edge: string }>();
    const teleportCauses: string[] = [];
    let busBlockerDetail = '';

    for (let s = 0; s < Math.round(100 / DT); s++) {
      // Snapshot BEFORE step
      prev.clear();
      for (const c of traffic.cars) {
        prev.set(c.id, { x: c.x, z: c.z, stranded: c.stranded, parkedWait: c.parkedWait, parkAt: !!c.parkAt, edge: c.edge.name });
      }
      game.step(DT, empty);

      const px = game.active.x,
        pz = game.active.z;
      for (const c of traffic.cars) {
        const p = prev.get(c.id);
        if (!p) continue;
        const jump = Math.hypot(c.x - p.x, c.z - p.z);
        const prevD = Math.hypot(p.x - px, p.z - pz);
        if (jump > 20 && prevD < 120 && teleportCauses.length < 8) {
          teleportCauses.push(
            `t=${(s * DT).toFixed(1)}s car#${c.id} (${c.style}) prevD=${prevD.toFixed(1)}m jump=${jump.toFixed(1)}m edge="${p.edge}" wasStranded=${p.stranded} wasParkedWait=${p.parkedWait.toFixed(1)} wasParkAt=${p.parkAt}`,
          );
        }
        // Inspect car#9 (the stuck bus) around t=25s
        if (s === Math.round(25 / DT) && c.id === 9 && !busBlockerDetail) {
          // Find nearest vehicle in game.vehicles
          const nearV = game.vehicles
            .map((v) => ({ id: v.id, model: v.model, parked: v.parked, d: Math.hypot(v.physics.body.position.x - c.x, v.physics.body.position.z - c.z) }))
            .sort((a, b) => a.d - b.d)
            .slice(0, 3);
          busBlockerDetail = JSON.stringify({
            car: { id: c.id, style: c.style, x: +c.x.toFixed(1), z: +c.z.toFixed(1), dPlayer: +Math.hypot(c.x - px, c.z - pz).toFixed(1), turn: !!c.turn, speed: +c.speed.toFixed(2), parkedWait: +c.parkedWait.toFixed(1), waiting: +c.waiting.toFixed(1), blockedBy: c.blockedBy?.id ?? null },
            nearestFleetVehicles: nearV,
          });
        }
      }
    }

    // -------------------------------------------------------------------------
    // 2. Traffic.step() CPU Breakdown: Full 152 town.vehicles vs Filtered nearby (<120m)
    // -------------------------------------------------------------------------
    const fullTown = game.town();
    const nearTown = {
      ...fullTown,
      vehicles: fullTown.vehicles.filter((v) => Math.hypot(v.position.x - game.active.x, v.position.z - game.active.z) < 800),
    };
    const tFull0 = performance.now();
    for (let i = 0; i < 300; i++) traffic.step(DT, fullTown);
    const tFull1 = performance.now();

    const tNear0 = performance.now();
    for (let i = 0; i < 300; i++) traffic.step(DT, nearTown);
    const tNear1 = performance.now();

    const cpuBreakdown = {
      fullTownVehicles: fullTown.vehicles.length,
      fullTownCircles: fullTown.vehicles.reduce((a, v) => a + v.circles.length, 0),
      nearTownVehicles_800m: nearTown.vehicles.length,
      nearTownCircles_800m: nearTown.vehicles.reduce((a, v) => a + v.circles.length, 0),
      msPerFrame_fullTown: +((tFull1 - tFull0) / 300).toFixed(3),
      msPerFrame_near800m: +((tNear1 - tNear0) / 300).toFixed(3),
      speedupFactor: +((tFull1 - tFull0) / Math.max(0.01, tNear1 - tNear0)).toFixed(2),
    };

    // -------------------------------------------------------------------------
    // 3. Upside-down car on ocean floor NEVER floods (car.ts:365)
    // -------------------------------------------------------------------------
    const sport = game.vehicles.find((v) => v.physics instanceof Car)!;
    const carP = sport.physics as Car;
    carP.resetState();
    let deepWater = { x: 3500, z: 2700 };
    carP.place(world, deepWater.x, deepWater.z, 0);
    // Flip upside down at seabed -5m underwater
    carP.body.orientation = new Quat(1, 0, 0, 0);
    carP.body.position.y = world.ground(deepWater.x, deepWater.z, 1e4).y + 1.0;
    carP.body.wake();
    game.enterVehicle(sport.id);
    for (let i = 0; i < 300; i++) game.step(DT, new Set(['KeyW']));
    const upsideDownFlood = {
      carY: +carP.body.position.y.toFixed(2),
      waterLevel: world.waterLevel,
      submergedDepthM: +(world.waterLevel - carP.body.position.y).toFixed(2),
      anyWheelContact: carP.wheels.some((w) => w.contact),
      flooded: carP.flooded,
    };

    // -------------------------------------------------------------------------
    // 4. Wild horse bucking downhill on steep Horse Hill slope -> midair float
    // -------------------------------------------------------------------------
    let steepBuckFloat = { startGroundY: 0, endGroundY: 0, endHorseY: 0, maxFloatM: 0, endAirborne: false };
    if (horses) {
      const wildH = horses.horses.find((h) => horses.wild(h))!;
      // Find steepest downhill spot on Horse Hill near wildH
      let bestSpot = { x: wildH.x, z: wildH.z, yaw: 0, slope: 0 };
      for (let dx = -120; dx <= 120; dx += 15) {
        for (let dz = -120; dz <= 120; dz += 15) {
          const x = wildH.x + dx,
            z = wildH.z + dz;
          const g = world.ground(x, z, 1e4);
          if (g.y < world.waterLevel + 5) continue;
          const slope = Math.hypot(g.normal.x, g.normal.z) / Math.max(0.1, g.normal.y);
          if (slope > bestSpot.slope && slope < 0.8) {
            bestSpot = { x, z, yaw: Math.atan2(-g.normal.x, -g.normal.z), slope };
          }
        }
      }
      wildH.x = bestSpot.x;
      wildH.z = bestSpot.z;
      wildH.y = world.ground(bestSpot.x, bestSpot.z, 1e4).y;
      wildH.yaw = bestSpot.yaw;
      steepBuckFloat.startGroundY = +wildH.y.toFixed(2);
      game.place({ x: wildH.x, z: wildH.z, yaw: wildH.yaw });
      horses.mount(wildH, game.walker);
      for (let i = 0; i < 360; i++) {
        if (!horses.riding) break;
        game.step(DT, empty);
        const gy = world.ground(wildH.x, wildH.z, wildH.y + 2).y;
        const fl = wildH.y - gy;
        if (fl > steepBuckFloat.maxFloatM) steepBuckFloat.maxFloatM = fl;
        steepBuckFloat.endGroundY = +gy.toFixed(2);
        steepBuckFloat.endHorseY = +wildH.y.toFixed(2);
        steepBuckFloat.endAirborne = game.walker.airborne;
      }
      steepBuckFloat.maxFloatM = +steepBuckFloat.maxFloatM.toFixed(2);
      horses.release();
    }

    console.log('\n=== DEEP-DIVE ROOT CAUSE VERIFICATION ===');
    console.log(
      JSON.stringify(
        {
          teleportCauses,
          busBlockerDetail: busBlockerDetail ? JSON.parse(busBlockerDetail) : null,
          cpuBreakdown,
          upsideDownFlood,
          steepBuckFloat,
        },
        null,
        2,
      ),
    );
  });
});
