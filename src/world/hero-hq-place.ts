// Hero Headquarters in the world (specs/53-hero-headquarters.md#collision-and-floors): the site
// plan's floors, solids and ceilings at the map's spot, in world meters, for `MillValley`'s ground
// and solid queries; and the ground cleared of trees round it.
import { V3 } from '../physics/math';
import type { Contact, GroundHit } from '../physics/world';
import { heroHQCeiling, heroHQCeilings, heroHQFloor, heroHQFloors, heroHQFooting, heroHQLegs, heroHQMissionDoor, heroHQRules, heroHQSolid, heroHQSolids, inPodium, toSite } from './hero-hq-site';

export interface HQSite {
  x: number;
  z: number;
  /** The entry plaza's height: the datum the plan's heights are measured from. */
  plaza: number;
}

export class HeroHQ {
  readonly x: number;
  readonly z: number;
  readonly plaza: number;
  /** The plan's reach round the axis, for culling queries: a box in the site frame. */
  private readonly box: [number, number, number, number];
  /** Where each footing stands (site frame), once the ground is known. */
  private feet: { x: number; z: number }[] = [];
  /**
   * The legs as chains of upright posts along each truss, and the footings' plinths (site frame,
   * heights above the plaza), once the ground is known: solid for anyone and anything.
   */
  private legPosts: { x: number; z: number; y0: number; y1: number; r: number }[] = [];
  /** The Mission Room's door, shut: a Human outside it (specs/57-rescues.md#the-mission-room). The simulation sets it each step. */
  missionDoorShut = true;

  constructor(site: HQSite, groundAt?: (x: number, z: number) => number) {
    this.x = site.x;
    this.z = site.z;
    this.plaza = site.plaza;
    let x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity;
    const grow = (x: number, z: number) => {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    };
    for (const f of [...heroHQFloors, ...heroHQCeilings])
      for (const x of f.x)
        for (const z of f.z) {
          const [px, , pz] = f.runway ? toSite([x, 0, z]) : [x, 0, z];
          grow(px, pz);
        }
    for (const s of heroHQSolids)
      for (const x of s.x)
        for (const z of s.z) {
          const reach = s.ring ? s.ring[1] : (s.radius ?? 0);
          const [px, , pz] = s.runway ? toSite([x, 0, z]) : [x, 0, z];
          grow(px - reach, pz - reach);
          grow(px + reach, pz + reach);
        }
    if (groundAt) {
      const legs = heroHQLegs((x, z) => groundAt(site.x + x, site.z + z) - site.plaza);
      this.feet = legs.map((l) => ({ x: l.foot[0], z: l.foot[2] }));
      const half = heroHQRules.legs.depth / 2;
      for (const l of legs) {
        // A post every 3 m along the truss, each as tall as it's deep, so they overlap.
        for (let i = 1; i < l.path.length; i++) {
          const a = l.path[i - 1],
            b = l.path[i];
          const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 3));
          for (let k = 0; k <= n; k++) {
            const t = k / n;
            const x = a[0] + (b[0] - a[0]) * t,
              y = a[1] + (b[1] - a[1]) * t,
              z = a[2] + (b[2] - a[2]) * t;
            this.legPosts.push({ x, z, y0: y - half, y1: y + half, r: half });
          }
        }
        // The footing's plinth, from below the ground up to where the leg lands on it.
        const f = heroHQFooting(l.foot, (x, z) => groundAt(site.x + x, site.z + z) - site.plaza);
        this.legPosts.push({ x: f.x, z: f.z, y0: f.bottom, y1: f.top, r: f.half });
      }
      for (const q of this.legPosts) {
        grow(q.x - q.r, q.z - q.r);
        grow(q.x + q.r, q.z + q.r);
      }
    }
    this.box = [x0, x1, z0, z1];
  }

  /** Whether a circle `r` round world (x, z) could touch the plan. */
  near(x: number, z: number, r = 0) {
    const u = x - this.x,
      v = z - this.z;
    const [x0, x1, z0, z1] = this.box;
    return u + r >= x0 && u - r <= x1 && v + r >= z0 && v - r <= z1;
  }

  /** The highest of the tower's floors at (x, z) no higher than `fromY` + 0.5, or null. */
  ground(x: number, z: number, fromY: number): GroundHit | null {
    if (!this.near(x, z)) return null;
    const hit = heroHQFloor(x - this.x, z - this.z, fromY - this.plaza);
    if (!hit) return null;
    const f = hit.floor;
    let normal = new V3(0, 1, 0);
    if (f.rise) {
      const [a0, a1] = f.rise.axis === 'x' ? f.x : f.z;
      const slope = (f.rise.to - f.y) / (a1 - a0);
      // In the floor's own frame, then turned onto the site.
      const [nx, ny, nz] = f.rise.axis === 'x' ? [-slope, 1, 0] : [0, 1, -slope];
      const [sx, sy, sz] = f.runway ? toSite([nx, ny, nz]) : [nx, ny, nz];
      normal = new V3(sx, sy, sz).normalize();
    }
    return { y: this.plaza + hit.y, normal, surface: 'pavement' };
  }

  /** Push-out from the tower's walls, posts and shaft, or a ceiling's zero-depth stop; null when clear. */
  solid(x: number, z: number, radius: number, y0: number, y1: number): Contact | null {
    if (!this.near(x, z, radius)) return null;
    const u = x - this.x,
      v = z - this.z,
      lo = y0 - this.plaza,
      hi = y1 - this.plaza;
    let best = heroHQSolid(u, v, radius, lo, hi);
    const door = this.missionDoorShut ? heroHQMissionDoor(u, v, radius, lo, hi) : null;
    if (door && (!best || door.depth > best.depth)) best = door;
    for (const q of this.legPosts) {
      if (hi <= q.y0 || lo >= q.y1) continue;
      const dx = u - q.x,
        dz = v - q.z,
        d = Math.hypot(dx, dz);
      if (d >= radius + q.r) continue;
      const c = d > 1e-9 ? { nx: dx / d, nz: dz / d, depth: radius + q.r - d } : { nx: 1, nz: 0, depth: radius + q.r };
      if (!best || c.depth > best.depth) best = c;
    }
    return best;
  }

  /** The lowest underside over world (x, z) at or above `fromY` (a slab's, a deck's, the crown's roof), or Infinity. */
  ceiling(x: number, z: number, fromY: number): number {
    if (!this.near(x, z)) return Infinity;
    return this.plaza + heroHQCeiling(x - this.x, z - this.z, fromY - this.plaza);
  }

  /** Whether no tree grows at world (x, z): the forecourt, the podium and its roof, and round each footing. */
  clears(x: number, z: number) {
    const u = x - this.x,
      v = z - this.z;
    const r = heroHQRules;
    if (u >= r.forecourt.x[0] && u <= r.podium.x[1] + 5 && v >= r.podium.z[0] - 5 && v <= r.podium.z[1] + 5) return true;
    if (inPodium(u, v)) return true;
    return this.feet.some((f) => Math.hypot(u - f.x, v - f.z) < 10.5);
  }
}
