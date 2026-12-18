// Seats: where everyone aboard a vehicle sits, which seat a new passenger takes, and who keeps
// a seat two players took at once. Also what the simulation knows about vehicles other
// players drive (in multiplayer), so it can ride along in them.
import type { Quat, V3 } from '../physics/math';
import { hullShape, specs, type BoatSpec, type ModelId, type VehicleSpec } from './vehicles';

type Vec3 = [number, number, number];

/** A two-wheeler's pillion seat, from the rider's: a little higher and behind. */
export const pillion: Vec3 = [0, 0.04, 0.42];

/** Seats per row, front to back: two in front (three on a single bench), then rows of two or three. */
function rows(seats: number) {
  if (seats <= 3) return [seats];
  const out = [2];
  let rest = seats - 2;
  while (rest > 3) {
    out.push(2);
    rest -= 2;
  }
  out.push(rest);
  return out;
}

/**
 * Each seat's eye point in the model frame, seat 0 the driver's (the spec's eye). Then the
 * front passenger, then the rows behind from left to right. On a two-wheeler, a pillion seat
 * behind the rider; in the C-130, two in the cockpit and the rest along the walls of the hold.
 */
export function seatPoints(spec: VehicleSpec): Vec3[] {
  const [ex, ey, ez] = spec.eye;
  // Astride a bike or a snowmobile: the passenger behind the rider.
  if (spec.kind === 'car' && (spec.bike || spec.style === 'snowmobile')) return Array.from({ length: spec.seats }, (_, i): Vec3 => [0, ey + pillion[1] * i, ez + pillion[2] * i]);
  if (spec.kind === 'plane' && spec.hold) {
    const h = spec.hold;
    const cockpit: Vec3[] = [spec.eye, [-ex, ey, ez]];
    const wall = h.width / 2 - 0.4;
    const hold = Array.from({ length: Math.max(0, spec.seats - 2) }, (_, i): Vec3 => [i % 2 ? wall : -wall, h.floor + 1.1, h.front + 1 + Math.floor(i / 2) * 1.8]);
    return [...cockpit, ...hold].slice(0, spec.seats);
  }
  if (spec.kind === 'boat') return boatSeats(spec);
  // One behind the other, along the centerline.
  if (spec.kind === 'plane' && spec.tandem) return Array.from({ length: spec.seats }, (_, i): Vec3 => [ex, ey + 0.03 * i, ez + 0.9 * i]);
  const side = Math.abs(ex) || 0.3;
  const out: Vec3[] = [];
  rows(spec.seats).forEach((n, r) => {
    const z = ez + r * 0.9;
    // Three abreast keep a shoulder's width apart even in a narrow car (the Golf).
    const wide = Math.max(side, 0.36);
    const xs = n === 1 ? [ex] : n === 2 ? [-side, side] : [-wide, 0, wide];
    if (r === 0) {
      // The driver on the left of the front row, then the rest of it: three on a bench spaced out
      // from the driver (a narrow cab's driver sits nearer the middle than a shoulder's width).
      out.push([...spec.eye]);
      const row = n === 3 ? [ex, ex + wide, ex + 2 * wide] : xs;
      for (const x of row) if (Math.abs(x - ex) > 1e-6 && out.length < n) out.push([x, ey, z]);
    } else for (const x of xs) out.push([x, ey + 0.02, z]);
  });
  return out;
}

/**
 * A boat's seats ([watercraft](../../specs/40-watercraft.md#riding)): astride one behind the
 * other on a jet ski; the skipper at the helm and a mate beside, then the bench behind; on the
 * cruiser, the flybridge first and then the cockpit below it at the stern.
 */
