// Halloween night's props, remade (specs/52-autumn.md#r4--halloween-night, "The models, remade"):
// ribbed jack-o'-lanterns with carved faces that glow, inflatables, skeletons, gravestones,
// cobwebs, porch string lights and the Depot Plaza harvest display. Lofted and smoothed like the
// people and the trees, not boxes. Every model stands on y = 0 and faces -z (the street), and
// each one is shared by every house that has it (drawn instanced, src/engine/halloween-props.ts).
import { MeshData, insetPolygon, mix, orientToward, shade, turn, type Color, type Vec3 } from '../lowpoly';
import { bulbGlow } from '../holiday-lights';
import { faceShapes, lathe, oval, pathTube, type LatheRow } from './lofts';
import { lightPool } from '../building-mesh';

const TAU = Math.PI * 2;

/** Triangle budgets, checked by tests/unit/halloween-models.test.ts. */
export const propBudgets = {
  /** One jack-o'-lantern: its body and its glowing face together. */
  jackOLantern: 280,
  inflatable: 600,
  skeleton: 760,
  gravestone: 120,
  cobweb: 200,
  /** The porch's string of lights, with its glowing bulbs and their halos. */
  porchLights: 450,
  /** The whole Depot Plaza display, lit parts and halos included. */
  depot: 9500,
  /** A candy bag in a hand (src/world/models/costumes.ts). */
  candyBag: 120,
};

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A thin strand from p to q, `w` wide, seen from both sides (`normal` is the way it faces). */
function strand(m: MeshData, p: Vec3, q: Vec3, w: number, color: Color, normal: Vec3) {
  const e = scale(unit(cross(sub(q, p), normal)), w / 2);
  const quad: Vec3[] = [sub(p, e), sub(q, e), add(q, e), add(p, e)];
  m.polygon(quad, color);
  m.polygon(quad.slice().reverse(), color);
}

/** A polygon lying on a surface, wound to face away from the point `inside`. */
function decal(m: MeshData, points: Vec3[], color: Color | Color[], inside: Vec3, layer: number) {
  const c = scale(points.reduce(add, [0, 0, 0] as Vec3), 1 / points.length);
  const ordered = orientToward(points, add(c, sub(c, inside)));
  const colors = typeof color === 'number' ? color : ordered === points ? color : color.slice().reverse();
  m.polygon(ordered, colors, layer);
}

// ---- Pumpkins ----

/** A pumpkin's profile: [share of its height, share of its radius], bottom dimple to top dimple. */
const pumpkinProfile: [number, number][] = [
  [0.03, 0.2],
  [0.12, 0.78],
  [0.42, 1],
  [0.74, 0.9],
  [0.94, 0.5],
  [0.88, 0.12],
];
const pumpkinProfileFine: [number, number][] = [
  [0.03, 0.18],
  [0.1, 0.7],
  [0.26, 0.95],
  [0.48, 1],
  [0.7, 0.94],
  [0.88, 0.7],
  [0.97, 0.36],
  [0.9, 0.1],
];

/** Where a point on a pumpkin's skin is, `u` across (shares of its radius) and `v` up (shares of its height), `proud` out. */
type Skin = (u: number, v: number, proud: number) => Vec3;

/**
 * A ribbed pumpkin, `R` round and `H` tall, standing on `at`, with `lobes` ribs (a crest on the
 * front). Returns where its skin is, for carving.
 */
function pumpkinBody(m: MeshData, R: number, H: number, lobes: number, color: Color, at: Vec3 = [0, 0, 0], fine = false, groove = 0.13): Skin {
  const profile = fine ? pumpkinProfileFine : pumpkinProfile;
  const sides = lobes * 2;
  const g = { bottom: shade(color, -0.3), top: shade(color, 0.06) };
  lathe(
    m,
    profile.map(([v, r]) => ({ y: v * H, rx: r * R })),
    sides,
    g,
    { radial: (i) => (i % 2 ? 1 - groove : 1), at },
  );
  // The skin between the crests and grooves, by height on the profile's rising part.
  const body = profile.slice(1, -1);
  return (u, v, proud) => {
    let k = 0;
    while (k < body.length - 2 && body[k + 1][0] < v) k++;
    const [v0, r0] = body[k],
      [v1, r1] = body[k + 1];
    const f = Math.max(0, Math.min(1, (v - v0) / (v1 - v0)));
    const r = (r0 + (r1 - r0) * f) * R;
    const a = Math.asin(Math.max(-0.95, Math.min(0.95, (u * R) / r)));
    const step = Math.PI / lobes;
    const i = Math.floor(a / step);
    const t = a / step - i;
    const corner = (j: number): Vec3 => {
      const k2 = ((j % 2) + 2) % 2 ? 1 - groove : 1;
      return [Math.sin(j * step) * r * k2, 0, -Math.cos(j * step) * r * k2];
    };
    const p = lerp(corner(i), corner(i + 1), t);
    const out = unit([Math.sin(a), 0, -Math.cos(a)]);
    return [at[0] + p[0] + out[0] * proud, at[1] + v * H, at[2] + p[2] + out[2] * proud];
  };
}

/** A curled stem on a pumpkin's top, `R` its pumpkin's radius. */
function stem(m: MeshData, R: number, top: Vec3, curl = 1, sides = 4) {
  const s = R;
  pathTube(
    m,
    [
      [top[0], top[1] - 0.05 * s, top[2]],
      [top[0] + 0.02 * s * curl, top[1] + 0.12 * s, top[2]],
      [top[0] + 0.1 * s * curl, top[1] + 0.23 * s, top[2] + 0.02 * s],
      [top[0] + 0.22 * s * curl, top[1] + 0.25 * s, top[2] + 0.04 * s],
    ],
    [0.1 * s, 0.08 * s, 0.065 * s, 0.045 * s],
    sides,
    { bottom: 0x4e5a26, top: 0x8a7a44 },
    { ref: [0, 0, 1] },
  );
}

/** The carved face on a pumpkin's skin: dark insets on `body`, and the same shapes lit in `glow`. */
function carve(body: MeshData, glow: MeshData | null, skin: Skin, face: number, inside: Vec3) {
  for (const shape of faceShapes(face)) {
    decal(body, shape.map(([u, v]) => skin(u, v, 0.004)), 0x2a1406, inside, 2);
    // Lit from the candle low inside: brightest at the bottom.
    if (glow) decal(glow, shape.map(([u, v]) => skin(u, v, 0.008)), shape.map(([, v]) => mix(0xffd36a, 0xff7a14, Math.min(1, Math.max(0, (v - 0.2) / 0.55)))), inside, 4);
  }
}

/** The number of carved faces. */
export const jackFaces = 4;
/** Small, medium and large jack-o'-lanterns, as scales of the model. */
export const jackSizes = [0.72, 1, 1.38];

