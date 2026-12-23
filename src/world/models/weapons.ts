// Low-poly weapons: a wooden baseball bat, three guns and an RPG. Each points along -z, with
// the grip (the hand) at the origin.
import { MeshData, type Paint, type Vec3 } from '../lowpoly';
import type { WeaponId } from '../../gameplay/weapons';

const gunmetal = 0x2a2d31,
  steel = 0x4d5257,
  wood = { bottom: 0x6e4527, top: 0x9a6a3f },
  black = 0x17181a;

/**
 * Where hands go on each weapon, in its model frame: the right hand's grip, the left hand's
 * support grip, the stock's butt (which sits in the shoulder) and the muzzle (the bat's tip).
 */
export const weaponGrips: Record<WeaponId, { right: Vec3; left: Vec3; butt?: Vec3; muzzle: Vec3 }> = {
  bat: { right: [0, 0, -0.1], left: [0, 0, 0], muzzle: [0, 0, -0.9] },
  pistol: { right: [0, -0.05, 0.015], left: [-0.03, -0.065, 0], muzzle: [0, 0.03, -0.18] },
  shotgun: { right: [0, -0.03, 0.04], left: [0, -0.02, -0.3], butt: [0, -0.03, 0.37], muzzle: [0, 0.03, -0.75] },
  rifle: { right: [0, -0.035, 0.07], left: [0, -0.03, -0.15], butt: [0, -0.03, 0.42], muzzle: [0, 0.035, -0.85] },
  // The tube rests on the shoulder: its underside, behind the grip, is the "butt".
  rpg: { right: [0, -0.1, 0], left: [0, -0.1, -0.26], butt: [0, -0.06, 0.18], muzzle: [0, 0, -0.84] },
};

/** A cross-section of a stock, a slide or a grip: where along it, its middle, and its size. */
type Section = [along: number, middle: number, width: number, depth: number];

/**
 * A solid with its long edges cut off, through `sections` in order: along z (`middle` is its
 * height, `depth` how tall it is), or down y for a grip (`middle` is its z, `depth` front to back).
 */
function body(m: MeshData, axis: 'z' | 'y', sections: Section[], paint: Paint, cut = 0.25) {
  const rings = sections.map(([along, middle, width, depth]) => {
    const w = width / 2,
      d = depth / 2,
      c = Math.min(w, d) * 2 * cut;
    const around = [[w, d - c], [w - c, d], [c - w, d], [-w, d - c], [-w, c - d], [c - w, -d], [w - c, -d], [w, c - d]];
    return around.map(([a, b]): Vec3 => (axis === 'z' ? [a, middle + b, along] : [a, along, middle + b]));
  });
  m.tube(rings, paint);
}

/** Something round, turned about the z axis at height `y`: the radius at each z in order. */
function turned(m: MeshData, y: number, profile: [z: number, radius: number][], paint: Paint, sides = 10) {
  m.tube(profile.map(([z, r]) => Array.from({ length: sides }, (_, i): Vec3 => [Math.cos((2 * Math.PI * i) / sides) * r, y + Math.sin((2 * Math.PI * i) / sides) * r, z])), paint);
}

/** A thin bar bent through `points`: a trigger guard, a trigger or a bolt handle. */
function wire(m: MeshData, points: Vec3[], r: number, paint: Paint) {
  for (let i = 1; i < points.length; i++) m.cylinder(points[i - 1], points[i], r, r, 4, paint);
}

