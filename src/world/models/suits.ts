// Superhero suits (specs/37-superheroes.md): each hero is a regular jointed body in his
// colors, with the costume's pieces (masks, cowls, belts, gloves, boots, emblems, a cape)
// added on the parts they move with. Faces that show keep the player's skin tone.
import { MeshData, shade, type Color } from '../lowpoly';
import type { PersonLook, PersonModel, SuitId } from './types';
import { headShape, measureBody as measure, skullCover, type Body } from './body-shell';

/** Each hero's height, m. */
export const suitHeights: Record<SuitId, number> = { webshot: 1.78, wolfclaw: 1.6, eyeblast: 1.88, steelsuit: 1.9, billionaire: 1.88, hangreen: 2.6 };

/** How broad each hero is (0 slim – 1 broad). */
const builds: Record<SuitId, number> = { webshot: 0.35, wolfclaw: 0.95, eyeblast: 0.5, steelsuit: 0.85, billionaire: 0.85, hangreen: 1 };

/**
 * Suit colors (specs/56-suit-station.md#each-heros-paints): each hero has three paints, each
 * Classic (his own color) or one of the shared colors below. A look carries them as
 * `paint: 'red,navy,classic'`, for the hero it's dressed as.
 */
export const suitPaintNames = ['classic', 'red', 'orange', 'gold', 'yellow', 'lime', 'green', 'teal', 'sky', 'blue', 'navy', 'purple', 'pink', 'white', 'black', 'chrome', 'neon'] as const;
export type SuitPaintName = (typeof suitPaintNames)[number];

/** The paints a hero earns with gold in all three of his rescues (specs/57-rescues.md#rewards). */
export const suitRewardPaints = ['chrome', 'neon'] as const;

/** The paints the station steps through: the shared ones, and the rewards once he's earned them. */
export function suitPaintChoices(rewards: boolean): readonly SuitPaintName[] {
  return rewards ? suitPaintNames : suitPaintNames.filter((n) => !(suitRewardPaints as readonly string[]).includes(n));
}

export const suitPaintColors: Record<Exclude<SuitPaintName, 'classic'>, Color> = {
  red: 0xd42a2a,
  orange: 0xe8701c,
  gold: 0xd9a21f,
  yellow: 0xf3d230,
  lime: 0x8ed13a,
  green: 0x2e8b45,
  teal: 0x1d9c98,
  sky: 0x5ab3e8,
  blue: 0x2756cc,
  navy: 0x1b2a60,
  purple: 0x7440b2,
  pink: 0xe96aa7,
  white: 0xeeeeea,
  black: 0x1b1c20,
  // The rewards: a bright, mirror-like silver, and an electric green-cyan.
  chrome: 0xf3f6fa,
  neon: 0x3dffc8,
};

/** What each hero's three paints are called at the station. */
export const suitPaintLabels: Record<SuitId, readonly [string, string, string]> = {
  webshot: ['Suit', 'Sides', 'Webbing'],
  wolfclaw: ['Suit', 'Trim', 'Belt'],
  eyeblast: ['Suit', 'Harness', 'Visor'],
  steelsuit: ['Armor', 'Plating', 'Glow'],
  billionaire: ['Suit', 'Cowl & cape', 'Belt'],
  hangreen: ['Skin', 'Shorts', 'Hair'],
};

/** A hero's paints as a look asks for them: a color each, or null for Classic. */
export type SuitPaints = readonly [Color | null, Color | null, Color | null];

/** The paints in a look's `paint`, Classic for a name it doesn't know (or a malformed list). */
export function suitPaints(look: { paint?: string }): SuitPaints {
  const names = typeof look.paint === 'string' ? look.paint.split(',') : [];
  if (names.length !== 3) return [null, null, null];
  const color = (n: string) => (Object.hasOwn(suitPaintColors, n) ? suitPaintColors[n as keyof typeof suitPaintColors] : null);
  return [color(names[0]), color(names[1]), color(names[2])];
}

