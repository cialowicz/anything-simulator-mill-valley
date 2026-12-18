// Mesozoic Mountain's predators (specs/45-mesozoic-mountain.md#predators), built like the
// plant eaters in ./dinosaurs.ts: jointed parts facing −z, feet on the ground at rest.
import { MeshData, orientToward, type Color, type Paint, type Vec3 } from '../lowpoly';
import { eyes, leg, spine, type DinoLeg, type DinoModel, type DinoPart } from './dino-parts';

/** A row of white teeth along a jaw from `from` to `to`, pointing `down` (or up). */
function teeth(m: MeshData, half: number, from: number, to: number, y: number, size: number, down: number) {
  const n = 6;
  for (const s of [-1, 1])
    for (let i = 0; i < n; i++) {
      const z = from + ((to - from) * i) / (n - 1);
      const w = half * (1 - (i / n) * 0.45);
      m.cone([s * w, y, z], [s * w, y - down * size, z], size * 0.35, 3, 0xf1ead8, false);
    }
}

// A warmer root and a bright tip make the two rows readable in the open mouth.
const upperEnamel = { bottom: 0xfff2d2, top: 0xd6bc8e };
const lowerEnamel = { bottom: upperEnamel.top, top: upperEnamel.bottom };

/** Broader behind the eyes than at the nose. Rings run from the neck toward −z. */
function rexFace(hide: Paint, belly: Color) {
  const head = new MeshData(), jaw = new MeshData();
  const section = (z: number, w: number, base: number, top: number): Vec3[] => {
    const h = top - base;
    return [
      [-w * 0.72, base, z], [w * 0.72, base, z], [w, base + h * 0.2, z],
      [w * 0.96, base + h * 0.66, z], [w * 0.59, top, z], [-w * 0.59, top, z],
      [-w * 0.96, base + h * 0.66, z], [-w, base + h * 0.2, z],
    ];
  };
  head.loft([
    section(0.34, 0.39, -0.25, 0.52), section(-0.15, 0.61, -0.31, 0.83),
    section(-0.56, 0.54, -0.23, 0.76), section(-0.87, 0.39, -0.21, 0.47),
    section(-1.46, 0.34, -0.19, 0.4), section(-1.74, 0.25, -0.15, 0.28),
  ], hide);
  jaw.loft([
    section(0.18, 0.34, -0.35, 0.1), section(-0.44, 0.39, -0.44, -0.02),
    section(-1.24, 0.25, -0.3, -0.02), section(-1.57, 0.18, -0.21, 0.02),
  ], belly);
  // Dark palate and a tongue visible in the open mouth.
  head.blob(0, -0.22, -1.04, 0.32, 0.055, 0.7, 0x471d22, 8);
  jaw.loft([
    section(-0.34, 0.337, -0.105, 0.018), section(-1.2, 0.213, -0.091, 0.022),
    section(-1.54, 0.14, -0.065, 0.034),
  ], 0x792e2b);
  jaw.blob(0, -0.027, -0.83, 0.25, 0.09, 0.69, 0x9d4841, 8);
  for (const side of [-1, 1]) {
    // The brow slopes down over a recessed dark socket. The eye faces partly forward.
    head.blob(side * 0.49, 0.39, -0.58, 0.12, 0.17, 0.21, 0x362b21);
    head.blob(side * 0.556, 0.39, -0.669, 0.069, 0.084, 0.095, 0xd59035);
    head.blob(side * 0.589, 0.389, -0.724, 0.043, 0.062, 0.043, 0x1a140f, 5);
    head.cylinder([side * 0.46, 0.63, -0.21], [side * 0.49, 0.49, -0.81], 0.2, 0.096, 6, hide);
    head.blob(side * 0.292, 0.139, -1.572, 0.04, 0.06, 0.105, 0x312820, 5);
    // Stagger the upper and lower teeth. Their roots follow the taper of the muzzle.
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const x = side * (0.33 - 0.14 * t);
      const z = -0.62 - t;
      const y = -0.183 + 0.042 * t;
      const length = [0.17, 0.24, 0.20, 0.27, 0.22, 0.19, 0.16, 0.12][i];
      head.cone([x, y, z], [x, y - length, z + 0.046], 0.062, 4, upperEnamel, false);
      jaw.cone([x * 0.79, -0.044, z + 0.16], [x * 0.78, length * 0.58, z + 0.18], 0.05, 4, lowerEnamel, false);
    }
    // Turn the two rows inward at the tip of the snout.
    for (const x of [0.05, 0.142]) {
      head.cone([side * x, -0.119, -1.69], [side * x, -0.34 + x * 0.27, -1.66], 0.046, 4, upperEnamel, false);
      jaw.cone([side * x * 0.74, -0.03, -1.51], [side * x * 0.7, 0.11 - x * 0.22, -1.49], 0.036, 4, lowerEnamel, false);
    }
  }
  return { head, jaw };
}