/** A jack-o'-lantern about 34 cm across, carved with one of the four faces on its front (-z): its body, and its face lit. */
export function jackOLanternModel(face: number): { body: MeshData; glow: MeshData } {
  const body = new MeshData(),
    glow = new MeshData();
  const R = 0.17,
    H = 0.27;
  const skin = pumpkinBody(body, R, H, 8, 0xe8731a);
  stem(body, R, [0, H * 0.9, 0], face % 2 ? -1 : 1);
  carve(body, glow, skin, face, [0, H * 0.45, 0]);
  body.smooth();
  return { body, glow };
}

/** A lit jack-o'-lantern's candle light: a soft halo over its face. */
export function lanternHaloModel(): MeshData {
  const m = new MeshData();
  bulbGlow(m, 0, 0.13, -0.2, 0.42, 0xff8a2a, 1, 0, false, 0.75);
  return m;
}

/** A lit jack-o'-lantern's pool of candle light on the ground in front of it. */
export function lanternPoolModel(): MeshData {
  const m = new MeshData();
  lightPool(m, 0, 0.03, -0.35, 1.3, 0xb8621e);
  return m;
}

// ---- Inflatables ----

const tetherColor = 0x2a2a2a;
/** Two guy lines to stakes, and the blower at the back. */
function tethers(m: MeshData, h: number, w: number) {
  for (const side of [-1, 1]) m.cylinder([side * w * 0.6, h, w * 0.4], [side * w * 1.4, 0.02, w * 1.2], 0.008, 0.008, 3, tetherColor);
  m.box(0, 0.12, w * 1.05, 0.3, 0.24, 0.22, 0x1c1c20);
  m.box(0, 0.12, w * 1.05 - 0.115, 0.2, 0.16, 0.01, 0x5a5a60);
}

/** A lathe's front surface (z of its smooth outline) at (x, y), for things drawn on it. */
function frontOf(rows: LatheRow[], x: number, y: number, proud: number): Vec3 {
  let k = 0;
  while (k < rows.length - 2 && rows[k + 1].y < y) k++;
  const a = rows[k],
    b = rows[k + 1];
  const t = Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y)));
  const rx = a.rx + (b.rx - a.rx) * t,
    rz = (a.rz ?? a.rx) + ((b.rz ?? b.rx) - (a.rz ?? a.rx)) * t,
    cz = (a.cz ?? 0) + ((b.cz ?? 0) - (a.cz ?? 0)) * t;
  return [x, y, cz - rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)) - proud];
}

/** A yard inflatable, 2-3 m tall, facing -z: a ghost, a pumpkin in a witch hat, or a sitting black cat. */
export function inflatableModel(kind: 'ghost' | 'pumpkin' | 'cat'): MeshData {
  const m = new MeshData();
  const black = 0x111114;
  if (kind === 'ghost') {
    const rows: LatheRow[] = [
      { y: 0.14, rx: 0.64 },
      { y: 0.5, rx: 0.57 },
      { y: 0.95, rx: 0.5, cz: 0.01 },
      { y: 1.35, rx: 0.47, cz: 0.02 },
      { y: 1.65, rx: 0.45, cz: 0.03 },
      { y: 1.92, rx: 0.43, cz: 0.04 },
      { y: 2.14, rx: 0.36, cz: 0.05 },
      { y: 2.3, rx: 0.22, cz: 0.05 },
      { y: 2.38, rx: 0.04, cz: 0.05 },
    ];
    // A wavy hem with folds running up from it.
    lathe(m, rows, 15, { bottom: 0xc4c8d6, top: 0xffffff }, {
      radial: (i, row) => 1 + (row < 2 ? 0.07 - row * 0.03 : 0) * Math.cos((TAU * 5 * i) / 15),
      wave: (i, row) => (row === 0 ? 0.08 * Math.sin((TAU * 5 * i) / 15) : 0),
    });
    // Arms: one waving, one out.
    for (const side of [-1, 1]) {
      const up = side < 0;
      pathTube(m, [[side * 0.34, 1.42, 0.02], [side * 0.6, up ? 1.56 : 1.32, -0.04], [side * 0.76, up ? 1.8 : 1.36, -0.08]], [0.15, 0.13, 0.1], 6, { bottom: 0xd4d7e2, top: 0xffffff }, { ref: [0, 0, 1] });
    }
    for (const [x, y, w, h] of [
      [-0.15, 1.98, 0.09, 0.13],
      [0.15, 1.98, 0.09, 0.13],
      [0, 1.72, 0.1, 0.14],
    ])
      decal(m, oval(x, y, w, h, 7).map(([px, py]) => frontOf(rows, px, py, 0.006)), black, [0, y, 0.05], 3);
    tethers(m, 1.5, 0.55);
  } else if (kind === 'pumpkin') {
    const R = 0.85,
      H = 1.4;
    const skin = pumpkinBody(m, R, H, 10, 0xf07818, [0, 0, 0], false, 0.1);
    for (const shape of faceShapes(0)) decal(m, shape.map(([u, v]) => skin(u, v, 0.01)), black, [0, H * 0.45, 0], 3);
    // A witch hat tipped over one side, with a purple band and a gold buckle.
    const hat = new MeshData();
    hat.cylinder([0, 0, 0], [0, 0.05, 0], 0.8, 0.76, 14, 0x1d1a24);
    hat.tube(
      [
        [0.04, 0.4, 0],
        [0.3, 0.31, 0.01],
        [0.55, 0.2, 0.04],
        [0.76, 0.1, 0.1],
        [0.88, 0.025, 0.24],
      ].map(([y, r, z]) => Array.from({ length: 10 }, (_, i): Vec3 => [Math.sin((TAU * i) / 10) * r, y - (z > 0.2 ? 0.06 : 0), z - Math.cos((TAU * i) / 10) * r])),
      { bottom: 0x15131a, top: 0x2c2636 },
    );
    hat.cylinder([0, 0.05, 0], [0, 0.17, 0], 0.405, 0.385, 10, 0x7a3aa8);
    hat.box(0, 0.11, -0.4, 0.15, 0.12, 0.03, 0xe0b030);
    hat.box(0, 0.11, -0.41, 0.08, 0.06, 0.03, 0x7a3aa8);
    hat.smooth(40);
    const [point, normal] = turn('z', -0.22, [0.08, H * 0.86, 0]);
    m.append(hat, point, normal);
    tethers(m, 0.9, 0.8);
  } else {
    // A sitting black cat with an orange collar, its tail curled round its paws.
    const fur = { bottom: 0x101014, top: 0x34343e };
    const body: LatheRow[] = [
      { y: 0.03, rx: 0.32, rz: 0.36, cz: 0.05 },
      { y: 0.22, rx: 0.6, rz: 0.66, cz: 0.08 },
      { y: 0.62, rx: 0.58, rz: 0.6, cz: 0.04 },
      { y: 1.0, rx: 0.47, rz: 0.45, cz: -0.02 },
      { y: 1.32, rx: 0.36, rz: 0.34, cz: -0.06 },
      { y: 1.56, rx: 0.26, rz: 0.25, cz: -0.07 },
    ];
    lathe(m, body, 12, fur);
    const head: LatheRow[] = [
      { y: 1.5, rx: 0.2, rz: 0.2, cz: -0.08 },
      { y: 1.62, rx: 0.4, rz: 0.34, cz: -0.1 },
      { y: 1.86, rx: 0.44, rz: 0.36, cz: -0.1 },
      { y: 2.06, rx: 0.38, rz: 0.32, cz: -0.1 },
      { y: 2.2, rx: 0.22, rz: 0.2, cz: -0.08 },
      { y: 2.25, rx: 0.05, rz: 0.05, cz: -0.08 },
    ];
    lathe(m, head, 10, fur);
    for (const side of [-1, 1]) {
      // Ears: a pyramid each, pink inside.
      const f1: Vec3 = [side * 0.36, 2.0, -0.2],
        f2: Vec3 = [side * 0.1, 2.18, -0.18],
        b: Vec3 = [side * 0.26, 2.06, 0.02],
        apex: Vec3 = [side * 0.32, 2.48, -0.1];
      const mid: Vec3 = scale(add(add(f1, f2), add(b, apex)), 0.25);
      for (const tri of [
        [f1, f2, apex],
        [f2, b, apex],
        [b, f1, apex],
      ] as Vec3[][])
        decal(m, tri, 0x1a1a20, mid, 0);
      decal(m, insetPolygon(orientToward([f1, f2, apex], add(apex, [0, 0, -1])), 0.05, 0.006), 0xd88a9a, mid, 2);
      // Eyes: yellow-green almonds with slit pupils, and whiskers.
      const ex = side * 0.15;
      decal(m, oval(ex, 1.9, 0.14, 0.1).map(([x, y]) => frontOf(head, x, y, 0.006)), 0xd8e040, [0, 1.9, 0], 2);
      decal(m, oval(ex, 1.9, 0.03, 0.09, 4).map(([x, y]) => frontOf(head, x, y, 0.01)), 0x08080a, [0, 1.9, 0], 3);
      for (const k of [-1, 0, 1]) {
        const p = frontOf(head, side * 0.18, 1.74 + k * 0.035, 0.0);
        strand(m, p, [side * 0.62, 1.74 + k * 0.09, p[2] - 0.04], 0.012, 0xe6e6e6, [0, 0, -1]);
      }
      // Front legs.
      pathTube(m, [[side * 0.2, 1.0, -0.36], [side * 0.22, 0.5, -0.48], [side * 0.22, 0.07, -0.5]], [0.13, 0.12, 0.12], 6, fur, { ref: [1, 0, 0] });
    }
    decal(m, [frontOf(head, -0.05, 1.79, 0.008), frontOf(head, 0.05, 1.79, 0.008), frontOf(head, 0, 1.73, 0.008)], 0xd88a9a, [0, 1.76, 0], 3);
    // The tail round the right side to the front, curling up at its tip.
    pathTube(
      m,
      [
        [0.08, 0.14, 0.62],
        [0.5, 0.12, 0.48],
        [0.7, 0.12, 0.02],
        [0.62, 0.14, -0.44],
        [0.44, 0.3, -0.68],
        [0.32, 0.54, -0.68],
        [0.34, 0.7, -0.56],
      ],
      [0.12, 0.12, 0.11, 0.1, 0.09, 0.08, 0.06],
      6,
      fur,
      { ref: [0, 1, 0] },
    );
    m.cylinder([0, 1.46, -0.07], [0, 1.55, -0.07], 0.3, 0.28, 12, 0xf07a1a);
    m.blob(0, 1.42, -0.37, 0.05, 0.05, 0.05, 0xe8c040, 4);
    tethers(m, 1.3, 0.6);
  }
  return m.smooth();
}

