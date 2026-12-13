// Low-poly four-legged animals: dogs, deer (does, bucks with antlers, spotted fawns),
// coyotes, mountain lions and horses (specs/44-horses.md). Each has a body, a neck carrying the head, a tail, and four legs
// in two parts (the front legs bend at the knee, the back legs at the hock), each part hanging
// straight down from its joint so src/gameplay/animal-motion.ts can pose them. Facing -z,
// feet at y = 0 with the legs straight.
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';

/** The horses' coats (specs/44-horses.md#the-horses). */
export const horseKinds = ['chestnut', 'palomino', 'buckskin', 'bay', 'dappleGray', 'pinto', 'darkBay', 'blaze', 'copper', 'blueRoan'] as const;
export type HorseKind = (typeof horseKinds)[number];
export const animalKinds = ['golden', 'blackLab', 'terrier', 'spotted', 'doe', 'buck', 'fawn', 'coyote', 'lion', ...horseKinds] as const;
export type AnimalKind = (typeof animalKinds)[number];
export type AnimalLeg = 'frontLeft' | 'frontRight' | 'backLeft' | 'backRight';
export type AnimalPart = 'body' | 'neck' | 'head' | 'tail' | `${AnimalLeg}Upper` | `${AnimalLeg}Lower`;

export interface AnimalModel {
  /**
   * Each part's joint sits at `pivot` in its parent's frame: the body's in the animal's frame
   * (its center at hip height), the neck, tail and upper legs on the body, the head on the
   * neck, and each lower leg on its upper leg.
   */
  parts: Record<AnimalPart, { mesh: MeshData; pivot: Vec3; parent: AnimalPart | null }>;
  /** Hip height, for placing the body. */
  hip: number;
  length: number;
  width: number;
  depth: number;
  /** The tip of the nose, in the head's frame. */
  muzzle: Vec3;
  /** Standing height and the grazing crouch (shares of hip height) and dip (degrees), where they differ from the rest: a horse's straighter legs. */
  stance?: { stand: number; crouch: number; dip: number };
}

interface Build {
  length: number;
  hip: number;
  depth: number;
  width: number;
  leg: number;
  coat: Color;
  belly: Color;
  head: { length: number; size: number; rise: number; snout: Color; ears: 'pointy' | 'floppy' | 'round' | 'deer' };
  tail: { length: number; up: number; color: Color; thick: number };
  hooves?: Color;
  antlers?: boolean;
  spots?: Color;
  patches?: Color;
  /** Horses: the mane, forelock and tail's color, a heavier neck, a white blaze and socks. */
  mane?: Color;
  blaze?: boolean;
  socks?: boolean;
}

/** A horse's build in its own coat. */
const horse = (coat: Color, belly: Color, mane: Color, snout: Color, extra: Partial<Build> = {}): Build => ({
  length: 1.75, hip: 1.18, depth: 0.66, width: 0.52, leg: 0.085, coat, belly,
  head: { length: 0.52, size: 0.22, rise: 0.66, snout, ears: 'pointy' },
  tail: { length: 0.95, up: -1.12, color: mane, thick: 0.11 },
  hooves: 0x2b2420,
  mane,
  ...extra,
});