function smallPredatorFace(k: number, hide: Paint, belly: Color, legColor: Color, crest?: Color) {
  const v = (x: number, y: number, z: number): Vec3 => [x * k, y * k, z * k];
  // A deep orbital ridge and a slender muzzle on the raptor. The compy's
  // lightly built skull has a shallower cheek and proportionally larger eyes.
  const raptor = crest !== undefined;
  const skull = raptor ? 0.60 : 0.49;
  const head = spine(new MeshData(), [[v(0, 0.12, 0.25), 0.45 * k], [v(0, 0.2, -0.45), skull * k],
    [v(0, 0.06, -0.95), 0.34 * k], [v(0, 0.04, -1.5), 0.215 * k], [v(0, 0.01, -1.75), 0.17 * k]], 0.73, hide);
  for (const s of [-1, 1]) {
    const eye = skull * 0.68;
    if (raptor) {
      head.cylinder(v(s * 0.34, 0.57, -0.22), v(s * 0.38, 0.45, -0.78), 0.13 * k, 0.06 * k, 5, legColor);
      head.blob(s * 0.136 * k, 0.055 * k, -1.59 * k, 0.026 * k, 0.034 * k, 0.054 * k, 0x302320, 5);
      head.blob(s * (eye - 0.027) * k, 0.35 * k, -0.49 * k, 0.105 * k, 0.145 * k, 0.18 * k, 0x432b1e, 5);
    }
    // Turn the pupil a little toward the nose so both eyes read head-on.
    head.blob(s * eye * k, 0.34 * k, -0.52 * k, 0.092 * k, 0.113 * k, 0.124 * k, raptor ? 0xf0a333 : 0xd7ab49, 5);
    head.blob(s * (eye + 0.061) * k, 0.34 * k, -0.575 * k, 0.047 * k, 0.083 * k, 0.06 * k, 0x14120f, 5);
  }
  if (crest !== undefined)
    for (let i = 0; i < 4; i++) head.cone(v(0, 0.62, 0.2 - i * 0.25), v(0, 1.15 - i * 0.08, 0.45 - i * 0.25), 0.1 * k, 4, crest);
  const jaw = spine(new MeshData(), [[v(0, -0.05, 0.1), 0.24 * k], [v(0, -0.12, -0.9), 0.2 * k], [v(0, -0.08, -1.55), 0.1 * k]], 1.1, belly);
  // Both tooth beds taper with the snout. Keep the lower one inside the
  // upper row when the jaw closes and keep every root embedded as it opens.
  const gum = (z: number, w: number, y: number): Vec3[] => [
    v(-w * 0.87, y, z), v(w * 0.87, y, z), v(w, y + 0.039, z),
    v(w * 0.75, y + 0.115, z), v(-w * 0.75, y + 0.115, z), v(-w, y + 0.039, z),
  ];
  head.loft([gum(-0.41, 0.295, -0.27), gum(-1.17, 0.175, -0.208), gum(-1.72, 0.112, -0.175)], 0x64292a);
  jaw.loft([gum(-0.28, 0.235, -0.04), gum(-1.54, 0.107, -0.09)], 0x8c3934);
  if (raptor) {
    const tongue = (z: number, w: number, y: number): Vec3[] => [
      v(-w, 0, z), v(w, 0, z), v(w, y * 0.8, z), v(0, y, z), v(-w, y * 0.8, z),
    ];
    jaw.loft([tongue(-0.24, 0.102, 0.13), tongue(-0.8, 0.113, 0.105), tongue(-1.32, 0.039, 0.046)], 0xb8574e);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const x = side * (0.202 - t * 0.114), y = -0.21 + t * 0.069, z = -0.56 - t * 1.015;
      const length = [0.18, 0.228, 0.2, 0.224, 0.196, 0.17][i] * (raptor ? 1 : 0.8);
      head.cone(v(x, y, z), v(x * 0.85, y - length, z + 0.042), 0.046 * k, 3, upperEnamel, false);
      const base = 0.039 - t * 0.047;
      jaw.cone(v(x * 0.74, base, z + 0.21), v(x * 0.71, base + length * 0.84, z + 0.24), 0.038 * k, 3, lowerEnamel, false);
    }
    head.cone(v(side * 0.045, -0.14, -1.68), v(side * 0.042, -0.3, -1.65), 0.04 * k, 3, upperEnamel, false);
    jaw.cone(v(side * 0.036, -0.01, -1.48), v(side * 0.034, 0.108, -1.45), 0.031 * k, 3, lowerEnamel, false);
  }
  return { head, jaw };
}

