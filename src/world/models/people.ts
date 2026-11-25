// Chunky, toy-like townsfolk with knees and elbows. Each segment hangs from its own joint
// so the renderer can animate walking, running, jumping and tumbling.
import { MeshData, shade, type Vec3 } from '../lowpoly';
import type { PersonLook, PersonModel } from './types';

const skins = [0xf6d5b8, 0xefc39c, 0xdfa97c, 0xc68a5c, 0xa66c43, 0x7d4e2f, 0x5c3a24];
const hairs = [0x2a1d15, 0x46301f, 0x6e4526, 0xa8743d, 0xd9b56c, 0x9b3d1f, 0x8e8e8c, 0x1b1b1d];
const shirts = [
  0xc0392b, // flannel red
  0x2e7d5b, // forest green
  0x3a6ea5, // denim blue
  0xf2c14e, // sunflower
  0xebe6da, // cream tee
  0x7b5ea7, // purple fleece
  0xe07b2c, // trail orange
  0x4fa3a5, // teal
  0xd96c8a, // pink
  0x6b8e23, // olive
];
const pantsColors = [0x2f4a6d, 0x41536b, 0xb39b72, 0x5b5f45, 0x3b3b3e, 0x7a5b3e];
const shoeColors = [0x3a2a1e, 0x222326, 0xe8e8e6, 0x8b5a2b, 0xb8412f];

/** The player's own character: a kid-friendly look that matches the green Maluch. */
export const heroLook: PersonLook = {
  skin: 0xd8a37f,
  hair: 0x4a3224,
  shirt: 0x7cc04b,
  pants: 0x34506e,
  shoes: 0xe8e2d6,
  height: 1.62,
  build: 0.4,
  hairStyle: 'cap',
};


/** A police officer: a random face in a navy uniform, peaked cap and black shoes. */
export function officerLook(random: () => number): PersonLook {
  return { ...randomLook(random), shirt: 0x24344f, pants: 0x1a2233, shoes: 0x141516, hairStyle: 'cap', cap: 0x16213a, uniform: 'police', glasses: 'none' };
}