// ---- Skeletons ----

const boneColor = 0xece7d8;
const socket = 0x1c1814;

/** A skull, centered at the origin facing -z, about 25 cm tall: sockets, a nose and teeth. */
function skullModel(): MeshData {
  const m = new MeshData();
  const rows: LatheRow[] = [
    { y: -0.1, rx: 0.04, rz: 0.045, cz: -0.035 },
    { y: -0.065, rx: 0.062, rz: 0.07, cz: -0.015 },
    { y: -0.025, rx: 0.072, rz: 0.088 },
    { y: 0.03, rx: 0.082, rz: 0.1, cz: 0.01 },
    { y: 0.085, rx: 0.074, rz: 0.092, cz: 0.015 },
    { y: 0.125, rx: 0.045, rz: 0.06, cz: 0.015 },
    { y: 0.145, rx: 0.012, rz: 0.015, cz: 0.015 },
  ];
  lathe(m, rows, 10, { bottom: shade(boneColor, -0.18), top: boneColor });
  m.smooth();
  const inside: Vec3 = [0, 0, 0.02];
  for (const side of [-1, 1]) decal(m, oval(side * 0.034, 0.012, 0.036, 0.034).map(([x, y]) => frontOf(rows, x, y, 0.003)), socket, inside, 2);
  decal(m, [frontOf(rows, -0.012, -0.018, 0.004), frontOf(rows, 0.012, -0.018, 0.004), frontOf(rows, 0, -0.04, 0.004)], socket, inside, 2);
  const teeth = (x0: number, x1: number, y0: number, y1: number, proud: number, color: Color, layer: number) =>
    decal(m, [frontOf(rows, x0, y0, proud), frontOf(rows, x1, y0, proud), frontOf(rows, x1, y1, proud), frontOf(rows, x0, y1, proud)], color, inside, layer);
  teeth(-0.036, 0.036, -0.068, -0.05, 0.003, socket, 2);
  for (const x of [-0.018, 0, 0.018]) teeth(x - 0.004, x + 0.004, -0.068, -0.05, 0.005, boneColor, 3);
  return m;
}

/** A skeleton's joints, posed: where each bone runs, in the model's frame. */
interface Pose {
  pelvis: Vec3;
  neck: Vec3;
  skull: Vec3;
  /** The skull's tilt (z) and turn (y), radians. */
  tilt: number;
  turn: number;
  shoulders: [Vec3, Vec3];
  elbows: [Vec3, Vec3];
  hands: [Vec3, Vec3];
  legs?: { hips: [Vec3, Vec3]; knees: [Vec3, Vec3]; ankles: [Vec3, Vec3]; toes: [Vec3, Vec3] };
}