/** Paint k's color, or `classic` (exactly) when it's Classic. */
const paintOr = (p: SuitPaints, k: number, classic: Color) => p[k] ?? classic;
/** A shade of paint k, or `classic` (exactly) when it's Classic: for a part a tone off the paint. */
const shadeOr = (p: SuitPaints, k: number, classic: Color, amount: number) => {
  const c = p[k];
  return c === null ? classic : shade(c, amount);
};

const red = 0xc8202c,
  blue = 0x1f4fa8,
  black = 0x15161a,
  white = 0xf4f4f0,
  silver = 0xd8dde3,
  gold = 0xe0a92e;

/** Each hero's three paints in Classic: his own colors. */
export const suitClassicPaints: Record<SuitId, readonly [Color, Color, Color]> = {
  webshot: [red, blue, black],
  wolfclaw: [0xf2c218, blue, 0xb3262b],
  eyeblast: [0x1d2f6e, 0xe9b929, 0xe0232f],
  steelsuit: [red, gold, 0xcff6ff],
  billionaire: [0x7d828c, black, 0xe2b72d],
  hangreen: [0x5d9e3a, 0x6a3a8c, 0x1b1d17],
};

/**
 * The plain body each suit starts from: colors, a long-sleeved top, pants, no hair and no
 * extras. `skin` is the player's, for the heroes whose face shows.
 */
function baseLook(suit: SuitId, skin: Color, p: SuitPaints): PersonLook {
  const plain = { height: suitHeights[suit], build: builds[suit], hairStyle: 'bald', beard: 'none', glasses: 'none', top: 'long', bottom: 'pants', bag: 'none' } as const;
  const [a, b, c] = suitClassicPaints[suit].map((classic, k) => paintOr(p, k, classic));
  switch (suit) {
    case 'webshot':
      return { ...plain, skin: a, hair: black, shirt: a, pants: b, shoes: a };
    case 'wolfclaw':
      return { ...plain, skin, hair: black, shirt: a, pants: a, shoes: b, neck: b };
    case 'eyeblast':
      return { ...plain, skin, hair: 0x4a3224, shirt: a, pants: a, shoes: b, neck: a };
    case 'steelsuit':
      return { ...plain, skin: a, hair: black, shirt: a, pants: a, shoes: a };
    case 'billionaire':
      return { ...plain, skin, hair: black, shirt: a, pants: a, shoes: b, neck: b };
    case 'hangreen':
      return { ...plain, skin: a, hair: c, shirt: a, pants: b, shoes: a, top: 'tank', bottom: 'shorts', hairStyle: 'short' };
  }
}


/** A mitten glove over the hand (palm, fingers and thumb). */
function glove(forearm: MeshData, b: Body, color: Color, cuff = 1.3) {
  const { armR, palmY } = b;
  forearm.box(0, palmY - armR * 0.3, 0.002, armR * 1.4, armR * 2.9, armR * 1.75, color, [1, 0.95]);
  forearm.box(0, palmY + armR * 0.15, -armR * 1.1, armR * 0.62, armR * 1.0, armR * 0.66, color);
  // The cuff up the wrist.
  forearm.cylinder([0, palmY + armR * 0.6, 0], [0, palmY + armR * (0.6 + cuff), 0], armR * 1.02, armR * 0.98, 6, shade(color, -0.06));
}

/** A boot up the shin from the shoe, in the shoes' color. */
function boot(shin: MeshData, b: Body, color: Color, up = 0.45) {
  const { shinL, shoeH, legW } = b;
  const bottom = -shinL + shoeH * 0.9,
    top = -shinL + shinL * up;
  shin.box(0, (bottom + top) / 2, 0, legW * 1.02, top - bottom, legW * 1.08, color, [1.04, 1.04]);
}

/** A belt round the hips. */
function belt(torso: MeshData, b: Body, color: Color, buckle?: Color) {
  torso.box(0, 0.14 * b.s, 0, b.hipW + 0.025 * b.s, 0.05 * b.s, b.depth * 1.04, color);
  if (buckle !== undefined) torso.box(0, 0.14 * b.s, -b.depth * 0.53, 0.06 * b.s, 0.045 * b.s, 0.015, buckle);
}

/**
 * A cowl over the top, back and sides of the head that leaves the lower face bare (the mask
 * covers the eyes): lofted over the skull itself, so none of it shows through.
 */
