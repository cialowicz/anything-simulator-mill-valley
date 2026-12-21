// What the physics needs to know about the world. The game backs this with the Mill Valley
// terrain, bridge decks and buildings. Tests back it with small synthetic worlds.
import type { CanopyLine } from '../world/canopy-line';
import { V3 } from './math';

/** `ice` is frozen water in winter (specs/48-seasons.md#ice). */
export type Surface = 'pavement' | 'dirt' | 'grass' | 'sand' | 'mud' | 'water' | 'ice';

/** Ground's own surfaces: ice is winter's and takes its grip from the ice condition (`snowGrip`). */
export type Ground = Exclude<Surface, 'ice'>;

export const grip: Record<Ground, number> = {
  pavement: 1,
  dirt: 0.72,
  grass: 0.6,
  sand: 0.5,
  mud: 0.45,
  water: 0.3,
};

/** Extra resistance per surface, as a fraction of weight (rolling drag). */
export const rollingDrag: Record<Ground, number> = {
  pavement: 0.012,
  dirt: 0.03,
  grass: 0.05,
  sand: 0.12,
  mud: 0.08,
  water: 0.25,
};

/** Grip once soaked by rain: slipperier everywhere but sand, which packs firmer when damp. */
export const wetGrip: Record<Ground, number> = {
  pavement: 0.7,
  dirt: 0.5,
  grass: 0.4,
  sand: 0.55,
  mud: 0.3,
  water: 0.3,
};

/** Rolling drag once soaked: wet dirt and mud bog down, damp sand rolls easier. */
export const wetRollingDrag: Record<Ground, number> = {
  pavement: 0.012,
  dirt: 0.045,
  grass: 0.06,
  sand: 0.09,
  mud: 0.12,
  water: 0.25,
};

const blend = (dry: number, wet: number, wetness: number) => {
  const k = Math.max(0, Math.min(1, wetness));
  return k === 0 ? dry : dry + (wet - dry) * k;
};

/**
 * Winter's conditions (specs/48-seasons.md#grip): what lies on the ground over its surface.
 * Dry and wet are the surface's own, blended by wetness as in summer.
 */
export type Condition = 'dry' | 'wet' | 'slush' | 'packed' | 'ice' | 'powder';
export type SnowCondition = Exclude<Condition, 'dry' | 'wet'>;
/** What a car or truck is fitted with (specs/48-seasons.md#snow-tires-and-chains). */
export type Tires = 'standard' | 'snow' | 'chains';
export const tireChoices: Tires[] = ['standard', 'snow', 'chains'];
/** Snow, slush or ice under a wheel or a foot, and how deep (m). */
export interface Snow {
  condition: SnowCondition;
  depth: number;
}

/** Grip in each winter condition, by tires: the same on any ground, since snow evens out what's beneath it. */
export const snowGrip: Record<SnowCondition, Record<Tires, number>> = {
  slush: { standard: 0.5, snow: 0.65, chains: 0.55 },
  packed: { standard: 0.3, snow: 0.45, chains: 0.52 },
  ice: { standard: 0.12, snow: 0.2, chains: 0.35 },
  powder: { standard: 0.35, snow: 0.5, chains: 0.55 },
};
/** Tires on bare ground, as a share of its grip: dry and soaked. */
export const tireGrip: Record<'dry' | 'wet', Record<Tires, number>> = {
  dry: { standard: 1, snow: 0.95, chains: 0.8 },
  wet: { standard: 1, snow: 1, chains: 0.8 },
};
/** Rolling drag on bare ice: next to none. */
const iceDrag = 0.008;
/** Deep snow: rolling drag per m of powder past `powderFrom` m, and drag on the belly per m² of snow above it (shares of weight). */
export const snowDrag = { powderFrom: 0.15, powder: 0.2, belly: 1.8 };

/** A surface's grip at a wetness from 0 (dry) to 1 (soaked), under any snow, on these tires. */
export function gripOn(surface: Surface, wetness: number, snow: Snow | null = null, tires: Tires = 'standard') {
  if (snow) return snowGrip[snow.condition][tires];
  if (surface === 'ice') return snowGrip.ice[tires];
  const bare = blend(grip[surface], wetGrip[surface], wetness);
  return tires === 'standard' ? bare : bare * blend(tireGrip.dry[tires], tireGrip.wet[tires], wetness);
}

const snowNames: Record<SnowCondition, string> = { slush: 'Slush', packed: 'Packed snow', ice: 'Icy pavement', powder: 'Powder snow' };
/** What to call the ground for the driving details: "Pavement", or "Wet pavement" once over a third wet, or the snow on it. */
export function surfaceLabel(surface: Surface, wetness: number, snow: Snow | null = null) {
  if (snow) return snow.condition === 'ice' && surface !== 'pavement' ? 'Ice' : snowNames[snow.condition];
  if (surface === 'ice') return 'Ice';
  const wet = wetness > 1 / 3 && surface !== 'water';
  return wet ? `Wet ${surface}` : surface.charAt(0).toUpperCase() + surface.slice(1);
}

