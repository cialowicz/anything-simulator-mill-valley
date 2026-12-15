// The profile stays with the authored blade, so the parked model and moving
// sweep agree on blade count, tip paint and the angle of the first blade.
import { MeshData, turn, type Color, type Vec3 } from '../lowpoly';

export interface Sweep {
  axis: 'x' | 'y' | 'z';
  count: number;
  radius: number;
  root: number;
  color: Color;
  tip?: [length: number, color: Color];
  phase?: number;
  /** Vertices before the hub or spinner is appended. */
  bladeVertices: number;
}

/** Keep the existing idle rate for a pilot or a windmilling propeller.
 * An unattended aircraft at rest should not spin with its engine off. */
export function propRate(engine: number, running: boolean) {
  return running ? 8 + engine * 70 : engine * 78;
}

/** Apparent exposure, independent of frame time and the anti-strobe spin cap. */
export function sweepAmount(axis: Sweep['axis'], speed: number, collective = 0.5) {
  const spool = Math.max(0, Math.min(1, speed));
  const pitch = Math.max(0, Math.min(1, collective));
  if (axis === 'z') return spool;
  return spool * (axis === 'x' ? 0.75 + 0.2 * pitch : 0.39 + 0.24 * pitch);
}

export const sweepAngle = 1.2;

/** One cached replacement draw. Alpha encodes signed distance along the sweep
 * (126 at the blade), 254 for sharp blade faces and 255 for the solid hub.
 * Use both windings on the ribbons so the original solid parts keep culling. */
export function bladeSweep(mesh: MeshData, s: Sweep) {
  const out = new MeshData();
  const steps = [-100, -80, -60, -40, -22, -9, 0, 8, 17];
  for (let blade = 0; blade < s.count; blade++) {
    const angle = (s.phase ?? 0) + blade * 2 * Math.PI / s.count;
    const at = (step: number, radius: number) => {
      const ray: Vec3 = s.axis === 'y' ? [radius, 0, 0] : [0, radius, 0];
      return turn(s.axis, angle + step * sweepAngle / 100)[0](ray);
    };
    const band = (inner: number, outer: number, color: Color) => {
      for (let i = 1; i < steps.length; i++) {
        const a = steps[i - 1], b = steps[i];
        const points = [at(a, inner), at(a, outer), at(b, outer), at(b, inner)];
        // MeshData stores alpha as 255 minus the depth layer.
        const layers = [129 - a, 129 - a, 129 - b, 129 - b];
        out.polygon(points, color, layers);
        out.polygon(points.reverse(), color, layers.reverse());
      }
    };
    const edge = s.radius - (s.tip?.[0] ?? 0);
    band(s.root, edge, s.color);
    if (s.tip) band(edge, s.radius, s.tip[1]);
  }
  const first = out.vertexCount;
  out.append(mesh);
  for (let i = 0; i < s.bladeVertices; i++) out.colors[4 * (first + i) + 3] = 254;
  return out;
}