const poses: Record<'sitting' | 'climbing' | 'standing', Pose> = {
  // On a hay bale beside the porch steps, one elbow on a knee and a hand on the bale, head cocked.
  sitting: {
    pelvis: [0, 0.56, 0.06],
    neck: [0, 1.06, 0.14],
    skull: [0, 1.22, 0.08],
    tilt: 0.28,
    turn: -0.15,
    shoulders: [
      [-0.17, 1.0, 0.13],
      [0.17, 1.0, 0.13],
    ],
    elbows: [
      [-0.2, 0.74, -0.02],
      [0.27, 0.76, 0.12],
    ],
    hands: [
      [-0.13, 0.62, -0.26],
      [0.36, 0.5, 0.02],
    ],
    legs: {
      hips: [
        [-0.09, 0.53, 0.03],
        [0.09, 0.53, 0.03],
      ],
      knees: [
        [-0.13, 0.56, -0.38],
        [0.14, 0.54, -0.37],
      ],
      ankles: [
        [-0.15, 0.1, -0.44],
        [0.17, 0.1, -0.4],
      ],
      toes: [
        [-0.16, 0.03, -0.57],
        [0.19, 0.03, -0.53],
      ],
    },
  },
  // Climbing out of the lawn toward the street: one hand reaching out, the other pushing on the ground.
  climbing: {
    pelvis: [0, -0.18, 0.08],
    neck: [0, 0.44, -0.12],
    skull: [0, 0.6, -0.2],
    tilt: -0.12,
    turn: 0.1,
    shoulders: [
      [-0.17, 0.39, -0.08],
      [0.17, 0.39, -0.08],
    ],
    elbows: [
      [-0.26, 0.55, -0.36],
      [0.33, 0.2, -0.22],
    ],
    hands: [
      [-0.22, 0.7, -0.6],
      [0.33, 0.03, -0.42],
    ],
  },
  // Standing, arms raised to grab (the haunted house's pop-out giant).
  standing: {
    pelvis: [0, 0.95, 0],
    neck: [0, 1.47, 0.02],
    skull: [0, 1.62, -0.01],
    tilt: 0.1,
    turn: 0,
    shoulders: [
      [-0.18, 1.42, 0.02],
      [0.18, 1.42, 0.02],
    ],
    elbows: [
      [-0.34, 1.6, -0.08],
      [0.34, 1.6, -0.08],
    ],
    hands: [
      [-0.38, 1.88, -0.2],
      [0.38, 1.88, -0.2],
    ],
    legs: {
      hips: [
        [-0.09, 0.93, 0],
        [0.09, 0.93, 0],
      ],
      knees: [
        [-0.1, 0.5, -0.02],
        [0.1, 0.5, -0.02],
      ],
      ankles: [
        [-0.1, 0.08, 0],
        [0.1, 0.08, 0],
      ],
      toes: [
        [-0.11, 0.02, -0.14],
        [0.11, 0.02, -0.14],
      ],
    },
  },
};

/** A hay bale `w` long, `h` high and `d` deep on the ground, with two twine bands round it. */
function hayBale(m: MeshData, x: number, y: number, z: number, w: number, h: number, d: number, color: Color, along: 'x' | 'z' = 'x') {
  const c = 0.06;
  const section = (at: number): Vec3[] => {
    const pts: [number, number][] = [
      [-d / 2 + c, -h / 2],
      [d / 2 - c, -h / 2],
      [d / 2, -h / 2 + c],
      [d / 2, h / 2 - c],
      [d / 2 - c, h / 2],
      [-d / 2 + c, h / 2],
      [-d / 2, h / 2 - c],
      [-d / 2, -h / 2 + c],
    ];
    return pts.map(([a, b]): Vec3 => (along === 'x' ? [x + at, y + h / 2 + b, z + a] : [x + a, y + h / 2 + b, z + at]));
  };
  m.tube([section(-w / 2), section(w / 2)], { bottom: shade(color, -0.22), top: shade(color, 0.1) });
  for (const f of [-0.27, 0.27]) {
    const grow = (p: Vec3): Vec3 => {
      const cy = y + h / 2;
      return along === 'x' ? [p[0], cy + (p[1] - cy) * 1.03, z + (p[2] - z) * 1.03] : [x + (p[0] - x) * 1.03, cy + (p[1] - cy) * 1.03, p[2]];
    };
    m.tube([section(w * f - 0.012).map(grow), section(w * f + 0.012).map(grow)], 0x8a6a2e, { caps: false });
  }
}