/** A surface's rolling drag at a wetness from 0 (dry) to 1 (soaked), and more in deep powder. */
export function rollingDragOn(surface: Surface, wetness: number, snow: Snow | null = null) {
  if (surface === 'ice') return iceDrag;
  const bare = blend(rollingDrag[surface], wetRollingDrag[surface], wetness);
  return snow?.condition === 'powder' ? bare + Math.max(0, snow.depth - snowDrag.powderFrom) * snowDrag.powder : bare;
}

/** Drag on a vehicle's belly in snow `depth` m deep with `clearance` m under it, as a share of its weight at speed. */
export function bellyDrag(depth: number, clearance: number) {
  const over = Math.max(0, depth - clearance);
  return snowDrag.belly * over * over;
}

export interface GroundHit {
  /** Maintained racing surface, clear even during a storm. */
  dry?: boolean;
  /** The spot's own grip, in place of its surface's; its rolling drag at speed as a share of the load; and how much tread it leaves to work, 0-1. */
  grip?: number;
  drag?: number;
  tread?: number;
  y: number;
  normal: V3;
  surface: Surface;
}

export interface Contact {
  /** Compressible circuit barrier. Buildings and regular guardrails stay rigid. */
  padded?: boolean;
  /** Unit push-out direction in the x/z plane. */
  nx: number;
  nz: number;
  depth: number;
}

export interface PhysicsWorld {
  /** The highest walkable surface at (x, z) no higher than `fromY` + 0.5 m (terrain or a deck). */
  ground(x: number, z: number, fromY: number): GroundHit;
  /** Push-out for a vertical cylinder against buildings, or null when clear. */
  solid(x: number, z: number, radius: number, y0: number, y1: number): Contact | null;
  /**
   * The highest building roof over (x, z) no higher than `fromY` + 0.5 m, or null. Only
   * people on foot stand on roofs (see Simulation's `onFoot`); vehicles keep to `ground`.
   */
  roof?(x: number, z: number, fromY: number): number | null;
  /** The lowest underside over (x, z) at or above `fromY` (Hero Headquarters' slabs and decks), or Infinity; none when left out. */
  ceiling?(x: number, z: number, fromY: number): number;
  /** Hero Headquarters' site, if the map has it (specs/53-hero-headquarters.md): its axis and its plaza's height. */
  readonly hq?: { x: number; z: number; plaza: number; missionDoorShut?: boolean } | null;
  /** Muir Woods, for the Canopy Line's zip lines (specs/55-muir-woods.md#the-canopy-line). */
  readonly muirWoods?: { course: CanopyLine | null } | null;
  readonly waterLevel: number;
  /** How wet the ground is from rain, 0 (dry) to 1 (soaked). Dry when left out. */
  readonly wetness?: number;
  /** Snow, slush or ice lying at (x, z) on ground of `surface`, or null for bare ground. None when left out (summer). */
  snowAt?(x: number, z: number, surface: Surface): Snow | null;
  /** A share of the usual grip at (x, z), for something slippery lying there (the story's goo, specs/22-story.md#the-climb). 1 when left out. */
  gripAt?(x: number, z: number): number;
  /**
   * Whether a hull `radius` across afloat at (x, z) is frozen into ice over the water, with no open
   * water in reach (specs/48-seasons.md#how-ice-behaves): the ice holds it fast. Never when left out.
   */
  frozenIn?(x: number, z: number, radius: number): boolean;
}

export interface FlatWorldOptions {
  /** Rise per meter toward -z (uphill to the north). 0.25 is a 25% grade. */
  slope?: number;
  surface?: Surface | ((x: number, z: number) => Surface);
  /** Axis-aligned solid boxes: [minX, minZ, maxX, maxZ, height]. */
  boxes?: [number, number, number, number, number][];
  /** Ground height override, for tests that need water or bumps. */
  height?: (x: number, z: number) => number;
  waterLevel?: number;
  /** How wet the ground is, 0 to 1. */
  wetness?: number;
  /** Snow lying everywhere, or by place. */
  snow?: Snow | ((x: number, z: number) => Snow | null);
  /** Extra obstacles, like the map's tree trunks and street furniture. */
  obstacles?: (x: number, z: number, radius: number) => Obstacle[];
  /** A share of the usual grip, by place. */
  gripAt?: (x: number, z: number) => number;
}

/**
 * Something solid standing on the ground: an upright cylinder, or with `box` an upright box
 * turned by `box.yaw` (the same turn models are placed with: model x along (cos, −sin)).
 * `radius` is the cylinder's radius, or the box's reach from its center, for quick culling.
 */
export interface Obstacle {
  x: number;
  z: number;
  radius: number;
  /** Top, as a world height. */
  height: number;
  /** Underside, as a world height, for parts held up overhead (an arch). Default: no gap. */
  bottom?: number;
  box?: { hx: number; hz: number; yaw: number };
}

/** An obstacle in a model's own frame; `height` and `bottom` are above the model's base. */
export type Collider = Obstacle;