/** A biped: a body level over its hips, neck and head forward, a long tail to balance. */
function biped(o: {
  species: 'rex' | 'raptor' | 'compy';
  /** Hip height, and sizes as a share of a Tyrannosaurus'. */
  hip: number;
  k: number;
  hide: Paint;
  legColor: Color;
  belly: Color;
  stripe?: Color;
  /** Raptors' sickle claw and feathery crest. */
  sickle?: boolean;
  crest?: Color;
}): DinoModel {
  const { k, hide, hip } = o;
  const v = (x: number, y: number, z: number): Vec3 => [x * k, y * k, z * k];
  const body = spine(new MeshData(), [[v(0, 0.35, -2.2), 0.55 * k], [v(0, 0.2, -1.2), 1.05 * k], [v(0, 0.05, 0), 1.15 * k], [v(0, 0.1, 1.0), 0.85 * k], [v(0, 0.15, 1.7), 0.55 * k]], 0.72, hide, 9);
  // Bands round the back, a hair proud of the body.
  if (o.stripe !== undefined)
    for (const [z, y, r] of [
      [-0.9, 0.17, 1.08],
      [-0.1, 0.06, 1.14],
      [0.7, 0.09, 0.94],
      [1.35, 0.13, 0.69],
    ] as const)
      spine(body, [[v(0, y + 0.02, z - 0.11), (r + 0.015) * k], [v(0, y + 0.02, z + 0.11), (r + 0.005) * k]], 0.72, o.stripe, 9);
  // Little arms, held out front.
  const arm = o.species === 'compy' ? k * 0.66 : k;
  for (const s of [-1, 1]) {
    body.cylinder(v(s * 0.62, -0.25, -1.65), v(s * 0.72, -0.95, -1.9), 0.16 * arm, 0.11 * arm, 5, o.legColor);
    body.cylinder(v(s * 0.72, -0.95, -1.9), v(s * 0.68, -1.05, -2.45), 0.11 * arm, 0.07 * arm, 5, o.legColor);
    for (const c of [-0.07, 0.07]) body.cone(v(s * 0.68 + c, -1.05, -2.45), v(s * 0.68 + c, -1.22, -2.65), 0.035 * k, 3, 0x2b261f, false);
  }
  const neck1 = o.species === 'compy'
    ? spine(new MeshData(), [[v(0, -0.2, 0.35), 0.75 * k], [v(0, 0.75, -0.85), 0.52 * k]], 0.75, hide)
    : spine(new MeshData(), [[v(0, -0.2, 0.35), 0.69 * k], [v(0, 0.17, -0.06), 0.78 * k],
    [v(0, 0.53, -0.43), 0.64 * k], [v(0, 0.75, -0.93), 0.51 * k]], 0.79, hide, 9);
  // The skull above, the lower jaw hinged under it.
  const { head, jaw } = o.species === 'rex' ? rexFace(hide, o.belly) : smallPredatorFace(k, hide, o.belly, o.legColor, o.crest);
  const tail1 = spine(new MeshData(), [[v(0, 0, -0.35), 0.68 * k], [v(0, 0.05, 1.5), 0.4 * k], [v(0, 0.05, 2.8), 0.26 * k]], 0.75, hide);
  const tail2 = spine(new MeshData(), [[v(0, 0, -0.13), 0.265 * k], [v(0, -0.06, 1.28), 0.158 * k], [v(0, 0, 2.6), 0.03 * k]], 0.8, hide, 5);
  if (o.crest !== undefined) for (let i = 0; i < 3; i++) tail2.cone(v(0, 0.08, 1.7 + i * 0.3), v(0, 0.5, 2.25 + i * 0.3), 0.08 * k, 4, o.crest);
  const parts: DinoPart[] = [
    { name: 'body', mesh: body, pivot: [0, hip, 0], parent: null },
    { name: 'neck1', mesh: neck1, pivot: v(0, 0.5, -1.9), parent: 'body' },
    { name: 'head', mesh: head, pivot: v(0, 0.75, -0.85), parent: 'neck1' },
    { name: 'jaw', mesh: jaw, pivot: v(0, -0.2, -0.1), parent: 'head' },
    { name: 'tail1', mesh: tail1, pivot: v(0, 0.15, 1.6), parent: 'body' },
    { name: 'tail2', mesh: tail2, pivot: v(0, 0.05, 2.8), parent: 'tail1' },
  ];
  const legs: DinoLeg[] = [];
  for (const [name, side, phase] of [
    ['bl', -1, 0],
    ['br', 1, 0.5],
  ] as const) {
    leg(parts, legs, name, [side * 0.78 * k, -0.1 * k, 0.15 * k], hip - 0.1 * k, 0.36 * k, o.legColor, phase, 0.75 * k, 1.15 * k, o.species !== 'compy');
    if (o.sickle) {
      const lower = parts.find((p) => p.name === `${name}l`)!.mesh;
      const foot = legs.at(-1)!.foot;
      lower.cylinder([side * 0.2 * k, foot[1] - 0.05 * k, foot[2] - 0.3 * k], [side * 0.22 * k, foot[1] + 0.3 * k, foot[2] - 0.7 * k], 0.1 * k, 0.01 * k, 4, 0x26221c);
    }
  }
  return { species: o.species, parts, legs, hip, girth: 1.1 * k, stride: hip * 1.15, graze: [-40, 0, -10], mouth: v(0, -0.2, -1.4) };
}

