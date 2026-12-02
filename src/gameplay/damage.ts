// Car damage: condition lost in crashes, the stages from steam to a wrecked engine, and
// dents pressed into a car's own copy of its body mesh.
import type { VehicleSpec } from './vehicles';

export const damageRules = {
  /** Impacts up to this speed (m/s) are free. */
  free: 4,
  /** Condition lost per m/s over `free`. */
  perSpeed: 3,
  steam: 60,
  smoke: 30,
  /** Engine power below the smoke threshold. */
  weakPower: 0.6,
  dentRadius: 1.2,
  /** Dent depth per m/s over `free`. */
  dentPerSpeed: 0.04,
  /** Deepest any point can be pushed in, in meters. */
  maxDent: 0.25,
  /**
   * How long a hit takes to settle, s. A hull landing on the ground squashes in over several
   * steps; within this time only what a harder impact adds is charged, so one crash costs the
   * same at any frame rate.
   */
  settle: 0.25,
};

export type Stage = 'fine' | 'steam' | 'smoke' | 'wrecked';

export interface Dent {
  /** Contact point in the model frame. */
  point: [number, number, number];
  /** Unit direction to push the body in, in the model frame. */
  normal: [number, number, number];
  depth: number;
}

/** What `onBody` needs of a car: its size, and where its front is from the middle of its axles. */
export interface BodyBox {
  width: number;
  length: number;
  height: number;
  wheelbase: number;
  cgBehind: number;
  frontOverhang: number;
}

/**
 * A contact point in the model frame, pulled onto the car's body: across its width, from the
 * ground to its roof, and from its front bumper back its length. A corner struck at an angle is
 * measured at the corner, beside the car, where a dent would miss every pane.
 */
export function onBody(point: [number, number, number], car: BodyBox): [number, number, number] {
  const front = -car.wheelbase / 2 - car.cgBehind - car.frontOverhang;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  return [clamp(point[0], -car.width / 2, car.width / 2), clamp(point[1], 0, car.height), clamp(point[2], front, front + car.length)];
}

export const conditionLoss = (impact: number) => Math.max(0, impact - damageRules.free) * damageRules.perSpeed;

export function stage(condition: number): Stage {
  if (condition <= 0) return 'wrecked';
  if (condition < damageRules.smoke) return 'smoke';
  if (condition < damageRules.steam) return 'steam';
  return 'fine';
}

export function enginePower(condition: number) {
  const s = stage(condition);
  return s === 'wrecked' ? 0 : s === 'smoke' ? damageRules.weakPower : 1;
}

/** Where the engine sits in the model frame: the back of the Maluch, the front of the rest. */
export function engineAt(spec: VehicleSpec): [number, number, number] {
  // A boat's engine is at its stern: the outboard on the transom, or inboards under the cockpit.
  if (spec.kind === 'boat') return [0, spec.depth + 0.2, spec.length * 0.4];
  if (spec.kind !== 'car') return [0, 1.2, -2];
  const { length, height } = spec;
  return spec.style === 'maluch' ? [0, height * 0.55, length / 2 - 0.45] : [0, height * 0.5, -length / 2 + 0.55];
}

/** Presses a dent into `positions` (flat xyz), limited to `maxDent` from `original`. */
export function dent(positions: number[] | Float32Array, original: ArrayLike<number>, d: Dent) {
  const r = damageRules.dentRadius,
    max = damageRules.maxDent;
  const [px, py, pz] = d.point,
    [nx, ny, nz] = d.normal;
  for (let i = 0; i < positions.length; i += 3) {
    const dist = Math.hypot(positions[i] - px, positions[i + 1] - py, positions[i + 2] - pz);
    if (dist >= r) continue;
    const push = d.depth * (1 - dist / r);
    let x = positions[i] + nx * push,
      y = positions[i + 1] + ny * push,
      z = positions[i + 2] + nz * push;
    const ox = x - original[i],
      oy = y - original[i + 1],
      oz = z - original[i + 2];
    const moved = Math.hypot(ox, oy, oz);
    if (moved > max) {
      const k = max / moved;
      x = original[i] + ox * k;
      y = original[i + 1] + oy * k;
      z = original[i + 2] + oz * k;
    }
    positions[i] = x;
    positions[i + 1] = y;
    positions[i + 2] = z;
  }
}

/** A pane of glass in a car's body: its vertices `start` to `end`, and whether it's the windshield. */
export interface Pane {
  start: number;
  end: number;
  kind: 'windshield' | 'window';
}

export const glassRules = {
  /** A dent this deep (a crash at about 7 m/s) breaks panes within `crashReach` of it, m, and a deeper one farther, up to `crashMost`. */
  crashDepth: 0.12,
  crashReach: 0.9,
  crashMost: 1.6,
  /** A shallower one (a bullet) breaks only a pane it lands on, within `shotReach`. */
  shotDepth: 0.05,
  shotReach: 0.45,
  /** Crazed windshield glass, RGB. */
  crazed: [205, 214, 218] as const,
};

/** The panes (by index) dent `d` breaks, leaving those in `broken` alone: within reach of a pane's middle or a corner. */
export function shattered(panes: readonly Pane[], positions: ArrayLike<number>, d: Dent, broken: ReadonlySet<number>): number[] {
  const g = glassRules;
  const reach = d.depth >= g.crashDepth ? Math.min(g.crashMost, g.crashReach + 2 * (d.depth - g.crashDepth)) : d.depth >= g.shotDepth ? g.shotReach : 0;
  if (reach === 0) return [];
  const [px, py, pz] = d.point;
  const out: number[] = [];
  const near = (x: number, y: number, z: number) => Math.hypot(x - px, y - py, z - pz) < reach;
  panes.forEach((p, i) => {
    if (broken.has(i)) return;
    // Near its middle or any of its corners.
    let cx = 0,
      cy = 0,
      cz = 0;
    for (let v = p.start; v < p.end; v++) {
      const x = positions[v * 3],
        y = positions[v * 3 + 1],
        z = positions[v * 3 + 2];
      if (near(x, y, z)) {
        out.push(i);
        return;
      }
      cx += x;
      cy += y;
      cz += z;
    }
    const n = p.end - p.start;
    if (n > 0 && near(cx / n, cy / n, cz / n)) out.push(i);
  });
  return out;
}

/** Breaks a pane in a body's own copy: a side or rear window falls out, the windshield crazes white. */
export function breakPane(positions: Float32Array | number[], colors: Uint8Array | number[], p: Pane) {
  if (p.kind === 'windshield') {
    const [r, g, b] = glassRules.crazed;
    for (let v = p.start; v < p.end; v++) {
      // Paler in a rough web, never quite even.
      const k = 0.85 + 0.15 * Math.abs(Math.sin(v * 12.9898));
      colors[v * 4] = Math.round(r * k);
      colors[v * 4 + 1] = Math.round(g * k);
      colors[v * 4 + 2] = Math.round(b * k);
    }
    return;
  }
  // Every vertex onto the first: the triangles vanish.
  for (let v = p.start + 1; v < p.end; v++) for (let k = 0; k < 3; k++) positions[v * 3 + k] = positions[p.start * 3 + k];
}
