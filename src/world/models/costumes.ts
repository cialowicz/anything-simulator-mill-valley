// Halloween costumes and candy bags (specs/52-autumn.md#costumes, and #r4--halloween-night "The
// models, remade"): each costume is a layer over a person's usual look, built on the joints the
// people already have, in three colorways (`PersonLook.colorway`). The clothes' colors and
// painted bones go through the skinned shell; the sheet, tunic, robe, hats, capes, ears and tail
// are lofted shapes riding the chest, hips and head; the candy bag hangs from the right hand.
import { MeshData, mix, orientToward, shade, type Color, type Vec3 } from '../lowpoly';
import type { Body, CoverCut } from './body-shell';
import type { PersonLook } from './types';
import { faceShapes, lathe, pathTube, type LatheRow } from './lofts';

/** How many colorways each costume comes in. */
export const costumeColorways = 3;

const TAU = Math.PI * 2;

type Costume = NonNullable<PersonLook['costume']>;

/** The colorway, 0-2 (it comes from a trick-or-treater's seed). */
const way = (look: PersonLook) => Math.abs(Math.round(look.colorway ?? 0)) % costumeColorways;

const palette = {
  ghost: [0xf8f8fa, 0xf6eedc, 0xeaf0fa],
  pumpkin: [
    { body: 0xf07a1a, leaf: 0x3d6b2a },
    { body: 0xdc561c, leaf: 0x1d1d20 },
    { body: 0xf2a838, leaf: 0x5a3a22 },
  ],
  skeleton: [
    { suit: 0x141418, bone: 0xf2efe6 },
    { suit: 0x141418, bone: 0xb8f060 },
    { suit: 0x2c2a34, bone: 0xf0e2c0 },
  ],
  witch: [
    { robe: 0x18161e, hat: 0x18161e, band: 0xf07a1a, stripe: 0xf07a1a, face: null },
    { robe: 0x5a2a7a, hat: 0x18161e, band: 0x4ca83a, stripe: 0x7a3aa8, face: null },
    { robe: 0x2f5a3a, hat: 0x4a2466, band: 0xf07a1a, stripe: 0x3d8a4a, face: 0x8fc46a },
  ],
  cat: [
    { fur: 0x18181e, ear: 0xe89aa8, tip: null },
    { fur: 0x18181e, ear: 0xe89aa8, tip: 0xf2f0ea },
    { fur: 0x6a6872, ear: 0xe8a0b0, tip: null },
  ],
  vampire: [
    { cape: 0x121216, lining: 0xb01c28 },
    { cape: 0x121216, lining: 0x6a2a9a },
    { cape: 0x5a1620, lining: 0x121216 },
  ],
  superhero: [
    { suit: 0x2563c8, cape: 0xd82c24, emblem: 0xf2c430, mask: 0xd82c24 },
    { suit: 0xd02a2a, cape: 0xe8b830, emblem: 0xf4f2ea, mask: 0x18181c },
    { suit: 0x2f9a4a, cape: 0x6a2a9a, emblem: 0xf2c430, mask: 0x6a2a9a },
  ],
};

/**
 * The look under a costume: its clothes recolored (long sleeves, pants), hats and backpacks
 * off, a ghost's hair gone under the sheet, face paint where it has some.
 */
