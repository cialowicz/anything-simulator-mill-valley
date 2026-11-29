// Solid props that stand in the world: where the airfield buildings go (drawn by the
// renderer, bumped into by the physics), and a grid to find any placed colliders quickly.
import { placeColliders, type Obstacle } from '../physics/world';
import { apronLift, type Airfield, type MillValley } from './map';
import type { Launch, Lookout } from './lookout';
import type { Stable } from './stable';
import { storyPost, storySpots, type MesozoicPark } from './mesozoic';
import { exhibitSizes } from './models/mesozoic';
import { propColliders, type PropKind } from './models';
import { militaryBaseProps } from './military-base';

export interface PlacedProp {
  kind: PropKind;
  /** Model variant (the fuel pump's color). */
  variant?: number;
  x: number;
  /** Height of the model's base. */
  y: number;
  z: number;
  yaw: number;
}

/** One airfield's hangar, fuel pump, windsock and picnic tables, and the main one's tower. */
export function airfieldProps(af: Airfield, main: boolean, groundAt: (x: number, z: number) => number): PlacedProp[] {
  if (af.military) return militaryBaseProps(af, groundAt);
  const [a, b] = af.centerline;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
  // The apron's far edge (corners 2 and 3) is away from the runway.
  const far = { x: (af.apron[2].x + af.apron[3].x) / 2, z: (af.apron[2].z + af.apron[3].z) / 2 };
  const near = { x: (af.apron[0].x + af.apron[1].x) / 2, z: (af.apron[0].z + af.apron[1].z) / 2 };
  const out = { x: far.x - near.x, z: far.z - near.z };
  const ol = Math.hypot(out.x, out.z);
  out.x /= ol;
  out.z /= ol;
  // Yaw that points a model's front (-z) toward the runway.
  const facing = Math.atan2(out.x, out.z);
  const y = af.apronElevation;
  const props: PlacedProp[] = [];
  // The main field's pad runs on past the apron; a carved field's hangar stands on the apron.
  const back = main ? 16 : -14;
  props.push({ kind: 'hangar', x: far.x + out.x * back - u.x * 45, y: y + (main ? 0 : apronLift), z: far.z + out.z * back - u.z * 45, yaw: facing });
  if (main) props.push({ kind: 'controlTower', x: far.x + out.x * 10 + u.x * 70, y, z: far.z + out.z * 10 + u.z * 70, yaw: facing });
  props.push({ kind: 'fuelPump', x: far.x - out.x * 6 + u.x * 40, y: y + apronLift, z: far.z - out.z * 6 + u.z * 40, yaw: facing });
  // Beside the runway: on the main field, in the middle of the grass between it and the
  // parallel taxiway, clear of the cross taxiways and the airplanes' ways out from the apron
  // (specs/43-flight-challenges.md#the-airfields-apron); on the near shoulder elsewhere.
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  const sock = main ? { x: mid.x + out.x * 42 + u.x * 120, z: mid.z + out.z * 42 + u.z * 120 } : { x: a.x + u.x * 80 + out.x * 20, z: a.z + u.z * 80 + out.z * 20 };
  props.push({ kind: 'windsock', ...sock, y: groundAt(sock.x, sock.z), yaw: Math.atan2(-u.x, -u.z) });
  for (let k = 0; k < 3; k++)
    props.push({
      kind: 'picnicTable',
      x: far.x + out.x * (main ? 4 : -4) + u.x * (8 + k * 4),
      y: y + apronLift,
      z: far.z + out.z * (main ? 4 : -4) + u.z * (8 + k * 4),
      yaw: facing + 0.3 * k,
    });
  return props;
}

/**
 * Gardner Lookout's cabin on the summit, and each launch's ramp of planks laid down the top of
 * its slope with a windsock beside it (specs/43-flight-challenges.md#gardner-lookout).
 */
export function lookoutProps(lookout: Lookout, groundAt: (x: number, z: number) => number): PlacedProp[] {
  const { cabin } = lookout;
  return [{ kind: 'lookout', x: cabin.x, y: groundAt(cabin.x, cabin.z) - 0.3, z: cabin.z, yaw: cabin.yaw }, ...launchProps(lookout.east, groundAt), ...launchProps(lookout.west, groundAt)];
}

