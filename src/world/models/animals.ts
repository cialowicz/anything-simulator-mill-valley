// Low-poly four-legged animals: dogs, deer (does, bucks with antlers, spotted fawns),
// coyotes, mountain lions and horses (specs/44-horses.md). Each has a body, a neck carrying the head, a tail, and four legs
// in two parts (the front legs bend at the knee, the back legs at the hock), each part hanging
// straight down from its joint so src/gameplay/animal-motion.ts can pose them. Facing -z,
// feet at y = 0 with the legs straight.
import { closeHorsePart } from './close-horse';
import { limb } from './close-curves';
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
  ears: { first: number; end: number; pivot: Vec3 }[];
  floppy: boolean;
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

export const animalLength = (kind: AnimalKind) => looks[kind].length;

export function animalModel(kind: AnimalKind, close = false, galleryMaximum = false): AnimalModel {
  const b = looks[kind];
  const L = b.length,
    hip = b.hip;
  const paint = { bottom: b.belly, top: b.coat };

  // One barrel with a broad rib cage, tucked flank and rounded rump. A
  // horse carries more weight at the withers and across the hindquarters.
  let body = new MeshData();
  const heavy = b.mane !== undefined;
  const rounded = close && !heavy;
  const barrel = (z: number, width: number, top: number, belly: number): Vec3[] =>
    rounded && !b.spots ? Array.from({ length: 12 }, (_, i): Vec3 => {
      const a = i * Math.PI / 6;
      const y = Math.cos(a);
      return [b.width * width * Math.sin(a), b.depth * y * (y > 0 ? top : belly), L * z];
    }) : [[0, 1], [0.78, 0.79], [1, 0.22], [0.86, -0.6], [0, -1], [-0.86, -0.6], [-1, 0.22], [-0.78, 0.79]]
      .map(([x, y]) => [b.width * x * width, b.depth * y * (y > 0 ? top : belly), L * z]);
  const detail = (name: AnimalPart, source: MeshData) => close && b.mane !== undefined
    ? closeHorsePart(name, source, galleryMaximum, b.mane, b.coat, !!b.socks) : source;
  if (close && heavy) body = detail('body', body);
  else body.tube([
    barrel(-0.5, 0.27, 0.42, 0.17),
    ...(rounded ? [barrel(-0.44, 0.427, 0.495, 0.34)] : []),
    barrel(-0.34, 0.49, heavy ? 0.59 : 0.53, 0.47),
    barrel(-0.13, 0.5, 0.51, 0.51),
    ...(rounded ? [barrel(0, 0.472, 0.50, 0.448)] : []),
    barrel(0.14, 0.41, 0.48, heavy ? 0.38 : 0.28),
    barrel(0.32, heavy ? 0.52 : 0.46, 0.53, 0.34),
    barrel(0.46, 0.35, 0.39, 0.21),
    barrel(0.5, 0.16, 0.24, 0.02),
  ], paint);
  if (rounded) body.smooth(54);
  if (b.patches) {
    body.blob(b.width * 0.12, b.depth * 0.3, L * 0.12, b.width * 0.36, b.depth * 0.24, L * 0.16, b.patches, 5);
    body.blob(-b.width * 0.1, b.depth * 0.28, -L * 0.15, b.width * 0.32, b.depth * 0.22, L * 0.12, b.patches, 5);
  }
  if (b.spots) {
    // Paint a small diamond inside each upper flank triangle. Use its own
    // plane and winding, so the spots follow the coat through a gallop.
    const p = body.positions;
    for (let i = 0, end = p.length; i < end; i += 9) {
      if (Math.abs(body.normals[i]) < 0.55 || body.normals[i + 1] < 0.1 || Math.abs(body.normals[i + 2]) > 0.5) continue;
      const at = (u: number, v: number): Vec3 => [0, 1, 2].map(k =>
        (1 - u - v) * p[i + k] + u * p[i + 3 + k] + v * p[i + 6 + k]) as Vec3;
      body.polygon([at(0.16, 0.33), at(0.33, 0.14), at(0.50, 0.33), at(0.33, 0.52)], b.spots, 2);
    }
  }

  // Head on a neck: the neck rises from the chest to the head's pivot.
  const head = new MeshData();
  const h = b.head;
  // A continuous profile from the poll through the cheeks and bridge of the
  // nose. The last section stays at the grazing and sniffing attachment.
  const feline = kind === 'lion';
  const deer = h.ears === 'deer';
  const bridge = heavy ? 0.51 : deer ? 0.42 : feline ? 0.55 : 0.47;
  const section = (z: number, y: number, w: number, d: number): Vec3[] =>
    [[-0.56, 0.93], [0.56, 0.93], [1, 0.23], [0.84, -0.59], [0.42, -1], [-0.42, -1], [-0.84, -0.59], [-1, 0.23]]
      .map(([x, up]) => [x * w * h.size, (y + d * up) * h.size, z]);
  head.tube([
    section(h.size * 0.65, 0.04, 0.44, 0.48),
    section(h.size * 0.1, 0.03, heavy ? 0.63 : 0.75, 0.83),
    section(-h.size * 0.56, 0.02, heavy ? 0.59 : 0.64, 0.72),
    section(-h.length * 0.56, -0.1, bridge, heavy ? 0.55 : 0.47),
    section(-h.length * 0.83, -0.19, bridge * 0.82, heavy ? 0.43 : 0.37),
    section(-h.length * 1.01, -0.2, bridge * 0.86, 0.36),
    section(-h.length * 1.12, -0.15, bridge * 0.68, 0.25),
  ], (segment, side) => {
    const coat = segment >= (heavy ? 4 : 3) ? h.snout : b.coat;
    return side >= 3 && side <= 5 ? shade(coat, -0.16) : coat;
  });
  if (!heavy) head.blob(0, -h.size * 0.06, -h.length * 1.105, h.size * 0.27, h.size * 0.16, h.length * 0.083, { bottom: 0x141314, top: 0x3e3432 }, 5);
  // A blaze down the face, and the forelock between the ears.
  if (b.blaze) head.cylinder([0, h.size * 0.58, -h.size * 0.45], [0, h.size * 0.24, -h.length * 0.95], h.size * 0.13, h.size * 0.1, 4, 0xf4f1ea);
  if (b.mane !== undefined) {
    // Taper the forelock across the forehead, just clear of the eyes.
    const lock = (x: number, y: number, z: number, w: number, d: number): Vec3[] =>
      [[x - w, y, z], [x, y + d, z], [x + w, y, z], [x, y - d, z]];
    head.tube([lock(0, 0.16, 0.042, 0.05, 0.044), lock(0, 0.179, -0.066, 0.068, 0.04),
      lock(0.02, 0.151, -0.141, 0.047, 0.031), lock(0.043, 0.121, -0.202, 0.009, 0.01)], b.mane);
  }
  const ears: AnimalModel['ears'] = [];
  for (const s of [-1, 1]) {
    // Eyes follow the cheek planes and scale with the head, including fawns.
    head.blob(s * h.size * (heavy ? 0.56 : 0.59), h.size * 0.21, -h.size * 0.59, h.size * 0.115, h.size * 0.112, h.size * 0.13,
      { bottom: 0x0d0c0b, top: 0x392c22 }, 4);
    const first = head.vertexCount;
    if (h.ears === 'pointy') head.cone([s * h.size * 0.45, h.size * 0.55, 0], [s * h.size * 0.55, h.size * 1.35, 0.02], h.size * 0.28, 4, b.coat);
    else if (h.ears === 'round') head.blob(s * h.size * 0.6, h.size * 0.65, 0.02, h.size * 0.22, h.size * 0.22, h.size * 0.1, b.coat, 4);
    else if (h.ears === 'deer')
      head.blob(s * h.size * 0.79, h.size * 0.54, 0.025, h.size * 0.54, h.size * 0.28, h.size * 0.17, { bottom: shade(b.coat, -0.22), top: b.coat }, 4);
    else if (kind === 'golden' || kind === 'blackLab') {
      // A folded ear hanging from the temple. The tip falls behind the jaw.
      const fold = (x: number, y: number, z: number, w: number, d: number): Vec3[] =>
        [[-w, -d * 0.7], [0, -d], [w, -d * 0.3], [w * 0.62, d * 0.74], [-w, d]]
          .map(([dx, dz]) => [s * (x + dx) * h.size, (y + dz * 0.14) * h.size, (z + dz) * h.size]);
      head.tube([fold(0.52, 0.53, 0.05, 0.18, 0.26), fold(0.77, 0.45, 0.03, 0.15, 0.36),
        fold(0.86, -0.24, 0.08, 0.14, 0.43), fold(0.78, -0.69, 0.2, 0.085, 0.23),
        fold(0.71, -0.79, 0.22, 0.04, 0.105)], { bottom: shade(b.coat, -0.41), top: shade(b.coat, -0.08) });
    } else head.blob(s * h.size * 0.73, -h.size * 0.1, 0.02, h.size * 0.21, h.size * 0.64, h.size * 0.38,
      { bottom: shade(b.coat, -0.29), top: shade(b.coat, -0.05) }, 5);
    const x = h.ears === 'round' ? 0.6 : h.ears === 'floppy' ? 0.55 : 0.45;
    ears.push({ first, end: head.vertexCount, pivot: [s * x * h.size, h.size * 0.5, 0] });
  }
  if (rounded) {
    // Keep the original vertex intervals for animated ears, then add the
    // lower jaw, whisker pads and catchlights around the existing muzzle.
    const r = h.size;
    const jaw = deer ? 0.26 : feline ? 0.38 : 0.31;
    head.blob(0, -0.364 * r, -0.72 * h.length, jaw * r, 0.175 * r, h.length * 0.354, b.belly, 8);
    for (const side of [-1, 1]) {
      head.blob(side * r * 0.682, r * 0.244, -0.66 * r, 0.029 * r, 0.029 * r, 0.029 * r, 0xffecd1, 4);
      head.blob(side * r * (deer ? 0.15 : 0.23), -r * 0.22, -0.956 * h.length,
        (deer ? 0.19 : 0.245) * r, r * 0.208, h.length * 0.134, feline ? b.belly : h.snout, 6);
    }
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
  if (heavy) {
    // Deep through the breast, arched under the mane, narrow at the jaw.
    // Carry the lowest section into the barrel even when grazing.
    const section = (t: number, width: number, back: number, front: number): Vec3[] =>
      Array.from({ length: 6 }, (_, i) => {
        const angle = i * Math.PI / 3;
        const dz = Math.sin(angle) * (i < 3 ? back : front);
        return [Math.cos(angle) * width, t * neckTip[1] + dz * 0.27, t * neckTip[2] + dz];
      });
    neck.tube([section(-0.08, 0.24, 0.28, 0.26), section(0.29, 0.219, 0.21, 0.28),
      section(0.61, 0.176, 0.19, 0.18), section(0.94, 0.131, 0.15, 0.16)], paint);
  } else if (rounded) {
    const [, y, z] = neckTip;
    neck.append(limb([
      [-0.1 * y, 0.02, b.width * 0.31, b.width * 0.3],
      [0.28 * y, 0.32 * z, b.width * 0.39, b.width * 0.43],
      [0.68 * y, 0.72 * z, h.size * 0.566, h.size * 0.65],
      [0.95 * y, z, h.size * 0.46, h.size * 0.48],
    ], 10, paint));
  } else neck.cylinder([0, 0, 0.02], [neckTip[0], neckTip[1] - h.size * 0.4, neckTip[2] + h.size * 0.2], b.width * 0.3, h.size * 0.55, 6, paint);
  // The mane lies along the back of a horse's neck.
  if (b.mane !== undefined) {
    for (const side of [-1, 1]) head.blob(side * h.size * 0.33, -h.size * 0.095, -h.length * 1.066, 0.022, 0.021, 0.03, 0x251c19, 4);
    // Set the roots into the neck, then sweep the outer edge down one side.
    const mane = (t: number, width: number, fall: number): Vec3[] => {
      const y = t * neckTip[1], z = t * neckTip[2] + 0.14;
      return [[-0.06, y, z - 0.085], [-0.044, y + 0.028, z + 0.052], [0.027, y + 0.025, z + 0.089],
        [width, y - fall, z + 0.02], [0.072, y - fall, z - 0.086]];
    };
    neck.tube([mane(0, 0.094, 0.03), mane(0.25, 0.146, 0.085), mane(0.53, 0.162, 0.074),
      mane(0.78, 0.13, 0.063), mane(0.98, 0.064, 0.046)], b.mane);
  }

  // Tail, hanging from the rump.
  const tail = new MeshData();
  const t = b.tail;
  const tip: Vec3 = [0, Math.sin(t.up) * t.length, Math.cos(t.up) * t.length];
  if (b.mane !== undefined) {
    // Long hair, fuller below the dock.
    const lock = (drop: number, sweep: number, size: number): Vec3[] =>
      Array.from({ length: 6 }, (_, i) => {
        const a = i * Math.PI / 3, r = size * t.thick;
        return [Math.cos(a) * r, tip[1] * drop, tip[2] * sweep + Math.sin(a) * r * 0.85];
      });
    tail.tube([lock(0, 0, 0.56), lock(0.2, 0.46, 0.84), lock(0.48, 0.74, 1),
      lock(0.84, 0.87, 0.71), lock(1, 1, 0.18)], { bottom: shade(t.color, -0.18), top: t.color });
  } else if (kind === 'golden' || kind === 'blackLab' || feline) {
    const tuft = (at: number, lift: number, size: number): Vec3[] =>
      Array.from({ length: 5 }, (_, i) => {
        const a = i * Math.PI * 2 / 5, r = size * t.thick;
        return [Math.cos(a) * r, tip[1] * at + t.length * lift + Math.sin(a) * r, tip[2] * at];
      });
    tail.tube([tuft(0, 0, 0.8), tuft(0.44, 0.09, kind === 'golden' ? 1.17 : 0.8), tuft(0.82, 0.055, 0.68), tuft(1, 0, 0.24)],
      { bottom: shade(t.color, -0.16), top: t.color });
  } else tail.cylinder([0, 0, 0], tip, t.thick, t.thick * 0.5, 5, t.color);

  // Legs from the hips to the ground in two parts: an upper leg to the knee (front) or hock
  // (back), and a lower leg ending in a hoof or paw at the ground.
  const r = b.leg;
  const upperLength = hip * 0.52,
    lowerLength = hip - upperLength;
  // Round over the hip joint so a bent leg still meets the barrel. The stifle
  // bulges forward and the foreleg tapers back to the elbow.
  const upper = (hind: boolean) => {
    const m = new MeshData();
    const sides = rounded ? 9 : 5;
    const reach = Math.max(1.55 * r, L * (hind ? 0.115 : 0.085));
    const ring = (y: number, width: number, length: number, z: number): Vec3[] =>
      Array.from({ length: sides }, (_, i) => {
        const a = (i + 0.25) * Math.PI * 2 / sides;
        return [Math.cos(a) * width, y, z + Math.sin(a) * length];
      });
    m.tube([
      ring(b.depth * 0.29, r * 0.78, reach * 0.58, 0),
      ring(-0.04 * upperLength, r * 1.34, reach * (hind ? 1.22 : 1), 0),
      ring(-0.28 * upperLength, r * (hind ? 1.46 : 1.29), reach * (hind ? 1.14 : 0.89), r * (hind ? -0.3 : 0.21)),
      ring(-0.59 * upperLength, r * 1.12, reach * 0.69, r * (hind ? -0.64 : 0.29)),
      ring(-upperLength - 0.01, r * 0.91, r * 0.97, 0),
    ], { bottom: shade(b.coat, -0.09), top: b.coat });
    return rounded ? m.smooth(46) : m;
  };
  const lower = () => {
    const m = new MeshData();
    if (rounded) {
      const l = lowerLength;
      m.append(limb([[0.032, 0, r * 0.72, r * 0.79], [-0.026, 0, r * 0.87, r * 0.89],
        [-0.57 * l, 0, r * 0.51, r * 0.58], [-0.77 * l, r * 0.12, r * 0.61, r * 0.73],
        [-l + 0.037, -r * 0.17, r * 0.62, r * 0.69]], 8, { bottom: shade(b.coat, -0.18), top: b.coat }));
      if (!b.hooves) {
        for (const i of [-1, 0, 1]) m.blob(i * r * 0.57, -l + 0.023, -r * (i ? 1.12 : 1.33),
          r * 0.4, 0.022, r * 0.59, shade(b.coat, -0.1), 5);
      }
    } else m.cylinder([0, 0.01, 0], [0, -lowerLength + 0.04, 0], r * 0.9, r * 0.64, 5, shade(b.coat, -0.08));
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
  const shoulder = detail('frontLeftUpper', upper(false)), haunch = detail('backLeftUpper', upper(true)),
    lowerLeg = detail('frontLeftLower', lower());
  const fx = b.width * 0.3,
    fz = L * 0.36;
  const legParts = {} as Record<`${AnimalLeg}Upper` | `${AnimalLeg}Lower`, AnimalModel['parts'][AnimalPart]>;
  for (const [leg, x, z] of [
    ['frontLeft', -fx, -fz],
    ['frontRight', fx, -fz],
    ['backLeft', -fx, fz],
    ['backRight', fx, fz],
  ] as const) {
    legParts[`${leg}Upper`] = { mesh: z < 0 ? shoulder : haunch, pivot: [x, 0, z], parent: 'body' };
    legParts[`${leg}Lower`] = { mesh: lowerLeg, pivot: [0, -upperLength, 0], parent: `${leg}Upper` };
  }
  return {
    hip,
    length: L,
    width: b.width,
    depth: b.depth,
    ears, floppy: h.ears === 'floppy',
    muzzle: [0, -h.size * 0.15, -h.length * 1.12],
    ...(b.mane === undefined ? {} : { stance: { stand: 0.96, crouch: 0.97, dip: -9 } }),
    parts: {
      body: { mesh: body, pivot: [0, hip, 0], parent: null },
      neck: { mesh: detail('neck', neck), pivot: neckBase, parent: 'body' },
      head: { mesh: detail('head', head), pivot: neckTip, parent: 'neck' },
      tail: { mesh: detail('tail', tail), pivot: [0, b.depth * 0.2, L / 2 - 0.02], parent: 'body' },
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
