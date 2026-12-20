// The town's NPC systems (traffic, townspeople, animals, monsters, sea life, police and air
// traffic) live around a list of players rather than one: they spawn near each player, leave
// once far from all of them, and react to whichever player is nearest. Single player is a
// list of one, built from the Simulation; the server builds one from everyone's poses. See
// specs/31-multiplayer.md#one-town-for-everyone.
import { Quat, V3 } from '../physics/math';
import { hitch, trailerFootprint } from '../physics/trailer';
import { bodyCircles, carCircles } from '../physics/car';
import { specs, type ModelId } from './vehicles';
import type { RigidBody } from '../physics/rigid-body';
import type { PhysicsWorld } from '../physics/world';
import type { Offense } from './wanted';

export interface Footprint {
  x: number;
  z: number;
  radius: number;
  y0: number;
  y1: number;
}

/** A vehicle NPCs reckon with: one a player drives, or one parked. */
export interface TownVehicle {
  circles: Footprint[];
  /** Its center of gravity, heading and right, for people dodging it. */
  position: V3;
  forward: V3;
  right: V3;
  velocity: V3;
  /** Signed speed along its heading, m/s. */
  speed: number;
  /** At rest: its physics asleep, or still on the network. */
  sleeping: boolean;
  /** Wingspan for airplanes, else the body's width, m. */
  width: number;
  /** Its physics body on this device, to launch rag dolls with; null for another device's. */
  body: RigidBody | null;
  /** Who drives it, or null when no one does. */
  driver: TownPlayer | null;
  /** It wears a ram plate. */
  ram?: boolean;
  /** Its lights and siren are on: traffic pulls over for it (specs/06-living-town.md#pulling-over). */
  siren?: boolean;
  /** Another device drives it and reports who it runs over, so the town doesn't count it again. */
  reported?: boolean;
}

export interface TownPlayer {
  companion?: import('./pets').Companion;
  dino?: import('./play-dino').PlayDino;
  id: string;
  /** Whatever the player controls: their vehicle's ground point, or their feet. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  /** On foot: their feet. Null in a vehicle. */
  foot: { x: number; y: number; z: number } | null;
  /** Tumbling, getting up, or knocked out. */
  helpless: boolean;
  /** Out of sight in a shelter (specs/45-mesozoic-mountain.md): nothing finds them. */
  hidden?: boolean;
  /** Creeping quietly, swimming, and too heavy to be picked up (Mr. Hangreen). */
  quiet?: boolean;
  swimming?: boolean;
  heavy?: boolean;
  /** The vehicle they drive, if any. */
  vehicle: TownVehicle | null;
  /** Things the town does to this player. */
  hurt(amount: number): void;
  tumble(velocity: V3, mode?: 'tuck' | 'flop'): void;
  offense(what: Offense): void;
  /** A knock on their vehicle, heard as a thump. */
  thump(speed: number): void;
  /** Damage to the vehicle they drive, percent. */
  damageVehicle(percent: number): void;
  /** A shove to the vehicle they drive (a brute's blow), m/s. */
  shoveVehicle(dv: V3): void;
  /** Takes hold of them, on foot: thing number `id` of what `on` names (specs/31-multiplayer.md#held-players). */
  grab(on: string, id: number): void;
  /** Lets them go, thrown at `velocity`. */
  drop(velocity: V3): void;
  /** A predator's bite (specs/45-mesozoic-mountain.md#being-attacked). */
  bitten?(by: string, damage: number): void;
}

export interface Town {
  dinoThreats?: import('./dino-encounters').DinoThreat[];
  /** Seconds since the town started. */
  time: number;
  world: PhysicsWorld;
  players: TownPlayer[];
  /** Every player's vehicle, driven or parked. */
  vehicles: TownVehicle[];
  /** Is (x, z) on or by a runway (for air traffic)? */
  onRunway?(x: number, z: number): boolean;
  /** People near (x, z) run from a fight. */
  alarm?(x: number, z: number, radius: number): void;
  /**
   * Whether no player can see (x, z) (audit AI1: a car moved away 67 m off, in plain view). Without
   * it, more than 60 m from every player counts as unseen.
   */
  unseen?(x: number, z: number): boolean;
}

/**
 * How much of the single-player town each NPC system keeps for `players` players: half again
 * for each further player, up to twice.
 */