function cowl(head: MeshData, b: Body, color: Color) {
  skullCover(head, b, 0.007 * b.s, { front: 0.62, side: 0.28, nape: 0.06 }, color);
  // The ears stand out past it: the cowl covers them too.
  const { ring, yAt, widen } = headShape(b);
  const [w] = ring(0.5);
  for (const sign of [-1, 1]) head.blob(sign * w * widen * 0.98, yAt(0.5), b.face * 0.04, b.face * 0.075, b.face * 0.15, b.face * 0.085, color, 4);
}

/** A mask over the upper face, from the brow to just below the eyes, hiding them. */
function faceMask(head: MeshData, b: Body, color: Color) {
  const { rx, ry, rz, cy } = b;
  head.box(0, cy + ry * 0.38, -rz * 0.52, rx * 2.04, ry * 0.94, rz * 1.0, color, [0.82, 0.85]);
}

/** White eye slits on a mask, tilted up toward the temples. */
function slits(head: MeshData, b: Body, wide = 0.42, tall = 0.13) {
  const { rx, ry, rz, cy } = b;
  for (const side of [-1, 1]) head.box(side * rx * 0.4, cy + ry * 0.16, -rz * 1.04, rx * wide, ry * tall, 0.012, white, [1.15, 1]);
}

/** Panels on the sides of the chest and hips (Webshot's blue, Wolfclaw's). */
function sides(chest: MeshData, torso: MeshData, b: Body, color: Color) {
  const { chestH, hipW, depth, shoulderHalf, waist, s } = b;
  for (const side of [-1, 1]) {
    chest.box(side * (hipW * 0.5 + 0.004), chestH * 0.42, 0, 0.012, chestH * 0.8, depth * 0.8, color, [1 + (shoulderHalf - hipW / 2) / 0.006, 1]);
    torso.box(side * (hipW * 0.51 + 0.004), (0.12 * s + waist) / 2, 0, 0.012, waist - 0.1 * s, depth * 0.8, color);
  }
}

function webshot(m: PersonModel, b: Body, p: SuitPaints) {
  const { head, chest, torso, leftUpperArm: upperArm, leftForearm: forearm, leftShin: shin } = meshes(m);
  const { rx, ry, rz, cy, chestH, depth, hipW, s, armR, upperArmL } = b;
  // The mask covers the eyes; big white lenses rimmed in black, wider at the top.
  const suit = paintOr(p, 0, red),
    sideColor = paintOr(p, 1, blue),
    web = paintOr(p, 2, black);
  faceMask(head, b, suit);
  for (const side of [-1, 1]) {
    const ex = side * rx * 0.5,
      ey = cy + ry * 0.2;
    head.box(ex, ey, -rz * 1.04, rx * 0.6, ry * 0.58, 0.016, web, [1.3, 1]);
    head.box(ex, ey + ry * 0.02, -rz * 1.04 - 0.008, rx * 0.46, ry * 0.44, 0.01, white, [1.35, 1]);
  }
  // A web line down the middle of the face.
  head.box(0, cy - ry * 0.2, -rz * 0.98, 0.006, ry * 0.9, 0.012, web);
  sides(chest, torso, b, sideColor);
  // Web lines over the chest, and the black spider.
  const front = -depth * 0.53;
  for (const x of [-0.6, -0.2, 0.2, 0.6]) chest.box(x * hipW * 0.5, chestH * 0.45, front, 0.006, chestH * 0.85, 0.008, web);
  for (const y of [0.2, 0.5, 0.8]) chest.box(0, chestH * y, front, hipW * 0.9, 0.006, 0.008, web);
  chest.blob(0, chestH * 0.6, front - 0.008, 0.035 * s, 0.05 * s, 0.012, web, 4);
  for (const side of [-1, 1])
    for (const [a, l] of [
      [0.5, 0.09],
      [0.15, 0.08],
      [-0.2, 0.08],
      [-0.55, 0.09],
    ])
      chest.box(side * (0.03 * s + l * s * 0.5 * Math.cos(a)), chestH * 0.6 + l * s * 0.5 * Math.sin(a), front - 0.01, l * s, 0.008, 0.008, web);
  // Blue upper arms, red gloves (the skin is red), red boots.
  upperArm.cylinder([0, 0.05, 0], [0, -upperArmL - 0.02, 0], armR * 1.2, armR * 1.08, 6, sideColor);
  for (const y of [0.3, 0.65]) forearm.cylinder([0, y * b.palmY, 0], [0, y * b.palmY - 0.006, 0], armR * 0.95, armR * 0.95, 6, web);
  boot(shin, b, suit, 0.55);
}

