// Street furniture: streetlights, signs and signal poles that stand in the way. A slow car
// bumps against one; a fast one knocks it flat and drives on. Knocked-over poles stand back
// up once they're out of sight.
import { placeColliders, type Collider, type Obstacle } from '../physics/world';
import { propColliders, type PropKind } from '../world/models';

export type PoleKind = 'streetlight' | 'stopSign' | 'garageSign' | 'barberPole' | 'clothesRack' | 'signal' | 'cone';

export interface PoleRule {
  /** Collision radius, m. */
  radius: number;
  height: number;
  /** Speed at which a vehicle knocks it over, m/s; Infinity for never. */
  breakSpeed: number;
  /** Share of its speed a vehicle keeps after knocking it over. */
  keep: number;
  /** Condition a vehicle loses knocking it over, %. */
  damage: number;
  /** Seconds down before it stands up again, when not `fallRules.down`. */
  standAfter?: number;
  /** Stands up even in sight (the vehicle lab's cones, set up again by its crew). */
  inSight?: boolean;
}

export const poleRules: Record<PoleKind, PoleRule> = {
  streetlight: { radius: 0.15, height: 6, breakSpeed: 7, keep: 0.88, damage: 3 },
  stopSign: { radius: 0.1, height: 2.5, breakSpeed: 3, keep: 0.97, damage: 0.5 },
  garageSign: { radius: 0.15, height: 3.2, breakSpeed: 5, keep: 0.93, damage: 1.5 },
  barberPole: { radius: 0.15, height: 2.2, breakSpeed: 3, keep: 0.97, damage: 0.5 },
  clothesRack: { radius: 0.5, height: 1.6, breakSpeed: 2.5, keep: 0.96, damage: 0.5 },
  signal: { radius: 0.2, height: 5, breakSpeed: Infinity, keep: 1, damage: 0 },
  // The vehicle lab's traffic cones (specs/67-dynamics-lab.md#what-theres-there): anything rolling knocks one flat for free.
  cone: { radius: 0.2, height: 0.7, breakSpeed: 0.5, keep: 1, damage: 0, standAfter: 5, inSight: true },
};

/**
 * The vehicle mass the pole rules are for, kg. A heavier one carries more energy into a pole:
 * it knocks it at a lower speed and keeps more of its speed, and a lighter one the other way,
 * all by {@link poleScale} (specs/26-street-furniture.md#what-stands-on-the-street).
 */
export const poleMass = 1000;
/** √(poleMass ÷ mass): the break speed, the speed lost and the damage, for a vehicle of `mass` kg. */
export const poleScale = (mass = poleMass) => Math.sqrt(poleMass / Math.max(1, mass));

/** The model each pole is drawn with. */
export const poleModel = (kind: PoleKind): PropKind => (kind === 'signal' ? 'trafficSignal' : kind);
const poleColliders = Object.fromEntries(Object.keys(poleRules).map((k) => [k, propColliders(poleModel(k as PoleKind))])) as Record<PoleKind, Collider[]>;
/** How far each pole's solid parts reach from its center. */
const poleReach = Object.fromEntries(
  Object.entries(poleColliders).map(([k, list]) => [k, Math.max(...list.map((c) => Math.hypot(c.x, c.z) + c.radius))]),
) as Record<PoleKind, number>;

export const fallRules = {
  /** Seconds to topple from upright to flat. */
  time: 0.8,
  /** Seconds down before it may stand up again (once out of sight). */
  down: 20,
};

export interface Pole {
  id: number;
  kind: PoleKind;
  x: number;
  z: number;
  /** Ground height at its base. */
  y: number;
  yaw: number;
  state: 'up' | 'falling' | 'down';
  /** Tilt from upright, radians: 0 standing, π/2 flat. */
  angle: number;
  /** Unit direction it falls toward. */
  fallX: number;
  fallZ: number;
  /** Seconds since it hit the ground. */
  downFor: number;
}

export interface KnockEvent {
  kind: 'knock';
  pole: PoleKind;
  x: number;
  z: number;
  speed: number;
}

/** What a vehicle offers for striking poles: its circles and its body's motion. */
export interface Striker {
  physics: {
    footprint(): { x: number; z: number; radius: number; y0: number; y1: number }[];
    body: { velocity: { x: number; y: number; z: number }; mass?: number };
  };
}

const CELL = 16;

