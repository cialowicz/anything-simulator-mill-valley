// The police: the Mill Valley Police Department with its cruisers and the officers on duty at
// its door, and the light bar's flashing. Patrol cars and officers on foot live in traffic.
import type { MillValley, Place } from '../world/map';
import type { Carriable, Target } from './simulation';
import { nearestPlayer, type Town, type TownPlayer } from './town';
import { V3 } from '../physics/math';
import { Ragdoll, type DollMover } from './ragdoll';
import { hitRules } from './traffic';
import { webRules } from './web';

export const policeRules = {
  /** Officers on duty turn to watch you within this, m. */
  watch: 10,
  /** Seconds an officer stays down when hit. */
  down: 3,
  /** Walking back to a post, m/s. */
  walk: 1.4,
  /** Light bar: seconds for one red-then-blue cycle. */
  flash: 0.5,
};

/** Which half of the light bar is lit at a time (seconds). */
export const beaconColor = (time: number): 'red' | 'blue' => ((time / policeRules.flash) % 1 < 0.5 ? 'red' : 'blue');

export interface Station {
  name: string;
  x: number;
  z: number;
  /** Where the officers on duty stand, facing the street. */
  posts: Place[];
  /** The door, on the street side: where cruisers park nearby. */
  door: Place;
}

/**
 * The Mill Valley Police Department from the map: the station's spot, a door on the side
 * nearest the street, and two posts beside it, off the road and clear of buildings.
 */