function wolfclaw(m: PersonModel, b: Body, p: SuitPaints) {
  const { head, chest, torso, leftUpperArm: upperArm, leftForearm: forearm, leftShin: shin } = meshes(m);
  const { rx, ry, rz, cy, chestH, depth, hipW, s, armR, shoulderHalf } = b;
  const trim = paintOr(p, 1, blue);
  cowl(head, b, trim);
  // The mask over the eyes, black flashes sweeping up from them into tall fins at the temples.
  faceMask(head, b, trim);
  for (const side of [-1, 1]) {
    head.cone([side * rx * 0.75, cy + ry * 0.45, rz * 0.05], [side * rx * 1.05, cy + ry * 1.0 + 0.13 * s, rz * 0.45], rx * 0.3, 4, trim);
    head.box(side * rx * 0.5, cy + ry * 0.3, -rz * 1.03, rx * 0.55, ry * 0.45, 0.01, black, [1.5, 1]);
  }
  slits(head, b, 0.36, 0.12);
  sides(chest, torso, b, trim);
  // Black tiger stripes down the blue sides.
  for (const side of [-1, 1])
    for (const y of [0.25, 0.45, 0.65]) chest.box(side * (hipW * 0.5 + 0.006), chestH * y, -depth * 0.2, 0.01, 0.025 * s, depth * 0.45, black, [1, 0.5]);
  // Blue shoulders over the yellow.
  chest.box(0, chestH - 0.01 * s, 0, shoulderHalf * 2.05, 0.09 * s, depth * 1.08, trim, [0.72, 0.82]);
  upperArm.blob(0, -0.01, 0, armR * 1.45, armR * 1.6, armR * 1.4, trim, 5);
  // Blue trunks, a red belt, blue gloves and boots.
  torso.box(0, 0.06 * s, 0, hipW * 1.03, 0.15 * s, depth * 0.98, trim);
  belt(torso, b, paintOr(p, 2, 0xb3262b), 0xe8c547);
  glove(forearm, b, trim, 2.2);
  boot(shin, b, trim, 0.6);
}

function eyeblast(m: PersonModel, b: Body, p: SuitPaints) {
  const { head, chest, torso, leftForearm: forearm, leftShin: shin } = meshes(m);
  const { rx, ry, rz, cy, chestH, depth, hipW, s } = b;
  const harness = paintOr(p, 1, 0xe9b929);
  cowl(head, b, paintOr(p, 0, 0x1d2f6e));
  // The ruby visor across the eyes, in a gold frame.
  head.box(0, cy + ry * 0.12, -rz * 0.72, rx * 2.12, ry * 0.36, rz * 0.62, 0xb8a04a, [1, 1]);
  head.box(0, cy + ry * 0.12, -rz * 0.72 - rz * 0.32, rx * 1.6, ry * 0.24, 0.02, paintOr(p, 2, 0xe0232f));
  // The yellow harness: an X over the chest, a belt, gloves and boots.
  const front = -depth * 0.54;
  for (const side of [-1, 1]) chest.box(side * hipW * 0.22, chestH * 0.55, front, 0.035 * s, chestH * 1.05, 0.012, harness, [1, 1]);
  chest.box(0, chestH * 0.55, front - 0.002, hipW * 0.75, 0.035 * s, 0.012, harness);
  chest.box(0, chestH * 0.55, front - 0.006, 0.06 * s, 0.06 * s, 0.012, 0xc9c9c9);
  belt(torso, b, harness, 0xd23a2a);
  glove(forearm, b, harness, 2);
  boot(shin, b, harness, 0.55);
}

