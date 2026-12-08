// Raked leaf piles and vehicle/rotor leaf wakes (specs/52-autumn.md#leaf-piles-and-wakes).
// Piles stand in yards, Mill Valley & Tiburon parks, and around Depot Plaza. Walking, riding,
// driving, fast cars (> 18 m/s within 4 m), low aircraft (< 25 m AGL), shots or explosions
// burst them in a spray of leaves; they reform after 5 game minutes.
import { Cover, type MillValley } from '../world/map';
import { hash } from '../world/trees';

export const leafPileRules = {
  /** Radius of a raked pile (m). */
  radius: 1.35,
  /** Game minutes until a burst pile reforms (5 game minutes = 5 real seconds at 60 s/game-hr). */
  reformGameMinutes: 5,
  /** Real seconds matching 5 game minutes (clockRules.secondsPerHour = 60). */
  reformSeconds: 5,
  /** Car speed threshold (m/s) that kicks up a leaf wake past a nearby pile. */
  wakeSpeed: 18,
  /** Horizontal reach (m) of a fast car's slipstream wake. */
  wakeReach: 4,
  /** Height AGL (m) below which aircraft and helicopters burst piles under downwash. */
  rotorAgl: 25,
  /** Horizontal radius (m) of rotor/aircraft downwash. */
  rotorReach: 18,
  /** Depot Plaza center (where the autumn harvest display stands). */
  depotPlaza: { x: 13, z: 64 },
};

export interface LeafPile {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Primary autumn leaf color (hex). */
  color: number;
  /** Real-clock timestamp (seconds) when last burst, or null if intact. */
  burstAt: number | null;
}

export interface LeafBurst {
  id: number;
  x: number;
  y: number;
  z: number;
  color: number;
  /** Initial scatter velocity (m/s) from wake or impact. */
  vx: number;
  vy: number;
  vz: number;
  /** True if caused by a local player (should send TownEvent in shared town). */
  local: boolean;
}

export interface LeafMover {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  speed: number;
  /** Height above terrain (m) for aircraft/helicopters; omit for ground movers. */
  agl?: number;
  air?: boolean;
  local?: boolean;
}

const pileColors = [0xc85a22, 0xd88824, 0xa83822, 0xc27028, 0xb84420];

/** Places deterministic raked leaf piles around Depot Plaza, Mill Valley/Tiburon parks, and yards. */
export function buildLeafPiles(world: MillValley): LeafPile[] {
  const piles: LeafPile[] = [];
  let nextId = 1;
  const add = (x: number, z: number, radius = leafPileRules.radius) => {
    const t = world.terrain;
    if (x < t.minX + 10 || x > t.maxX - 10 || z < t.minZ + 10 || z > t.maxZ - 10) return;
    const y = t.heightAt(x, z);
    if (y < world.waterLevel + 0.6) return;
    if (world.roadAt(x, z) || world.buildingNear(x, z, 1.5)) return;
    if (piles.some((p) => Math.hypot(p.x - x, p.z - z) < 5)) return;
    const color = pileColors[nextId % pileColors.length];
    piles.push({ id: nextId++, x, y, z, radius, color, burstAt: null });
  };

  // Depot Plaza centerpiece piles (Mill Valley downtown).
  const dp = leafPileRules.depotPlaza;
  for (const [dx, dz] of [
    [-5, -4],
    [6, -3],
    [-4, 5],
    [5, 6],
  ]) {
    add(dp.x + dx, dp.z + dz, 1.5);
  }

  // Sample parks and developed yards across Mill Valley & Tiburon on a deterministic 40 m grid.
  const t = world.terrain;
  const step = 40;
  const minX = Math.max(t.minX + 20, -1800),
    maxX = Math.min(t.maxX - 20, 4800);
  const minZ = Math.max(t.minZ + 20, -1600),
    maxZ = Math.min(t.maxZ - 20, 4200);
  for (let gx = Math.floor(minX / step); gx <= Math.floor(maxX / step); gx++) {
    for (let gz = Math.floor(minZ / step); gz <= Math.floor(maxZ / step); gz++) {
      const x = (gx + 0.2 + 0.6 * hash(gx, gz, 81)) * step;
      const z = (gz + 0.2 + 0.6 * hash(gx, gz, 82)) * step;
      const cover = t.coverAt(x, z) & 15;
      const roll = hash(gx, gz, 83);
      if (cover === Cover.park && roll < 0.45) add(x, z, 1.2 + 0.4 * hash(gx, gz, 84));
      else if (cover === Cover.developed && roll < 0.14) add(x, z, 1.1 + 0.35 * hash(gx, gz, 84));
    }
  }
  return piles;
}