export function townShare(players: number) {
  return Math.min(2, 1 + 0.5 * Math.max(0, players - 1));
}

/** Someone this far above a creature, flying or on a height, isn't noticed by it at all, m. */
export const aloftAbove = 12;

/**
 * Whether a creature standing at height `y` can reach a player: no more than `up` m above or
 * below it (specs/15-animals.md#reach). Distance across the ground alone never counts.
 */
export function inReach(player: { y: number }, y: number, up: number) {
  return Math.abs(player.y - y) <= up;
}

/** Whether a player is too far above a creature at height `y` for it to notice them. */
export function aloft(player: { y: number }, y: number) {
  return player.y - y > aloftAbove;
}

/** The player nearest (x, z), and how far away they are. */
export function nearestPlayer(town: Town, x: number, z: number): { player: TownPlayer; distance: number } | null {
  let best: TownPlayer | null = null,
    distance = Infinity;
  for (const p of town.players) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < distance) {
      distance = d;
      best = p;
    }
  }
  return best ? { player: best, distance } : null;
}

/** Farther than `range` from every player (true when there are none). */
/**
 * Whether something new turning up at (x, z) would pop into someone's view: closer than `min`
 * m to any player, or within `near` m in front of one (where they face, give or take 70°).
 */
export function inPlainView(players: readonly TownPlayer[], x: number, z: number, min: number, near: number) {
  return players.some((p) => {
    const dx = x - p.x,
      dz = z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < min) return true;
    return d <= near && (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / d > 0.3;
  });
}

export function farFromAll(town: Town, x: number, z: number, range: number) {
  for (const p of town.players) if (Math.hypot(p.x - x, p.z - z) <= range) return false;
  return true;
}

/**
 * Takes turns among the players for spawning, so each gets the town around them in time:
 * the player whose turn it is at `tick`.
 */
export function playerForTurn(town: Town, tick: number): TownPlayer | null {
  const n = town.players.length;
  return n ? town.players[((tick % n) + n) % n] : null;
}

/** Which NPC a target is, to tell a shared town's server (see `Target.ref`). */
export interface TargetRef {
  /** 'person', 'dog', 'car', 'animal', 'monster', 'officer', or another kind's (src/net/kinds.ts). */
  on: string;
  id: number;
}

/**
 * A town run elsewhere (the lobby server's), mirrored on this device: it stands in for
 * stepping the NPC systems, and hears of hits this device deals.
 */
export interface SharedTownLink {
  step(dt: number, town: Town): void;
  hit(ref: TargetRef, damage: number, push: { x: number; z: number }, point: V3, melee: boolean, weapon?: string): void;
  /** Uses something in the town, such as feeding a brachiosaurus. */
  use?(ref: TargetRef): void;
}

/** The footprint of a vehicle drawn at (x, y, z) facing `yaw`, from its model. */
export function poseFootprint(model: ModelId, x: number, y: number, z: number, yaw: number,
  trailer?: readonly number[], q?: readonly number[]) {
  const spec = specs[model];
  const length = spec.length;
  const width = spec.kind !== 'plane' ? spec.width : 1.6;
  const height = spec.kind === 'car' ? spec.height : spec.kind === 'boat' ? spec.depth + 0.8 : 2.5;
  const fx = -Math.sin(yaw),
    fz = -Math.cos(yaw);
  // Circles run from the nose (z = 0) backward, centered on the drawn origin.
  const formula = spec.kind === 'car' && spec.formula;
  const outline = formula ? carCircles(spec) : bodyCircles(length, width);
  const nose = formula ? spec.frontOverhang + spec.wheelbase / 2 + spec.cgBehind : length / 2;
  const circles = outline.map((c) => {
    const t = nose - c.z;
    return { x: x + fx * t - fz * c.x, z: z + fz * t + fx * c.x, radius: c.radius, y0: y + 0.15, y1: y + height };
  });
  if (model === 'transporter') {
    const cab = q ? new Quat(q[0], q[1], q[2], q[3]) : Quat.fromYawPitchRoll(yaw);
    const pin = new V3(x,y,z).add(cab.rotate(hitch));
    const [angle, pitch, bank] = trailer ?? [0,0,0];
    circles.push(...trailerFootprint(pin, Quat.fromYawPitchRoll(yaw + angle, pitch, bank)));
  }
  return circles;
}