export function policeStation(world: MillValley): Station | null {
  const poi = world.pois.find((p) => p.kind === 'police' && /Mill Valley Police/i.test(p.name)) ?? world.pois.find((p) => p.kind === 'police');
  if (!poi) return null;
  // The nearest street, and the way from it toward the station.
  let best: { x: number; z: number; d: number } | null = null;
  for (const e of world.edges) {
    if (e.kind > 5 || e.deck) continue;
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((poi.x - a.x) * dx + (poi.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const x = a.x + dx * t,
        z = a.z + dz * t;
      const d = Math.hypot(poi.x - x, poi.z - z);
      if (!best || d < best.d) best = { x, z, d };
    }
  }
  if (!best) return null;
  const ux = (poi.x - best.x) / (best.d || 1),
    uz = (poi.z - best.z) / (best.d || 1);
  // Facing the street.
  const yaw = Math.atan2(ux, uz);
  const clear = (x: number, z: number) => {
    const y = world.ground(x, z, 1e4).y;
    return y > world.waterLevel + 0.3 && !world.roadAt(x, z) && !world.solid(x, z, 0.5, y + 0.2, y + 1.6);
  };
  // From the street toward the station: the last clear ground before its wall is the door.
  let door: Place = { x: best.x + ux * 6, z: best.z + uz * 6, yaw };
  for (let t = 4; t < best.d + 10; t += 0.5) {
    const x = best.x + ux * t,
      z = best.z + uz * t;
    if (!clear(x, z)) break;
    door = { x, z, yaw };
  }
  // Two posts either side of the door, stepping back toward the street until clear.
  const posts: Place[] = [];
  for (const side of [-1, 1])
    for (let back = 0; back < 12; back += 0.5) {
      const x = door.x + uz * side * 2 - ux * back,
        z = door.z - ux * side * 2 - uz * back;
      if (clear(x, z)) {
        posts.push({ x, z, yaw });
        break;
      }
    }
  return { name: poi.name, x: poi.x, z: poi.z, posts, door };
}

export interface Officer {
  id: number;
  x: number;
  /** Ground height at the post. */
  y: number;
  z: number;
  yaw: number;
  post: Place;
  /** Seconds left lying knocked over. */
  down: number;
  /** Seconds left tied up in Webshot's web, standing still (specs/37-superheroes.md). */
  webbed?: number;
  /** Held over Mr. Hangreen's head. */
  carried?: boolean;
  /** Walking speed this step, for the animation. */
  speed: number;
  /** Shoved while falling. */
  push: { x: number; z: number };
  /** Knocked over: the rag doll they lie as (see specs/34-ragdolls.md). */
  doll?: Ragdoll | null;
}

/** The officers on duty at the station: standing at their posts, watching you go by. */
export class PoliceForce {
  readonly officers: Officer[];

  constructor(posts: Place[], ground: (x: number, z: number) => number = () => 0) {
    this.officers = posts.map((post, id) => ({ id, x: post.x, y: ground(post.x, post.z), z: post.z, yaw: post.yaw, post, down: 0, speed: 0, push: { x: 0, z: 0 } }));
  }

  /** Knocks an officer over as a rag doll: by a hit, or swept off their feet by a vehicle. */
  /** Officers Mr. Hangreen could pick up near (x, z): across his shoulders, and thrown as rag dolls (specs/37-superheroes.md). */
  carriables(x: number, z: number, range: number): Carriable[] {
    return this.officers
      .filter((o) => !o.carried && Math.hypot(o.x - x, o.z - z) <= range + 1)
      .map((o) => ({
        kind: 'person' as const,
        x: o.x,
        z: o.z,
        y0: o.y,
        y1: o.y + 1.75,
        radius: 0.35,
        police: true,
        ref: { on: 'officer' as const, id: o.id },
        hold: (at: V3, yaw: number) => {
          o.doll = Ragdoll.lying(1.8, at, yaw);
          Object.assign(o, { carried: true, webbed: 0, x: at.x, y: at.y - 0.9, z: at.z, down: policeRules.down });
        },
        toss: (velocity: V3) => {
          o.carried = false;
          this.knock(o, velocity);
          return true;
        },
      }));
  }

  knock(o: Officer, velocity: V3, how: { vehicle?: boolean; away?: V3; at?: V3 } = {}) {
    o.doll ??= Ragdoll.standing(1.8, new V3(o.x, o.y, o.z), o.yaw);
    o.doll.launch(velocity, how);
    o.down = policeRules.down;
    o.push = { x: 0, z: 0 };
  }

  step(dt: number, town: Town) {
    // Vehicles running into officers: knocked flying (always seen: it's an offense), or shoved.
    const movers: (DollMover & { driver: TownPlayer | null })[] = [];
    for (const v of town.vehicles) {
      if (v.sleeping || Math.hypot(v.velocity.x, v.velocity.z) < 0.5) continue;
      movers.push({ circles: v.circles, velocity: v.velocity, driver: v.driver });
    }
    for (const o of this.officers) {
      if (o.down > 0) continue;
      for (const m of movers)
        for (const c of m.circles) {
          if (o.y + 1.75 < c.y0 || o.y > c.y1) continue;
          const dx = o.x - c.x,
            dz = o.z - c.z;
          const d = Math.hypot(dx, dz);
          const overlap = c.radius + 0.35 - d;
          if (overlap <= 0 || d < 1e-6 || o.down > 0) continue;
          const toward = (m.velocity.x * dx + m.velocity.z * dz) / d;
          if (toward > hitRules.speed) {
            const along = new V3(m.velocity.x, 0, m.velocity.z).normalize();
            this.knock(o, new V3(m.velocity.x, 0, m.velocity.z), { vehicle: true, away: new V3(dx / d, 0, dz / d).reject(along) });
            m.driver?.offense('police');
          } else {
            o.x += (dx / d) * overlap;
            o.z += (dz / d) * overlap;
          }
        }
    }
    for (const o of this.officers) {
      o.speed = 0;
      if (o.carried) continue;
      if (o.doll) {
        const doll = o.doll;
        doll.step(dt, town.world, movers.filter((m) => m.circles.length && Math.hypot(m.circles[0].x - o.x, m.circles[0].z - o.z) < 10));
        const c = doll.center;
        o.x = c.x;
        o.z = c.z;
        o.y = town.world.ground(c.x, c.z, c.y + 0.5).y;
        o.down = Math.max(0, o.down - dt);
        // Up where they landed, once the doll has lain still a moment.
        if (o.down <= 0 && doll.settled && doll.rested >= hitRules.rested) o.doll = null;
        else o.down = Math.max(o.down, 1e-3);
        continue;
      }
      if (o.webbed) {
        // Tied up at their post: stand there until they work free.
        o.webbed = Math.max(0, o.webbed - dt);
        continue;
      }
      if (o.down > 0) {
        // Sliding to a stop where they fell.
        o.x += o.push.x * dt;
        o.z += o.push.z * dt;
        const k = Math.exp(-4 * dt);
        o.push.x *= k;
        o.push.z *= k;
        o.down = Math.max(0, o.down - dt);
        continue;
      }
      const away = Math.hypot(o.post.x - o.x, o.post.z - o.z);
      if (away > 0.05) {
        // Back to the post.
        const step = Math.min(away, policeRules.walk * dt);
        o.x += ((o.post.x - o.x) / away) * step;
        o.z += ((o.post.z - o.z) / away) * step;
        o.yaw = Math.atan2(-(o.post.x - o.x), -(o.post.z - o.z));
        o.speed = policeRules.walk;
        o.y = town.world.ground(o.x, o.z, o.y + 1).y;
        continue;
      }
      o.x = o.post.x;
      o.z = o.post.z;
      // Watching the nearest player when they're near, otherwise facing the street.
      const near = nearestPlayer(town, o.x, o.z);
      o.yaw = near && near.distance < policeRules.watch ? Math.atan2(-(near.player.x - o.x), -(near.player.z - o.z)) : o.post.yaw;
    }
  }

  /** The officers as things shots and swings can hit. */
  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    for (const o of this.officers) {
      if (o.carried || Math.hypot(o.x - x, o.z - z) > range + 1) continue;
      out.push({
        kind: 'person',
        x: o.x,
        z: o.z,
        y0: o.y,
        y1: o.y + (o.down > 0 ? 0.45 : 1.75),
        radius: o.down > 0 ? 0.8 : 0.35,
        police: true,
        ref: { on: 'officer', id: o.id },
        hit: (_damage, push, point, _melee, weapon) => {
          if (weapon === 'web') o.webbed = webRules.hold.person;
          else {
            o.webbed = 0;
            this.knock(o, new V3(push.x, 0, push.z), { at: point });
          }
        },
      });
    }
    return out;
  }
}
