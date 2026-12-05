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
    // The tips sit below the keel (as low as the wingtip strikes physics checks allow).
    tip: (side: number): Vec3 => [side * half, y - 0.2, 0.95],
    /** Where the crossbar meets each leading edge, and the side wires above and below. */
    junction: (side: number): Vec3 => [side * half * 0.55, y + 0.08 - 0.28 * 0.55, -1.95 + 2.9 * 0.55],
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
  // The sail: each half from the keel to the leading edge, white, with the red leading-edge
  // pocket wrapped round the tube its whole length (deepest at the nose), and a shallow scallop
  // along the trailing edge between the battens.
  for (const side of [-1, 1]) {
    const tip = f.tip(side);
    const lead = (t: number): Vec3 => [f.nose[0] + (tip[0] - f.nose[0]) * t, f.nose[1] + (tip[1] - f.nose[1]) * t, f.nose[2] + (tip[2] - f.nose[2]) * t];
    const trail = (t: number): Vec3 => [tip[0] * (1 - t), tip[1] + (f.tail[1] - tip[1]) * t, tip[2] + (f.tail[2] - tip[2]) * t - Math.sin(t * Math.PI) * 0.12];
    // The pocket's back edge on the sail, from a little behind the nose on the keel to just
    // inside the tip on the trailing edge; its underside hangs below the tube.
    const back = (t: number): Vec3 => {
      const [x, y, z] = lead(t);
      return [x * (1 - 0.04 * (1 - t)), y - 0.03, z + 0.55 - 0.35 * t];
    };
    const under = (t: number): Vec3 => {
      const [x, y, z] = lead(t);
      return [x, y - 0.14 + 0.08 * t, z + 0.06];
    };
    for (let k = 0; k < 4; k++) {
      const t0 = k / 4,
        t1 = (k + 1) / 4;
      panel(m, [lead(t0), lead(t1), back(t1), back(t0)], stripe);
      panel(m, [under(t0), under(t1), back(t1), back(t0)], shade(stripe, -0.15));
      panel(m, [lead(t0), lead(t1), under(t1), under(t0)], stripe);
    }
    // The white sail behind it, back to the trailing edge, in three fans from the keel.
    const root = back(0);
    panel(m, [root, back(0.5), back(1), trail(0)], sail);
    panel(m, [root, trail(0), trail(0.35)], sail);
    panel(m, [root, trail(0.35), trail(0.7)], sail);
    panel(m, [root, trail(0.7), f.tail], sail);
    // Battens across the sail, from the pocket to the trailing edge.
    for (const t of [0.15, 0.35, 0.55, 0.75]) {
      const [x0, y0, z0] = back(1 - t);
      const [x1, y1, z1] = trail(t);
      m.cylinder([x0, y0 + 0.012, z0], [x1, y1 + 0.012, z1], 0.008, 0.008, 3, shade(sail, -0.12));
    }
    // The leading edge tube.
    m.cylinder(f.nose, tip, 0.05, 0.025, 5, stripe);
    // The crossbar, from the hang point out to each leading edge.
    m.cylinder(f.hang, f.junction(side), 0.025, 0.025, 5, tube);
  }
  // The keel, the king post and the wires above.
  m.cylinder(f.nose, f.tail, 0.03, 0.025, 5, tube);
  m.cylinder(f.hang, f.king, 0.025, 0.02, 5, tube);
  for (const to of [f.nose, f.tail, f.junction(-1), f.junction(1)]) m.cylinder(f.king, to, 0.008, 0.008, 3, wire);
  // The control frame: two uprights from the hang point to the base bar, and the wires below.
  const left = f.bar(-1),
    right = f.bar(1);
  m.cylinder(f.hang, left, 0.022, 0.022, 5, tube);
  m.cylinder(f.hang, right, 0.022, 0.022, 5, tube);
  m.cylinder(left, right, 0.025, 0.025, 6, tube);
  for (const end of [left, right]) for (const to of [f.nose, f.tail, f.junction(end[0] < 0 ? -1 : 1)]) m.cylinder(end, to, 0.008, 0.008, 3, wire);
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
