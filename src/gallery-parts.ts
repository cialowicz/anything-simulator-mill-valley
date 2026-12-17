import { hitch } from './physics/trailer';
import type { MeshData, Vec3 } from './world/lowpoly';
import type { VehicleModel } from './world/models/types';

export type Part = { mesh: MeshData; at: Vec3; pitch: number; name: string; widthScale?: number };
const origin: Vec3 = [0, 0, 0];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// Rest pose. Count instances, including the normally conditional light passes.
export function assemble(m: VehicleModel) {
  const parts: Part[] = [];
  const put = (name: string, mesh: MeshData | undefined, at = origin, pitch = 0, widthScale = 1) => {
    if (mesh?.triangleCount) parts.push({ name, mesh, at, pitch, widthScale });
  };
  put('body', m.body);
  if (m.trailer) for (const p of assemble(m.trailer)) put(p.name, p.mesh, add(p.at, [hitch.x, hitch.y, hitch.z]), p.pitch, p.widthScale);
  if (!m.hiddenWheels) for (const wheel of m.wheels) put('wheel', m.wheel, wheel.position, 0, wheel.widthScale);
  for (const p of [m.propeller, m.rotor, m.tailRotor]) if (p) put('blade', p.mesh, p.hub);
  for (const h of m.propellers?.hubs ?? []) put('blade', m.propellers!.mesh, h);
  for (const g of m.gear ?? []) put('gear', g.mesh, g.pivot);
  for (const f of m.flaps ?? []) put('flap', f.mesh, f.hinge);
  if (m.ramp) put('ramp', m.ramp.mesh, m.ramp.hinge, m.ramp.closed);
  if (m.turret) {
    put('turret', m.turret.mesh, m.turret.ring);
    put('attachment', m.turret.gun.mesh, add(m.turret.ring, m.turret.gun.pivot));
  }
  if (m.sails) for (const s of Object.values(m.sails)) put('sail', s.mesh, s.pivot);
  if (m.team)
    for (const d of m.team.deer) {
      put('deer', m.team.body, d);
      for (const h of m.team.hips) put('deer', m.team.leg, add(d, h));
    }
  // The team's links: their stretches of the traces, and bulbs, in the vehicle's frame at rest.
  for (const l of m.team?.links ?? []) put('trace', l.traces);
  for (const pass of [
    m.lamps,
    m.halos,
    m.brakes,
    m.beam,
    m.beacons?.red,
    m.beacons?.blue,
    m.navLights?.position,
    m.navLights?.beacon,
    m.navLights?.strobe,
    ...(m.team?.links ?? []).flatMap((l) => [l.lamps, l.halos]),
  ])
    put('effect', pass);
  return parts;
}
export function vertices(p: Part): Vec3[] {
  const v = p.mesh.positions,
    c = Math.cos(p.pitch),
    s = Math.sin(p.pitch),
    out: Vec3[] = [];
  for (let i = 0; i < v.length; i += 3) out.push(add(p.at, [v[i] * (p.widthScale ?? 1), v[i + 1] * c - v[i + 2] * s, v[i + 2] * c + v[i + 1] * s]));
  return out;
}