/** An upright w × d box collider centered at (x, z), turned by `yaw`. */
export function boxCollider(x: number, z: number, w: number, d: number, height: number, yaw = 0, bottom?: number): Collider {
  return { x, z, radius: Math.hypot(w, d) / 2, height, ...(bottom !== undefined && { bottom }), box: { hx: w / 2, hz: d / 2, yaw } };
}

/** A model's colliders placed at (x, z) on ground `baseY`, turned by `yaw` like the model. */
export function placeColliders(list: Collider[], x: number, z: number, yaw: number, baseY: number): Obstacle[] {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return list.map((o) => ({
    ...o,
    x: x + o.x * c + o.z * s,
    z: z - o.x * s + o.z * c,
    height: baseY + o.height,
    ...(o.bottom !== undefined && { bottom: baseY + o.bottom }),
    ...(o.box && { box: { ...o.box, yaw: o.box.yaw + yaw } }),
  }));
}

/** Push-out for a vertical cylinder at (x, z) against one obstacle, or null when clear. Ignores heights. */
export function obstacleContact(o: Obstacle, x: number, z: number, radius: number): Contact | null {
  const dx = x - o.x,
    dz = z - o.z;
  if (!o.box) {
    const d = Math.hypot(dx, dz);
    if (d >= radius + o.radius) return null;
    return d > 1e-6 ? { nx: dx / d, nz: dz / d, depth: radius + o.radius - d } : { nx: 1, nz: 0, depth: radius + o.radius };
  }
  const { hx, hz, yaw } = o.box;
  if (dx * dx + dz * dz >= (radius + o.radius) ** 2) return null;
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  // Into the box's frame, where its x axis runs along (c, −s) and its z axis along (s, c).
  const u = dx * c - dz * s,
    v = dx * s + dz * c;
  const cu = Math.max(-hx, Math.min(hx, u)),
    cv = Math.max(-hz, Math.min(hz, v));
  let nu = u - cu,
    nv = v - cv;
  let depth: number;
  const d = Math.hypot(nu, nv);
  if (d > 1e-9) {
    if (d >= radius) return null;
    nu /= d;
    nv /= d;
    depth = radius - d;
  } else {
    // Center inside the box: push out the nearest side.
    const sides = [hx - u, hx + u, hz - v, hz + v];
    const i = sides.indexOf(Math.min(...sides));
    [nu, nv] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ][i];
    depth = sides[i] + radius;
  }
  return { nx: nu * c + nv * s, nz: -nu * s + nv * c, depth };
}

/** Whether an obstacle reaches into the height span y0–y1. */
export function obstacleSpans(o: Obstacle, y0: number, y1: number) {
  return y0 < o.height && y1 > (o.bottom ?? -Infinity);
}

/** A simple plane world for unit tests. */
export function flatWorld(options: FlatWorldOptions = {}): PhysicsWorld {
  const slope = options.slope ?? 0;
  const height = options.height ?? ((_x: number, z: number) => -z * slope);
  const normal = new V3(0, 1, slope).normalize();
  const surface = options.surface ?? 'pavement';
  return {
    waterLevel: options.waterLevel ?? -1000,
    wetness: options.wetness,
    ...(options.gripAt ? { gripAt: options.gripAt } : {}),
    ...(options.snow ? { snowAt: (x: number, z: number) => (typeof options.snow === 'function' ? options.snow(x, z) : options.snow!) } : {}),
    ground(x, z) {
      const y = height(x, z);
      const n = options.height
        ? new V3(height(x - 0.5, z) - height(x + 0.5, z), 1, height(x, z - 0.5) - height(x, z + 0.5)).normalize()
        : normal;
      return { y, normal: n, surface: typeof surface === 'function' ? surface(x, z) : surface };
    },
    roof(x, z, fromY) {
      let best: number | null = null;
      for (const [x0, z0, x1, z1, h] of options.boxes ?? []) {
        if (x < x0 || x > x1 || z < z0 || z > z1 || h > fromY + 0.5) continue;
        if (best === null || h > best) best = h;
      }
      return best;
    },
    solid(x, z, radius, y0, y1) {
      for (const [x0, z0, x1, z1, h] of options.boxes ?? []) {
        if (y0 >= h) continue;
        const cx = Math.max(x0, Math.min(x1, x)),
          cz = Math.max(z0, Math.min(z1, z));
        const dx = x - cx,
          dz = z - cz;
        const d = Math.hypot(dx, dz);
        if (d >= radius) continue;
        if (d > 1e-9) return { nx: dx / d, nz: dz / d, depth: radius - d };
        // Center inside the box: push out the nearest side.
        const out = [x - x0, x1 - x, z - z0, z1 - z];
        const i = out.indexOf(Math.min(...out));
        const n = [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ][i];
        return { nx: n[0], nz: n[1], depth: out[i] + radius };
      }
      for (const o of options.obstacles?.(x, z, radius) ?? []) {
        if (!obstacleSpans(o, y0, y1)) continue;
        const contact = obstacleContact(o, x, z, radius);
        if (contact) return contact;
      }
      return null;
    },
  };
}