const looks: Record<AnimalKind, Build> = {
  golden: {
    length: 0.75, hip: 0.5, depth: 0.3, width: 0.26, leg: 0.07, coat: 0xd9a55a, belly: 0xe8c48a,
    head: { length: 0.26, size: 0.17, rise: 0.22, snout: 0xc89348, ears: 'floppy' },
    tail: { length: 0.36, up: 0.5, color: 0xd09a50, thick: 0.05 },
  },
  blackLab: {
    length: 0.75, hip: 0.5, depth: 0.3, width: 0.26, leg: 0.07, coat: 0x232221, belly: 0x2f2d2b,
    head: { length: 0.26, size: 0.17, rise: 0.22, snout: 0x2a2826, ears: 'floppy' },
    tail: { length: 0.34, up: 0.35, color: 0x232221, thick: 0.045 },
  },
  terrier: {
    length: 0.45, hip: 0.27, depth: 0.2, width: 0.17, leg: 0.05, coat: 0xeeeae2, belly: 0xf6f3ee,
    head: { length: 0.17, size: 0.12, rise: 0.15, snout: 0xd8d2c8, ears: 'pointy' },
    tail: { length: 0.16, up: 1.2, color: 0xe6e1d8, thick: 0.03 },
    patches: 0x8a5a36,
  },
  spotted: {
    length: 0.7, hip: 0.48, depth: 0.27, width: 0.24, leg: 0.065, coat: 0xf1ece4, belly: 0xf7f4ef,
    head: { length: 0.24, size: 0.15, rise: 0.22, snout: 0xe4ddd2, ears: 'floppy' },
    tail: { length: 0.32, up: 0.6, color: 0xeee8de, thick: 0.04 },
    patches: 0x6b4128,
  },
  doe: {
    length: 1.2, hip: 0.85, depth: 0.42, width: 0.32, leg: 0.06, coat: 0x9a6d45, belly: 0xd9c4a5,
    head: { length: 0.32, size: 0.15, rise: 0.55, snout: 0x4a3a2e, ears: 'deer' },
    tail: { length: 0.16, up: 0.9, color: 0xf4efe6, thick: 0.05 },
    hooves: 0x2b2420,
  },
  buck: {
    length: 1.3, hip: 0.92, depth: 0.46, width: 0.35, leg: 0.065, coat: 0x8c603b, belly: 0xd3bd9c,
    head: { length: 0.34, size: 0.16, rise: 0.6, snout: 0x433428, ears: 'deer' },
    tail: { length: 0.17, up: 0.9, color: 0xf4efe6, thick: 0.05 },
    hooves: 0x2b2420,
    antlers: true,
  },
  fawn: {
    length: 0.7, hip: 0.55, depth: 0.27, width: 0.2, leg: 0.04, coat: 0xa8703f, belly: 0xdcc6a4,
    head: { length: 0.22, size: 0.11, rise: 0.36, snout: 0x4a3a2e, ears: 'deer' },
    tail: { length: 0.1, up: 0.9, color: 0xf4efe6, thick: 0.035 },
    hooves: 0x2b2420,
    spots: 0xf6efe0,
  },
  coyote: {
    length: 0.85, hip: 0.55, depth: 0.3, width: 0.24, leg: 0.05, coat: 0x9b8466, belly: 0xd8cbb4,
    head: { length: 0.3, size: 0.14, rise: 0.18, snout: 0xc9b597, ears: 'pointy' },
    tail: { length: 0.42, up: -0.6, color: 0x7e6a50, thick: 0.07 },
  },
  lion: {
    length: 1.5, hip: 0.68, depth: 0.4, width: 0.34, leg: 0.09, coat: 0xb8895a, belly: 0xe2cba8,
    head: { length: 0.3, size: 0.2, rise: 0.12, snout: 0xe8d8c0, ears: 'round' },
    tail: { length: 0.8, up: -0.3, color: 0xa87b4e, thick: 0.07 },
  },
  chestnut: horse(0x8e4a25, 0xa35c32, 0x6e3418, 0x5a3420),
  palomino: horse(0xd3a24e, 0xe0b768, 0xf3ead2, 0x9a7040),
  buckskin: horse(0xc09a62, 0xd2b180, 0x2a211c, 0x3b2c22),
  bay: horse(0x6f3c22, 0x84492a, 0x1e1815, 0x2a1d17),
  dappleGray: horse(0xa8a9ab, 0xc6c6c4, 0x5c5e63, 0x55565a, { spots: 0xdedfdd }),
  pinto: horse(0xece7dd, 0xf3efe8, 0x1f1b19, 0x8a7a70, { patches: 0x231f1d }),
  darkBay: horse(0x43281c, 0x543326, 0x15100e, 0x1d1411),
  blaze: horse(0x201c1b, 0x2b2625, 0x121010, 0x2a2422, { blaze: true, socks: true }),
  copper: horse(0xb1531f, 0xc4662c, 0xf0dcb0, 0x6b3a22),
  blueRoan: horse(0x66727f, 0x8893a0, 0x22262c, 0x2c3138, { spots: 0x8d98a6 }),
};