export function costumeLook(look: PersonLook): PersonLook {
  const c = look.costume;
  if (!c || c === 'none') return look;
  const k = way(look);
  // Hats come off for the costume's own (and a cap's brim would poke through a sheet or hat).
  const hair: PersonLook['hairStyle'] = ['cap', 'beanie', 'sunhat'].includes(look.hairStyle) ? (c === 'witch' ? 'long' : 'short') : look.hairStyle;
  // Just the hat (a parent's witch hat or cat ears): their own clothes, their own hat off.
  if (look.hatOnly) return c === 'witch' || c === 'cat' ? { ...look, hairStyle: hair } : look;
  const base: PersonLook = { ...look, hairStyle: hair, top: 'long', bottom: 'pants', bag: 'none', camo: 'none', helmet: 'none', nvg: 'none' };
  switch (c) {
    case 'ghost':
      return { ...base, hairStyle: 'bald', glasses: 'none', beard: 'none', shirt: palette.ghost[k], pants: 0x5a5a62 };
    case 'pumpkin': {
      const p = palette.pumpkin[k];
      return { ...base, shirt: p.leaf, pants: p.leaf, shoes: k === 1 ? 0x1d1d20 : 0x2a2a2a };
    }
    case 'skeleton': {
      const p = palette.skeleton[k];
      return { ...base, shirt: p.suit, pants: p.suit, shoes: 0x18181a, skin: 0xeeeae2 };
    }
    case 'witch': {
      const p = palette.witch[k];
      return { ...base, shirt: p.robe, pants: 0x18161e, shoes: 0x18161e, ...(p.face ? { skin: p.face } : {}) };
    }
    case 'cat': {
      const p = palette.cat[k];
      return { ...base, shirt: p.fur, pants: p.fur, shoes: p.fur };
    }
    case 'vampire':
      return { ...base, top: 'jacket', jacket: 0x121216, shirt: 0xf0ece4, pants: 0x121216, shoes: 0x121216, hairStyle: 'short', hair: 0x15131a, skin: mix(look.skin, 0xf2eef0, 0.6), beard: 'none' };
    case 'superhero': {
      const p = palette.superhero[k];
      return { ...base, shirt: p.suit, pants: p.suit, shoes: p.cape };
    }
  }
  return base;
}

/** Paint for the skinned shell's bands under a costume: the skeleton's bones, the witch's stockings, the ghost's sleeves. Undefined leaves the usual color. */
export interface ShellPaint {
  torso?: (band: number, at: Vec3) => Color | undefined;
  arm?: (band: number, at: Vec3) => Color | undefined;
  leg?: (band: number, at: Vec3) => Color | undefined;
}

export function costumeShellPaint(look: PersonLook, b: Body): ShellPaint {
  if (look.hatOnly) return {};
  const c = look.costume;
  const k = way(look);
  if (c === 'ghost') return { arm: () => palette.ghost[k] };
  if (c === 'witch') {
    const stripe = palette.witch[k].stripe;
    // Striped stockings below the knee.
    return { leg: (band) => (band >= 5 ? (band % 2 ? stripe : 0x18161e) : undefined) };
  }
  if (c !== 'skeleton') return {};
  const bone = palette.skeleton[k].bone;
  // Bones down the front of each limb, dark at the joints; the hips' two blades.
  const front = (at: Vec3, r: number) => at[2] < -r * 0.7;
  return {
    arm: (band, at) => ((band >= 1 && band <= 4) || band >= 7 ? (front(at, b.armR) ? bone : undefined) : undefined),
    leg: (band, at) => (band >= 1 && band !== 5 && front(at, b.legW * 0.4) ? bone : undefined),
    torso: (band, at) => (band >= 1 && band <= 2 && at[2] < 0 && Math.abs(at[0]) > b.hipHalf * 0.35 ? bone : undefined),
  };
}

/** What a costume needs from the body it's built on (`bodyModel`): its parts, and the head's shape and painting. */
export interface CostumeKit {
  look: PersonLook;
  b: Body;
  torso: MeshData;
  chest: MeshData;
  head: MeshData;
  /** A flat mark bent onto the face: middle (x, y), size, how far proud, color and depth layer. */
  decal: (x: number, y: number, w: number, h: number, proud: number, color: Color, layer: number) => void;
  /** A cover lofted over the skull (hair, a hat), `over` proud of it. */
  hatShell: (over: number, cut: CoverCut, color: Color) => void;
  /** Height in the head's frame for a share of the face from the chin, the face's surface there, and its ring. */
  yAt: (u: number) => number;
  faceZ: (u: number, x: number) => number;
  ring: (u: number) => [number, number, number];
  widen: number;
}

/** A polygon at depth z in the xy plane, facing -z. */
function front(m: MeshData, points: [number, number][], z: number, color: Color, layer = 2) {
  const p = points.map(([x, y]): Vec3 => [x, y, z]);
  m.polygon(orientToward(p, [p[0][0], p[0][1], z - 1]), color, layer);
}

