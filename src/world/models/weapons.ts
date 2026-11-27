// Low-poly weapons: a wooden baseball bat, three guns and an RPG. Each points along -z, with
// the grip (the hand) at the origin.
import { MeshData, type Vec3 } from '../lowpoly';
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

export function weaponModel(id: WeaponId): MeshData {
  const m = new MeshData();
  const tube = (a: Vec3, b: Vec3, r: number, color: number | typeof wood, sides = 6) => m.cylinder(a, b, r, r, sides, color);
  if (id === 'bat') {
    // Knob, handle and a barrel that swells toward the end.
    m.cylinder([0, 0, 0.08], [0, 0, 0.06], 0.028, 0.028, 8, 0x5b3a20);
    m.cylinder([0, 0, 0.06], [0, 0, -0.3], 0.017, 0.022, 8, { bottom: 0x2a2a2a, top: 0x3a3a3a });
    m.cylinder([0, 0, -0.3], [0, 0, -0.85], 0.022, 0.034, 8, { bottom: 0xc79a62, top: 0xe2bd87 });
    m.cylinder([0, 0, -0.85], [0, 0, -0.9], 0.034, 0.026, 8, 0xd8b07a);
    return m;
  }
  if (id === 'pistol') {
    m.box(0, -0.05, 0.01, 0.03, 0.11, 0.045, black, [1, 1]);
    m.box(0, 0.025, -0.07, 0.032, 0.04, 0.2, gunmetal);
    tube([0, 0.03, -0.17], [0, 0.03, -0.18], 0.007, steel);
    m.box(0, -0.015, -0.04, 0.012, 0.03, 0.035, gunmetal);
    return m;
  }
  if (id === 'shotgun') {
    // Stock behind the grip, receiver, a pump just ahead of it and a long barrel.
    m.box(0, -0.03, 0.22, 0.045, 0.1, 0.3, wood, [0.9, 0.9]);
    m.box(0, -0.01, 0.02, 0.04, 0.07, 0.14, wood);
    m.box(0, 0.015, -0.12, 0.045, 0.07, 0.2, gunmetal);
    tube([0, 0.03, -0.2], [0, 0.03, -0.75], 0.013, steel, 8);
    m.box(0, 0.002, -0.3, 0.05, 0.04, 0.16, wood);
    tube([0, 0.0, -0.2], [0, 0.0, -0.62], 0.009, steel);
    return m;
  }
  if (id === 'rpg') {
    // An olive tube with a flared exhaust behind, a wooden heat guard, two grips below, a
    // sight on top, and the warhead in the muzzle: a fat cylinder tapering to a point.
    const olive = 0x4f5a36,
      warhead = 0x5f6b3e;
    m.cylinder([0, 0, 0.46], [0, 0, 0.36], 0.065, 0.04, 8, gunmetal);
    tube([0, 0, 0.36], [0, 0, -0.5], 0.04, olive, 8);
    tube([0, 0, 0.08], [0, 0, -0.22], 0.047, wood, 8);
    m.box(0, -0.06, 0, 0.03, 0.1, 0.045, black, [1, 1]);
    m.box(0, -0.06, -0.26, 0.03, 0.09, 0.04, black, [1, 1]);
    m.box(0, 0.055, -0.08, 0.02, 0.04, 0.08, gunmetal);
    tube([0, 0, -0.5], [0, 0, -0.56], 0.03, steel, 6);
    m.cylinder([0, 0, -0.56], [0, 0, -0.62], 0.035, 0.055, 8, warhead);
    m.cylinder([0, 0, -0.62], [0, 0, -0.72], 0.055, 0.055, 8, warhead);
    m.cylinder([0, 0, -0.72], [0, 0, -0.84], 0.055, 0.012, 8, warhead);
    return m;
  }
  // Rifle: a long wooden stock, a bolt, a barrel and a scope.
  m.box(0, -0.03, 0.25, 0.042, 0.11, 0.34, wood, [0.85, 0.9]);
  m.box(0, -0.005, -0.05, 0.04, 0.06, 0.32, wood);
  m.box(0, 0.03, -0.02, 0.035, 0.035, 0.2, gunmetal);
  tube([0, 0.035, -0.2], [0, 0.035, -0.85], 0.009, steel, 8);
  tube([0, 0.085, 0.06], [0, 0.085, -0.2], 0.016, black, 8);
  tube([0, 0.085, -0.2], [0, 0.085, -0.24], 0.022, black, 8);
  m.box(0.03, 0.04, 0.05, 0.03, 0.012, 0.012, steel);
  return m;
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
