// The hang glider (specs/43-flight-challenges.md#the-hang-glider): a flex-wing delta's sail on
// its leading edges and keel, the king post and its wires on top, and the triangular control
// frame underneath that you hold. Model frame as for the airplanes: the nose along -z, the
// origin on the ground under the center of gravity, standing on your feet.
import type { PlaneSpec } from '../../gameplay/vehicles';
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';
import type { VehicleModel } from './types';
import { wheelMesh } from './vehicles';

const tube = 0x9aa1a7;
const wire = 0x40464b;

/** A flat panel drawn from both sides. */
function panel(m: MeshData, points: Vec3[], color: Color) {
  m.polygon(points, color);
  m.polygon(points.slice().reverse(), shade(color, -0.08));
}

/** Where the glider is: the sail's nose, tips and trailing edge, and the frame you hold. */
export function gliderFrame(spec: PlaneSpec) {
  const half = spec.wingspan / 2 - 0.03;
  const y = spec.wingHeight;
  return {
    nose: [0, y + 0.08, -1.95] as Vec3,
    tail: [0, y - 0.02, 2.45] as Vec3,
    tip: (side: number): Vec3 => [side * half, y - 0.23, 0.95],
    /** The keel's hang point, where the frame and the harness strap meet. */
    hang: [0, y, 0.05] as Vec3,
    king: [0, spec.height - 0.02, 0.05] as Vec3,
    /** The base bar's ends, at chest height when standing. */
    bar: (side: number): Vec3 => [side * 0.72, 0.95, -0.45],
    /** Your hips: standing under the wing, and lying face down in the harness in flight. */
    stand: [0, 0.95, 0.3] as Vec3,
    prone: [0, 1.28, 0.55] as Vec3,
  };
}

export function hangGliderModel(spec: PlaneSpec): VehicleModel & { harness: { stand: Vec3; prone: Vec3 } } {
  const m = new MeshData();
  const f = gliderFrame(spec);
  const sail = spec.paint,
    stripe = spec.trim;
  // The sail: each half from the keel to the leading edge, a colored band near the tip and a
  // shallow scallop along the trailing edge.
  for (const side of [-1, 1]) {
    const tip = f.tip(side);
    const lead = (t: number): Vec3 => [f.nose[0] + (tip[0] - f.nose[0]) * t, f.nose[1] + (tip[1] - f.nose[1]) * t, f.nose[2] + (tip[2] - f.nose[2]) * t];
    const trail = (t: number): Vec3 => [tip[0] * (1 - t), tip[1] + (f.tail[1] - tip[1]) * t, tip[2] + (f.tail[2] - tip[2]) * t - Math.sin(t * Math.PI) * 0.12];
    // From the tip in: a stripe, then plain sail out to the keel.
    panel(m, [lead(1), lead(0.8), trail(0.2), trail(0)], stripe);
    panel(m, [lead(0.8), lead(0.66), trail(0.34), trail(0.2)], sail);
    panel(m, [lead(0.66), lead(0.6), trail(0.4), trail(0.34)], stripe);
    panel(m, [lead(0.6), f.nose, trail(0.4)], sail);
    panel(m, [f.nose, trail(0.7), trail(0.4)], sail);
    panel(m, [f.nose, f.tail, trail(0.7)], sail);
    // The leading edge tube.
    m.cylinder(f.nose, tip, 0.05, 0.025, 5, stripe);
    // The crossbar, from the hang point out to each leading edge.
    m.cylinder(f.hang, lead(0.55), 0.025, 0.025, 5, tube);
  }
  // The keel, the king post and the wires above.
  m.cylinder(f.nose, f.tail, 0.03, 0.025, 5, tube);
  m.cylinder(f.hang, f.king, 0.025, 0.02, 5, tube);
  for (const to of [f.nose, f.tail, f.tip(-1), f.tip(1)]) m.cylinder(f.king, to, 0.008, 0.008, 3, wire);
  // The control frame: two uprights from the hang point to the base bar, and the wires below.
  const left = f.bar(-1),
    right = f.bar(1);
  m.cylinder(f.hang, left, 0.022, 0.022, 5, tube);
  m.cylinder(f.hang, right, 0.022, 0.022, 5, tube);
  m.cylinder(left, right, 0.025, 0.025, 6, tube);
  for (const end of [left, right]) for (const to of [f.nose, f.tail, f.tip(end[0] < 0 ? -1 : 1)]) m.cylinder(end, to, 0.008, 0.008, 3, wire);
  // The harness strap down from the hang point.
  m.cylinder(f.hang, [0, f.prone[1] + 0.25, f.prone[2]], 0.015, 0.015, 4, 0x2c2f33);
  return {
    body: m,
    wheel: wheelMesh(spec.wheelRadius, 0.1, tube),
    wheels: [],
    seat: f.stand,
    harness: { stand: f.stand, prone: f.prone },
  };
}