/** A posed yard skeleton facing -z: sitting on a hay bale, climbing out of the lawn, or standing. */
export function skeletonModel(pose: 'sitting' | 'climbing' | 'standing'): MeshData {
  const m = new MeshData();
  const p = poses[pose];
  const bone = (a: Vec3, b: Vec3, r: number) => m.cylinder(a, b, r, r * 0.85, 5, boneColor);
  const knob = (a: Vec3, r: number) => m.blob(a[0], a[1], a[2], r, r, r, shade(boneColor, -0.06), 4);
  // The torso's frame: up the spine, forward toward -z.
  const up = unit(sub(p.neck, p.pelvis));
  const right = unit(cross(up, [0, 0, -1]));
  const fwd = cross(right, up);
  const frame = (o: Vec3, x: number, y: number, z: number): Vec3 => add(o, add(add(scale(right, x), scale(up, y)), scale(fwd, -z)));
  // Spine, collarbones, ribs (loops round the spine) and the pelvis's bowl.
  bone(p.pelvis, p.neck, 0.018);
  bone(p.shoulders[0], frame(p.neck, 0, -0.03, -0.02), 0.014);
  bone(p.shoulders[1], frame(p.neck, 0, -0.03, -0.02), 0.014);
  const ribs: [number, number][] = [
    [0.86, 0.085],
    [0.72, 0.115],
    [0.58, 0.13],
    [0.44, 0.125],
  ];
  const torsoL = Math.hypot(...sub(p.neck, p.pelvis));
  for (const [f, w] of ribs) {
    const loop = Array.from({ length: 9 }, (_, i) => {
      const a = (TAU * (i % 8)) / 8;
      // Lower at the front, where ribs meet the breastbone.
      return frame(p.pelvis, Math.cos(a) * w, torsoL * f - 0.03 * Math.max(0, -Math.sin(a)), -0.06 - Math.sin(a) * w * 0.75);
    });
    pathTube(m, loop, loop.map(() => 0.011), 3, boneColor, { ref: up, caps: false });
  }
  m.cylinder(frame(p.pelvis, 0, torsoL * 0.44, -0.06 - 0.13 * 0.75), frame(p.pelvis, 0, torsoL * 0.86, -0.06 - 0.085 * 0.75), 0.014, 0.012, 4, boneColor);
  m.tube(
    [
      [-0.06, 0.07, 0.05],
      [0.02, 0.13, 0.07],
      [0.06, 0.12, 0.065],
    ].map(([y, rx, rz]) => Array.from({ length: 8 }, (_, i) => frame(p.pelvis, Math.sin((TAU * i) / 8) * rx, y, Math.cos((TAU * i) / 8) * rz))),
    { bottom: shade(boneColor, -0.15), top: boneColor },
    { caps: false },
  );
  // Arms and hands.
  for (const k of [0, 1]) {
    bone(p.shoulders[k], p.elbows[k], 0.018);
    bone(p.elbows[k], p.hands[k], 0.015);
    knob(p.elbows[k], 0.024);
    const along = unit(sub(p.hands[k], p.elbows[k]));
    m.cylinder(p.hands[k], add(p.hands[k], scale(along, 0.1)), 0.032, 0.018, 4, boneColor);
  }
  if (p.legs) {
    const l = p.legs;
    for (const k of [0, 1]) {
      bone(l.hips[k], l.knees[k], 0.022);
      bone(l.knees[k], l.ankles[k], 0.018);
      knob(l.knees[k], 0.03);
      m.cylinder(l.ankles[k], l.toes[k], 0.03, 0.022, 4, boneColor);
    }
  }
  // The skull, cocked.
  const skull = skullModel();
  const [tiltP, tiltN] = turn('z', p.tilt);
  const [turnP, turnN] = turn('y', p.turn, p.skull);
  m.append(skull, (q) => turnP(tiltP(q)), (n) => turnN(tiltN(n)));
  if (pose === 'sitting') hayBale(m, 0, 0, 0.05, 0.95, 0.46, 0.5, 0xd8b456);
  if (pose === 'climbing') {
    // A mound of dug-up dirt round the waist, and clods.
    lathe(
      m,
      [
        { y: -0.02, rx: 0.55, rz: 0.48, cz: 0.04 },
        { y: 0.1, rx: 0.36, rz: 0.32, cz: 0.04 },
        { y: 0.16, rx: 0.2, rz: 0.17, cz: 0.04 },
      ],
      10,
      { bottom: 0x3a2a1c, top: 0x5a4430 },
      { caps: true, wave: (i, row) => (row === 1 ? 0.03 * Math.sin(i * 2.3) : 0) },
    );
    for (const [x, z, r] of [
      [-0.5, -0.32, 0.06],
      [0.46, 0.3, 0.05],
      [0.2, -0.55, 0.045],
    ])
      m.lump(x, r * 0.6, z, r, r * 0.7, r, 0x4a3828);
  }
  return m;
}

// ---- Gravestones ----

/** A carved "RIP", `h` tall with its bottom left at (x, y), on a face at z looking toward -z. */
function rip(m: MeshData, x: number, y: number, h: number, z: number, color: Color) {
  const w = h * 0.2;
  const rect = (x0: number, y0: number, x1: number, y1: number) =>
    decal(
      m,
      [
        [x0, y0, z],
        [x1, y0, z],
        [x1, y1, z],
        [x0, y1, z],
      ],
      color,
      [0, y0, z + 1],
      3,
    );
  const bowl = (x0: number) => {
    rect(x0, y, x0 + w, y + h);
    rect(x0 + w, y + h - w, x0 + h * 0.5, y + h);
    rect(x0 + h * 0.5, y + h * 0.48, x0 + h * 0.5 + w, y + h);
    rect(x0 + w, y + h * 0.48, x0 + h * 0.5, y + h * 0.48 + w);
  };
  bowl(x);
  // R's leg.
  decal(
    m,
    [
      [x + h * 0.22, y + h * 0.48, z],
      [x + h * 0.22 + w, y + h * 0.48, z],
      [x + h * 0.72, y, z],
      [x + h * 0.72 - w, y, z],
    ],
    color,
    [0, y, z + 1],
    3,
  );
  rect(x + h * 0.95, y, x + h * 0.95 + w, y + h);
  bowl(x + h * 1.35);
}

/** A foam gravestone facing -z, rounded, a cross or an obelisk, with a carved RIP; `moss` (0-1) greens its foot. */
export function gravestoneModel(shape: 'rounded' | 'cross' | 'obelisk', moss = 0): MeshData {
  const m = new MeshData();
  const stone = shape === 'obelisk' ? 0x8e8a82 : shape === 'cross' ? 0x9a9690 : 0x868a90;
  const paint = { bottom: mix(shade(stone, -0.25), 0x4e6a32, 0.5 * moss), top: shade(stone, 0.1) };
  const carved = shade(stone, -0.5);
  if (shape === 'rounded') {
    const outline = (z: number): Vec3[] => {
      const pts: Vec3[] = [
        [-0.25, -0.06, z],
        [0.25, -0.06, z],
      ];
      for (let k = 0; k <= 6; k++) {
        const a = (Math.PI * k) / 6;
        pts.push([Math.cos(a) * 0.25, 0.48 + Math.sin(a) * 0.25, z]);
      }
      return pts;
    };
    m.tube([outline(-0.05), outline(0.05)], paint);
    // A raised rim round the face, carved letters inside.
    rip(m, -0.11, 0.38, 0.1, -0.052, carved);
    m.box(0, 0.08, -0.06, 0.36, 0.018, 0.012, shade(stone, -0.2));
  } else if (shape === 'cross') {
    m.box(0, 0.32, 0, 0.12, 0.8, 0.1, paint);
    m.box(0, 0.52, 0, 0.44, 0.12, 0.1, paint);
    m.box(0, -0.02, 0, 0.3, 0.12, 0.2, paint);
    rip(m, -0.105, 0.485, 0.075, -0.052, carved);
  } else {
    m.box(0, 0.02, 0, 0.36, 0.16, 0.36, paint);
    m.box(0, 0.48, 0, 0.24, 0.78, 0.24, paint, [0.62, 0.62]);
    m.box(0, 0.93, 0, 0.15, 0.13, 0.15, paint, [0.02, 0.02]);
    rip(m, -0.085, 0.3, 0.07, -0.111, carved);
  }
  return m;
}

// ---- Cobwebs ----

const webColor = 0xe4e4dc;