/** Rolls a random look: varied skin, hair and outdoor clothes. Children are 1.2–1.4 m. */
export function randomLook(random: () => number, child = false): PersonLook {
  const pick = <T>(list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const roll = random();
  const pickStyle = (table: [PersonLook['hairStyle'], number][]) => {
    let r = roll;
    for (const [style, share] of table) if ((r -= share) < 0) return style;
    return table[table.length - 1][0];
  };
  const hairStyle = child
    ? pickStyle([['short', 0.35], ['long', 0.25], ['curly', 0.15], ['ponytail', 0.15], ['cap', 0.1]])
    : pickStyle([['short', 0.3], ['long', 0.18], ['curly', 0.1], ['buzz', 0.1], ['ponytail', 0.08], ['cap', 0.14], ['bald', 0.1]]);
  return {
    skin: pick(skins),
    hair: child ? pick(hairs.slice(0, 6)) : pick(hairs),
    shirt: pick(shirts),
    pants: pick(pantsColors),
    shoes: pick(shoeColors),
    height: child ? 1.2 + random() * 0.2 : 1.55 + random() * 0.35,
    build: random(),
    hairStyle,
    beard: child ? 'none' : (['none', 'none', 'none', 'none', 'stubble', 'mustache', 'full'] as const)[Math.floor(random() * 7)],
    glasses: (['none', 'none', 'none', 'none', 'none', 'round', 'square', 'sunglasses'] as const)[Math.floor(random() * 8)],
  };
}

/** Builds a person whose top of head is at `look.height`, feet at y = 0, facing -z. */
export function personModel(look: PersonLook): PersonModel {
  const H = look.height;
  const child = H < 1.45;
  // Children have bigger heads and shorter legs, which reads as "kid" at any distance.
  const s = H / 1.75;
  const hipY = H * (child ? 0.47 : 0.5);
  const shoulderY = H * (child ? 0.77 : 0.8);
  const wide = 1 + look.build * 0.22;
  const shoulderHalf = 0.17 * s * wide * (child ? 1.12 : 1);
  const hipHalf = 0.085 * s * wide;
  const depth = 0.2 * s * (1 + look.build * 0.15);

  // Torso: hips in trouser color, then a shirt that widens to the shoulders.
  const torso = new MeshData();
  const torsoH = shoulderY - hipY;
  torso.box(0, 0.06 * s, 0, hipHalf * 2 + 0.1 * s, 0.14 * s, depth * 0.95, look.pants);
  torso.box(0, 0.12 * s + (torsoH - 0.12 * s - 0.04 * s) / 2, 0, hipHalf * 2 + 0.1 * s, torsoH - 0.16 * s, depth, look.shirt, [
    (shoulderHalf * 2) / (hipHalf * 2 + 0.1 * s),
    1.05,
  ]);
  torso.box(0, torsoH - 0.02 * s, 0, shoulderHalf * 2, 0.08 * s, depth * 1.05, look.shirt, [0.7, 0.8]);
  if (look.uniform === 'police') {
    // A gold badge on the left chest, and a black duty belt.
    torso.box(-shoulderHalf * 0.45, torsoH * 0.72, -depth * 0.53, 0.06 * s, 0.07 * s, 0.015, 0xd9b44a);
    torso.box(0, 0.14 * s, 0, hipHalf * 2 + 0.12 * s, 0.05 * s, depth * 1.02, 0x16181a);
  }

  // Head: neck, faceted head, face details and hair; its top lands exactly on `H`.
  const head = new MeshData();
  const crown = H - shoulderY;
  const neck = 0.05 * crown;
  const hairCap = look.hairStyle === 'bald' ? 0 : 0.022 * s;
  const ry = (crown - neck - hairCap) / 2;
  const rx = ry * (child ? 0.86 : 0.8),
    rz = ry * 0.88;
  const cy = neck + ry;
  head.cylinder([0, -0.03, 0], [0, neck + 0.04, 0], 0.045 * s, 0.045 * s, 6, look.skin);
  head.blob(0, cy, 0, rx, ry, rz, look.skin, 6);
  for (const sign of [-1, 1]) head.box(sign * rx * 0.36, cy + ry * 0.1, -rz * 0.9, 0.022 * s, 0.032 * s, 0.03, 0x241c18);
  head.box(0, cy - ry * 0.12, -rz * 0.97, 0.03 * s, 0.04 * s, 0.03, shade(look.skin, -0.08));
  const hair = look.hair;
  const style = look.hairStyle;
  if (style === 'short' || style === 'long' || style === 'ponytail' || style === 'mohawk') {
    // Hair sits up and back on the head so the face stays clear.
    head.blob(0, cy + ry * 0.28, rz * 0.2, rx * 1.1, ry * 0.72 + hairCap, rz * 0.98, hair, 6);
    if (style === 'long') head.box(0, cy - ry * 0.3, rz * 0.55, rx * 2.05, ry * 1.5, rz * 0.7, hair, [1.05, 1]);
    if (style === 'ponytail') {
      head.blob(0, cy + ry * 0.2, rz * 1.02, rx * 0.32, ry * 0.3, rz * 0.3, hair, 5);
      head.cylinder([0, cy + ry * 0.1, rz * 1.15], [0, cy - ry * 0.9, rz * 1.3], rx * 0.25, rx * 0.12, 5, hair);
    }
    if (style === 'mohawk') head.box(0, cy + ry + hairCap, rz * 0.1, rx * 0.32, 0.12 * s, rz * 1.7, shade(hair, 0.08), [0.6, 0.9]);
  } else if (style === 'buzz') {
    head.blob(0, cy + ry * 0.18, rz * 0.08, rx * 1.03, ry * 0.86 + hairCap * 0.4, rz * 1.0, hair, 6);
  } else if (style === 'curly') {
    head.blob(0, cy + ry * 0.25, rz * 0.15, rx * 1.12, ry * 0.7 + hairCap, rz * 1.0, hair, 6);
    for (const [x, y, z] of [
      [-0.55, 0.55, -0.35],
      [0.55, 0.55, -0.35],
      [0, 0.72, -0.15],
      [-0.75, 0.3, 0.3],
      [0.75, 0.3, 0.3],
      [0, 0.55, 0.6],
    ])
      head.blob(x * rx, cy + y * ry, z * rz, rx * 0.36, ry * 0.3, rz * 0.36, shade(hair, ((x + z) * 0.1) % 0.1), 4);
  } else if (style === 'cap') {
    const capColor = look.cap ?? shade(look.shirt, -0.25);
    head.cylinder([0, cy + ry * 0.25, 0], [0, cy + ry + hairCap, 0], rx * 1.06, rx * 0.78, 7, capColor);
    head.box(0, cy + ry * 0.32, -rz * 1.05, rx * 1.4, 0.025 * s, rz * 0.8, capColor);
    head.box(0, cy - ry * 0.05, rz * 0.55, rx * 1.9, ry * 0.6, rz * 0.5, hair);
  }

  // Facial hair, in the hair color.
  const beard = look.beard ?? 'none';
  if (beard === 'stubble') head.box(0, cy - ry * 0.55, -rz * 0.62, rx * 1.5, ry * 0.42, rz * 0.6, shade(look.skin, -0.18), [1.05, 1]);
  if (beard === 'mustache' || beard === 'full') head.box(0, cy - ry * 0.32, -rz * 0.98, rx * 0.7, ry * 0.12, 0.03, hair);
  if (beard === 'full') head.blob(0, cy - ry * 0.55, -rz * 0.35, rx * 0.92, ry * 0.55, rz * 0.75, hair, 5);
  // Glasses over the eyes.
  const glasses = look.glasses ?? 'none';
  if (glasses !== 'none') {
    const frame = glasses === 'sunglasses' ? 0x111214 : 0x2a2522;
    const lens = glasses === 'sunglasses' ? 0x1d2730 : 0xbcd7e0;
    const ey = cy + ry * 0.1,
      ez = -rz * 0.99;
    for (const side of [-1, 1]) {
      const ex = side * rx * 0.38;
      if (glasses === 'round') head.cylinder([ex, ey, ez + 0.01], [ex, ey, ez - 0.012], 0.034 * s, 0.034 * s, 8, frame);
      else head.box(ex, ey, ez, 0.075 * s, 0.05 * s, 0.022, frame);
      head.box(ex, ey, ez - 0.012, (glasses === 'round' ? 0.045 : 0.06) * s, 0.036 * s, 0.006, lens);
      head.box(side * rx * 0.9, ey, -rz * 0.45, 0.012, 0.012, rz * 1.0, frame);
    }
    head.box(0, ey + 0.005, ez, rx * 0.28, 0.012, 0.015, frame);
  }

  // Arms: a sleeved upper arm, and a bare forearm with a chunky hand from the elbow.
  const armL = H * (child ? 0.37 : 0.4);
  const armR = 0.05 * s * (1 + look.build * 0.2);
  const upperArmL = armL * 0.48;
  const upperArm = new MeshData();
  upperArm.cylinder([0, 0.045, 0], [0, -upperArmL - 0.02, 0], armR * 1.12, armR, 6, look.shirt);
  const forearm = new MeshData();
  forearm.cylinder([0, 0.02, 0], [0, -armL * 0.4, 0], armR * 0.85, armR * 0.75, 6, look.skin);
  forearm.box(0, -armL * 0.45, 0, armR * 1.4, armR * 2.2, armR * 1.7, look.skin);

  // Legs: a trouser thigh, then a shin and a shoe whose sole sits exactly on the ground.
  const shoeH = 0.08 * s;
  const legW = hipHalf * 1.05 + 0.03 * s;
  const thighL = (hipY - shoeH) * 0.5;
  const shinL = hipY - thighL;
  const thigh = new MeshData();
  thigh.box(0, (0.03 - thighL - 0.02) / 2, 0, legW, thighL + 0.05, legW * 1.05, look.pants);
  const shin = new MeshData();
  shin.box(0, (0.02 - (shinL - shoeH)) / 2, 0, legW * 0.92, shinL - shoeH + 0.02, legW * 0.98, look.pants);
  shin.box(0, -shinL + shoeH / 2, -0.035 * s, legW * 1.02, shoeH, legW * 1.6, look.shoes, [0.95, 0.85]);

  const armX = shoulderHalf + armR * 0.9;
  const shoulder = shoulderY - 0.05 * s - hipY;
  const parts: PersonModel['parts'] = {
    torso: { mesh: torso, pivot: [0, hipY, 0], parent: null },
    head: { mesh: head, pivot: [0, shoulderY - hipY, 0], parent: 'torso' },
    leftUpperArm: { mesh: upperArm, pivot: [-armX, shoulder, 0], parent: 'torso' },
    rightUpperArm: { mesh: upperArm, pivot: [armX, shoulder, 0], parent: 'torso' },
    leftForearm: { mesh: forearm, pivot: [0, -upperArmL, 0], parent: 'leftUpperArm' },
    rightForearm: { mesh: forearm, pivot: [0, -upperArmL, 0], parent: 'rightUpperArm' },
    leftThigh: { mesh: thigh, pivot: [-hipHalf - 0.005, hipY, 0], parent: null },
    rightThigh: { mesh: thigh, pivot: [hipHalf + 0.005, hipY, 0], parent: null },
    leftShin: { mesh: shin, pivot: [0, -thighL, 0], parent: 'leftThigh' },
    rightShin: { mesh: shin, pivot: [0, -thighL, 0], parent: 'rightThigh' },
  };
  return { parts, height: H, arm: { upper: upperArmL, lower: armL * 0.45 } };
}
