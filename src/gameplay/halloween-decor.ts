// Where a decorated house's Halloween props stand (specs/52-autumn.md#r4--halloween-night, "The
// models, remade"): jack-o'-lanterns by the porch step, an inflatable, gravestones and a skeleton
// out on the lawn, cobwebs in the porch's corners and over a bush, and a string of lights along the
// porch roof. Each faces the street, from the door the building draws, and stands clear of every
// building and road; a prop with no room is left out. The models are in
// src/world/models/halloween-props.ts, each drawn instanced (src/engine/halloween-props.ts).
import { pointInRing, type MillValley } from '../world/map';
import { hash } from '../world/trees';
import type { DecoratedHouse } from './halloween';

/** Every prop key the placements use (models: `halloweenPropMeshes`). */
export const propKeys = [
  'jack-0',
  'jack-1',
  'jack-2',
  'jack-3',
  'inflatable-ghost',
  'inflatable-pumpkin',
  'inflatable-cat',
  'skeleton-sitting',
  'skeleton-climbing',
  'grave-rounded-0',
  'grave-rounded-1',
  'grave-cross-0',
  'grave-cross-1',
  'grave-obelisk-0',
  'grave-obelisk-1',
  'web-cornerLeft',
  'web-cornerRight',
  'web-bush',
  'lights-porch',
] as const;
export type PropKey = (typeof propKeys)[number];

export interface PropPlacement {
  key: PropKey;
  x: number;
  y: number;
  z: number;
  /** Turned so the model's front (-z) looks this way: (-sin yaw, -cos yaw). */
  yaw: number;
  scale: number;
  /** Leaning forward (x) and sideways (z), radians. */
  tilt: number;
  roll: number;
  /** Lit from dusk (jack-o'-lanterns, string lights). */
  lit: boolean;
  /** Sways in the wind (inflatables). */
  sway: boolean;
  /** How much ground it stands on, m. */
  radius: number;
}

/** Which way the Depot Plaza display faces (radians, see `PropPlacement.yaw`): across the plaza to the street on its west side. */
export const depotFacing = 1.95;

/** Small, medium and large jack-o'-lanterns (see `jackSizes`). */
const jackScales = [0.72, 1, 1.38];
const inflatableRadius = { ghost: 0.75, pumpkin: 0.95, cat: 0.8 };