/** A cobweb fanned in a porch's corner, its top at the origin against the wall (z = 0), spreading down and to +x (left) or -x (right). */
function cornerWeb(sign: number): MeshData {
  const m = new MeshData();
  const n = 6,
    rings = [0.14, 0.27, 0.4, 0.53];
  // In a plane tilted out from the wall as it hangs.
  const at = (b: number, r: number): Vec3 => {
    const x = sign * Math.sin(b) * r,
      y = -Math.cos(b) * r;
    return [x, y, -0.02 + y * 0.28];
  };
  const normal: Vec3 = [0, -0.27, -0.96];
  const beta = (k: number) => ((Math.PI / 2) * k) / (n - 1);
  const length = (k: number) => 0.62 + 0.09 * Math.sin(k * 2.1);
  for (let k = 0; k < n; k++) strand(m, [0, 0, -0.02], at(beta(k), length(k)), 0.007, webColor, normal);
  for (const r of rings)
    for (let k = 0; k < n - 1; k++) {
      // Each ring sags toward the corner between the radials.
      strand(m, at(beta(k), r), at(beta(k + 1), r * 0.98), 0.005, webColor, normal);
    }
  // A spider hanging from it on a thread.
  const sx = sign * 0.22;
  strand(m, at(beta(2), 0.4), [sx, -0.72, -0.24], 0.004, webColor, normal);
  m.blob(sx, -0.74, -0.24, 0.022, 0.02, 0.022, 0x141414, 4);
  m.blob(sx, -0.79, -0.245, 0.032, 0.034, 0.03, 0x1a1a1a, 4);
  return m;
}

/** A cobweb draped over a low bush, half a meter high. */
function bushWeb(): MeshData {
  const m = new MeshData();
  m.lump(-0.08, 0.26, 0.04, 0.42, 0.3, 0.38, { bottom: 0x2f4422, top: 0x4c6a34 });
  m.lump(0.16, 0.22, -0.06, 0.3, 0.26, 0.3, { bottom: 0x34482a, top: 0x587838 });
  const dome = (a: number, e: number): Vec3 => [Math.cos(a) * Math.cos(e) * 0.5, 0.04 + Math.sin(e) * 0.5, Math.sin(a) * Math.cos(e) * 0.46];
  const out = (p: Vec3): Vec3 => unit([p[0], p[1] - 0.04, p[2]]);
  for (let k = 0; k < 5; k++) {
    const a = (TAU * k) / 5 + 0.3;
    for (let j = 0; j < 4; j++) {
      const p = dome(a, (Math.PI / 2) * (j / 4)),
        q = dome(a, (Math.PI / 2) * ((j + 1) / 4) * 0.98);
      strand(m, p, q, 0.006, webColor, out(p));
    }
  }
  for (const e of [0.35, 0.8])
    for (let k = 0; k < 6; k++) {
      const p = dome((TAU * k) / 6, e),
        q = dome((TAU * (k + 0.9)) / 6, e);
      strand(m, p, q, 0.005, webColor, out(p));
    }
  return m;
}

/** A cobweb: in a porch's left or right corner (see `cornerWeb`), or over a bush. */
export function cobwebModel(kind: 'cornerLeft' | 'cornerRight' | 'bush'): MeshData {
  return kind === 'bush' ? bushWeb() : cornerWeb(kind === 'cornerLeft' ? 1 : -1);
}

// ---- Porch string lights ----

const lightColors = [0xff7a18, 0xa840ff, 0xff9422];
/**
 * The bulbs of a porch's string of lights, hung along the front edge of the porch roof
 * (src/world/building-mesh.ts: 1.2 m out, 2.45 m up, 2 m wide), sagging, with a drop at each end.
 * The origin is on the ground under the middle of that edge.
 */
function porchBulbs(): Vec3[] {
  const out: Vec3[] = [];
  for (let k = 0; k <= 8; k++) {
    const u = -1 + (2 * k) / 8;
    const sag = 0.09 * Math.sin(Math.PI * ((k % 4) / 4));
    out.push([u, 2.4 - sag, 0]);
  }
  for (const side of [-1, 1]) for (let k = 1; k <= 2; k++) out.push([side * 1.0, 2.4 - k * 0.5, 0]);
  return out;
}

/** A porch's string of orange and purple lights: the wire and sockets, the bulbs lit, and their halos (see `porchBulbs`). */
export function porchLightsModel(): { body: MeshData; glow: MeshData; halos: MeshData } {
  const body = new MeshData(),
    glow = new MeshData(),
    halos = new MeshData();
  const bulbs = porchBulbs();
  bulbs.forEach((b, i) => {
    const color = lightColors[i % lightColors.length];
    // A pointed bulb under its socket.
    glow.cone([b[0], b[1] - 0.03, b[2]], [b[0], b[1] - 0.1, b[2]], 0.028, 4, color);
    glow.cone([b[0], b[1] - 0.03, b[2]], [b[0], b[1], b[2]], 0.028, 4, color, false);
    bulbGlow(halos, b[0], b[1] - 0.05, b[2] - 0.03, 0.4, color, 1, 0, false, 0.8);
  });
  for (let i = 1; i < 9; i++) body.cylinder(bulbs[i - 1], bulbs[i], 0.005, 0.005, 3, 0x1a1a1a);
  for (const end of [0, 8]) body.cylinder(bulbs[end], [bulbs[end][0], 1.4, 0], 0.005, 0.005, 3, 0x1a1a1a);
  return { body, glow, halos };
}

// ---- Depot Plaza ----

/** A bundle of corn stalks tied round a post at (x, z). */
function cornShock(m: MeshData, x: number, z: number, seed: number) {
  const tan = 0xc8a862;
  for (let k = 0; k < 9; k++) {
    const a = (TAU * k) / 9 + seed;
    const lean = 0.18 + 0.06 * Math.sin(k * 1.7 + seed);
    const base: Vec3 = [x + Math.cos(a) * 0.28, 0, z + Math.sin(a) * 0.28];
    const tie: Vec3 = [x + Math.cos(a) * 0.12, 1.0, z + Math.sin(a) * 0.12];
    const top: Vec3 = [x + Math.cos(a) * lean * 2.2, 2.1 + 0.15 * Math.sin(k), z + Math.sin(a) * lean * 2.2];
    m.cylinder(base, tie, 0.025, 0.02, 3, shade(tan, -0.15));
    m.cylinder(tie, top, 0.02, 0.006, 3, tan);
    // A dry leaf drooping off each stalk.
    const leafAt = lerp(tie, top, 0.35);
    const tip: Vec3 = [leafAt[0] + Math.cos(a + 0.6) * 0.45, leafAt[1] - 0.25, leafAt[2] + Math.sin(a + 0.6) * 0.45];
    strand(m, leafAt, tip, 0.06, shade(tan, 0.08), [0, 1, 0]);
  }
  m.cylinder([x, 0.95, z], [x, 1.05, z], 0.19, 0.19, 8, 0x8a6a2e);
}

