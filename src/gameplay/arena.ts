// A match's arena: its center and edge, Red's and Blue's bases facing each other across the
// middle, and spawn points on open ground. Worked out the same way on the server and every
// device from the map. See specs/31-multiplayer.md#the-arena.
import type { MillValley, Place } from '../world/map';
import type { ArenaId, Team } from '../net/lobby';

export const arenaRules = {
  radius: 200,
  /** Each base is this far from the center, tried in turn. */
  baseOffsets: [70, 65, 75, 60, 80, 55],
  spawns: 10,
  /** Deathmatch spawns are tried at these distances from the center. */
  spawnRings: [90, 70, 110, 50, 130, 40, 145, 32],
  teamSpawns: 4,
  /** Team spawns are tried at these distances from their base. */
  teamRings: [10, 14, 7, 18, 22],
};

export interface Spawn {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface ArenaGeometry {
  center: { x: number; z: number };
  radius: number;
  bases: Record<Team, Spawn>;
  spawns: Spawn[];
  teamSpawns: Record<Team, Spawn[]>;
}

export function arenaCenter(world: MillValley, id: ArenaId): Place {
  const p = world.places;
  return id === 'airfield' ? p.airfield : id === 'school' ? p.school : p.start;
}

export function arenaGeometry(world: MillValley, id: ArenaId): ArenaGeometry {
  const r = arenaRules;
  const center = arenaCenter(world, id);
  /** On dry ground, clear of buildings. */
  const open = (x: number, z: number) => world.terrain.heightAt(x, z) > world.waterLevel + 0.5 && !world.buildingNear(x, z, 1.5);
  const spot = (x: number, z: number, face: { x: number; z: number }): Spawn => ({
    x,
    y: world.terrain.heightAt(x, z),
    z,
    yaw: Math.atan2(-(face.x - x), -(face.z - z)),
  });

  // Bases: across the center from each other, on streets if any direction has both on one.
  let bases: Record<Team, Spawn> | null = null;
  let fallback: Record<Team, Spawn> | null = null;
  for (let deg = 0; deg < 180 && !bases; deg += 5) {
    const a = (deg * Math.PI) / 180;
    const dx = Math.cos(a),
      dz = Math.sin(a);
    for (const d of r.baseOffsets) {
      const ax = center.x + dx * d,
        az = center.z + dz * d,
        bx = center.x - dx * d,
        bz = center.z - dz * d;
      if (!open(ax, az) || !open(bx, bz)) continue;
      const pair = { red: spot(ax, az, center), blue: spot(bx, bz, center) };
      fallback ??= pair;
      if (world.roadAt(ax, az) && world.roadAt(bx, bz)) {
        bases = pair;
        break;
      }
    }
  }
  bases ??= fallback ?? { red: spot(center.x + 60, center.z, center), blue: spot(center.x - 60, center.z, center) };

  /** `count` spots around `around`, one per direction, each at the first open ring (off the road if it can). */
  const ring = (around: { x: number; z: number }, count: number, rings: number[], face: { x: number; z: number }) => {
    const out: Spawn[] = [];
    for (let k = 0; k < count; k++) {
      let found: Spawn | null = null,
        onRoad: Spawn | null = null;
      // Turn a little each try, so a blocked direction still finds a spot nearby.
      for (let t = 0; t < 6 && !found; t++) {
        const a = ((k + t * 0.17) / count) * Math.PI * 2;
        for (const d of rings) {
          const x = around.x + Math.cos(a) * d,
            z = around.z + Math.sin(a) * d;
          if (!open(x, z)) continue;
          if (!world.roadAt(x, z)) {
            found = spot(x, z, face);
            break;
          }
          onRoad ??= spot(x, z, face);
        }
      }
      const s = found ?? onRoad;
      if (s) out.push(s);
    }
    return out;
  };
  return {
    center: { x: center.x, z: center.z },
    radius: r.radius,
    bases,
    spawns: ring(center, r.spawns, r.spawnRings, center),
    teamSpawns: {
      red: ring(bases.red, r.teamSpawns, r.teamRings, center),
      blue: ring(bases.blue, r.teamSpawns, r.teamRings, center),
    },
  };
}