// A T. rex bounds when it runs: long, heavy strides, never more than about 88 steps a minute (specs/45-mesozoic-mountain.md#footfalls).
export const rex = () => ({
  ...biped({ species: 'rex', hip: 3.5, k: 1, hide: { bottom: 0x9a8a66, top: 0x5b5236 }, legColor: 0x55492f, belly: 0xb6a57c, stripe: 0x3f3826 }),
  bound: { steps: [68, 88] as [number, number], full: 20, reach: 4 },
});
export const raptor = (): DinoModel => ({
  ...biped({ species: 'raptor', hip: 1.15, k: 0.33, hide: { bottom: 0xd3b27a, top: 0x8f6436 }, legColor: 0x8a6034, belly: 0xe2cb97, stripe: 0x4d3420, sickle: true, crest: 0xb33a24 }),
  bound: { steps: [142, 220], full: 10, reach: 1.28 },
});
export const compy = (): DinoModel => ({
  ...biped({ species: 'compy', hip: 0.36, k: 0.1, hide: { bottom: 0xb7c26a, top: 0x4f7a32 }, legColor: 0x55702c, belly: 0xd8d98e, stripe: 0x2f4a20 }),
  bound: { steps: [190, 312], full: 6, reach: 0.4 },
});

/** A pteranodon: wings hinged at its sides, a long toothless beak and a swept-back crest. */
export function ptero(): DinoModel {
  const hide: Paint = { bottom: 0xd8c7a4, top: 0x8f5f43 };
  const skin = 0x7a4c38;
  const hip = 0.9;
  const body = spine(new MeshData(), [[[0, 0.1, -0.7], 0.2], [[0, 0.05, -0.2], 0.42], [[0, 0, 0.45], 0.3], [[0, 0, 0.95], 0.06]], 0.85, hide);
  const neck1 = spine(new MeshData(), [[[0, -0.05, 0.15], 0.2], [[0, 0.4, -0.55], 0.13]], 0.9, hide, 6);
  const head = spine(new MeshData(), [[[0, 0, 0.1], 0.17], [[0, 0.02, -0.35], 0.18], [[0, -0.12, -1.55], 0.025]], 0.6, 0xd9a24e, 5);
  spine(head, [[[0, 0.1, -0.1], 0.09], [[0, 0.5, 0.75], 0.02]], 0.4, 0xc2452f, 4);
  eyes(head, 0.11, 0.05, -0.25, 0.08);
  const wing = (s: number) => {
    const m = new MeshData();
    const membrane: Vec3[] = [
      [0, 0, -0.35],
      [s * 1.7, 0.08, -0.65],
      [s * 4.4, 0.02, 0.1],
      [s * 1.9, -0.02, 0.35],
      [s * 0.2, -0.05, 0.65],
    ];
    // Its trailing edge is notched: filled as an outline, or one fan triangle faced inward.
    m.outline(orientToward(membrane, [0, 50, 0]), skin);
    m.outline(orientToward(membrane.slice().reverse(), [0, -50, 0]), 0x9c6a4c);
    m.cylinder([0, 0, -0.35], [s * 1.7, 0.1, -0.65], 0.09, 0.06, 5, skin);
    m.cylinder([s * 1.7, 0.1, -0.65], [s * 4.4, 0.03, 0.1], 0.06, 0.02, 5, skin);
    return m;
  };
  const parts: DinoPart[] = [
    { name: 'body', mesh: body, pivot: [0, hip, 0], parent: null },
    { name: 'neck1', mesh: neck1, pivot: [0, 0.2, -0.65], parent: 'body' },
    { name: 'head', mesh: head, pivot: [0, 0.4, -0.55], parent: 'neck1' },
    { name: 'wingl', mesh: wing(-1), pivot: [-0.3, 0.2, -0.15], parent: 'body' },
    { name: 'wingr', mesh: wing(1), pivot: [0.3, 0.2, -0.15], parent: 'body' },
  ];
  const legs: DinoLeg[] = [];
  for (const [name, side, phase] of [
    ['bl', -1, 0],
    ['br', 1, 0.5],
  ] as const)
    leg(parts, legs, name, [side * 0.22, -0.1, 0.35], hip - 0.1, 0.08, skin, phase, 0.14, 0.3);
  return { species: 'ptero', parts, legs, hip, girth: 0.35, stride: 0.8, graze: [-30, 0, -10], mouth: [0, -0.12, -1.4] };
}