/** A scarecrow on a pole at (x, z), facing -z: burlap head, straw hat, plaid shirt, jeans and straw at the cuffs. */
function scarecrow(m: MeshData, x: number, z: number) {
  const s = new MeshData();
  s.box(0, 0.95, 0.08, 0.08, 1.9, 0.08, 0x6a4a2a);
  s.box(0, 1.42, 0.08, 1.3, 0.07, 0.07, 0x6a4a2a);
  // Shirt and sleeves.
  lathe(
    s,
    [
      { y: 0.92, rx: 0.22, rz: 0.14 },
      { y: 1.2, rx: 0.21, rz: 0.13 },
      { y: 1.46, rx: 0.24, rz: 0.15 },
      { y: 1.52, rx: 0.1, rz: 0.08 },
    ],
    8,
    (_, side) => (side % 2 ? 0xb03a2a : 0x7a2018),
  );
  for (const side of [-1, 1]) {
    pathTube(s, [[side * 0.2, 1.43, 0.0], [side * 0.62, 1.43, 0.0]], [0.09, 0.075], 6, (_, i) => (i % 2 ? 0xb03a2a : 0x7a2018), { ref: [0, 1, 0] });
    s.cone([side * 0.6, 1.43, 0], [side * 0.74, 1.38, 0], 0.06, 5, 0xe0c060);
    // Jeans hanging, and straw out of the cuffs.
    pathTube(s, [[side * 0.1, 0.94, 0], [side * 0.12, 0.62, -0.02], [side * 0.13, 0.42, 0.0]], [0.09, 0.085, 0.08], 6, 0x3d5a80, { ref: [1, 0, 0] });
    s.cone([side * 0.13, 0.44, 0], [side * 0.14, 0.3, -0.02], 0.065, 5, 0xe0c060);
  }
  s.box(0.09, 1.1, -0.15, 0.1, 0.1, 0.01, 0xd8b048);
  // The head: a stuffed sack tied at the neck, with a stitched face.
  lathe(
    s,
    [
      { y: 1.5, rx: 0.06 },
      { y: 1.58, rx: 0.14, rz: 0.13 },
      { y: 1.72, rx: 0.16, rz: 0.15 },
      { y: 1.84, rx: 0.13, rz: 0.12 },
      { y: 1.9, rx: 0.04 },
    ],
    8,
    { bottom: 0xa08458, top: 0xc8aa76 },
  );
  const face: LatheRow[] = [
    { y: 1.58, rx: 0.14, rz: 0.13 },
    { y: 1.72, rx: 0.16, rz: 0.15 },
    { y: 1.84, rx: 0.13, rz: 0.12 },
  ];
  for (const side of [-1, 1]) decal(s, [frontOf(face, side * 0.09, 1.74, 0.006), frontOf(face, side * 0.03, 1.74, 0.006), frontOf(face, side * 0.06, 1.79, 0.006)], 0x2a1c12, [0, 1.72, 0], 2);
  for (let k = 0; k < 5; k++) {
    const x0 = -0.08 + k * 0.035;
    decal(s, [frontOf(face, x0, 1.64 - 0.01 * Math.sin(k), 0.006), frontOf(face, x0 + 0.025, 1.64 - 0.01 * Math.sin(k + 1), 0.006), frontOf(face, x0 + 0.025, 1.655, 0.006), frontOf(face, x0, 1.655, 0.006)], 0x2a1c12, [0, 1.64, 0], 2);
  }
  // Straw hat.
  s.cylinder([0, 1.86, 0], [0, 1.88, 0], 0.32, 0.3, 10, 0xd8b860);
  s.cylinder([0, 1.88, 0], [0, 2.02, 0], 0.15, 0.12, 8, 0xd0ae58);
  s.cylinder([0, 1.88, 0], [0, 1.92, 0], 0.152, 0.15, 8, 0x8a2a1c);
  s.smooth(40);
  m.append(s, (p) => [p[0] + x, p[1], p[2] + z]);
}

/** A raked pile of fallen leaves at (x, z). */
function leafPile(m: MeshData, x: number, z: number, r: number, seed: number) {
  const colors = [0xc8501c, 0xd88a22, 0x9a3a1a, 0xb86a2a];
  for (let k = 0; k < 3; k++) {
    const a = seed + k * 2.1;
    m.lump(x + Math.cos(a) * r * 0.35, r * 0.22, z + Math.sin(a) * r * 0.35, r * (0.7 - k * 0.1), r * 0.3, r * (0.62 - k * 0.08), colors[(k + Math.round(seed)) % colors.length]);
  }
}

/** A blue first-prize ribbon rosette facing -z at (x, y, z). */
function rosette(m: MeshData, x: number, y: number, z: number) {
  const n = 12;
  const ring = Array.from({ length: n }, (_, i): Vec3 => {
    const a = (TAU * i) / n;
    const r = i % 2 ? 0.11 : 0.14;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r, z];
  });
  for (let i = 0; i < n; i++) decal(m, [[x, y, z - 0.004], ring[i], ring[(i + 1) % n]], 0x1f4fb8, [x, y, z + 1], 3);
  decal(m, oval(x, y, 0.1, 0.1, 8).map(([px, py]): Vec3 => [px, py, z - 0.008]), 0xe8c440, [x, y, z + 1], 4);
  for (const side of [-1, 1])
    decal(
      m,
      [
        [x + side * 0.02, y - 0.08, z - 0.002],
        [x + side * 0.08, y - 0.08, z - 0.002],
        [x + side * 0.12, y - 0.32, z - 0.002],
        [x + side * 0.06, y - 0.28, z - 0.002],
      ],
      0x2a5ad0,
      [x, y, z + 1],
      3,
    );
}

/** The four posts the string lights hang from, at (±x, ±z) round the display. */
export const depotPosts: [number, number][] = [
  [-4.6, -3.2],
  [4.6, -3.2],
  [4.6, 4.4],
  [-4.6, 4.4],
];

/**
 * The Depot Plaza harvest display, facing -z (specs/52-autumn.md#depot-plaza-harvest-display):
 * a stepped hay bale pyramid, a 2 m prize pumpkin with a blue ribbon on a pallet, corn shocks
 * at the light posts, a scarecrow, leaf piles, string lights overhead and lit jack-o'-lanterns
 * along the bales' steps. `glow` and `halos` are lit from dusk.
 */