/**
 * A cape hanging from the shoulders down the back to above the knees, in the chest's frame:
 * folded, flaring at the hem, `outside` on its back and `lining` toward the body, with a stand-up
 * collar if asked. The hero suits wear the same cape (src/world/models/suits.ts).
 */
export function capeModel(b: Body, outside: Color, lining: Color, collar = false): MeshData {
  const m = new MeshData();
  const { s, chestH, waist, thighL, shoulderHalf, depth, neckR } = b;
  const D = depth / 2;
  const N = 7;
  const t = 0.012 * s;
  /** A loft through rows of [height, half-width, half-depth, sweep (rad each side of the back), folds]. */
  const loft = (rows: [number, number, number, number, number][]) => {
    const rings = rows.map(([y, rx, rz, th, fold]) => {
      const outer: Vec3[] = [],
        inner: Vec3[] = [];
      for (let j = 0; j < N; j++) {
        const f = -th + (2 * th * j) / (N - 1);
        const k = 1 + fold * 0.08 * Math.sin(f * 5 + 0.6);
        outer.push([rx * Math.sin(f) * k, y, rz * Math.cos(f) * k]);
        inner.push([(rx - t) * Math.sin(f) * k, y, (rz - t) * Math.cos(f) * k]);
      }
      return { outer, inner };
    });
    const side = (i: number) => (i >= N && i <= 2 * N - 2 ? lining : outside);
    m.tube(
      rings.map((r) => [...r.outer, ...r.inner.slice().reverse()]),
      (_, i) => ({ bottom: shade(side(i), -0.25), top: shade(side(i), 0.06) }),
      { caps: false },
    );
    // Its top and hem edges.
    for (const [r, up] of [
      [rings[0], 1],
      [rings[rings.length - 1], -1],
    ] as const)
      for (let j = 0; j < N - 1; j++) {
        const quad = [r.outer[j], r.outer[j + 1], r.inner[j + 1], r.inner[j]];
        m.polygon(orientToward(quad, [quad[0][0], quad[0][1] + up, quad[0][2]]), outside);
      }
  };
  loft([
    [chestH + 0.02 * s, shoulderHalf * 1.0, D * 1.15, 1.25, 0],
    [chestH - 0.08 * s, shoulderHalf * 1.08, D * 1.3, 1.3, 0.2],
    [0, shoulderHalf * 1.22, D * 1.6, 1.25, 0.6],
    [-waist - thighL * 0.7, shoulderHalf * 1.45, D * 2.1, 1.2, 1],
  ]);
  if (collar)
    loft([
      [chestH + 0.0 * s, neckR * 2.0, neckR * 1.9, 1.7, 0],
      [chestH + 0.15 * s, neckR * 3.3, neckR * 2.6, 1.85, 0.3],
    ]);
  return m.smooth(40);
}