export function animalModel(kind: AnimalKind): AnimalModel {
  const b = looks[kind];
  const L = b.length,
    hip = b.hip;
  const paint = { bottom: b.belly, top: b.coat };

  // Body: a faceted barrel, a little deeper at the chest.
  const body = new MeshData();
  body.blob(0, 0, 0, b.width / 2, b.depth / 2, L / 2, paint, 7);
  body.blob(0, b.depth * 0.08, -L * 0.28, b.width * 0.52, b.depth * 0.56, L * 0.22, paint, 6);
  if (b.patches) {
    body.blob(b.width * 0.12, b.depth * 0.3, L * 0.12, b.width * 0.36, b.depth * 0.24, L * 0.16, b.patches, 5);
    body.blob(-b.width * 0.1, b.depth * 0.28, -L * 0.15, b.width * 0.32, b.depth * 0.22, L * 0.12, b.patches, 5);
  }
  // A horse's rounded hindquarters and withers.
  if (b.mane !== undefined) {
    body.blob(0, b.depth * 0.06, L * 0.27, b.width * 0.54, b.depth * 0.54, L * 0.23, paint, 7);
    body.blob(0, b.depth * 0.3, -L * 0.24, b.width * 0.24, b.depth * 0.26, L * 0.14, b.coat, 5);
  }
  if (b.spots)
    for (let i = 0; i < 6; i++) {
      const z = -L * 0.3 + (i % 3) * L * 0.25,
        x = (i < 3 ? -1 : 1) * b.width * 0.4;
      body.box(x, b.depth * 0.3, z, 0.025, 0.04, 0.05, b.spots);
    }

  // Head on a neck: the neck rises from the chest to the head's pivot.
  const head = new MeshData();
  const h = b.head;
  if (b.mane === undefined) {
    head.blob(0, 0, 0, h.size * 0.75, h.size * 0.8, h.size * 0.9, b.coat, 6);
    head.box(0, -h.size * 0.15, -h.length * 0.75, h.size * 0.7, h.size * 0.75, h.length * 0.75, h.snout, [0.8, 0.85]);
  } else {
    // A horse's long wedge of a head: deep at the jaw, tapering to a soft muzzle.
    head.blob(0, 0, -h.size * 0.1, h.size * 0.62, h.size * 0.82, h.size * 0.9, b.coat, 6);
    head.cylinder([0, -h.size * 0.02, -h.size * 0.4], [0, -h.size * 0.14, -h.length * 0.9], h.size * 0.62, h.size * 0.36, 6, b.coat);
    head.cylinder([0, -h.size * 0.14, -h.length * 0.88], [0, -h.size * 0.16, -h.length * 1.12], h.size * 0.38, h.size * 0.3, 6, h.snout);
  }
  head.box(0, -h.size * 0.12, -h.length * 1.12, h.size * 0.3, h.size * 0.22, 0.03, 0x1b1a19);
  // A blaze down the face, and the forelock between the ears.
  if (b.blaze) head.cylinder([0, h.size * 0.58, -h.size * 0.45], [0, h.size * 0.24, -h.length * 0.95], h.size * 0.13, h.size * 0.1, 4, 0xf4f1ea);
  if (b.mane !== undefined) head.box(0, h.size * 0.74, -h.size * 0.35, h.size * 0.4, h.size * 0.22, h.size * 0.7, b.mane);
  for (const s of [-1, 1]) {
    head.box(s * h.size * (b.mane === undefined ? 0.42 : 0.56), h.size * 0.25, -h.size * 0.62, 0.025, 0.035, 0.03, 0x141312);
    if (h.ears === 'pointy') head.cone([s * h.size * 0.45, h.size * 0.55, 0], [s * h.size * 0.55, h.size * 1.35, 0.02], h.size * 0.28, 4, b.coat);
    else if (h.ears === 'round') head.blob(s * h.size * 0.6, h.size * 0.65, 0.02, h.size * 0.22, h.size * 0.22, h.size * 0.1, b.coat, 4);
    else if (h.ears === 'deer')
      head.blob(s * h.size * 0.95, h.size * 0.55, 0.04, h.size * 0.45, h.size * 0.22, h.size * 0.1, b.coat, 4);
    else head.blob(s * h.size * 0.73, -h.size * 0.1, 0.02, h.size * 0.21, h.size * 0.64, h.size * 0.38,
      { bottom: shade(b.coat, -0.29), top: shade(b.coat, -0.05) }, 5);
  }
  if (b.antlers)
    for (const s of [-1, 1]) {
      const base: Vec3 = [s * h.size * 0.35, h.size * 0.7, 0.02];
      const top: Vec3 = [s * h.size * 1.4, h.size * 2.7, -0.05];
      head.cylinder(base, top, 0.025, 0.015, 4, 0xd7c6a2);
      head.cylinder([s * h.size * 0.8, h.size * 1.6, 0], [s * h.size * 0.7, h.size * 2.6, -0.2], 0.018, 0.01, 4, 0xd7c6a2);
      head.cylinder([s * h.size * 1.1, h.size * 2.2, -0.02], [s * h.size * 1.8, h.size * 2.9, -0.1], 0.016, 0.01, 4, 0xd7c6a2);
    }
  const neckTop: Vec3 = [0, b.depth * 0.25 + h.rise, -L / 2 - h.size * 0.3];
  // The neck rises from the chest to the head, so lowering it brings the head to the grass.
  const neckBase: Vec3 = [0, b.depth * 0.15, -L * 0.36];
  const neckTip: Vec3 = [neckTop[0] - neckBase[0], neckTop[1] - neckBase[1], neckTop[2] - neckBase[2]];
  const neck = new MeshData();
  const heavy = b.mane !== undefined;
  neck.cylinder([0, 0, 0.02], [neckTip[0], neckTip[1] - h.size * 0.4, neckTip[2] + h.size * 0.2], b.width * (heavy ? 0.4 : 0.3), h.size * (heavy ? 0.7 : 0.55), 6, paint);
  // The mane lies along the back of a horse's neck.
  if (b.mane !== undefined) {
    for (const side of [-1, 1]) head.blob(side * h.size * 0.21, -h.size * 0.065, -h.length * 1.08, 0.026, 0.021, 0.03, 0x30271f, 4);
    const lift = b.width * 0.34;
    neck.cylinder([0, 0.04, lift], [neckTip[0], neckTip[1] - h.size * 0.1, neckTip[2] + h.size * 0.75], 0.07, 0.055, 4, b.mane);
  }

  // Tail, hanging from the rump.
  const tail = new MeshData();
  const t = b.tail;
  const tip: Vec3 = [0, Math.sin(t.up) * t.length, Math.cos(t.up) * t.length];
  if (b.mane !== undefined) {
    // Long hair, fuller below the dock.
    const mid: Vec3 = [0, tip[1] * 0.45, tip[2] * 0.6];
    tail.cylinder([0, 0, 0], mid, t.thick * 0.6, t.thick, 5, t.color);
    tail.cylinder(mid, tip, t.thick, t.thick * 0.35, 5, t.color);
  } else tail.cylinder([0, 0, 0], tip, t.thick, t.thick * 0.5, 5, t.color);

  // Legs from the hips to the ground in two parts: an upper leg to the knee (front) or hock
  // (back), and a lower leg ending in a hoof or paw at the ground.
  const r = b.leg;
  const upperLength = hip * 0.52,
    lowerLength = hip - upperLength;
  const upper = () => {
    const m = new MeshData();
    m.cylinder([0, 0.02, 0], [0, -upperLength - 0.01, 0], r * 1.5, r * 1.05, 5, b.coat);
    return m;
  };
  const lower = () => {
    const m = new MeshData();
    m.cylinder([0, 0.01, 0], [0, -lowerLength + 0.04, 0], r, r * 0.8, 5, shade(b.coat, -0.08));
    if (b.socks) m.cylinder([0, -lowerLength * 0.6, 0], [0, -lowerLength + 0.05, 0], r * 0.95, r * 0.86, 5, 0xf4f1ea);
    // Flat sole, broad at the toe. Tuck the top into the ankle. Keep the
    // original footprint and leg lengths for both the walk and the gallop.
    const sole = b.hooves ?? shade(b.coat, -0.15);
    const ring = (y: number, scale: number, forward: number): Vec3[] =>
      [[-0.62, -1.3], [0.62, -1.3], [1, -0.69], [0.77, 0.99], [0, 1.3], [-0.77, 0.99], [-1, -0.69]]
        .map(([x, z]) => [x * r * scale, -lowerLength + y, r * (z * scale - forward)]);
    m.loft([ring(0, 1, 0.4), ring(heavy ? 0.085 : 0.055, heavy ? 0.77 : 0.71, 0.16)],
      { bottom: shade(sole, -0.22), top: sole });
    return m;
  };
  const upperLeg = upper(),
    lowerLeg = lower();
  const fx = b.width * 0.3,
    fz = L * 0.36;
  const legParts = {} as Record<`${AnimalLeg}Upper` | `${AnimalLeg}Lower`, AnimalModel['parts'][AnimalPart]>;
  for (const [leg, x, z] of [
    ['frontLeft', -fx, -fz],
    ['frontRight', fx, -fz],
    ['backLeft', -fx, fz],
    ['backRight', fx, fz],
  ] as const) {
    legParts[`${leg}Upper`] = { mesh: upperLeg, pivot: [x, 0, z], parent: 'body' };
    legParts[`${leg}Lower`] = { mesh: lowerLeg, pivot: [0, -upperLength, 0], parent: `${leg}Upper` };
  }
  return {
    hip,
    length: L,
    width: b.width,
    depth: b.depth,
    muzzle: [0, -h.size * 0.15, -h.length * 1.12],
    ...(b.mane === undefined ? {} : { stance: { stand: 0.96, crouch: 0.97, dip: -9 } }),
    parts: {
      body: { mesh: body, pivot: [0, hip, 0], parent: null },
      neck: { mesh: neck, pivot: neckBase, parent: 'body' },
      head: { mesh: head, pivot: neckTip, parent: 'neck' },
      tail: { mesh: tail, pivot: [0, b.depth * 0.2, L / 2 - 0.02], parent: 'body' },
      ...legParts,
    },
  };
}