export class LeafPiles {
  readonly piles: LeafPile[];
  /** Bursts triggered since the renderer/sound/network last drained them. */
  readonly bursts: LeafBurst[] = [];
  private byId = new Map<number, LeafPile>();

  constructor(world: MillValley) {
    this.piles = buildLeafPiles(world);
    for (const p of this.piles) this.byId.set(p.id, p);
  }

  /** Whether a pile is currently intact (not burst). */
  intact(p: LeafPile, now: number): boolean {
    if (p.burstAt === null) return true;
    if (now - p.burstAt >= leafPileRules.reformSeconds) {
      p.burstAt = null;
      return true;
    }
    return false;
  }

  /** Bursts pile `id` if intact, recording a burst for particles, sound, and optional replication. */
  burst(id: number, now: number, velocity = { vx: 0, vy: 3.5, vz: 0 }, local = true): boolean {
    const p = this.byId.get(id);
    if (!p || !this.intact(p, now)) return false;
    p.burstAt = now;
    this.bursts.push({
      id: p.id,
      x: p.x,
      y: p.y,
      z: p.z,
      color: p.color,
      vx: velocity.vx,
      vy: velocity.vy,
      vz: velocity.vz,
      local,
    });
    return true;
  }

  /** Bursts any piles within `radius` of a shot or explosion at `(x, z)`. */
  hit(x: number, z: number, radius: number, now: number, local = true): number {
    let count = 0;
    for (const p of this.piles) {
      if (!this.intact(p, now)) continue;
      const dx = p.x - x,
        dz = p.z - z;
      const d = Math.hypot(dx, dz);
      if (d <= p.radius + radius) {
        const inv = d > 0.01 ? 1 / d : 0;
        if (this.burst(p.id, now, { vx: dx * inv * 6, vy: 5, vz: dz * inv * 6 }, local)) count++;
      }
    }
    return count;
  }

  /** Steps reforms and checks movers (walkers, bikes, cars, fast wake cars, low aircraft/helicopters). */
  step(now: number, movers: readonly LeafMover[]) {
    for (const p of this.piles) {
      if (!this.intact(p, now)) continue;
      for (const m of movers) {
        const dx = p.x - m.x,
          dz = p.z - m.z;
        const dist = Math.hypot(dx, dz);
        // Low-flying aircraft and helicopter rotor downwash.
        if (m.air && (m.agl ?? Infinity) < leafPileRules.rotorAgl && dist <= leafPileRules.rotorReach + p.radius) {
          const inv = dist > 0.01 ? 1 / dist : 0;
          const swirl = 7 * (1 - (m.agl ?? 0) / leafPileRules.rotorAgl) + 2;
          this.burst(p.id, now, { vx: dx * inv * swirl + m.vx * 0.25, vy: 5.5, vz: dz * inv * swirl + m.vz * 0.25 }, !!m.local);
          break;
        }
        // Ground height check so overpasses/high flyers don't trigger ground contact.
        if (Math.abs(m.y - p.y) > 3.5) continue;
        // Direct walk / ride / drive through.
        if (dist <= p.radius + m.radius) {
          this.burst(p.id, now, { vx: m.vx * 0.45, vy: Math.min(6, 2.5 + m.speed * 0.18), vz: m.vz * 0.45 }, !!m.local);
          break;
        }
        // Fast car slipstream wake (> 18 m/s within 4 m).
        if (!m.air && m.speed > leafPileRules.wakeSpeed && dist <= leafPileRules.wakeReach + p.radius) {
          this.burst(p.id, now, { vx: m.vx * 0.5, vy: 4.5, vz: m.vz * 0.5 }, !!m.local);
          break;
        }
      }
    }
  }

  /** Drains bursts queued since the last call. */
  takeBursts(): LeafBurst[] {
    return this.bursts.splice(0);
  }
}