/** Dresses the body in its costume's shapes (the clothes' colors come from `costumeLook`). */
export function dressCostume(kit: CostumeKit) {
  const { look, b, torso, chest, head, decal, hatShell, yAt, faceZ, ring, widen } = kit;
  const c: Costume = look.costume ?? 'none';
  const k = way(look);
  // Just the hat: a witch's hat or a cat's ears, nothing else.
  const hatOnly = Boolean(look.hatOnly);
  if (hatOnly && c !== 'witch' && c !== 'cat') return;
  const { s, hipY, shoulderY, waist, chestH, shoulderHalf, depth, neckR, rx, rz, cy, chin, face, H, shoeH, shinL, hairCap } = b;
  const D = depth / 2;
  /** Body heights to the chest's frame. */
  const cy0 = hipY + waist;
  const eye = (b.child ? 0.06 : 0.05) * s;

  if (c === 'ghost') {
    // A bell-shaped sheet from over the head to the shins, hiding the arms, with two eye holes.
    const sheet = palette.ghost[k];
    const rows: LatheRow[] = [
      { y: H + 0.03 * s, rx: 0.012, rz: 0.012, cz: 0.01 },
      { y: H - 0.005, rx: rx * 0.95 + 0.02 * s, rz: rz * 0.85 + 0.02 * s, cz: 0.01 },
      { y: shoulderY + cy + 0.03 * s, rx: rx * 1.28 + 0.02 * s, rz: rz * 1.15 + 0.02 * s, cz: 0.005 },
      { y: shoulderY + chin + 0.01 * s, rx: rx * 1.22 + 0.02 * s, rz: rz * 1.15, cz: 0 },
      { y: shoulderY - 0.02 * s, rx: shoulderHalf * 1.2, rz: depth * 0.64, cz: 0 },
      { y: shoulderY - 0.16 * s, rx: shoulderHalf * 1.4, rz: depth * 0.8, cz: 0 },
      { y: hipY, rx: shoulderHalf * 1.56, rz: depth * 1.12, cz: 0.01 },
      { y: shoeH + shinL * 0.45, rx: shoulderHalf * 1.78, rz: depth * 1.2, cz: 0.02 },
    ].map((r) => ({ ...r, y: r.y - cy0 }));
    const m = new MeshData();
    lathe(m, rows, 14, { bottom: shade(sheet, -0.07), top: sheet }, {
      caps: false,
      radial: (i, row) => 1 + (row >= 5 ? 0.05 * (row - 4) * Math.cos((TAU * 4 * i) / 14 + row) : 0),
      wave: (i, row) => (row === rows.length - 1 ? 0.03 * s * Math.sin((TAU * 7 * i) / 14) : 0),
    });
    chest.append(m.smooth());
    // Eye holes, on the sheet over the eyes.
    const ey = shoulderY + cy + 0.01 * s - cy0;
    const r = rows[2];
    for (const side of [-1, 1]) {
      const x = side * rx * 0.42;
      const z = r.cz! - r.rz! * Math.sqrt(Math.max(0, 1 - (x / r.rx) ** 2)) - 0.004;
      const pts = Array.from({ length: 8 }, (_, i): [number, number] => [x + Math.cos((TAU * i) / 8) * 0.024 * s, ey + Math.sin((TAU * i) / 8) * 0.034 * s]);
      front(chest, pts, z, 0x101014, 3);
    }
  } else if (c === 'pumpkin') {
    // A round, ribbed tunic with a jack-o'-lantern face, and a green stem cap.
    const p = palette.pumpkin[k];
    const mid = (shoulderY + hipY) / 2 - 0.02 * s;
    const rows: LatheRow[] = [
      { y: shoulderY + 0.01 * s, rx: neckR * 1.9, rz: neckR * 1.8 },
      { y: shoulderY - 0.05 * s, rx: shoulderHalf * 0.98, rz: depth * 0.85 },
      { y: shoulderY - 0.14 * s, rx: shoulderHalf * 1.34, rz: depth * 1.12 },
      { y: mid, rx: shoulderHalf * 1.48, rz: depth * 1.25 },
      { y: hipY + 0.04 * s, rx: shoulderHalf * 1.26, rz: depth * 1.06 },
      { y: hipY - 0.06 * s, rx: shoulderHalf * 0.82, rz: depth * 0.74 },
    ].map((r) => ({ ...r, y: r.y - cy0 }));
    const m = new MeshData();
    lathe(m, rows, 20, { bottom: shade(p.body, -0.25), top: shade(p.body, 0.08) }, { caps: false, radial: (i) => (i % 2 ? 0.9 : 1) });
    chest.append(m.smooth());
    const y0 = hipY + 0.02 * s - cy0,
      y1 = shoulderY - 0.1 * s - cy0;
    for (const shape of faceShapes(0)) {
      const pts = shape.map(([u, v]): Vec3 => {
        const x = u * shoulderHalf * 0.9,
          y = y0 + v * (y1 - y0);
        let j = 0;
        while (j < rows.length - 2 && rows[j + 1].y > y) j++;
        const a = rows[j],
          bb = rows[j + 1];
        const f = Math.max(0, Math.min(1, (y - a.y) / (bb.y - a.y)));
        const rxy = a.rx + (bb.rx - a.rx) * f,
          rzy = a.rz! + (bb.rz! - a.rz!) * f;
        return [x, y, -rzy * 0.95 * Math.sqrt(Math.max(0, 1 - (x / rxy) ** 2)) - 0.006];
      });
      chest.polygon(orientToward(pts, [pts[0][0], pts[0][1], -1]), 0x1e1208, 3);
    }
    hatShell(hairCap * 1.4, { front: 0.82, side: 0.62, nape: 0.5 }, 0x3d7a2c);
    pathTube(
      head,
      [
        [0, yAt(0.95), rz * 0.05],
        [0.004 * s, yAt(1.0) + 0.04 * s, rz * 0.05],
        [0.02 * s, yAt(1.0) + 0.07 * s, rz * 0.08],
        [0.045 * s, yAt(1.0) + 0.075 * s, rz * 0.12],
      ],
      [0.02 * s, 0.017 * s, 0.014 * s, 0.01 * s],
      4,
      0x4e5a26,
    );
    // A leaf off the stem.
    const lx = 0.01 * s,
      ly = yAt(1.0) + 0.02 * s;
    const leaf: Vec3[] = [
      [lx, ly, rz * 0.05],
      [lx + 0.06 * s, ly + 0.012 * s, rz * 0.05 - 0.03 * s],
      [lx + 0.09 * s, ly - 0.01 * s, rz * 0.05 - 0.01 * s],
      [lx + 0.04 * s, ly - 0.01 * s, rz * 0.05 + 0.02 * s],
    ];
    head.polygon(leaf, 0x4c8a34);
    head.polygon(leaf.slice().reverse(), 0x3a6a28);
  } else if (c === 'skeleton') {
    // Ribs painted across the chest, a breastbone, and a skull's face: dark sockets, nose and stitched teeth.
    const bone = palette.skeleton[k].bone;
    const half = shoulderHalf * 0.82;
    const surface = (x: number) => -D * 1.07 * Math.sqrt(Math.max(0, 1 - (x / (half * 1.05)) ** 2)) - 0.004;
    for (let r = 0; r < 4; r++) {
      const y = chestH * (0.3 + 0.16 * r);
      const w = 0.024 * s;
      for (const side of [-1, 1])
        for (let j = 0; j < 3; j++) {
          const x0 = side * (0.016 * s + ((half * 0.85 - 0.016 * s) * j) / 3),
            x1 = side * (0.016 * s + ((half * 0.85 - 0.016 * s) * (j + 1)) / 3);
          const d0 = 0.035 * s * (j / 3) ** 1.5,
            d1 = 0.035 * s * ((j + 1) / 3) ** 1.5;
          const q: Vec3[] = [
            [x0, y - d0 - w / 2, surface(x0)],
            [x1, y - d1 - w / 2, surface(x1)],
            [x1, y - d1 + w / 2, surface(x1)],
            [x0, y - d0 + w / 2, surface(x0)],
          ];
          chest.polygon(orientToward(q, [q[0][0], q[0][1], -1]), bone, 3);
        }
    }
    front(
      chest,
      [
        [-0.011 * s, chestH * 0.22],
        [0.011 * s, chestH * 0.22],
        [0.011 * s, chestH * 0.86],
        [-0.011 * s, chestH * 0.86],
      ],
      surface(0) - 0.001,
      bone,
      3,
    );
    for (const side of [-1, 1]) decal(side * rx * 0.38, yAt(0.55), eye * 1.9, eye * 1.7, 0.002, 0x141418, 1);
    head.box(0, yAt(0.42), faceZ(0.4, 0) - face * 0.1, face * 0.07, face * 0.06, 0.012, 0x141418);
    decal(0, yAt(0.22), face * 0.34, 0.01 * s, 0.004, 0x141418, 2);
    for (const x of [-0.09, -0.03, 0.03, 0.09]) decal(x * face, yAt(0.22), 0.005 * s, 0.03 * s, 0.005, 0x141418, 3);
  } else if (c === 'witch') {
    // A robe flaring to a ragged hem, and a tall crooked hat with a round brim and a band.
    const p = palette.witch[k];
    const robe = new MeshData();
    const pelvis = b.hipW / 2;
    if (!hatOnly) lathe(
      robe,
      [
        { y: 0.12 * s, rx: pelvis * 1.04, rz: D * 1.08 },
        { y: -0.03 * s, rx: pelvis * 1.18, rz: D * 1.22 },
        { y: -b.thighL, rx: shoulderHalf * 1.32, rz: depth * 0.95 },
        { y: shoeH + shinL * 0.42 - hipY, rx: shoulderHalf * 1.62, rz: depth * 1.18 },
      ],
      12,
      { bottom: shade(p.robe, -0.2), top: shade(p.robe, 0.08) },
      { caps: false, wave: (i, row) => (row === 3 ? (i % 2 ? 0.04 : -0.02) * s : 0) },
    );
    if (!hatOnly) torso.append(robe.smooth());
    const hat = new MeshData();
    const base = yAt(0.6);
    const r0 = ring(0.6)[0] * widen * 1.16 + hairCap * 1.4;
    hat.cylinder([0, base - 0.006 * s, 0], [0, base + 0.008 * s, 0], r0 * 2.3, r0 * 2.2, 14, shade(p.hat, -0.05));
    hat.tube(
      [
        [0, r0, 0],
        [0.1, r0 * 0.74, 0.004],
        [0.2, r0 * 0.48, 0.012],
        [0.3, r0 * 0.24, 0.04],
        [0.37, r0 * 0.04, 0.12],
      ].map(([u, r, z]) => Array.from({ length: 10 }, (_, i): Vec3 => [Math.sin((TAU * i) / 10) * r, base + u * s - (z > 0.1 ? 0.035 * s : 0), z * s - Math.cos((TAU * i) / 10) * r])),
      { bottom: shade(p.hat, -0.2), top: shade(p.hat, 0.12) },
    );
    hat.cylinder([0, base + 0.008 * s, 0], [0, base + 0.04 * s, 0], r0 * 1.02, r0 * 0.94, 10, p.band);
    hat.box(0, base + 0.024 * s, -r0 * 0.98, 0.03 * s, 0.026 * s, 0.008 * s, 0xe0b030);
    head.append(hat, ([x, y, z]) => [x, y, z * (rz / rx) + rz * 0.06]);
  } else if (c === 'cat') {
    // Pointed ears, pink inside, a black nose and whiskers, and a long tail curling up.
    const p = palette.cat[k];
    for (const side of [-1, 1]) {
      const x = side * rx * 0.55,
        y = yAt(0.86);
      const f1: Vec3 = [x - side * 0.03 * s, y + 0.01 * s, -rz * 0.25],
        f2: Vec3 = [x + side * 0.035 * s, y - 0.01 * s, -rz * 0.2],
        bk: Vec3 = [x, y, rz * 0.05],
        apex: Vec3 = [x + side * 0.012 * s, y + 0.085 * s, -rz * 0.1];
      const mid: Vec3 = [x, y + 0.03 * s, -rz * 0.1];
      for (const tri of [
        [f1, f2, apex],
        [f2, bk, apex],
        [bk, f1, apex],
      ] as Vec3[][]) {
        const c0: Vec3 = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3, (tri[0][2] + tri[1][2] + tri[2][2]) / 3];
        head.polygon(orientToward(tri, [c0[0] * 2 - mid[0], c0[1] * 2 - mid[1], c0[2] * 2 - mid[2]]), p.fur);
      }
      const inner = [f1, f2, apex].map((q): Vec3 => [mid[0] + (q[0] - mid[0]) * 0.6, mid[1] + (q[1] - mid[1]) * 0.6, q[2] - 0.004]);
      head.polygon(orientToward(inner, [inner[0][0], inner[0][1], -1]), p.ear, 2);
      if (!hatOnly) for (const dy of [-1, 0, 1]) decal(side * rx * 0.6, yAt(0.33) + dy * 0.012 * s, rx * 0.5, 0.004 * s, 0.004, 0x1a1a1e, 2);
    }
    // A parent's ears are a headband: no nose, whiskers or tail.
    if (hatOnly) return;
    head.box(0, yAt(0.42), faceZ(0.4, 0) - face * 0.1, face * 0.08, face * 0.055, 0.012, 0x1a1a1e);
    const tail: Vec3[] = [
      [0, 0.02 * s, D * 0.7],
      [0.01 * s, -0.06 * s, D + 0.06 * s],
      [0.03 * s, -0.18 * s, D + 0.14 * s],
      [0.05 * s, -0.27 * s, D + 0.27 * s],
      [0.06 * s, -0.2 * s, D + 0.38 * s],
      [0.06 * s, -0.06 * s, D + 0.41 * s],
      [0.05 * s, 0.05 * s, D + 0.35 * s],
    ];
    const t = new MeshData();
    pathTube(t, tail, [0.024, 0.022, 0.021, 0.02, 0.019, 0.017, 0.014].map((r) => r * s), 5, (segment) => (p.tip && segment >= 5 ? p.tip : p.fur), { ref: [1, 0, 0] });
    torso.append(t.smooth());
    if (p.tip) {
      // A white bib.
      const pts = Array.from({ length: 10 }, (_, i): [number, number] => [Math.cos((TAU * i) / 10) * 0.045 * s, chestH * 0.58 + Math.sin((TAU * i) / 10) * 0.09 * s]);
      front(chest, pts, -D * 1.1 - 0.004, p.tip, 3);
    }
  } else if (c === 'vampire') {
    // The cape with a stand-up collar, a medallion, and fangs.
    const p = palette.vampire[k];
    chest.append(capeModel(b, p.cape, p.lining, true));
    chest.box(0, chestH * 0.72, -D * 1.12, 0.035 * s, 0.035 * s, 0.01 * s, 0xe0b030);
    chest.box(0, chestH * 0.72, -D * 1.12 - 0.006 * s, 0.018 * s, 0.018 * s, 0.01 * s, 0xb01c28);
    for (const side of [-1, 1]) decal(side * face * 0.045, yAt(0.19), 0.012 * s, 0.022 * s, 0.005, 0xf6f4ee, 3);
  } else if (c === 'superhero') {
    // The cape, a mask over the eyes, an emblem and a belt.
    const p = palette.superhero[k];
    chest.append(capeModel(b, p.cape, shade(p.cape, -0.2)));
    // In strips, so the band follows the face round (a decal is bent to the face only at its corners).
    for (let j = 0; j < 6; j++) decal(-rx * 1.0 + rx * (j + 0.5) * (2 / 6), yAt(0.56), rx * (2 / 6) + 0.002, eye * 1.5, 0.002, p.mask, 1);
    const star = Array.from({ length: 10 }, (_, i): [number, number] => {
      const a = Math.PI / 2 + (TAU * i) / 10;
      const r = (i % 2 ? 0.026 : 0.06) * s;
      return [Math.cos(a) * r, chestH * 0.62 + Math.sin(a) * r];
    });
    for (let i = 0; i < 10; i += 2) front(chest, [[0, chestH * 0.62], star[(i + 9) % 10], star[i], star[i + 1]], -D * 1.1 - 0.004, p.emblem, 3);
    torso.box(0, 0.14 * s, 0, b.hipW * 1.05, 0.04 * s, depth * 1.06, p.emblem);
  }
}