/**
 * A saddle and blanket on a horse's back, in its body's frame (specs/44-horses.md#riding);
 * `horseSeat` is where its rider sits.
 */
export function saddleModel(): MeshData {
  const m = new MeshData();
  m.box(0, 0.335, -0.08, 0.58, 0.05, 0.72, 0xa8402f);
  m.box(0, 0.385, -0.08, 0.42, 0.07, 0.52, 0x5a3a24);
  m.box(0, 0.45, -0.34, 0.12, 0.12, 0.08, 0x4a2f1d);
  m.box(0, 0.44, 0.17, 0.34, 0.1, 0.08, 0x4a2f1d);
  // Stirrups hanging either side.
  for (const s of [-1, 1]) {
    m.box(s * 0.3, 0.12, -0.12, 0.03, 0.46, 0.05, 0x3a2619);
    m.box(s * 0.32, -0.12, -0.12, 0.09, 0.03, 0.12, 0x8a9095);
  }
  return m;
}
export const horseSeat: Vec3 = [0, 0.4, -0.05];

/** The townspeople's dogs, by look (a dog's `look` picks one, round the list). */
export const dogKinds: AnimalKind[] = ['golden', 'blackLab', 'terrier', 'spotted'];

/** An animal's hip height, m, without building its model. */
export const animalHip = (kind: AnimalKind) => looks[kind].hip;