function steelsuit(m: PersonModel, b: Body, p: SuitPaints) {
  const { head, chest, torso, leftUpperArm: upperArm, leftForearm: forearm, leftThigh: thigh, leftShin: shin } = meshes(m);
  const { rx, ry, rz, cy, chestH, depth, hipW, s, armR, upperArmL, legW, thighL, shinL, shoeH } = b;
  const armor = paintOr(p, 0, red),
    plate = paintOr(p, 1, gold);
  // The gold faceplate, with glowing slit eyes and a dark mouth line.
  head.box(0, cy - ry * 0.12, -rz * 0.78, rx * 1.42, ry * 1.4, rz * 0.5, plate, [0.92, 1]);
  for (const side of [-1, 1]) head.box(side * rx * 0.38, cy + ry * 0.16, -rz * 1.04, rx * 0.42, ry * 0.11, 0.012, paintOr(p, 2, 0xcff6ff));
  head.box(0, cy - ry * 0.55, -rz * 1.04, rx * 0.6, 0.008, 0.012, shade(plate, -0.4));
  // The power core, in a gold ring.
  const front = -depth * 0.5;
  chest.cylinder([0, chestH * 0.55, front + 0.01], [0, chestH * 0.55, front - 0.012], 0.06 * s, 0.06 * s, 8, shade(plate, -0.2));
  chest.cylinder([0, chestH * 0.55, front - 0.012], [0, chestH * 0.55, front - 0.02], 0.045 * s, 0.045 * s, 8, paintOr(p, 2, 0xd9fbff));
  // Gold abs and shoulders, and gold forearms, thighs and shins over red.
  chest.box(0, chestH * 0.15, front - 0.005, hipW * 0.5, chestH * 0.3, 0.014, plate);
  upperArm.blob(0, -0.01, 0, armR * 1.4, armR * 1.5, armR * 1.35, armor, 5);
  upperArm.cylinder([0, -upperArmL * 0.25, 0], [0, -upperArmL - 0.02, 0], armR * 1.16, armR * 1.08, 6, plate);
  forearm.cylinder([0, 0.02, 0], [0, b.palmY + armR * 0.7, 0], armR * 1.08, armR * 1.0, 6, plate);
  glove(forearm, b, armor, 0.6);
  // A palm blaster.
  forearm.box(0, b.palmY - armR * 0.2, armR * 0.9, armR * 0.7, armR * 0.7, 0.01, paintOr(p, 2, 0xd9fbff));
  thigh.box(0, -thighL * 0.55, -legW * 0.02, legW * 1.06, thighL * 0.7, legW * 1.1, plate);
  shin.box(0, (-shinL + shoeH * 1.1 + -shinL * 0.25) / 2, 0, legW * 1.02, shinL * 0.75 - shoeH * 1.1, legW * 1.08, plate, [1.04, 1.04]);
  belt(torso, b, shade(armor, -0.2));
}