function boatSeats(spec: BoatSpec): Vec3[] {
  const [ex, ey, ez] = spec.eye;
  const out: Vec3[] = [];
  if (spec.tandem) for (let i = 0; i < spec.seats; i++) out.push([0, ey + 0.03 * i, ez + 0.55 * i]);
  else if (spec.style === 'yacht') {
    const stern = hullShape(spec).stern;
    out.push([...spec.eye], [-ex - 0.1, ey, ez], [-0.8, ey - 0.05, 2.3], [0.8, ey - 0.05, 2.3]);
    for (const z of [stern - 1.9, stern - 1.0]) for (const x of [-1.2, 1.2]) out.push([x, spec.depth + 1.15, z]);
  } else {
    out.push([...spec.eye], [-ex, ey, ez]);
    const back = spec.style === 'runabout' ? hullShape(spec).stern - 0.5 : spec.style === 'speedboat' ? ez + 1.15 : ez + 0.9;
    const across = spec.style === 'runabout' || spec.style === 'speedboat' ? [-0.65, 0, 0.65] : [-0.55, 0.55];
    for (const x of across) out.push([x, ey - 0.03, back]);
  }
  return out.slice(0, spec.seats);
}

/** The free seat (not the driver's) nearest `near`, a model-frame point, or the lowest free one; null when full. */
export function freeSeat(spec: VehicleSpec, taken: Iterable<number>, near?: Vec3): number | null {
  const busy = new Set(taken);
  const points = seatPoints(spec);
  let best: number | null = null,
    distance = Infinity;
  for (let i = 1; i < points.length; i++) {
    if (busy.has(i)) continue;
    const d = near ? Math.hypot(points[i][0] - near[0], points[i][1] - near[1], points[i][2] - near[2]) : i;
    if (d < distance) [best, distance] = [i, d];
  }
  return best;
}

/** True when player `a` joined the lobby before player `b` (ids are 'p' and a count). */
export function seatedFirst(a: string, b: string) {
  const n = (id: string) => Number(id.replace(/^\D+/, ''));
  return n(a) !== n(b) && Number.isFinite(n(a)) && Number.isFinite(n(b)) ? n(a) < n(b) : a < b;
}

/**
 * My seat once everyone else aboard is counted: kept unless someone who joined the lobby
 * earlier holds it too, otherwise the next free seat; null when there's none left.
 */
export function settleSeat(spec: VehicleSpec, me: { id: string; seat: number }, others: { id: string; seat: number }[]): number | null {
  const valid = me.seat >= 1 && me.seat < spec.seats;
  const contested = others.some((o) => o.seat === me.seat && seatedFirst(o.id, me.id));
  if (valid && !contested) return me.seat;
  // Only those who were here first, or who sit elsewhere, keep me out of a seat.
  return freeSeat(
    spec,
    others.filter((o) => o.seat !== me.seat || seatedFirst(o.id, me.id)).map((o) => o.seat),
  );
}

/** A vehicle another player is driving, as this device draws it. */
export interface Ride {
  /** The driver's player id, and their name. */
  driver: string;
  name: string;
  model: ModelId;
  /** The model frame's origin (on the ground below the center of gravity) and its rotation. */
  position: V3;
  orientation: Quat;
  velocity: V3;
  airborne: boolean;
  /** A cargo ramp's opening, 0 shut to 1 down. */
  ramp: number;
  /** The other passengers aboard: their player ids and seats. */
  aboard: { id: string; seat: number }[];
}

/** Another player and the vehicle they sit in, if any: its driver's id, and their seat. */
export interface SeatedPlayer {
  id: string;
  name: string;
  color: string;
  in: string | null;
  seat: number;
}

/**
 * The other players riding with you, for the Aboard list (specs/08-player-and-carjacking.md#whos-aboard):
 * `vehicle` is the driver's id of the one you're in (yours when you drive), null on foot. Riding
 * along, its driver comes first, marked; then the passengers, front to back, not you.
 */
export function playersAboard(me: string, vehicle: string | null, players: SeatedPlayer[]): { name: string; color: string }[] {
  if (vehicle === null) return [];
  const driver = vehicle === me ? undefined : players.find((p) => p.id === vehicle);
  const riding = players.filter((p) => p.id !== me && p.in === vehicle).sort((a, b) => a.seat - b.seat);
  return [...(driver ? [{ name: `${driver.name} (driving)`, color: driver.color }] : []), ...riding.map((p) => ({ name: p.name, color: p.color }))];
}

/** The vehicles other players are driving, for riding along. */
export interface Rides {
  /** This device's player id. */
  me: string | null;
  get(driver: string): Ride | undefined;
  ejected?(driver: string): boolean;
  all(): Ride[];
}

/** The spec of a ride. */
export const rideSpec = (ride: Ride) => specs[ride.model];
