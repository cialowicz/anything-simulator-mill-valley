import type { Car } from '../physics/car';
import type { CarSpec } from './vehicles';
import type { Location } from './formula';

interface Motion { previous: Location; vx: number; vz: number }
interface Response { dx: number; dz: number; dvx: number; dvz: number }
export interface Impact extends Response { sequence: number; time: number }

/** Sweep the relative movement through the four separating axes of the two cars.
 * The entry face, even on a complete pass-through, gives the impact normal.
 * Positions are at the centre of mass, slightly aft of the footprint centre. */
export function contact(spec: CarSpec, a: Location, ta: Motion, b: Location, tb: Motion): Response | undefined {
  const beforeA = ta.previous, beforeB = tb.previous;
  const x = a.x - b.x, z = a.z - b.z;
  const px = beforeA.x - beforeB.x, pz = beforeA.z - beforeB.z;
  if (Math.min(x, px) > 6 || Math.max(x, px) < -6 || Math.min(z, pz) > 6 || Math.max(z, pz) < -6) return;
  const ax = Math.cos(a.yaw), az = -Math.sin(a.yaw);
  const bx = Math.cos(b.yaw), bz = -Math.sin(b.yaw);
  const centre = spec.frontOverhang + spec.wheelbase / 2 + spec.cgBehind - spec.length / 2;
  const cx = centre * (az - bz), cz = centre * (bx - ax);
  let enter = -Infinity, exit = 1, nx = 0, nz = 0, depth = Infinity;
  let inside = true;
  for (let i = 0; i < 4; i++) {
    const u = i === 0 ? ax : i === 1 ? az : i === 2 ? bx : bz;
    const v = i === 0 ? az : i === 1 ? -ax : i === 2 ? bz : -bx;
    const radius = (spec.width * (Math.abs(ax * u + az * v) + Math.abs(bx * u + bz * v)) +
      spec.length * (Math.abs(az * u - ax * v) + Math.abs(bz * u - bx * v))) / 2;
    const start = (px + cx) * u + (pz + cz) * v;
    const end = (x + cx) * u + (z + cz) * v;
    if (Math.min(start, end) >= radius || Math.max(start, end) <= -radius) return;
    const delta = end - start;
    if (Math.abs(start) >= radius) {
      inside = false;
      const sign = Math.sign(start);
      const t = (sign * radius - start) / delta;
      if (t > enter) {
        enter = t;
        nx = sign * u;
        nz = sign * v;
        depth = radius - sign * end;
      }
    } else if (inside && radius - Math.abs(start) < depth) {
      depth = radius - Math.abs(start);
      const sign = Math.sign(start) || Math.sign(end) || 1;
      nx = sign * u;
      nz = sign * v;
    }
    if (Math.abs(end) >= radius) exit = Math.min(exit, (Math.sign(end) * radius - start) / delta);
  }
  if (enter > exit) return;
  const y0 = beforeA.y - beforeB.y;
  if (Math.abs(y0 + (a.y - b.y - y0) * Math.max(0, enter)) > spec.height) return;
  if (inside) {
    // Separate a resting overlap on its shallowest face, never pull separating cars back.
    depth += (px - x) * nx + (pz - z) * nz;
    if (depth <= 0 || exit < 1) return;
  }
  const speed = Math.max(0, (tb.vx - ta.vx) * nx + (tb.vz - ta.vz) * nz);
  // Equal masses with a small rebound. No tangential impulse or artificial yaw.
  const impulse = speed * 0.54;
  const spread = depth / 2 + 0.005;
  return { dx: nx * spread, dz: nz * spread, dvx: nx * impulse, dvz: nz * impulse };
}

/** The host repeats a short history so a dropped snapshot cannot lose a hit. */
export function applyImpacts(car: Car, impacts: Impact[] | undefined, last: number, now: number) {
  if (impacts) for (const hit of impacts) {
    if (hit.sequence <= last) continue;
    last = hit.sequence;
    if (now - hit.time > 0.65) continue;
    const body = car.body;
    body.wake();
    body.position.x += hit.dx;
    body.position.z += hit.dz;
    body.velocity.x += hit.dvx;
    body.velocity.z += hit.dvz;
  }
  return last;
}

export interface Traffic { lane: number; gap: number; speed: number }

/** Consider all nearby cars before choosing a side. Leave clearance for the
 * slicks and start braking if there is no lane we can reach before the car ahead. */
export function passingLane(offset: number, line: number, speed: number, traffic: Traffic[]) {
  const free = (lane: number) => Math.abs(lane) <= 5 && traffic.every(o => Math.abs(lane - o.lane) >= 2.5);
  let target = line, limit = Infinity;
  if (!free(target)) {
    let best = Infinity;
    for (const o of traffic) for (const side of [-1, 1]) {
      const lane = o.lane + side * 3;
      const cost = Math.abs(lane - offset) + 0.25 * Math.abs(lane - line);
      if (cost < best && free(lane)) {
        target = lane;
        best = cost;
      }
    }
    if (best === Infinity) target = offset;
  }
  for (const o of traffic) {
    if (o.gap <= 0 || Math.abs(o.lane - offset) >= 2.4) continue;
    const room = Math.max(0, o.gap - 5.5);
    const clear = Math.abs(o.lane - target) >= 2.5;
    if (clear && room > Math.max(0, speed - o.speed) * 1.1) continue;
    limit = Math.min(limit, Math.max(clear ? 3 : 0, Math.sqrt(o.speed ** 2 + 2 * 10 * room)));
  }
  return { target, limit };
}