function billionaire(m: PersonModel, b: Body, p: SuitPaints) {
  const { head, chest, torso, leftForearm: forearm, leftShin: shin } = meshes(m);
  const { rx, ry, rz, cy, chestH, depth, hipW, s, shoulderHalf, waist, thighL } = b;
  const cape = paintOr(p, 1, black),
    beltColor = paintOr(p, 2, 0xe2b72d);
  cowl(head, b, cape);
  // The cowl comes down over the eyes and nose, with pointed ears and white eye slits.
  faceMask(head, b, cape);
  head.box(0, cy - ry * 0.12, -rz * 0.78, rx * 0.36, ry * 0.3, rz * 0.5, cape, [0.7, 1]);
  for (const side of [-1, 1]) {
    head.cone([side * rx * 0.55, cy + ry * 0.85, rz * 0.05], [side * rx * 0.62, cy + ry * 1.12 + 0.1 * s, rz * 0.1], rx * 0.2, 4, cape);
    head.box(side * rx * 0.9, cy - ry * 0.1, rz * 0.0, rx * 0.25, ry * 0.9, rz * 1.4, cape);
  }
  slits(head, b);
  // The bat on the chest: a body and two wings with their scallops.
  const front = -depth * 0.54,
    y = chestH * 0.6;
  chest.box(0, y, front, 0.05 * s, 0.07 * s, 0.012, cape);
  for (const side of [-1, 1]) {
    chest.box(side * 0.07 * s, y + 0.01 * s, front, 0.1 * s, 0.045 * s, 0.012, cape, [1.2, 1]);
    chest.box(side * 0.13 * s, y + 0.025 * s, front, 0.04 * s, 0.05 * s, 0.012, cape);
    chest.box(side * 0.018 * s, y + 0.045 * s, front, 0.012 * s, 0.03 * s, 0.012, cape, [0.4, 1]);
  }
  // A yellow utility belt with pouches, black gloves and boots.
  belt(torso, b, beltColor);
  for (const x of [-0.75, -0.4, 0.4, 0.75]) torso.box(x * hipW * 0.5, 0.13 * s, -b.depth * 0.54, 0.04 * s, 0.05 * s, 0.03 * s, shadeOr(p, 2, 0xc99a1f, -0.12));
  glove(forearm, b, cape, 2);
  for (const side of [-1, 1]) forearm.box(side * b.armR, b.palmY + b.armR * 2.3, b.armR * 0.5, 0.01, b.armR * 1.2, b.armR * 0.5, cape, [0.2, 1]);
  boot(shin, b, cape, 0.6);
  // The cape: from the shoulders down the back to above the knees, wider at the hem.
  const capeTop = chestH + 0.01 * s,
    capeBottom = -waist - thighL * 0.75;
  const hem = shoulderHalf * 2.6;
  chest.box(0, (capeTop + capeBottom) / 2, depth * 0.5 + 0.03 * s, hem, capeTop - capeBottom, 0.025 * s, { bottom: shadeOr(p, 1, 0x101114, -0.15), top: shadeOr(p, 1, 0x1d1f25, 0) }, [(shoulderHalf * 2.1) / hem, 1]);
}

function hangreen(m: PersonModel, b: Body, p: SuitPaints) {
  const { head, chest, torso, leftUpperArm: upperArm, leftForearm: forearm, leftThigh: thigh, leftShin: shin } = meshes(m);
  const { rx, ry, rz, cy, chestH, depth, hipW, s, armR, shoulderHalf, upperArmL, legW, thighL } = b;
  const skin = paintOr(p, 0, 0x5d9e3a),
    shorts = paintOr(p, 1, 0x6a3a8c),
    dark = shade(skin, -0.18);
  // A heavy brow and a scowl.
  head.box(0, cy + ry * 0.32, -rz * 0.9, rx * 1.3, ry * 0.18, rz * 0.3, dark);
  head.blob(0, cy - ry * 0.5, -rz * 0.45, rx * 0.9, ry * 0.45, rz * 0.6, skin, 5);
  // Huge shoulders, pecs and back.
  chest.blob(0, chestH * 0.85, rz * 0.3, shoulderHalf * 1.25, chestH * 0.38, depth * 0.55, skin, 6);
  for (const side of [-1, 1]) {
    chest.blob(side * hipW * 0.25, chestH * 0.62, -depth * 0.38, hipW * 0.3, chestH * 0.22, depth * 0.22, skin, 5);
    chest.blob(side * shoulderHalf * 0.9, chestH * 0.9, 0, shoulderHalf * 0.45, chestH * 0.25, depth * 0.55, skin, 5);
  }
  for (const y of [0.12, 0.28]) for (const side of [-1, 1]) chest.box(side * hipW * 0.12, chestH * y, -depth * 0.52, hipW * 0.2, chestH * 0.12, 0.02, dark);
  // Big arms and fists.
  upperArm.blob(0, -upperArmL * 0.4, 0, armR * 1.7, upperArmL * 0.55, armR * 1.6, skin, 6);
  forearm.blob(0, b.palmY * 0.45, 0, armR * 1.45, -b.palmY * 0.45, armR * 1.35, skin, 6);
  forearm.box(0, b.palmY - armR * 0.3, 0.002, armR * 1.8, armR * 3.1, armR * 2.1, skin);
  thigh.blob(0, -thighL * 0.45, 0, legW * 0.68, thighL * 0.55, legW * 0.7, shade(shorts, -0.05), 6);
  // Torn purple shorts: ragged hems.
  for (const z of [-0.4, 0, 0.4]) thigh.box(0, -thighL * 0.98, z * legW, legW * 1.12, 0.06 * s, legW * 0.3, shadeOr(p, 1, 0x5a2f78, -0.15), [0.6, 1]);
  torso.box(0, 0.06 * s, 0, hipW * 1.06, 0.15 * s, depth * 1.0, shorts);
  // Bare feet.
  shin.box(0, -b.shinL + b.shoeH * 0.5, -0.04 * s, legW * 1.15, b.shoeH, legW * 1.9, skin);
}