/** A hang-glider launch's ramp of planks laid down the top of its slope, and its windsock beside it. */
export function launchProps(l: Launch, groundAt: (x: number, z: number) => number): PlacedProp[] {
  const props: PlacedProp[] = [];
  const fx = -Math.sin(l.yaw),
    fz = -Math.cos(l.yaw);
  for (let k = 0; k < 9; k++) {
    const x = l.x + fx * (k + 0.5),
      z = l.z + fz * (k + 0.5);
    props.push({ kind: 'launchPlank', x, y: groundAt(x, z) - 0.06, z, yaw: l.yaw });
  }
  const sock = { x: l.x + fz * 5, z: l.z - fx * 5 };
  props.push({ kind: 'windsock', ...sock, y: groundAt(sock.x, sock.z), yaw: l.yaw });
  return props;
}

/** The Horse Hill stable's barns and yard pieces, each sunk to the lowest ground under it. */
export function stableProps(stable: Stable, groundAt: (x: number, z: number) => number): PlacedProp[] {
  return stable.pieces.map(({ kind, x, z, yaw }) => {
    const half = kind === 'stallBarn' || kind === 'runInBarn' ? 3 : 0.5;
    const y = Math.min(groundAt(x, z), groundAt(x - half, z), groundAt(x + half, z), groundAt(x, z - half), groundAt(x, z + half));
    return { kind, x, y: y - 0.02, z, yaw };
  });
}

/** Mesozoic Mountain's gate and watchtowers (the fences and draped helipads are their own). */
/** An exhibit sign's foot: sunk to the lowest ground under its posts. */
export function signFoot({ x, z, yaw }: { x: number; z: number; yaw: number }, groundAt: (x: number, z: number) => number) {
  const half = exhibitSizes.post;
  return Math.min(...[-half, 0, half].map((d) => groundAt(x + Math.cos(yaw) * d, z - Math.sin(yaw) * d)));
}

export function mesozoicProps(park: MesozoicPark, groundAt: (x: number, z: number) => number): PlacedProp[] {
  const stand = (kind: PropKind, { x, z, yaw }: { x: number; z: number; yaw: number }, half: number): PlacedProp => ({
    kind,
    x,
    // Sunk to the lowest ground under it.
    y: Math.min(...[-half, half].flatMap((d) => [groundAt(x + d, z), groundAt(x, z + d)]), groundAt(x, z)),
    z,
    yaw,
  });
  return [
    stand('parkGate', park.gate, 5.5),
    ...park.watchtowers.map((w) => stand('watchtower', w, 1.5)),
    ...park.huts.map((h) => stand('rangerHut', h, 1.8)),
    // The story's fixed things, facing the landing, Fort McDowell's hut and downhill.
    stand('rangerPost', { ...storySpots.ranger, yaw: storyPost.yaw }, 0.8),
    stand('generator', { ...storySpots.generator, yaw: 0 }, 1.2),
    stand('radioMast', { ...storySpots.radio, yaw: 0 }, 1),
  ];
}

/** Every airfield's props, the main field first. */
export function allAirfieldProps(world: MillValley): PlacedProp[] {
  return world.airfields.flatMap((af) => airfieldProps(af, af === world.airfield, (x, z) => world.terrain.heightAt(x, z)));
}

const CELL = 20;

/** Placed colliders in a coarse grid, to find the ones near a point. */
export class ObstacleGrid {
  private cells = new Map<number, Obstacle[]>();
  private reach = 0;

  constructor(obstacles: Obstacle[] = []) {
    for (const o of obstacles) this.add(o);
  }

  /** The colliders of props placed in the world. */
  static ofProps(props: PlacedProp[]) {
    return new ObstacleGrid(props.flatMap((p) => placeColliders(propColliders(p.kind), p.x, p.z, p.yaw, p.y)));
  }

  add(o: Obstacle) {
    const key = Math.floor(o.x / CELL) * 100000 + Math.floor(o.z / CELL);
    let list = this.cells.get(key);
    if (!list) this.cells.set(key, (list = []));
    list.push(o);
    this.reach = Math.max(this.reach, o.radius);
  }

  near(x: number, z: number, radius: number): Obstacle[] {
    const out: Obstacle[] = [];
    const r = radius + this.reach;
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++)
      for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++)
        for (const o of this.cells.get(gx * 100000 + gz) ?? []) if (Math.hypot(o.x - x, o.z - z) < radius + o.radius) out.push(o);
    return out;
  }
}