export class Furniture {
  readonly poles: Pole[];
  private grid = new Map<number, Pole[]>();
  /** Poles whose look changed (fell or stood up) since the renderer last asked. */
  readonly changed = new Set<Pole>();
  /** Knocks since the game last collected them, for sound. */
  readonly events: KnockEvent[] = [];

  constructor(spots: { kind: PoleKind; x: number; z: number; yaw: number }[], ground: (x: number, z: number) => number = () => 0) {
    this.poles = spots.map((s, id) => ({ ...s, y: ground(s.x, s.z), id, state: 'up', angle: 0, fallX: 0, fallZ: -1, downFor: 0 }));
    for (const p of this.poles) {
      const key = Math.floor(p.x / CELL) * 100000 + Math.floor(p.z / CELL);
      let list = this.grid.get(key);
      if (!list) this.grid.set(key, (list = []));
      list.push(p);
    }
  }

  /** Poles whose cells overlap the circle. */
  *around(x: number, z: number, r: number) {
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
      for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) yield* this.grid.get(cx * 100000 + cz) ?? [];
  }

  /** Standing poles near a circle, as physics obstacles standing on the ground. */
  near(x: number, z: number, r: number): Obstacle[] {
    const out: Obstacle[] = [];
    for (const p of this.around(x, z, r + 1)) {
      if (p.state !== 'up') continue;
      if (Math.hypot(p.x - x, p.z - z) > r + poleReach[p.kind] + 0.5) continue;
      out.push(...placeColliders(poleColliders[p.kind], p.x, p.z, p.yaw, p.y));
    }
    return out;
  }

  /**
   * Before a physics step: a vehicle about to reach a standing pole at or above its break
   * speed (for its mass) knocks it over first. `knocked` is told, with the rule scaled for the
   * vehicle's mass, so the vehicle can slow and take damage.
   */
  strike(vehicles: Striker[], dt: number, knocked: (v: Striker, rule: PoleRule, speed: number) => void) {
    for (const v of vehicles) {
      const vel = v.physics.body.velocity;
      const speed = Math.hypot(vel.x, vel.z);
      const k = poleScale(v.physics.body.mass);
      if (speed < 2) continue;
      const ux = vel.x / speed,
        uz = vel.z / speed;
      // How far the vehicle travels before the next check, with some to spare.
      const reach = speed * dt * 1.5 + 0.1;
      for (const c of v.physics.footprint()) {
        for (const p of this.around(c.x, c.z, c.radius + reach + 1)) {
          if (p.state !== 'up') continue;
          const base = poleRules[p.kind];
          const rule = { ...base, breakSpeed: base.breakSpeed * k, keep: Math.max(0, 1 - (1 - base.keep) * k), damage: base.damage * k };
          // Fast enough, and low enough to hit it (not flying over).
          if (speed < rule.breakSpeed || c.y0 > p.y + rule.height) continue;
          // Closest approach of the circle's path to the pole over the next stretch.
          const t = Math.max(0, Math.min(reach, (p.x - c.x) * ux + (p.z - c.z) * uz));
          const d = Math.hypot(c.x + ux * t - p.x, c.z + uz * t - p.z);
          if (d > c.radius + rule.radius) continue;
          this.knock(p, ux, uz, speed);
          knocked(v, rule, speed);
        }
      }
    }
  }

  private knock(p: Pole, dx: number, dz: number, speed: number) {
    p.state = 'falling';
    p.fallX = dx;
    p.fallZ = dz;
    p.angle = 0;
    p.downFor = 0;
    this.changed.add(p);
    this.events.push({ kind: 'knock', pole: p.kind, x: p.x, z: p.z, speed });
  }

  /** Falls play out; poles down long enough stand up where `unseen` says nobody can see. */
  step(dt: number, unseen: (x: number, z: number) => boolean) {
    for (const p of this.poles) {
      if (p.state === 'falling') {
        // Toppling like a stick: slow at first, then fast.
        p.downFor += dt;
        const f = Math.min(1, p.downFor / fallRules.time);
        p.angle = (Math.PI / 2) * f * f;
        if (f >= 1) {
          p.state = 'down';
          p.downFor = 0;
        }
      } else if (p.state === 'down') {
        p.downFor += dt;
        const rule = poleRules[p.kind];
        if (p.downFor >= (rule.standAfter ?? fallRules.down) && (rule.inSight || unseen(p.x, p.z))) {
          p.state = 'up';
          p.angle = 0;
          this.changed.add(p);
        }
      }
    }
  }
}