/** The parts' meshes; left and right limbs share theirs. */
function meshes(m: PersonModel) {
  return Object.fromEntries(Object.entries(m.parts).map(([k, p]) => [k, p.mesh])) as Record<keyof PersonModel['parts'], MeshData>;
}

const dress: Record<SuitId, (m: PersonModel, b: Body, p: SuitPaints) => void> = { webshot, wolfclaw, eyeblast, steelsuit, billionaire, hangreen };

/** A hero in his suit, in the look's paints, built on `body` (the plain person builder). */
export function suitModel(look: PersonLook, body: (look: PersonLook) => PersonModel): PersonModel {
  const suit = look.suit!;
  const paints = suitPaints(look);
  const base = baseLook(suit, look.skin, paints);
  const model = body(base);
  dress[suit](model, measure(base), paints);
  return model;
}

/** Wolfclaw's claws: three silver blades out of the knuckles along the fingers, in a forearm's frame from the palm. */
export function clawModel(): MeshData {
  const m = new MeshData();
  for (const z of [-0.026, 0, 0.026]) {
    m.box(0, -0.18, z, 0.008, 0.3, 0.012, silver, [0.2, 0.4]);
    m.box(0, -0.035, z, 0.016, 0.03, 0.018, shade(silver, -0.25));
  }
  return m;
}

/** An armor thruster's flame: a bright cone 1 m long pointing down -y from the origin, white-hot at the nozzle. */
export function flameModel(): MeshData {
  const m = new MeshData();
  m.cone([0, 0, 0], [0, -1, 0], 0.09, 7, { top: 0xfff6d8, bottom: 0xff8a1c });
  m.cone([0, 0, 0], [0, -0.55, 0], 0.05, 6, 0xffffff);
  return m;
}

/**
 * Brooding Benevolent Billionaire's cape spread into wings for gliding, in the chest's frame from the shoulders: a
 * scalloped black sheet (or `paint`, his Cowl & cape color) from wrist to wrist, sweeping back and down to his knees.
 */
export function capeWingsModel(height: number, paint: Color | null = null): MeshData {
  const m = new MeshData();
  const s = height / 1.75;
  const span = 0.95 * s,
    drop = 1.0 * s;
  // In the Cowl & cape paint (specs/56-suit-station.md#each-heros-paints).
  const black = paint === null ? { bottom: 0x101114, top: 0x22242a } : { bottom: shade(paint, -0.15), top: paint };
  // Left and right halves, each a fan of panels from the spine out to the hand.
  for (const side of [-1, 1]) {
    const tips: [number, number, number][] = [
      [0, 0.02, 0.12],
      [side * span * 0.45, 0.06, 0.16],
      [side * span, 0.04, 0.18],
      [side * span * 0.9, -drop * 0.35, 0.3],
      [side * span * 0.62, -drop * 0.6, 0.36],
      [side * span * 0.3, -drop * 0.85, 0.4],
      [0, -drop, 0.42],
    ];
    for (let i = 1; i < tips.length - 1; i++) {
      const tri = [tips[0], tips[i], tips[i + 1]];
      m.polygon(side > 0 ? tri : [tri[0], tri[2], tri[1]], i < 3 ? black.top : black.bottom);
      m.polygon(side > 0 ? [tri[0], tri[2], tri[1]] : tri, black.bottom);
    }
  }
  return m;
}