/**
 * A candy bag held in the right hand, in the forearm's frame (the palm at `palmY`), hanging out
 * from the leg: a turned pumpkin bucket with a face and a handle, a pillowcase, or a paper bag.
 */
export function candyBagModel(kind: 'bucket' | 'pillowcase' | 'paper', b: Body, colorway = 0, out = 0.06): MeshData {
  const m = new MeshData();
  const { s, palmY, armR } = b;
  const top = palmY - armR * 0.6;
  const x = out * s;
  const k = Math.abs(Math.round(colorway)) % 3;
  if (kind === 'bucket') {
    // Turned: a rounded body, the rim and a dark inside full of candy.
    const R = 0.12 * s,
      Hb = 0.2 * s,
      y0 = top - 0.07 * s - Hb;
    const orange = [0xf27a18, 0xf27a18, 0xe8a020][k];
    lathe(
      m,
      [
        { y: 0, rx: R * 0.76 },
        { y: Hb * 0.42, rx: R },
        { y: Hb, rx: R * 0.9 },
        { y: Hb * 0.96, rx: R * 0.78 },
        { y: Hb * 0.62, rx: R * 0.7 },
      ],
      8,
      (segment) => (segment === 3 ? 0x2a1608 : segment >= 4 ? 0xd23a5a : { bottom: shade(orange, -0.2), top: shade(orange, 0.08) }),
      { at: [x, y0, 0] },
    );
    for (const shape of faceShapes(k === 2 ? 2 : 0).slice(0, 5)) {
      const pts = shape.map(([u, v]): Vec3 => [x + u * R * 0.8, y0 + Hb * (0.15 + v * 0.8), -R * 0.97 * Math.sqrt(Math.max(0, 1 - (u * 0.8) ** 2)) - 0.004]);
      m.polygon(orientToward(pts, [pts[0][0], pts[0][1], -1]), 0x1a1008, 2);
    }
    pathTube(
      m,
      Array.from({ length: 4 }, (_, i): Vec3 => {
        const a = Math.PI * (i / 3);
        return [x + Math.cos(a) * R * 0.85, top - 0.07 * s + Math.sin(a) * 0.07 * s, 0];
      }),
      [0.006, 0.006, 0.006, 0.006].map((r) => r * s * 1.3),
      3,
      0x1a1a1a,
      { caps: false },
    );
  } else if (kind === 'pillowcase') {
    // A sack gathered in the fist, bulging with candy, its open end flopping over the hand.
    const cloth = [0xf0eee8, 0xdfe8f4, 0xf2dde4][k];
    const stripe = [0xd8d4cc, 0x6a8ac8, 0xd87a9a][k];
    pathTube(
      m,
      [
        [x, top + 0.03 * s, 0],
        [x, top - 0.02 * s, 0],
        [x, top - 0.1 * s, 0.01 * s],
        [x, top - 0.24 * s, 0.015 * s],
        [x, top - 0.36 * s, 0.01 * s],
        [x, top - 0.4 * s, 0.005 * s],
      ],
      [0.04, 0.02, 0.08, 0.11, 0.09, 0.03].map((r) => r * s),
      6,
      (segment) => (segment === 2 ? stripe : cloth),
      { ref: [0, 0, 1], flat: 0.7 },
    );
  } else {
    // A brown paper grocery bag with a pumpkin printed on it and rope handles.
    const paper = [0xb88c58, 0xf2efe6, 0xf07a1a][k];
    const print = [0xe0661a, 0xe0661a, 0x1a1a1a][k];
    const w = 0.17 * s,
      h = 0.22 * s,
      d = 0.1 * s,
      y = top - 0.08 * s - h / 2;
    m.box(x, y, 0, w, h, d, paper, [1.04, 1.04]);
    m.box(x, y + h / 2 - 0.012 * s, 0, w * 1.05, 0.024 * s, d * 1.05, shade(paper, -0.12));
    const print6 = Array.from({ length: 6 }, (_, i): [number, number] => [x + Math.cos((TAU * i) / 6) * 0.045 * s, y + Math.sin((TAU * i) / 6) * 0.04 * s]);
    front(m, print6, -d * 0.52 - 0.003, print, 2);
    for (const z of [-d * 0.3, d * 0.3]) {
      m.cylinder([x - w * 0.25, y + h / 2, z], [x, top, z * 0.3], 0.005 * s, 0.005 * s, 3, 0x8a6a3a);
      m.cylinder([x, top, z * 0.3], [x + w * 0.25, y + h / 2, z], 0.005 * s, 0.005 * s, 3, 0x8a6a3a);
    }
  }
  return m;
}