/** A mosasaur: a long swimmer with a crocodile's jaws, four paddles and a fluked tail. */
export function mosa(): DinoModel {
  const hide: Paint = { bottom: 0xc8d2cc, top: 0x2f4f63 };
  const fin = 0x2c4a5c;
  const body = spine(new MeshData(), [[[0, 0, -3.0], 0.8], [[0, 0, -1.2], 1.25], [[0, 0, 1.0], 1.1], [[0, 0, 2.8], 0.75]], 0.85, hide, 9);
  const head = spine(new MeshData(), [[[0, 0.15, 0.2], 0.75], [[0, 0.2, -1.1], 0.5], [[0, 0.1, -2.5], 0.14]], 0.75, hide);
  teeth(head, 0.34, -0.6, -2.35, -0.12, 0.26, 1);
  eyes(head, 0.42, 0.42, -0.6, 0.18);
  const jaw = spine(new MeshData(), [[[0, -0.1, 0.1], 0.35], [[0, -0.15, -1.3], 0.22], [[0, -0.05, -2.3], 0.08]], 1.2, 0xc8d2cc);
  teeth(jaw, 0.26, -0.7, -2.15, 0.08, 0.22, -1);
  const paddle = (s: number, size: number) => {
    const m = new MeshData();
    const face: Vec3[] = [
      [0, 0, -0.4 * size],
      [s * 1.7 * size, -0.25, 0.15 * size],
      [s * 1.4 * size, -0.25, 0.65 * size],
      [0, 0, 0.45 * size],
    ];
    m.polygon(orientToward(face, [0, 50, 0]), fin);
    m.polygon(orientToward(face.slice().reverse(), [0, -50, 0]), fin);
    return m;
  };
  const tail1 = spine(new MeshData(), [[[0, 0, -0.2], 0.75], [[0, 0, 2.4], 0.42]], 0.65, hide);
  const tail2 = spine(new MeshData(), [[[0, 0, -0.05], 0.42], [[0, -0.1, 2.2], 0.14]], 0.5, hide, 6);
  const fluke: Vec3[] = [
    [0, 0.1, 1.5],
    [0, 1.4, 3.0],
    [0, -0.1, 2.3],
    [0, -0.85, 2.8],
    [0, -0.2, 1.7],
  ];
  tail2.polygon(fluke, fin);
  tail2.polygon(fluke.slice().reverse(), fin);
  const parts: DinoPart[] = [
    { name: 'body', mesh: body, pivot: [0, 1.2, 0], parent: null },
    { name: 'head', mesh: head, pivot: [0, 0, -3.0], parent: 'body' },
    { name: 'jaw', mesh: jaw, pivot: [0, -0.25, -0.1], parent: 'head' },
    { name: 'finfl', mesh: paddle(-1, 1), pivot: [-0.9, -0.5, -1.6], parent: 'body' },
    { name: 'finfr', mesh: paddle(1, 1), pivot: [0.9, -0.5, -1.6], parent: 'body' },
    { name: 'finbl', mesh: paddle(-1, 0.7), pivot: [-0.75, -0.45, 1.5], parent: 'body' },
    { name: 'finbr', mesh: paddle(1, 0.7), pivot: [0.75, -0.45, 1.5], parent: 'body' },
    { name: 'tail1', mesh: tail1, pivot: [0, 0, 2.8], parent: 'body' },
    { name: 'tail2', mesh: tail2, pivot: [0, 0, 2.4], parent: 'tail1' },
  ];
  return { species: 'mosa', parts, legs: [], hip: 1.2, girth: 1.1, stride: 4, graze: [0, 0, 0], mouth: [0, -0.1, -2.3] };
}
