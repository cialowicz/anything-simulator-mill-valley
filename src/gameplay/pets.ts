// A companion belongs to one player. The same logic runs solo or on the town host.
import type { PhysicsWorld } from '../physics/world';
import type { TownPlayer } from './town';

export const pets = {
  dog: ['Dog', 'Runs to your defense and bites nearby attackers.'],
  cat: ['Cat', 'Raises your health limit to 125 and halves the wait for healing.'],
  parrot: ['Parrot', 'Squawks from your shoulder to stop nearby attackers for 2 seconds.'],
  fireflies: ['Fireflies in a jar', 'Lights up 8 meters around you at night.'],
  rabbit: ['Rabbit', 'Helps you sprint 20% faster.'],
} as const;
export type Pet = keyof typeof pets;
export const isPet = (value: unknown): value is Pet => typeof value === 'string' && Object.hasOwn(pets, value);
type Point = { x: number; y: number; z: number };
type Threat = Point & { speed: number; startledUntil?: number };

export interface PetFrame extends Point {
  kind: Pet;
  yaw: number;
  speed: number;
  distance: number;
  /** Seconds left in a bite or squawk. */
  action: number;
}

const distance = (p: Point, q: Point) => Math.hypot(q.x - p.x, q.z - p.z, q.y - p.y);

export class Companion {
  frame?: PetFrame;
  private world!: PhysicsWorld;
  private owner!: TownPlayer;
  private now = 0;
  private lastCall = -Infinity;
  private lastBite = -Infinity;
  private blocked = 0;
  private trail: Point[] = [];
  private target?: { at: Threat; bite: () => void };

  /** Before the town steps, listen only for attacks aimed at this player. */
  begin(world: PhysicsWorld, owner: TownPlayer, kind: Pet | undefined, time: number) {
    this.target = undefined;
    this.world = world;
    this.owner = owner;
    this.now = time;
    if (this.frame?.kind !== kind || (this.frame && distance(this.frame, owner) > 15)) {
      this.frame = undefined;
      this.trail.length = this.blocked = 0;
    }
    if (!kind) return;
    if (kind === 'dog' || kind === 'parrot') owner.companion = this;
    if (kind === 'parrot' || kind === 'fireflies') {
      const { x, y, z, yaw, speed } = owner;
      this.frame = { kind, x, y, z, yaw, speed, distance: 0, action: kind === 'parrot' ? Math.max(0, this.lastCall + 0.7 - time) : 0 };
    } else if (!this.frame) {
      for (const angle of [0, -1.2, 1, -2, 2, Math.PI]) {
        const at = this.behind(angle);
        if (at) {
          this.frame = { ...at, kind, yaw: owner.yaw, speed: 0, distance: 0, action: 0 };
          break;
        }
      }
    }
  }

  /** Called by a predator when it has chosen its victim, before moving or striking. */
  defend(at: Threat, bite: () => void) {
    const f = this.frame;
    if (!f) return false;
    const d = distance(this.owner, at);
    if (f.kind === 'parrot' && d <= 6 && (this.lastCall === this.now || this.now - this.lastCall >= 12) && this.clear(this.owner, at)) {
      this.lastCall = this.now;
      f.action = 0.7;
      at.startledUntil = this.now + 2;
      at.speed = 0;
      return true;
    }
    if (f.kind === 'dog' && d <= 8 && (!this.target || d < distance(this.owner, this.target.at)) && this.clear(this.owner, at) && this.clear(f, at))
      this.target = { at, bite };
    return false;
  }

  private ground(x: number, z: number, from: number) {
    const { y, surface } = this.world.ground(x, z, from + 0.35);
    if (surface === 'water' || Math.abs(y - from) > 0.85 || this.world.solid(x, z, 0.2, y + 0.12, y + 0.62)) return;
    return { x, y, z };
  }

  private behind(offset = 0) {
    const { x, y, z, yaw } = this.owner;
    const a = yaw + 1 + offset;
    return this.ground(x + Math.sin(a) * 1.5, z + Math.cos(a) * 1.5, y);
  }

  private clear(a: Point, b: Point) {
    const n = Math.ceil(distance(a, b) / 0.35);
    let y = a.y;
    for (let i = 1; i <= n; i++) {
      const pt = this.ground(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, y);
      if (!pt) return false;
      y = pt.y;
    }
    return Math.abs(y - b.y) < 0.85;
  }

  /** Follow footprints round a blind corner. Take a shortcut when the way is clear. */
  step(dt: number) {
    const f = this.frame;
    if (!f || f.kind === 'parrot' || f.kind === 'fireflies') return;
    const p = this.owner;
    const last = this.trail.at(-1);
    if (!last || distance(last, p) > 0.55) {
      this.trail.push({ x: p.x, y: p.y, z: p.z });
      if (this.trail.length > 32) this.trail.shift();
    }
    const enemy = this.target;
    const side = this.behind() ?? this.behind(-2);
    let goal: Point | undefined = enemy?.at;
    if (!goal && side && (distance(f, side) < 0.1 || this.clear(f, side))) goal = side;
    if (!enemy && goal) {
      // We kept up. Old footprints before the last turn are no longer useful.
      if (this.trail.length > 3) this.trail.shift();
    } else if (!goal) {
      // Prefer the most recent reachable footprint. Never head back along the
      // entire route just because the player's right side is now against a wall.
      for (let i = this.trail.length - 1; i > 0; i--) {
        if (!this.clear(f, this.trail[i])) continue;
        this.trail.splice(0, i);
        break;
      }
      goal = this.trail[0];
    }
    const dx = goal.x - f.x,
      dz = goal.z - f.z;
    const d = Math.hypot(dx, dz);
    const stop = enemy ? 0.95 : goal === side ? 0.04 : this.trail.length === 1 ? 1.1 : 0.2;
    f.speed = 0;
    if (d > stop) {
      const step = Math.min(d - stop, dt * (enemy ? 11 : Math.max(4, Math.abs(p.speed) + 2)));
      const at = this.ground(f.x + (dx * step) / d, f.z + (dz * step) / d, f.y);
      if (at) {
        Object.assign(f, at);
        f.yaw = Math.atan2(-dx, -dz);
        f.distance += step;
        f.speed = step / dt;
      }
    }
    if (
      enemy &&
      this.now - this.lastBite >= 1 &&
      distance(f, enemy.at) <= 1.5 &&
      distance(p, enemy.at) <= 8 &&
      this.clear(f, enemy.at) &&
      this.clear(p, enemy.at)
    ) {
      this.lastBite = this.now;
      enemy.bite();
    }
    f.action = f.kind === 'dog' ? Math.max(0, this.lastBite + 0.32 - this.now) : 0;
    this.blocked = !f.speed && distance(p, f) > 2.5 ? this.blocked + dt : 0;
    if (this.blocked >= 3) {
      this.frame = undefined;
      this.trail.length = this.blocked = 0;
    }
  }
}
