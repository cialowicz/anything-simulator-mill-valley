// The police: the Mill Valley Police Department with its cruisers and the officers on duty at
// its door, and the light bar's flashing. Patrol cars and officers on foot live in traffic.
import { visibleDino } from './dino-encounters';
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
  /** Recruits (specs/29-police.md#recruits): how many at once, how far behind they walk, m, and how fast they keep up, m/s. */
  recruits: 2,
  behind: 2.6,
  beside: 1.4,
  run: 6,
  /** Farther than this behind, m, for `catchUp` seconds, and a recruit catches up to you. */
  far: 80,
  catchUp: 3,
  /** Seconds stuck on the way back to the post before they're simply there. */
  stuck: 4,
  /** A recruit's pistol at monsters: reach, m, seconds between shots, damage and the chance to hit. */
  reach: 30,
  every: 0.8,
  damage: 20,
  aim: 0.85,
};

/** The names of the officers on duty, by post. */
const officerNames = ['Officer Reyes', 'Officer Chen', 'Officer Walsh', 'Officer Okafor'];

/** Where you are, for your recruits: on foot, or in a vehicle with seats to spare. */
export interface Leader {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** In a vehicle: how many seats are free beside you; null on foot. */
  seats: number | null;
}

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
  name: string;
  /** Following you, in this slot (0 on your left, 1 on your right), or null at their post. */
  recruit: number | null;
  /** In your vehicle with you, out of sight. */
  riding: boolean;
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

  constructor(
    posts: Place[],
    private readonly ground: (x: number, z: number) => number = () => 0,
  ) {
    this.officers = posts.map((post, id) => ({
      id,
      name: officerNames[id % officerNames.length],
      recruit: null,
      riding: false,
      x: post.x,
      y: ground(post.x, post.z),
      z: post.z,
      yaw: post.yaw,
      post,
      down: 0,
      speed: 0,
      push: { x: 0, z: 0 },
    }));
  }

  /** Shots your recruits fired since the renderer last took them. */
  readonly shots: { by: number; from: V3; to: V3; hit: Target['kind'] | 'world' }[] = [];
  /** Shots fired in all, for checking. */
  fired = 0;
  private far = new Map<number, number>();
  /** Seconds each officer has got nowhere going back to the post. */
  private stuck = new Map<number, number>();
  /** Which way round something in the way each officer is going (1 or -1), and for how many metres more once clear of it. */
  private sidestep = new Map<number, { side: number; left: number }>();
  private cooldown = new Map<number, number>();
  private seed = 7;

  /** The officers following you, in slot order. */
  recruits() {
    return this.officers.filter((o) => o.recruit !== null).sort((a, b) => a.recruit! - b.recruit!);
  }

  /** Asks officer `id` along: false if they can't come (already with you, or two are). */
  recruit(id: number) {
    const o = this.officers.find((x) => x.id === id);
    const taken = this.recruits().map((r) => r.recruit);
    if (!o || o.recruit !== null || taken.length >= policeRules.recruits) return false;
    o.recruit = taken.includes(0) ? 1 : 0;
    return true;
  }

  /** Sends officer `id` back to the station. */
  dismiss(id: number) {
    const o = this.officers.find((x) => x.id === id);
    if (!o) return;
    if (o.riding) {
      // Out of your vehicle and straight back at their post, on the ground there.
      Object.assign(o, { x: o.post.x, y: this.ground(o.post.x, o.post.z), z: o.post.z });
    }
    o.recruit = null;
    o.riding = false;
  }

  dismissAll() {
    for (const o of this.recruits()) this.dismiss(o.id);
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Where recruit `o` wants to stand: behind you, to your left or right. */
  private spot(o: Officer, l: Leader) {
    const side = o.recruit === 0 ? -1 : 1;
    const fx = -Math.sin(l.yaw),
      fz = -Math.cos(l.yaw);
    return { x: l.x - fx * policeRules.behind + fz * -side * policeRules.beside, z: l.z - fz * policeRules.behind + fx * side * policeRules.beside };
  }

  /** A recruit's step: riding with you, keeping up on foot, catching up, or shooting a monster. */
  private follow(dt: number, o: Officer, l: Leader, town: Town, foes?: (x: number, z: number, range: number) => Target[]) {
    if (l.seats !== null) {
      // You're in a vehicle: aboard if there's a seat for them and they're near; else they wait.
      if (!o.riding && o.recruit! < l.seats && Math.hypot(o.x - l.x, o.z - l.z) < 30) o.riding = true;
      if (o.riding) {
        Object.assign(o, { x: l.x, y: l.y, z: l.z, yaw: l.yaw });
        return;
      }
    } else if (o.riding) {
      // Out beside you as you get out.
      const at = this.spot(o, l);
      Object.assign(o, { riding: false, x: at.x, z: at.z, y: town.world.ground(at.x, at.z, l.y + 2).y, yaw: l.yaw });
      return;
    }
    // Left behind without a seat: they wait where they are (and still look out for monsters).
    const waiting = l.seats !== null;
    const at = this.spot(o, l);
    const away = Math.hypot(at.x - o.x, at.z - o.z);
    // Left far behind on foot for a few seconds: they catch up.
    const behind = l.seats === null && Math.hypot(l.x - o.x, l.z - o.z) > policeRules.far ? (this.far.get(o.id) ?? 0) + dt : 0;
    this.far.set(o.id, behind);
    if (behind >= policeRules.catchUp) {
      Object.assign(o, { x: at.x, z: at.z, y: town.world.ground(at.x, at.z, l.y + 2).y, yaw: l.yaw });
      this.far.set(o.id, 0);
      return;
    }
    // A monster within reach: turn and fire.
    const cool = Math.max(0, (this.cooldown.get(o.id) ?? 0) - dt);
    this.cooldown.set(o.id, cool);
    const foe = foes
      ?.(o.x, o.z, policeRules.reach)
      .filter((t) => t.kind === 'monster' && Math.hypot(t.x - o.x, t.z - o.z) <= policeRules.reach)
      .sort((a, b) => Math.hypot(a.x - o.x, a.z - o.z) - Math.hypot(b.x - o.x, b.z - o.z))[0];
    if (foe) {
      o.yaw = Math.atan2(-(foe.x - o.x), -(foe.z - o.z));
      if (cool <= 0) {
        this.cooldown.set(o.id, policeRules.every);
        const from = new V3(o.x, o.y + 1.4, o.z);
        const d = Math.hypot(foe.x - o.x, foe.z - o.z) || 1;
        const hit = this.random() < policeRules.aim;
        const to = hit ? new V3(foe.x, (foe.y0 + foe.y1) / 2, foe.z) : new V3(foe.x + (this.random() - 0.5) * 3, foe.y0, foe.z + (this.random() - 0.5) * 3);
        if (hit) foe.hit(policeRules.damage, { x: ((foe.x - o.x) / d) * 1.5, z: ((foe.z - o.z) / d) * 1.5 }, to, false, 'pistol');
        this.shots.push({ by: o.id, from, to, hit: hit ? 'monster' : 'world' });
        this.fired++;
      }
      return;
    }
    if (waiting) return;
    if (away < 0.3) {
      o.yaw += Math.atan2(Math.sin(l.yaw - o.yaw), Math.cos(l.yaw - o.yaw)) * Math.min(1, dt * 4);
      return;
    }
    const speed = Math.min(policeRules.run, Math.max(policeRules.walk, away * 1.5));
    o.yaw = Math.atan2(-(at.x - o.x), -(at.z - o.z));
    this.stepToward(o, at, Math.min(away, speed * dt), town);
    o.speed = speed;
  }

  /**
   * A step on foot toward `to`, sliding along walls and trees rather than through them (left
   * stuck far behind, a recruit catches up; one stuck going home is put back at the post).
   * True if it got anywhere.
   */
  private stepToward(o: Officer, to: { x: number; z: number }, step: number, town: Town) {
    const away = Math.hypot(to.x - o.x, to.z - o.z);
    if (away < 1e-6) return false;
    const ux = (to.x - o.x) / away,
      uz = (to.z - o.z) / away;
    const solid = (x: number, z: number) => town.world.solid(x, z, 0.35, o.y + 0.3, o.y + 1.7);
    const go = (x: number, z: number) => {
      o.x = x;
      o.z = z;
      o.y = town.world.ground(o.x, o.z, o.y + 1).y;
    };
    const hit = solid(o.x + ux * step, o.z + uz * step);
    const kept = this.sidestep.get(o.id);
    if (!hit) {
      // The side is kept a few metres past a corner, or they'd turn back along the next face.
      if (kept && (kept.left -= step) <= 0) this.sidestep.delete(o.id);
      go(o.x + ux * step, o.z + uz * step);
      return true;
    }
    // Something in the way: walk along it, keeping to the side taken (the one nearer the way
    // on, at first) until the way on is clear, so a wall met head-on is gone round.
    const side = kept?.side ?? (ux * -hit.nz + uz * hit.nx >= 0 ? 1 : -1);
    for (const s of [side, -side]) {
      let x = o.x - hit.nz * s * step,
        z = o.z + hit.nx * s * step;
      // Round a corner: pushed off it, as long as that still gets them along.
      for (let pass = 0; pass < 3; pass++) {
        const h = solid(x, z);
        if (!h) break;
        // A hair past the surface, or they'd still be touching it.
        x += h.nx * (h.depth + 0.005);
        z += h.nz * (h.depth + 0.005);
      }
      if (solid(x, z) || Math.hypot(x - o.x, z - o.z) < step * 0.5) continue;
      this.sidestep.set(o.id, { side: s, left: 3 });
      go(x, z);
      return true;
    }
    // Hemmed in: slide out along whatever it is.
    let x = o.x + ux * step,
      z = o.z + uz * step;
    for (let pass = 0; pass < 3; pass++) {
      const hit = town.world.solid(x, z, 0.35, o.y + 0.3, o.y + 1.7);
      if (!hit) break;
      x += hit.nx * hit.depth;
      z += hit.nz * hit.depth;
    }
    const moved = Math.hypot(x - o.x, z - o.z);
    o.x = x;
    o.z = z;
    o.y = town.world.ground(o.x, o.z, o.y + 1).y;
    return moved > step * 0.3;
  }

  /** Knocks an officer over as a rag doll: by a hit, or swept off their feet by a vehicle. */
  /** Officers Mr. Hangreen could pick up near (x, z): across his shoulders, and thrown as rag dolls (specs/37-superheroes.md). */
  carriables(x: number, z: number, range: number): Carriable[] {
    return this.officers
      .filter((o) => !o.carried && !o.riding && Math.hypot(o.x - x, o.z - z) <= range + 1)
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

  /** `leader` is you, for recruits to follow; `foes` finds what they may shoot near a point. */
  step(dt: number, town: Town, leader?: Leader | null, foes?: (x: number, z: number, range: number) => Target[]) {
    // Vehicles running into officers: knocked flying (always seen: it's an offense), or shoved.
    const movers: (DollMover & { driver: TownPlayer | null })[] = [];
    for (const v of town.vehicles) {
      if (v.sleeping || Math.hypot(v.velocity.x, v.velocity.z) < 0.5) continue;
      movers.push({ circles: v.circles, velocity: v.velocity, driver: v.driver });
    }
    for (const o of this.officers) {
      if (o.down > 0 || o.riding) continue;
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
            // Run down: knocked out, a takedown.
            m.driver?.offense('takedown');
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
      const danger = o.down <= 0 && !o.riding && visibleDino(town, o);
      if (danger) {
        const dx = o.x - danger.x, dz = o.z - danger.z;
        o.yaw = Math.atan2(-dx, -dz);
        o.speed = policeRules.run;
        this.stepToward(o, { x: o.x + dx, z: o.z + dz }, o.speed * dt, town);
        continue;
      }
      if (o.recruit !== null && leader && o.down <= 0) {
        this.follow(dt, o, leader, town, foes);
        continue;
      }
      if (o.recruit !== null && !leader) o.recruit = null;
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
        // Back to the post, round what's in the way; stuck for a while, they're simply there.
        o.yaw = Math.atan2(-(o.post.x - o.x), -(o.post.z - o.z));
        const got = this.stepToward(o, o.post, Math.min(away, policeRules.walk * dt), town);
        const stuck = got ? 0 : (this.stuck.get(o.id) ?? 0) + dt;
        this.stuck.set(o.id, stuck);
        if (stuck > policeRules.stuck) {
          Object.assign(o, { x: o.post.x, z: o.post.z, y: town.world.ground(o.post.x, o.post.z, o.y + 2).y });
          this.stuck.set(o.id, 0);
        }
        o.speed = policeRules.walk;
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
      if (o.carried || o.riding || Math.hypot(o.x - x, o.z - z) > range + 1) continue;
      out.push({
        kind: 'person',
        x: o.x,
        z: o.z,
        y0: o.y,
        y1: o.y + (o.down > 0 ? 0.45 : 1.75),
        radius: o.down > 0 ? 0.8 : 0.35,
        police: true,
        ref: { on: 'officer', id: o.id },
        down: () => o.down > 0,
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