/** The bat, guns and RPG, in the close-up detail the people holding them have (specs/18-weapons.md#on-screen-and-in-your-ears). */
export function weaponModel(id: WeaponId): MeshData {
  const m = new MeshData();
  const rod = (y: number, from: number, to: number, r: number, paint: Paint, r2 = r, sides = 10) => m.cylinder([0, y, from], [0, y, to], r, r2, sides, paint);
  if (id === 'bat') {
    // A rounded knob, a taped handle, and a barrel swelling to a domed end.
    const ash = { bottom: 0xc0925a, top: 0xe6c48f };
    rod(0, 0.085, 0.075, 0.02, 0x5b3a20, 0.029);
    rod(0, 0.075, 0.058, 0.029, 0x5b3a20, 0.018);
    for (let k = 0; k < 6; k++) rod(0, 0.058 - k * 0.055, 0.003 - k * 0.055, 0.0185, k % 2 ? 0x34363a : 0x25272a, 0.0172, 8);
    rod(0, -0.272, -0.42, 0.0165, ash, 0.021);
    rod(0, -0.42, -0.62, 0.021, ash, 0.031);
    // A painted band round the barrel.
    rod(0, -0.62, -0.64, 0.032, 0xa8322a);
    rod(0, -0.64, -0.86, 0.0315, ash, 0.034);
    rod(0, -0.86, -0.888, 0.034, ash, 0.026);
    rod(0, -0.888, -0.9, 0.026, ash, 0.012);
    return m.smooth(40);
  }
  if (id === 'pistol') {
    // A raked grip with darker panels, the frame, a slide with a cut-off top edge, and sights.
    body(m, 'y', [[0.004, -0.002, 0.028, 0.048], [-0.05, 0.012, 0.03, 0.046], [-0.098, 0.026, 0.031, 0.05], [-0.106, 0.028, 0.034, 0.056]], black);
    body(m, 'y', [[-0.012, 0.003, 0.033, 0.03], [-0.085, 0.022, 0.036, 0.034]], 0x4a3324, 0.1);
    body(m, 'z', [[0.03, 0.004, 0.026, 0.016], [-0.155, 0.004, 0.026, 0.018]], gunmetal, 0.15);
    body(m, 'z', [[0.034, 0.03, 0.028, 0.032], [0.026, 0.031, 0.032, 0.036], [-0.166, 0.031, 0.032, 0.036], [-0.174, 0.03, 0.028, 0.032]], steel, 0.22);
    // Grooves to rack it by, the ejection port and the bore.
    for (let k = 0; k < 4; k++) m.box(0, 0.03, 0.02 - k * 0.009, 0.0335, 0.022, 0.003, black);
    m.box(0.0085, 0.043, -0.06, 0.017, 0.013, 0.04, black);
    rod(0.03, -0.172, -0.18, 0.008, black, 0.008, 8);
    m.box(0, 0.052, -0.16, 0.004, 0.007, 0.008, 0xe8e2d0);
    for (const x of [-0.007, 0.007]) m.box(x, 0.052, 0.022, 0.006, 0.007, 0.008, black);
    wire(m, [[0, -0.003, -0.078], [0, -0.034, -0.07], [0, -0.038, -0.035], [0, -0.024, -0.012]], 0.0035, gunmetal);
    wire(m, [[0, -0.002, -0.036], [0, -0.026, -0.04]], 0.003, steel);
    return m.smooth(40);
  }
  if (id === 'shotgun') {
    // A stock dropping from the wrist to a rubber pad, the receiver, and the pump on its magazine tube.
    body(m, 'z', [[0.355, -0.035, 0.038, 0.118], [0.2, -0.024, 0.042, 0.088], [0.09, -0.008, 0.036, 0.05], [0.0, 0.002, 0.036, 0.052], [-0.03, 0.01, 0.04, 0.062]], wood);
    body(m, 'z', [[0.372, -0.035, 0.036, 0.116], [0.355, -0.035, 0.04, 0.121]], black);
    body(m, 'z', [[-0.028, 0.012, 0.042, 0.068], [-0.05, 0.014, 0.046, 0.074], [-0.21, 0.014, 0.046, 0.074], [-0.226, 0.016, 0.04, 0.062]], gunmetal, 0.18);
    m.box(0.0225, 0.022, -0.13, 0.003, 0.024, 0.07, black);
    rod(0.03, -0.22, -0.75, 0.0135, steel, 0.0125);
    rod(0.03, -0.748, -0.7505, 0.0085, black, 0.0085, 6);
    turned(m, 0, [[-0.34, 0.0115], [-0.62, 0.0115], [-0.62, 0.0145], [-0.634, 0.0125]], gunmetal);
    m.box(0, 0.016, -0.6, 0.012, 0.034, 0.014, gunmetal);
    // The pump, ribbed to grip.
    body(m, 'z', [0, 1, 2, 3].flatMap((k): Section[] => [[-0.23 - k * 0.04, -0.001, 0.047, 0.045], [-0.256 - k * 0.04, -0.001, 0.047, 0.045], [-0.263 - k * 0.04, -0.001, 0.039, 0.037]]).slice(0, -1), wood);
    m.box(0, 0.047, -0.738, 0.005, 0.008, 0.006, 0xd9b45a);
    wire(m, [[0, -0.02, -0.105], [0, -0.05, -0.095], [0, -0.052, -0.055], [0, -0.018, -0.03]], 0.0038, gunmetal);
    wire(m, [[0, -0.02, -0.066], [0, -0.042, -0.072]], 0.003, steel);
    return m.smooth(40);
  }
  if (id === 'rpg') {
    // An olive tube with a flared exhaust, a wooden heat guard with raised ends, two grips,
    // a sight, and the warhead in the muzzle: a stem, a stepped body and a long nose.
    const olive = { bottom: 0x414a2c, top: 0x5b673f },
      warhead = { bottom: 0x4f5b33, top: 0x6e7b48 };
    turned(m, 0, [[0.44, 0.05], [0.46, 0.068], [0.37, 0.042], [0.36, 0.042]], gunmetal);
    turned(m, 0, [[0.36, 0.04], [-0.488, 0.04], [-0.488, 0.044], [-0.5, 0.044]], olive);
    turned(m, 0, [[0.112, 0.051], [0.1, 0.051], [0.1, 0.048], [-0.24, 0.048], [-0.24, 0.051], [-0.252, 0.051]], wood);
    body(m, 'y', [[-0.03, -0.004, 0.028, 0.044], [-0.08, 0.006, 0.03, 0.04], [-0.125, 0.016, 0.032, 0.046]], black);
    body(m, 'y', [[-0.03, -0.26, 0.026, 0.038], [-0.12, -0.256, 0.028, 0.036]], black);
    wire(m, [[0, -0.044, -0.075], [0, -0.078, -0.068], [0, -0.08, -0.03], [0, -0.07, -0.01]], 0.0038, gunmetal);
    wire(m, [[0, -0.046, -0.036], [0, -0.07, -0.042]], 0.003, steel);
    // Its sight, off to the left, and the post in front.
    m.box(-0.03, 0.054, -0.06, 0.012, 0.03, 0.03, gunmetal);
    m.cylinder([-0.03, 0.078, 0.0], [-0.03, 0.078, -0.11], 0.015, 0.017, 6, black);
    m.box(0, 0.055, -0.44, 0.005, 0.034, 0.008, gunmetal);
    rod(0, -0.5, -0.57, 0.024, steel, 0.024, 8);
    turned(m, 0, [[-0.57, 0.03], [-0.63, 0.056], [-0.69, 0.056], [-0.81, 0.02]], warhead);
    turned(m, 0, [[-0.676, 0.0575], [-0.69, 0.0575]], 0xd0a53c);
    rod(0, -0.81, -0.84, 0.014, steel, 0.008, 6);
    return m.smooth(40);
  }
  // Rifle: a carved stock with a cheekpiece running into the forend, the action, a bolt with a
  // ball on its handle, a slim barrel, and a scope in two rings.
  body(m, 'z', [[0.405, -0.035, 0.036, 0.122], [0.2, -0.018, 0.043, 0.088], [0.105, -0.018, 0.034, 0.046], [0.03, -0.006, 0.038, 0.052], [-0.2, -0.004, 0.042, 0.05], [-0.4, 0.004, 0.034, 0.038], [-0.43, 0.008, 0.024, 0.024]], wood, 0.28);
  body(m, 'z', [[0.42, -0.035, 0.034, 0.12], [0.405, -0.035, 0.038, 0.125]], black);
  body(m, 'z', [[0.1, 0.03, 0.026, 0.026], [0.08, 0.034, 0.034, 0.036], [-0.14, 0.034, 0.034, 0.036], [-0.16, 0.035, 0.028, 0.028]], gunmetal);
  m.box(0.0165, 0.042, -0.05, 0.003, 0.014, 0.07, black);
  turned(m, 0.035, [[-0.155, 0.0145], [-0.24, 0.0105], [-0.82, 0.0085], [-0.82, 0.0105], [-0.85, 0.0105]], steel, 8);
  wire(m, [[0.012, 0.036, 0.055], [0.042, 0.026, 0.058], [0.05, 0.01, 0.066]], 0.0042, steel);
  m.blob(0.051, 0.005, 0.068, 0.0085, 0.0085, 0.0085, steel, 5);
  turned(m, 0.085, [[0.1, 0.0195], [0.05, 0.018], [0.05, 0.0125], [-0.15, 0.0125], [-0.18, 0.0235], [-0.235, 0.0235]], black, 8);
  // Blue glass at either end, and the knob on top.
  rod(0.085, -0.234, -0.2365, 0.02, 0x6fa3c4, 0.02, 7);
  rod(0.085, 0.1015, 0.099, 0.0155, 0x6fa3c4, 0.0155, 7);
  m.box(0, 0.101, -0.05, 0.014, 0.012, 0.014, gunmetal);
  for (const z of [0.02, -0.11]) body(m, 'z', [[z + 0.007, 0.069, 0.02, 0.042], [z - 0.007, 0.069, 0.02, 0.042]], gunmetal);
  wire(m, [[0, -0.028, -0.045], [0, -0.056, -0.035], [0, -0.058, 0.005], [0, -0.03, 0.03]], 0.0036, gunmetal);
  wire(m, [[0, -0.028, -0.008], [0, -0.05, -0.014]], 0.003, steel);
  return m.smooth(40);
}

/** Binoculars, held up to the eyes: two barrels side by side along -z, the eyepieces at the origin. */
export function binocularsModel(): MeshData {
  const m = new MeshData();
  for (const x of [-0.035, 0.035]) {
    m.cylinder([x, 0, 0.01], [x, 0, -0.03], 0.018, 0.018, 8, black);
    m.cylinder([x, 0, -0.03], [x, 0, -0.12], 0.024, 0.027, 8, 0x2f3a2c);
  }
  m.box(0, 0, -0.06, 0.05, 0.02, 0.05, black);
  return m;
}