/** A decorated house's props, placed from its door (the porch geometry is `addDetailedBuilding`'s). */
export function housePropPlacements(world: MillValley, h: DecoratedHouse): PropPlacement[] {
  const b = world.buildings[h.buildingIndex];
  const yaw = h.door.yaw;
  // Out toward the street, and along the wall (the models' +x).
  const nx = -Math.sin(yaw),
    nz = -Math.cos(yaw);
  const tx = Math.cos(yaw),
    tz = -Math.sin(yaw);
  // The door's wall's middle: the door point stands 1.1 m out from it.
  const wx = h.door.x - nx * 1.1,
    wz = h.door.z - nz * 1.1;
  const ground = b.top - b.height;
  const porch = b.type === 'house' || b.type === 'shed' || b.type === 'houseboat';
  const seed = h.buildingIndex;
  const roll = (k: number) => hash(seed, k, 91);
  const terrain = world.terrain;
  const out: PropPlacement[] = [];
  const taken: { x: number; z: number; r: number }[] = [];

  /** Whether a prop `radius` round fits at (x, z): off buildings, roads and the props already placed, on ground near the door's. */
  const fits = (x: number, z: number, radius: number, lawn: boolean) => {
    if (world.buildingNear(x, z, radius)) return false;
    if (taken.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + radius)) return false;
    const y = terrain.heightAt(x, z);
    if (y < world.waterLevel + 0.3 || Math.abs(y - h.door.y) > 1.5) return false;
    for (const [dx, dz] of [
      [0, 0],
      [radius, 0],
      [-radius, 0],
      [0, radius],
      [0, -radius],
    ]) {
      if (world.roadAt(x + dx, z + dz)) return false;
      // Out on the lawn it needs fairly level ground.
      if (lawn && Math.abs(terrain.heightAt(x + dx, z + dz) - y) > 0.45) return false;
    }
    return true;
  };
  /** Whether a prop at (x, z) turned to `facing` looks out clear of its own house for 3 m (a recessed door can face a wing). */
  const clearAhead = (x: number, z: number, facing: number) => [0.5, 1, 2, 3].every((d) => !pointInRing(b.ring, x - Math.sin(facing) * d, z - Math.cos(facing) * d));
  const place = (key: PropKey, u: number, v: number, radius: number, lawn: boolean, extra: Partial<PropPlacement> & { y?: number } = {}) => {
    const x = wx + tx * u + nx * v,
      z = wz + tz * u + nz * v;
    if (!fits(x, z, radius, lawn)) return false;
    let turned = extra.yaw ?? yaw;
    // Faces turned off the door's line fall back to it, or the prop goes elsewhere.
    if (!clearAhead(x, z, turned)) {
      if (!clearAhead(x, z, yaw)) return false;
      turned = yaw;
    }
    taken.push({ x, z, r: radius });
    out.push({ key, x, y: extra.y ?? terrain.heightAt(x, z), z, scale: 1, tilt: 0, roll: 0, lit: false, sway: false, radius, ...extra, yaw: turned });
    return true;
  };
  /** The first of `spots` where it fits, mirrored to the other side of the door when `flip`. */
  const first = (spots: [number, number][], flip: boolean, put: (u: number, v: number) => boolean) => spots.some(([u, v]) => put(flip ? -u : u, v));
  const lawn = (us: number[], vs: number[]) => vs.flatMap((v) => us.flatMap((u): [number, number][] => [[u, v], [-u, v]]));
  const side = roll(1) < 0.5;

  if (h.decorations.includes('pumpkins')) {
    // Two or three jack-o'-lanterns beside and on the step (`addDetailedBuilding`: 1.6 m wide,
    // 0.5 m deep, 0.15 m up), big ones first.
    const count = roll(2) < 0.5 ? 3 : 2;
    const spots: [number, number, boolean][] = [
      [-1.0, 0.34, false],
      [1.0, 0.34, false],
      [-0.55, 0.26, true],
      [-1.42, 0.62, false],
      [0.55, 0.26, true],
      [1.42, 0.62, false],
    ];
    let next = 0;
    for (let k = 0; k < count; k++) {
      const size = [2, 1, 0][(k + Math.floor(roll(3) * 3)) % 3];
      const s = jackScales[size];
      while (next < spots.length) {
        const [u, v, step] = spots[next++];
        const at = side ? -u : u;
        const x = wx + tx * at + nx * v,
          z = wz + tz * at + nz * v;
        const y = step ? Math.max(terrain.heightAt(x, z), ground + 0.15) : terrain.heightAt(x, z);
        if (place(`jack-${Math.floor(roll(10 + k) * 4)}` as PropKey, at, v, 0.17 * s, false, { y, scale: s, yaw: yaw + (roll(20 + k) - 0.5) * 0.5, lit: true })) break;
      }
    }
  }

  if (h.decorations.includes('skeleton')) {
    // Sitting on a hay bale by the step, or climbing out of the lawn.
    const sit = (u: number, v: number) => place('skeleton-sitting', u, v, 0.55, true, { yaw: yaw + Math.sign(u) * 0.35 });
    const climb = (u: number, v: number) => place('skeleton-climbing', u, v, 0.55, true, { yaw: yaw - Math.sign(u) * 0.3 });
    const sitSpots: [number, number][] = [
      [1.75, 0.8],
      [-1.75, 0.8],
    ];
    const climbSpots = lawn([1.8, 2.7, 1.2], [2.3, 3.1, 1.8]);
    const flip = !side;
    if (roll(4) < 0.5) first(sitSpots, flip, sit) || first(climbSpots, flip, climb);
    else first(climbSpots, flip, climb) || first(sitSpots, flip, sit);
  }

  if (h.inflatable) {
    const kind = h.inflatable;
    first(lawn([2.7, 3.6, 1.9], [3.5, 4.3, 2.9, 5.1]), side, (u, v) =>
      place(`inflatable-${kind}`, u, v, inflatableRadius[kind], true, { yaw: yaw + (roll(5) - 0.5) * 0.5, sway: true }),
    );
  }

  if (h.decorations.includes('gravestones')) {
    // Two or three foam stones in a row on the lawn, some leaning, some mossy.
    const count = roll(6) < 0.5 ? 3 : 2;
    const shapes = ['rounded', 'cross', 'obelisk', 'rounded'] as const;
    first(lawn([2.2, 3.1, 1.5], [2.5, 3.3, 2.0, 4.1]), !side, (u, v) => {
      const xs = Array.from({ length: count }, (_, k) => u + (k - (count - 1) / 2) * 0.62);
      // All of the row, or none of it.
      const marks = taken.length,
        placed = out.length;
      const ok = xs.every((su, k) => {
        const shape = shapes[Math.floor(roll(30 + k) * 4)];
        const lean = roll(40 + k) < 0.4;
        return place(`grave-${shape}-${roll(50 + k) < 0.5 ? 1 : 0}` as PropKey, su, v + (roll(60 + k) - 0.5) * 0.3, 0.3, true, {
          yaw: yaw + (roll(70 + k) - 0.5) * 0.4,
          scale: 0.85 + roll(80 + k) * 0.3,
          tilt: lean ? (roll(90 + k) - 0.5) * 0.4 : 0,
          roll: lean ? (roll(100 + k) - 0.5) * 0.25 : 0,
        });
      });
      if (!ok) {
        taken.length = marks;
        out.length = placed;
      }
      return ok;
    });
  }

  if (h.decorations.includes('cobwebs')) {
    // In the porch roof's corners against the wall, under its eaves (2.7 m up at the wall), and over a bush.
    if (porch) {
      const y = ground + 2.66;
      const corner = (key: PropKey, u: number) => {
        const x = wx + tx * u + nx * 0.03,
          z = wz + tz * u + nz * 0.03;
        out.push({ key, x, y, z, yaw, scale: 0.9 + roll(110) * 0.2, tilt: 0, roll: 0, lit: false, sway: false, radius: 0 });
      };
      if (roll(7) < 0.75 || side) corner('web-cornerLeft', -1.0);
      if (roll(7) >= 0.75 || !side) corner('web-cornerRight', 1.0);
    }
    first(lawn([1.7, 2.3], [1.3, 1.8]), side, (u, v) => place('web-bush', u, v, 0.5, true, { yaw: yaw + roll(8) * 6 }));
  }

  if (h.decorations.includes('lights') && porch) {
    // Along the porch roof's front edge, 1.2 m out.
    const x = wx + nx * 1.22,
      z = wz + nz * 1.22;
    if (!world.buildingNear(x, z, 0.1) && !world.roadAt(x, z)) out.push({ key: 'lights-porch', x, y: ground, z, yaw, scale: 1, tilt: 0, roll: 0, lit: true, sway: false, radius: 0.1 });
  }
  return out;
}