export function depotHarvestModel(): { body: MeshData; glow: MeshData; halos: MeshData } {
  const body = new MeshData(),
    glow = new MeshData(),
    halos = new MeshData();
  const hay = [0xd8b456, 0xceaa4c, 0xe0bc60];
  // The bales: three steps up behind the prize pumpkin.
  const tiers: [number, number, number][] = [
    [5, 1.6, 0],
    [4, 2.15, 0.5],
    [3, 2.7, 1.0],
  ];
  tiers.forEach(([count, z, y], t) => {
    for (let k = 0; k < count; k++) hayBale(body, (k - (count - 1) / 2) * 1.0, y, z, 0.96, 0.5, 0.55, hay[(k + t) % 3]);
  });
  // Flanking bales with pumpkins and gourds.
  for (const side of [-1, 1]) hayBale(body, side * 3.0, 0, -0.4, 0.96, 0.5, 0.55, hay[1], 'z');
  // The prize pumpkin on its pallet.
  body.box(0, 0.07, -0.2, 2.2, 0.14, 2.2, 0x9a7a52);
  for (let k = -2; k <= 2; k++) body.box(k * 0.48, 0.15, -0.2, 0.3, 0.03, 2.2, 0xb08c5e);
  const R = 1.0,
    H = 1.3;
  const prize = new MeshData();
  pumpkinBody(prize, R, H, 10, 0xe8902e, [0, 0.16, -0.2], true, 0.09);
  pathTube(
    prize,
    [
      [0, 0.16 + H * 0.86, -0.2],
      [0.04, 0.16 + H + 0.1, -0.2],
      [0.16, 0.16 + H + 0.2, -0.16],
      [0.3, 0.16 + H + 0.2, -0.1],
    ],
    [0.12, 0.1, 0.08, 0.06],
    6,
    { bottom: 0x5a6a2e, top: 0x8a7a44 },
  );
  prize.smooth();
  body.append(prize);
  rosette(body, 0.42, 0.16 + H * 0.5, -0.2 - R * 0.93);
  // Small pumpkins and gourds round the pallet and on the flanking bales.
  const smalls: [number, number, number, number][] = [
    [-1.4, 0, -1.4, 0.2],
    [1.35, 0, -1.3, 0.24],
    [-3.0, 0.5, -0.6, 0.18],
    [3.1, 0.5, -0.2, 0.2],
    [-1.2, 0, 1.0, 0.16],
  ];
  smalls.forEach(([x, y, z, r], i) => {
    const s = new MeshData();
    pumpkinBody(s, r, r * 1.5, 8, i % 2 ? 0xe8781e : 0xf0c050, [x, y, z]);
    stem(s, r, [x, y + r * 1.35, z], i % 2 ? 1 : -1);
    body.append(s.smooth());
  });
  // Lit jack-o'-lanterns along the bales' steps, and in front.
  const lanterns: [number, number, number, number, number][] = [
    [-2.1, 0.5, 1.45, 1, 0],
    [2.1, 0.5, 1.45, 1.2, 1],
    [-1.55, 1.0, 2.0, 1, 2],
    [1.55, 1.0, 2.0, 0.85, 3],
    [-1.0, 1.5, 2.55, 0.85, 0],
    [1.0, 1.5, 2.55, 1, 2],
    [-0.8, 0, -1.75, 1.3, 1],
    [0.85, 0, -1.8, 1.1, 3],
    [-3.0, 0.5, -0.95, 0.9, 2],
    [3.0, 0.5, -0.95, 1, 0],
  ];
  for (const [x, y, z, k, face] of lanterns) {
    const lantern = jackOLanternModel(face);
    const place = (p: Vec3): Vec3 => [x + p[0] * k, y + p[1] * k, z + p[2] * k];
    body.append(lantern.body, place);
    glow.append(lantern.glow, place);
    bulbGlow(halos, x, y + 0.13 * k, z - 0.2 * k, 0.45 * k, 0xff8a2a, 1, 0, false, 0.7);
  }
  // Posts with corn shocks, and string lights overhead between them and across.
  for (const [i, [x, z]] of depotPosts.entries()) {
    body.box(x, 1.9, z, 0.14, 3.8, 0.14, 0x5a4028);
    cornShock(body, x, z, i * 0.7);
  }
  const top = 3.7;
  const strings: [number, number][] = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [0, 2],
    [1, 3],
  ];
  let n = 0;
  for (const [a, b] of strings) {
    const p: Vec3 = [depotPosts[a][0], top, depotPosts[a][1]],
      q: Vec3 = [depotPosts[b][0], top, depotPosts[b][1]];
    const length = Math.hypot(q[0] - p[0], q[2] - p[2]);
    const count = Math.round(length / 0.7);
    const sag = 0.06 * length;
    const at = (t: number): Vec3 => [p[0] + (q[0] - p[0]) * t, top - sag * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t];
    for (let k = 0; k < 6; k++) body.cylinder(at(k / 6), at((k + 1) / 6), 0.008, 0.008, 3, 0x1a1a1a);
    for (let k = 1; k < count; k++, n++) {
      const c = at(k / count);
      const color = n % 3 === 2 ? 0xffc864 : 0xff7a18;
      glow.box(c[0], c[1] - 0.05, c[2], 0.07, 0.1, 0.07, color, [0.6, 0.6]);
      // A disc in the string's own upright plane, as the eaves' lights (seen face on from either side).
      bulbGlow(halos, c[0], c[1] - 0.05, c[2], 0.32, color, (q[0] - p[0]) / length, (q[2] - p[2]) / length, false, 0.75);
    }
  }
  scarecrow(body, -3.4, 1.6);
  leafPile(body, 3.4, 1.5, 0.9, 0.4);
  leafPile(body, -2.6, -2.2, 0.7, 2.2);
  leafPile(body, 2.2, -2.6, 0.6, 4.1);
  return { body, glow, halos };
}

// ---- The props' keys, as the placements name them (src/gameplay/halloween-decor.ts) ----

const models = new Map<string, { body: MeshData; glow: MeshData | null; halo: MeshData | null; pool: MeshData | null }>();

/** A prop's meshes by key: its body, and what's lit from dusk (its glow, a halo, a pool of light), if anything. */
export function halloweenPropMeshes(key: string) {
  let entry = models.get(key);
  if (entry) return entry;
  const [kind, a, b] = key.split('-');
  if (kind === 'jack') {
    const j = jackOLanternModel(Number(a));
    entry = { body: j.body, glow: j.glow, halo: lanternHaloModel(), pool: lanternPoolModel() };
  } else if (kind === 'inflatable') entry = { body: inflatableModel(a as 'ghost' | 'pumpkin' | 'cat'), glow: null, halo: null, pool: null };
  else if (kind === 'skeleton') entry = { body: skeletonModel(a as 'sitting' | 'climbing'), glow: null, halo: null, pool: null };
  else if (kind === 'grave') entry = { body: gravestoneModel(a as 'rounded' | 'cross' | 'obelisk', Number(b)), glow: null, halo: null, pool: null };
  else if (kind === 'web') entry = { body: cobwebModel(a as 'cornerLeft' | 'cornerRight' | 'bush'), glow: null, halo: null, pool: null };
  else if (kind === 'lights') {
    const l = porchLightsModel();
    entry = { body: l.body, glow: l.glow, halo: l.halos, pool: null };
  } else throw new Error(`No Halloween prop ${key}`);
  models.set(key, entry);
  return entry;
}

/** A prop's body mesh by key (see `halloweenPropMeshes`). */
export function halloweenPropModel(key: string): MeshData {
  return halloweenPropMeshes(key).body;
}
