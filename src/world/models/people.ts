// Chunky, toy-like townsfolk with knees and elbows. Each segment hangs from its own joint
// so the renderer can animate walking, running, jumping and tumbling.
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';
import type { PersonLook, PersonModel } from './types';
import { suitModel } from './suits';
import { camouflage, headGear } from './army';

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
  return { ...randomLook(random), shirt: 0x24344f, pants: 0x1a2233, shoes: 0x141516, hairStyle: 'cap', cap: 0x16213a, uniform: 'police', glasses: 'none', top: 'tee', bottom: 'pants', bag: 'none', senior: false };
}

/** Rolls a random look: varied skin, hair and outdoor clothes. Children are 1.2–1.4 m; about one adult in eight is a senior. */
export function randomLook(random: () => number, child = false): PersonLook {
  const pick = <T>(list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const weighted = <T>(table: [T, number][]) => {
    let r = random();
    for (const [value, share] of table) if ((r -= share) < 0) return value;
    return table[table.length - 1][0];
  };
  const senior = !child && random() < 0.12;
  const hairStyle = child
    ? weighted<PersonLook['hairStyle']>([['short', 0.32], ['long', 0.22], ['curly', 0.14], ['ponytail', 0.14], ['cap', 0.1], ['beanie', 0.08]])
    : senior
      ? weighted<PersonLook['hairStyle']>([['short', 0.35], ['bald', 0.2], ['buzz', 0.1], ['curly', 0.1], ['sunhat', 0.15], ['cap', 0.1]])
      : weighted<PersonLook['hairStyle']>([['short', 0.26], ['long', 0.16], ['curly', 0.09], ['buzz', 0.09], ['ponytail', 0.07], ['cap', 0.13], ['bald', 0.08], ['beanie', 0.06], ['sunhat', 0.06]]);
  return {
    skin: pick(skins),
    hair: senior ? pick(seniorHair) : child ? pick(hairs.slice(0, 6)) : pick(hairs.slice(0, 6).concat(hairs[7])),
    shirt: pick(shirts),
    pants: pick(pantsColors),
    shoes: pick(shoeColors),
    height: child ? 1.2 + random() * 0.2 : senior ? 1.52 + random() * 0.28 : 1.55 + random() * 0.35,
    build: random(),
    hairStyle,
    cap: pick(hatColors),
    beard: child ? 'none' : (['none', 'none', 'none', 'none', 'stubble', 'mustache', 'full'] as const)[Math.floor(random() * 7)],
    glasses: (['none', 'none', 'none', 'none', 'none', 'round', 'square', 'sunglasses'] as const)[Math.floor(random() * 8 * (senior ? 0.7 : 1) + (senior ? 2.4 : 0))],
    top: weighted<NonNullable<PersonLook['top']>>(child ? [['tee', 0.45], ['hoodie', 0.25], ['long', 0.2], ['tank', 0.1]] : [['tee', 0.33], ['long', 0.2], ['hoodie', 0.14], ['jacket', 0.18], ['tank', 0.15]]),
    jacket: pick(jackets),
    bottom: weighted<NonNullable<PersonLook['bottom']>>(senior ? [['pants', 0.8], ['skirt', 0.12], ['shorts', 0.08]] : [['pants', 0.55], ['shorts', 0.3], ['skirt', 0.15]]),
    bag: random() < (child ? 0.35 : 0.15) ? 'backpack' : 'none',
    senior,
  };
}

const hatColors = [0x5d8f37, 0xb33a35, 0x2f5f9e, 0xe6b532, 0x2b2f36, 0xebe6da];

/** Eye colors, shared so checks can find them. */
export const eyeWhite = 0xf4f1ea;
export const eyePupil = 0x241c18;
/** Gray and white hair for seniors. */
export const seniorHair = [0x9a9a98, 0xc9c9c6, 0xe8e6e1];
/** A shoe's sole: a darker shade of the shoe. */
export const soleOf = (shoes: number) => shade(shoes, -0.35);
const jackets = [0x3e5f8a, 0x2b2b2e, 0x5b6b3a, 0xa8835a, 0x23324d, 0x9e3b32];

/** Builds a person whose top of head is at `look.height`, feet at y = 0, facing -z. A hero wears his suit (and stands his own height). */
export function personModel(look: PersonLook): PersonModel {
  return look.suit ? suitModel(look, bodyModel) : bodyModel(look);
}

/**
 * A limb as a tapered tube eight sides round: `rings` of [y, half-width across, half-depth],
 * top down, closed at both ends.
 */
function limbTube(m: MeshData, rings: [number, number, number][], paint: Color) {
  m.tube(
    rings.map(([y, rx, rz]) =>
      Array.from({ length: 8 }, (_, i): Vec3 => {
        const a = (Math.PI * 2 * (i + 0.5)) / 8;
        return [Math.cos(a) * rx, y, Math.sin(a) * rz];
      }),
    ),
    paint,
  );
}

function bodyModel(look: PersonLook): PersonModel {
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
  const top = look.top ?? 'tee';
  const bottom = look.bottom ?? 'pants';
  const jacket = look.jacket ?? jackets[0];
  // Sleeves: the jacket's color over the shirt, bare arms in a tank top.
  const sleeve = top === 'jacket' ? jacket : look.shirt;
  const hipW = hipHalf * 2 + 0.1 * s;
  // Clothes drawn through `cloth` come out in camouflage when you wear it.
  const camo = look.camo && look.camo !== 'none' ? look.camo : null;
  const cloth = (mesh: MeshData, draw: (m: MeshData) => void) => {
    if (!camo) return draw(mesh);
    const plain = new MeshData();
    draw(plain);
    mesh.append(camouflage(plain, camo));
  };

  // The hips: trousers (or a skirt), and the shirt's hem down to them.
  const torso = new MeshData();
  const torsoH = shoulderY - hipY;
  const waist = torsoH * 0.38;
  const hemTop = waist + 0.02;
  cloth(torso, (m) => {
    m.box(0, 0.06 * s, 0, hipW, 0.14 * s, depth * 0.95, look.pants);
    m.box(0, (0.12 * s + hemTop) / 2, 0, hipW * 1.02, hemTop - 0.12 * s, depth, top === 'jacket' ? jacket : look.shirt, [1.04, 1.02]);
    if (top === 'jacket') m.box(0, (0.12 * s + hemTop) / 2, -depth * 0.51, hipW * 0.32, hemTop - 0.12 * s, 0.012, look.shirt);
    if (bottom === 'skirt') m.box(0, -0.06 * s, 0, hipW * 1.18, 0.3 * s, depth * 1.15, look.pants, [0.82, 0.85]);
    if (look.build > 0.75) m.blob(0, waist * 0.75, -depth * 0.32, hipW * 0.42, waist * 0.45, depth * 0.35, look.shirt, 5);
  });
  if (look.uniform === 'police') torso.box(0, 0.14 * s, 0, hipW + 0.02 * s, 0.05 * s, depth * 1.02, 0x16181a);
  if (look.belt === 'army') {
    // A web belt with a buckle in front and pouches at the hips and back.
    const web = camo === 'desert' ? 0x6b5636 : camo === 'snow' ? 0x8f969e : 0x2b2e20;
    torso.box(0, 0.14 * s, 0, hipW * 1.07, 0.055 * s, depth * 1.12, web);
    torso.box(0, 0.14 * s, -depth * 0.575, 0.055 * s, 0.045 * s, 0.014, 0x8f8a72);
    for (const side of [-1, 1]) {
      torso.box(side * hipW * 0.31, 0.115 * s, -depth * 0.62, 0.07 * s, 0.085 * s, 0.035 * s, shade(web, 0.12));
      torso.box(side * hipW * 0.555, 0.11 * s, 0, 0.035 * s, 0.09 * s, 0.075 * s, shade(web, -0.08));
    }
    torso.box(0, 0.12 * s, depth * 0.62, hipW * 0.42, 0.08 * s, 0.04 * s, shade(web, 0.12));
  }

  // The chest, from the waist up to the shoulders.
  const chest = new MeshData();
  const chestH = torsoH - waist;
  const body = top === 'jacket' ? jacket : look.shirt;
  cloth(chest, (m) => {
    m.box(0, (chestH - 0.04 * s) / 2 - 0.02, 0, hipW * 1.02, chestH - 0.04 * s + 0.04, depth, body, [(shoulderHalf * 2) / (hipW * 1.02), 1.05]);
    if (top === 'tank') m.box(0, chestH - 0.02 * s, 0, shoulderHalf * 1.3, 0.06 * s, depth * 1.02, look.shirt, [0.8, 0.85]);
    else m.box(0, chestH - 0.02 * s, 0, shoulderHalf * 2, 0.08 * s, depth * 1.05, body, [0.7, 0.8]);
    if (top === 'jacket') {
      // The shirt shows down the open front, with a collar either side.
      m.box(0, chestH * 0.48, -depth * 0.51, shoulderHalf * 0.55, chestH * 0.96, 0.014, look.shirt, [1.15, 1]);
      for (const side of [-1, 1]) m.box(side * shoulderHalf * 0.34, chestH * 0.86, -depth * 0.53, 0.05 * s, chestH * 0.22, 0.016, shade(jacket, -0.12));
    }
    if (top === 'hoodie') {
      m.blob(0, chestH + 0.01 * s, depth * 0.5, shoulderHalf * 0.62, 0.07 * s, depth * 0.32, shade(look.shirt, -0.06), 5);
      m.box(0, chestH * 0.18, -depth * 0.52, hipW * 0.62, chestH * 0.26, 0.014, shade(look.shirt, -0.1));
    }
  });
  if (top === 'hoodie') for (const side of [-1, 1]) chest.box(side * 0.025 * s, chestH * 0.72, -depth * 0.53, 0.008, chestH * 0.24, 0.008, 0xebe6da);
  if (look.uniform === 'police') chest.box(-shoulderHalf * 0.45, chestH * 0.62, -depth * 0.53, 0.06 * s, 0.07 * s, 0.015, 0xd9b44a);
  if ((look.bag ?? 'none') === 'backpack') {
    const color = [0xc0392b, 0x2f5f9e, 0x5b6b3a, 0xe6b532, 0x2b2f36][Math.round(look.shirt / 997) % 5];
    const bagD = 0.14 * s;
    chest.box(0, chestH * 0.45, depth / 2 + bagD / 2, shoulderHalf * 1.25, chestH * 0.75, bagD, color, [0.92, 0.85]);
    chest.box(0, chestH * 0.3, depth / 2 + bagD + 0.012, shoulderHalf * 0.8, chestH * 0.28, 0.025, shade(color, -0.15));
    for (const side of [-1, 1]) chest.box(side * shoulderHalf * 0.55, chestH * 0.55, -depth * 0.52, 0.035 * s, chestH * 0.85, 0.012, shade(color, -0.25));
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
  head.blob(0, cy, 0, rx, ry, rz, look.skin, 8);
  // Ears, eyes (whites with pupils), eyebrows, nose and mouth.
  for (const sign of [-1, 1]) {
    head.blob(sign * rx * 0.98, cy, rz * 0.05, rx * 0.16, ry * 0.24, rz * 0.12, shade(look.skin, -0.05), 4);
    const ex = sign * rx * 0.36,
      ey = cy + ry * 0.1;
    const eye = (child ? 0.06 : 0.05) * s;
    head.box(ex, ey, -rz * 0.9, eye, eye * 0.8, 0.03, eyeWhite);
    head.box(ex + sign * eye * 0.08, ey - eye * 0.05, -rz * 0.9 - 0.012, eye * 0.5, eye * 0.62, 0.012, eyePupil);
    const brow = look.hairStyle === 'bald' ? shade(look.skin, -0.35) : look.hair;
    head.box(ex, ey + eye * 0.85, -rz * 0.86, eye * 1.15, eye * 0.22, 0.03, brow);
  }
  head.box(0, cy - ry * 0.12, -rz * 0.97, 0.03 * s, 0.04 * s, 0.03, shade(look.skin, -0.08));
  head.box(0, cy - ry * 0.45, -rz * 0.86, 0.06 * s, 0.014 * s, 0.03, shade(look.skin, -0.3));
  const hair = look.hair;
  // A helmet takes a hat's place, and flattens all but long hair.
  const style = look.helmet === 'army' && !['long', 'ponytail', 'bald'].includes(look.hairStyle) ? 'buzz' : look.hairStyle;
  const hat = look.cap ?? shade(look.shirt, -0.25);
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
    head.cylinder([0, cy + ry * 0.25, 0], [0, cy + ry + hairCap, 0], rx * 1.06, rx * 0.78, 7, hat);
    head.box(0, cy + ry * 0.32, -rz * 1.05, rx * 1.4, 0.025 * s, rz * 0.8, hat);
    head.box(0, cy - ry * 0.05, rz * 0.55, rx * 1.9, ry * 0.6, rz * 0.5, hair);
  } else if (style === 'beanie') {
    // A knit hat pulled down to the brows, with a folded band.
    head.blob(0, cy + ry * 0.32, rz * 0.05, rx * 1.1, ry * 0.68 + hairCap, rz * 1.06, hat, 6);
    head.cylinder([0, cy + ry * 0.12, 0.01], [0, cy + ry * 0.42, 0.01], rx * 1.14, rx * 1.1, 8, shade(hat, -0.1));
    head.box(0, cy - ry * 0.15, rz * 0.6, rx * 1.7, ry * 0.5, rz * 0.4, hair);
  } else if (style === 'sunhat') {
    // A round crown and a wide, drooping brim.
    head.cylinder([0, cy + ry * 0.3, 0], [0, cy + ry + hairCap, 0], rx * 1.08, rx * 0.92, 8, hat);
    head.cylinder([0, cy + ry * 0.3, 0], [0, cy + ry * 0.36, 0], rx * 2.1, rx * 1.15, 10, shade(hat, -0.06));
    head.cylinder([0, cy + ry * 0.32, 0], [0, cy + ry * 0.45, 0], rx * 1.1, rx * 1.09, 8, shade(hat, -0.3));
    head.box(0, cy - ry * 0.2, rz * 0.55, rx * 1.9, ry * 0.7, rz * 0.5, hair);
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
  headGear(head, look, { s, cy, rx, ry, rz, hairCap });

  // Arms: an upper arm (sleeved, or bare in a tank top), then a forearm (bare under a T-shirt,
  // sleeved otherwise) ending in a mitten hand with its thumb forward.
  const armL = H * (child ? 0.37 : 0.4);
  const armR = 0.05 * s * (1 + look.build * 0.2);
  const upperArmL = armL * 0.48;
  const upperArm = new MeshData();
  const drawUpperArm = (m: MeshData) => m.cylinder([0, 0.045, 0], [0, -upperArmL - 0.02, 0], armR * 1.12, armR, 8, top === 'tank' ? look.skin : sleeve);
  if (top === 'tank') drawUpperArm(upperArm);
  else cloth(upperArm, drawUpperArm);
  if (top === 'tee') cloth(upperArm, (m) => m.cylinder([0, -upperArmL * 0.45, 0], [0, -upperArmL * 0.55, 0], armR * 1.16, armR * 1.12, 8, shade(look.shirt, -0.06)));
  const forearm = new MeshData();
  const longSleeve = top === 'long' || top === 'hoodie' || top === 'jacket';
  if (longSleeve) {
    cloth(forearm, (m) => {
      m.cylinder([0, 0.02, 0], [0, -armL * 0.34, 0], armR * 0.92, armR * 0.85, 8, sleeve);
      m.cylinder([0, -armL * 0.33, 0], [0, -armL * 0.37, 0], armR * 0.9, armR * 0.9, 8, shade(sleeve, -0.1));
    });
    forearm.cylinder([0, -armL * 0.37, 0], [0, -armL * 0.41, 0], armR * 0.72, armR * 0.72, 8, look.skin);
  } else forearm.cylinder([0, 0.02, 0], [0, -armL * 0.4, 0], armR * 0.85, armR * 0.75, 8, look.skin);
  const palmY = -armL * 0.44;
  forearm.box(0, palmY, 0, armR * 1.25, armR * 1.6, armR * 1.6, look.skin);
  forearm.box(0, palmY - armR * 1.15, 0.002, armR * 1.15, armR * 0.9, armR * 1.45, look.skin, [1, 0.9]);
  forearm.box(0, palmY + armR * 0.15, -armR * 1.05, armR * 0.5, armR * 0.9, armR * 0.55, shade(look.skin, -0.04));

  // Legs: a thigh, then a shin and a shoe whose sole sits exactly on the ground. Shorts and
  // skirts leave the legs bare below them.
  const shoeH = 0.08 * s;
  const legW = hipHalf * 1.05 + 0.03 * s;
  const thighL = (hipY - shoeH) * 0.5;
  const shinL = hipY - thighL;
  const thigh = new MeshData();
  // Out to the old box's faces at the hip, narrowing to the knee, where the shin meets it.
  const drawThigh = (m: MeshData) =>
    limbTube(
      m,
      [
        [0.03, legW * 0.5, legW * 0.525],
        [-thighL * 0.5, legW * 0.48, legW * 0.51],
        [-thighL - 0.02, legW * 0.46, legW * 0.49],
      ],
      bottom === 'skirt' ? look.skin : look.pants,
    );
  if (bottom === 'skirt') drawThigh(thigh);
  else cloth(thigh, drawThigh);
  if (bottom === 'shorts') cloth(thigh, (m) => m.box(0, -thighL + 0.02, 0, legW * 1.06, 0.05 * s, legW * 1.1, shade(look.pants, -0.08)));
  const shin = new MeshData();
  // From the knee down past the calf, then narrowing to the ankle.
  const shinH = shinL - shoeH;
  const drawShin = (m: MeshData) =>
    limbTube(
      m,
      [
        [0.02, legW * 0.46, legW * 0.49],
        [-shinH * 0.3, legW * 0.46, legW * 0.49],
        [-shinH, legW * 0.34, legW * 0.37],
      ],
      bottom === 'pants' ? look.pants : look.skin,
    );
  if (bottom === 'pants') cloth(shin, drawShin);
  else drawShin(shin);
  // Army boots: black, or tan with desert camouflage, in place of the shoes.
  const boots = look.boots === 'army';
  const shoes = !boots ? look.shoes : camo === 'desert' ? 0x9c7a4f : 0x25221e;
  // The shoe: a darker sole, the upper, and a rounded toe cap.
  const soleH = shoeH * 0.3;
  shin.box(0, -shinL + soleH / 2, -0.035 * s, legW * (boots ? 1.14 : 1.06), soleH, legW * 1.7, soleOf(shoes));
  shin.box(0, -shinL + soleH + (shoeH - soleH) / 2, -0.03 * s, legW * 1.02, shoeH - soleH, legW * 1.55, shoes, [0.95, 0.8]);
  shin.blob(0, -shinL + soleH + (shoeH - soleH) * 0.7, -0.035 * s - legW * 0.62, legW * 0.5, (shoeH - soleH) * 0.7, legW * 0.3, shoes, 5);
  if (look.boots === 'snowshoes') {
    // Snowshoes strapped under the shoes (specs/48-seasons.md#clothes): a wide rounded frame
    // with a dark deck, an aluminum rim and a binding over the toes.
    const y = -shinL + 0.008;
    shin.box(0, y, -0.06 * s, 0.24 * s, 0.016, 0.56 * s, 0x30343a, [0.7, 1]);
    shin.box(0, y + 0.009, -0.06 * s, 0.26 * s, 0.012, 0.04, 0xb9bec6);
    shin.box(0, y + 0.009, -0.32 * s, 0.17 * s, 0.012, 0.03, 0xb9bec6);
    shin.box(0, y + 0.035 * s, -0.08 * s, legW * 1.15, 0.03 * s, 0.12 * s, 0x1d1f22);
  }
  if (boots) {
    // The boot's top up the calf, with a padded collar and laces up the front.
    const bootTop = shoeH + shinL * 0.34;
    shin.box(0, -shinL + (shoeH * 0.7 + bootTop) / 2, 0, legW * 1.08, bootTop - shoeH * 0.7, legW * 1.14, shoes);
    shin.box(0, -shinL + bootTop, 0, legW * 1.15, 0.03 * s, legW * 1.21, shade(shoes, 0.18));
    for (let i = 0; i < 3; i++) shin.box(0, -shinL + shoeH + ((bootTop - shoeH) * (i + 0.5)) / 3, -legW * 0.585, legW * 0.5, 0.012 * s, 0.01, shade(shoes, 0.45));
  }

  const armX = shoulderHalf + armR * 0.9;
  const shoulder = shoulderY - 0.05 * s - hipY - waist;
  const parts: PersonModel['parts'] = {
    torso: { mesh: torso, pivot: [0, hipY, 0], parent: null },
    chest: { mesh: chest, pivot: [0, waist, 0], parent: 'torso' },
    head: { mesh: head, pivot: [0, shoulderY - hipY - waist, 0], parent: 'chest' },
    leftUpperArm: { mesh: upperArm, pivot: [-armX, shoulder, 0], parent: 'chest' },
    rightUpperArm: { mesh: upperArm, pivot: [armX, shoulder, 0], parent: 'chest' },
    leftForearm: { mesh: forearm, pivot: [0, -upperArmL, 0], parent: 'leftUpperArm' },
    rightForearm: { mesh: forearm, pivot: [0, -upperArmL, 0], parent: 'rightUpperArm' },
    leftThigh: { mesh: thigh, pivot: [-hipHalf - 0.005, hipY, 0], parent: null },
    rightThigh: { mesh: thigh, pivot: [hipHalf + 0.005, hipY, 0], parent: null },
    leftShin: { mesh: shin, pivot: [0, -thighL, 0], parent: 'leftThigh' },
    rightShin: { mesh: shin, pivot: [0, -thighL, 0], parent: 'rightThigh' },
  };
  return { parts, height: H, arm: { upper: upperArmL, lower: armL * 0.45 }, stoop: look.senior ? 9 : 0 };
}
