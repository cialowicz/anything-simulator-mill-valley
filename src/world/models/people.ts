// Townsfolk drawn from figure references (specs/07-low-poly-look.md#people): one skinned body on
// the eleven joints the animation moves, with the head, hands, shoes, clothes' details and gear
// riding their own joints.
import { outsideGear } from '../../gameplay/formula-gear';
import { racingHelmet, suitColors, suitPanels } from './racing-gear';
import { gradient, MeshData, orientToward, shade, type Color, type Vec3 } from '../lowpoly';
import { halfJoints, personJoints, type PersonLook, type PersonModel, type PersonPart } from './types';
import { suitModel } from './suits';
import { camoAt, camouflage, headGear } from './army';
import { crewHeadGear, crewKit, vestOrange } from './crew-gear';
import { headRings, headShape, measureBody, ringPoints, ShellBuilder, skullCover, skullRound, skullSides, type CoverCut, type Ring } from './body-shell';
import { monsterFace } from './monster-face';
import { candyBagModel, costumeLook, costumeShellPaint, dressCostume } from './costumes';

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
  return look.suit ? suitModel(look, base => bodyModel(base, true)) : bodyModel(look);
}



/** Skin bones (see `personJoints` and `halfJoints`). */
const bone = (j: PersonPart) => personJoints.indexOf(j as (typeof personJoints)[number]);
const half = (j: PersonPart) => personJoints.length + halfJoints.indexOf(j as (typeof halfJoints)[number]);

export function closePersonModel(look: PersonLook) {
  // Masks are fitted to the original skull.
  return look.suit ? personModel(look) : bodyModel(look, false, true);
}

function bodyModel(worn: PersonLook, suitFace = false, close = false): PersonModel {
  // A Halloween costume recolors the clothes underneath (specs/52-autumn.md#costumes).
  const gear = suitFace ? {} : outsideGear(worn);
  const racing = gear.suit !== undefined ? suitColors(gear.suit) : undefined;
  const look: PersonLook = racing ? {
    ...worn, top: 'long', bottom: 'pants', bag: 'none', camo: 'none', belt: 'none',
    boots: 'none', shirt: racing.base, pants: racing.legs, shoes: racing.glove,
  } : costumeLook(worn);
  const b = measureBody(look);
  const { H, child, s, hipY, shoulderY, shoulderHalf, hipHalf, depth, hipW, waist, chestH, chin, face, rx, ry, rz, cy, neckR, armL, armR, upperArmL, armX, shoeH, legW, thighL, shinL } = b;
  const top = look.top ?? 'tee';
  const bottom = look.bottom ?? 'pants';
  const jacket = look.jacket ?? jackets[0];
  // Sleeves: the jacket's color over the shirt, bare arms in a tank top.
  const body = top === 'jacket' ? jacket : look.shirt;
  // Clothes drawn through `cloth` come out in camouflage when you wear it.
  const camo = look.camo && look.camo !== 'none' ? look.camo : null;
  const cloth = (mesh: MeshData, draw: (m: MeshData) => void) => {
    if (!camo) return draw(mesh);
    const plain = new MeshData();
    draw(plain);
    mesh.append(camouflage(plain, camo));
  };
  // Sewn details use the existing shell bands. Keep the original panels under specialist outfits.
  const everyday = !suitFace && look.uniform !== 'police' && !camo && (!look.costume || look.costume === 'none' || look.hatOnly);
  const rib = shade(body, -0.22);
  const hem = shade(body, -0.13);
  const seam = shade(look.pants, -0.16);
  const skin = () => racing?.glove ?? look.skin;
  const dressed = gear.suit !== undefined ? suitPanels(gear.suit, b) : costumeShellPaint(look, b);

  // ---- The shell: torso and neck, then each arm and leg, one skinned surface ----
  const shell = new ShellBuilder();
  const D = depth / 2;
  const belly = b.belly;
  const pelvis = hipW / 2;
  const chestHalf = shoulderHalf * 0.82;
  const chinY = shoulderY + chin;
  const T = bone('torso'),
    C = bone('chest'),
    Hd = bone('head');
  const up: Vec3 = [0, 1, 0];
  const torsoRings: Ring[] = [
    { at: [0, hipY - 0.065 * s, 0.005], along: up, width: pelvis * 0.55, depth: D * 0.7, bones: [T, T, 1] },
    { at: [0, hipY - 0.03 * s, 0], along: up, width: pelvis * 0.95, depth: D * 0.95, round: 2.3, bones: [T, T, 1] },
    { at: [0, hipY + 0.04 * s, 0], along: up, width: pelvis, depth: D, round: 2.3, bones: [T, T, 1] },
    { at: [0, hipY + 0.12 * s, -0.004 * (belly - 1)], along: up, width: pelvis * 0.96, depth: D * 0.98 * belly, round: 2.3, bones: [T, T, 1], crease: true },
    { at: [0, hipY + waist * 0.85, -0.01 * (belly - 1)], along: up, width: Math.max(chestHalf * 0.92, pelvis * 0.86), depth: D * 0.94 * belly, round: 2.3, bones: [T, C, 0.5] },
    { at: [0, hipY + waist + chestH * 0.25, 0], along: up, width: chestHalf, depth: D * 1.0 * Math.sqrt(belly), round: 2.3, bones: [C, C, 1] },
    { at: [0, hipY + waist + chestH * 0.55, -0.004 * s], along: up, width: chestHalf * 1.04, depth: D * 1.05, round: 2.4, bones: [C, C, 1] },
    { at: [0, shoulderY - 0.09 * s, 0], along: up, width: shoulderHalf * 0.9, depth: D * 1.0, round: 2.4, bones: [C, C, 1] },
    { at: [0, shoulderY - 0.025 * s, 0.004 * s], along: up, width: shoulderHalf * 0.96, depth: D * 0.84, round: 2.6, bones: [C, C, 1] },
    { at: [0, shoulderY + 0.012 * s, 0.01 * s], along: up, width: shoulderHalf * 0.62, depth: D * 0.62, round: 2.2, bones: [C, Hd, 0.9] },
    { at: [0, shoulderY + 0.04 * s, 0.012 * s], along: up, width: neckR, depth: neckR * 1.05, bones: [C, Hd, 0.67], crease: true },
    { at: [0, chinY + face * 0.24, 0.004 * s], along: up, width: neckR * 0.9, depth: neckR * 0.95, bones: [Hd, Hd, 1] },
  ];
  if (everyday) {
    // Let the hem stand away from the waistband, drawing back in at the waist.
    torsoRings[3].width = pelvis * 1.025;
    torsoRings[3].depth = D * 1.04 * belly;
  }
  const torsoPaint = (band: number, at: Vec3) => {
    if (band > 9) return look.neck ?? look.skin;
    if (camo) return camoAt(camo, at);
    if (band <= 2) return look.pants;
    if (!everyday) return body;
    // A loadmaster's vest, over the coveralls' shoulders and sides.
    if (look.uniform === 'cargo' && band >= 4) return band === 8 ? shade(vestOrange, 0.08) : vestOrange;
    if (band === 9) return rib;
    if (band === 3) return hem;
    // The shoulder yoke catches light. The side panels fall into shade under the arms.
    if (band === 8) return shade(body, 0.08);
    if (Math.abs(at[0]) > chestHalf * 0.86) return shade(body, -0.09);
    return body;
  };
  const torsoStart = shell.mesh.vertexCount;
  const torsoRing = shell.tube(torsoRings, close ? 14 : 10, (band, at) => dressed.torso?.(band, at) ?? torsoPaint(band, at));
  const torsoEnd = shell.mesh.vertexCount;
  const roots: PersonModel['shell']['roots'] = [{ name: 'neck', inside: 'head', ring: torsoRing[torsoRing.length - 1] }];
  const rings: PersonModel['shell']['rings'] = [
    { name: 'waist', ring: torsoRing[4] },
    { name: 'neck', ring: torsoRing[10] },
  ];

  // Arms: rooted inside the chest, over the deltoid, down to the wrist (the hand covers it).
  const shoulderJ = shoulderY - 0.05 * s;
  const elbowY = shoulderJ - upperArmL;
  const wristY = elbowY - armL * 0.37;
  for (const side of [-1, 1] as const) {
    const name = side < 0 ? 'left' : 'right';
    const UA = bone(`${name}UpperArm`),
      FA = bone(`${name}Forearm`),
      UAh = half(`${name}UpperArm`),
      FAh = half(`${name}Forearm`);
    const x = (v: number) => side * v;
    const down: Vec3 = [0, -1, 0];
    const arm: Ring[] = [
      { at: [x(shoulderHalf * 0.45), shoulderJ - 0.008 * s, 0], along: [side, 0, 0], width: 0.03 * s, depth: 0.045 * s, bones: [C, C, 1] },
      { at: [x(armX - 0.035 * s), shoulderJ - 0.01 * s, 0], along: [side * 0.8, -0.6, 0], width: armR * 0.88, depth: armR * 1.04, bones: [C, UAh, 0.5] },
      { at: [x(armX + 0.006 * s), shoulderJ - 0.04 * s, 0], along: [side * 0.15, -1, 0], width: armR * 1.06, depth: armR * 1.1, bones: [UAh, UAh, 1] },
      { at: [x(armX + 0.005 * s), shoulderJ - 0.09 * s, 0], along: down, width: armR * 1.0, depth: armR * 1.04, bones: [UAh, UA, 0.5] },
      { at: [x(armX + 0.003 * s), shoulderJ - upperArmL * 0.55, 0], along: down, width: armR * 0.98, depth: armR * 1.04, bones: [UA, UA, 1], crease: top === 'tee' },
      { at: [x(armX), elbowY + 0.04 * s, 0], along: down, width: armR * 0.88, depth: armR * 0.9, bones: [UA, FAh, 0.5] },
      { at: [x(armX), elbowY, 0.004 * s], along: down, width: armR * 0.86, depth: armR * 0.88, bones: [FAh, FAh, 1] },
      { at: [x(armX), elbowY - 0.045 * s, 0], along: down, width: armR * 0.9, depth: armR * 0.86, bones: [FAh, FA, 0.5] },
      { at: [x(armX), elbowY - armL * 0.33, 0], along: down, width: armR * 0.66, depth: armR * 0.55, bones: [FA, FA, 1], crease: true },
      { at: [x(armX), wristY, 0], along: down, width: armR * 0.6, depth: armR * 0.5, bones: [FA, FA, 1] },
    ];
    const long = top === 'long' || top === 'hoodie' || top === 'jacket';
    if (everyday && top === 'tee') {
      arm[3].at[1] = arm[4].at[1] + 0.026 * s;
      arm[3].width = armR * 1.08;
    } else if (everyday && long) {
      // A fold gathers above the elbow and another above the fitted wrist.
      arm[5].width = armR;
      arm[5].depth = armR;
      arm[8].width = armR * 0.78;
      arm[8].depth = armR * 0.71;
    }
    const armPaint = (band: number, at: Vec3) => {
      if (top === 'tank' || (top === 'tee' && band > 3)) return look.skin;
      if (camo) return camoAt(camo, at);
      if (!everyday) return band === 8 ? shade(body, -0.1) : body;
      if (band === (long ? 8 : 3)) return rib;
      if (band === 5 && at[2] < 0) return hem;
      return band === 1 ? shade(body, 0.08) : body;
    };
    const r = shell.tube(arm, close ? 12 : 8, (band, at) => dressed.arm?.(band, at) ?? armPaint(band, at), [false, false]);
    roots.push({ name: `${name} arm`, inside: 'body', ring: r[0] });
    rings.push({ name: `${name} shoulder`, ring: r[1] }, { name: `${name} deltoid`, ring: r[3] }, { name: `${name} above elbow`, ring: r[5] }, { name: `${name} below elbow`, ring: r[7] });
  }

  // Legs: rooted inside the pelvis, out through the hip, down to the ankle (the shoe covers it).
  const kneeY = hipY - thighL;
  const ankleY = shoeH * 0.85;
  const hx = hipHalf + 0.005;
  for (const side of [-1, 1] as const) {
    const name = side < 0 ? 'left' : 'right';
    const Th = bone(`${name}Thigh`),
      Sh = bone(`${name}Shin`),
      Thh = half(`${name}Thigh`),
      Shh = half(`${name}Shin`);
    const x = side * hx;
    const down: Vec3 = [0, -1, 0];
    const leg: Ring[] = [
      { at: [x * 0.75, hipY + 0.05 * s, 0], along: down, width: legW * 0.36, depth: legW * 0.38, bones: [T, T, 1] },
      { at: [x, hipY - 0.0 * s, 0], along: down, width: legW * 0.54, depth: legW * 0.56, bones: [T, Thh, 0.5] },
      { at: [x, hipY - 0.13 * s, 0], along: down, width: legW * 0.53, depth: legW * 0.55, bones: [Thh, Th, 0.5] },
      { at: [x, hipY - thighL * 0.5, 0], along: down, width: legW * 0.48, depth: legW * 0.5, bones: [Th, Th, 1], crease: bottom === 'shorts' },
      { at: [x, kneeY + 0.05 * s, 0], along: down, width: legW * 0.42, depth: legW * 0.44, bones: [Th, Shh, 0.5] },
      { at: [x, kneeY, -0.004 * s], along: down, width: legW * 0.41, depth: legW * 0.44, bones: [Shh, Shh, 1] },
      { at: [x, kneeY - 0.05 * s, 0.004 * s], along: down, width: legW * 0.42, depth: legW * 0.46, bones: [Shh, Sh, 0.5] },
      { at: [x, kneeY - (kneeY - ankleY) * 0.3, 0.01 * s], along: down, width: legW * 0.43, depth: legW * 0.5, bones: [Sh, Sh, 1] },
      { at: [x, kneeY - (kneeY - ankleY) * 0.75, 0.002 * s], along: down, width: legW * 0.3, depth: legW * 0.32, bones: [Sh, Sh, 1] },
      { at: [x, ankleY, 0], along: down, width: legW * 0.26, depth: legW * 0.28, bones: [Sh, Sh, 1] },
    ];
    if (everyday && bottom === 'pants') {
      leg[8].width = legW * 0.36;
      leg[8].depth = legW * 0.38;
      leg[8].crease = true;
    }
    const legPaint = (band: number, at: Vec3) => {
      if (bottom === 'skirt' || (bottom === 'shorts' && band >= 3)) return look.skin;
      if (camo) return camoAt(camo, at);
      if (!everyday) return look.pants;
      if (band === 8 || (bottom === 'shorts' && band === 2)) return seam;
      // Worn fronts and a compression crease behind each bent knee.
      if (band === 4 && at[2] < 0) return shade(look.pants, 0.08);
      if (band === 5 && at[2] > 0) return seam;
      return look.pants;
    };
    const r = shell.tube(leg, close ? 12 : 8, (band, at) => dressed.leg?.(band, at) ?? legPaint(band, at), [false, false]);
    roots.push({ name: `${name} leg`, inside: 'body', ring: r[0] });
    rings.push({ name: `${name} hip`, ring: r[1] }, { name: `${name} thigh`, ring: r[2] }, { name: `${name} above knee`, ring: r[4] }, { name: `${name} below knee`, ring: r[6] });
  }

  // ---- The parts' own pieces: they ride their joint ----
  // The hips: a police belt, army webbing, a skirt.
  const torso = new MeshData();
  if (bottom === 'skirt') cloth(torso, (m) => m.box(0, -0.06 * s, 0, hipW * 1.06, 0.3 * s, depth * 1.12 * b.belly, look.pants, [0.86, 0.85]));
  if (look.uniform === 'police') torso.box(0, 0.14 * s, 0, hipW + 0.02 * s, 0.05 * s, depth * 1.04 * b.belly, 0x16181a);
  if (look.belt === 'army') {
    // A web belt with a buckle in front and pouches at the hips and back.
    const web = camo === 'desert' ? 0x6b5636 : camo === 'snow' ? 0x8f969e : 0x2b2e20;
    torso.box(0, 0.14 * s, 0, hipW * 1.04, 0.055 * s, depth * 1.1 * b.belly, web);
    torso.box(0, 0.14 * s, -depth * 0.575, 0.055 * s, 0.045 * s, 0.014, 0x8f8a72);
    for (const side of [-1, 1]) {
      torso.box(side * hipW * 0.31, 0.115 * s, -depth * 0.62, 0.07 * s, 0.085 * s, 0.035 * s, shade(web, 0.12));
      torso.box(side * hipW * 0.57, 0.11 * s, 0, 0.035 * s, 0.09 * s, 0.075 * s, shade(web, -0.08));
    }
    torso.box(0, 0.12 * s, depth * 0.62, hipW * 0.42, 0.08 * s, 0.04 * s, shade(web, 0.12));
  }

  // The chest: a jacket's open front, a hood, a backpack, a badge.
  const chest = new MeshData();
  const front = -D * 1.05;
  if (racing) {
    chest.cylinder([0,chestH,0],[0,chestH+.061*s,0],neckR*1.45,neckR*1.26,12,racing.stripe);
    for (const side of [-1,1])
      chest.box(side*shoulderHalf*.68,chestH-.004*s,0,.096*s,.022*s,D*1.15,racing.stripe);
    chest.box(0,chestH*.38,front,.009*s,chestH*.73,.016*s,racing.belt);
  }
  if (top === 'jacket' || top === 'hoodie') {
    // A thin strip with its back buried in the chest. Depth follows the sternum up to the collar.
    const panel = (h: number, halfWidth: number, z: number): Vec3[] => {
      const y = h * chestH;
      const back = z + 0.026 * s;
      return [[-halfWidth, y, z], [halfWidth, y, z], [halfWidth, y, back], [-halfWidth, y, back]];
    };
    if (top === 'jacket') {
      cloth(chest, (m) => {
        m.loft([
          panel(0, shoulderHalf * 0.19, front * belly),
          panel(0.55, shoulderHalf * 0.22, front - 0.009 * s),
          panel(0.93, shoulderHalf * 0.38, front * 0.87),
        ], look.shirt);
        for (const side of [-1, 1]) {
          const x = side * shoulderHalf;
          const tip: Vec3 = [x * 0.19, chestH * 0.49, front - 0.012 * s];
          const fold: Vec3 = [x * 0.49, chestH * 0.79, front * 0.97];
          const lapel: Vec3 = [x * 0.36, chestH * 0.96, front * 0.85];
          m.polygon(orientToward([tip, fold, lapel], [0, 0, -1]), shade(jacket, 0.14));
          m.polygon(orientToward([tip, fold, [x * 0.32, chestH * 0.92, front * 0.78]], [side, 0, 0]), shade(jacket, -0.24));
        }
      });
    } else {
      cloth(chest, (m) => {
        m.blob(0, chestH + 0.005 * s, D * 0.95, shoulderHalf * 0.6, 0.07 * s, D * 0.6, shade(look.shirt, -0.06), close ? 10 : 5);
        m.loft([
          panel(0, hipW * 0.3, front * belly),
          panel(0.12, hipW * 0.3, front * belly - 0.008 * s),
          panel(0.31, hipW * 0.17, front * Math.sqrt(belly) - 0.005 * s),
        ], shade(look.shirt, -0.1));
      });
      for (const side of [-1, 1]) {
        const from: Vec3 = [side * 0.022 * s, chestH * 0.94, front * 0.82];
        const to: Vec3 = [side * 0.035 * s, chestH * (0.55 + side * 0.025), front - 0.009 * s];
        chest.cylinder(from, to, 0.005 * s, 0.005 * s, 4, 0xebe6da);
      }
    }
  }
  if (close && everyday && top === 'jacket') {
    for (const side of [-1, 1]) {
      const x = side * shoulderHalf;
      chest.cylinder([x * 0.21, 0.49 * chestH, front - 0.013 * s],
        [x * 0.37, 0.94 * chestH, front * 0.86], 0.005 * s, 0.008 * s, 5, shade(jacket, 0.23));
      chest.cylinder([x * 0.32, 0.18 * chestH, front * 1.01],
        [x * 0.58, 0.39 * chestH, front * 0.91], 0.007 * s, 0.007 * s, 5, rib);
    }
  }
  if (look.uniform === 'police') chest.box(-shoulderHalf * 0.42, chestH * 0.62, front * 1.02, 0.06 * s, 0.07 * s, 0.015, 0xd9b44a);
  if ((look.bag ?? 'none') === 'backpack') {
    const color = [0xc0392b, 0x2f5f9e, 0x5b6b3a, 0xe6b532, 0x2b2f36][Math.round(look.shirt / 997) % 5];
    const bagD = 0.14 * s;
    const back = D * 1.02;
    chest.box(0, chestH * 0.45, back + bagD / 2, shoulderHalf * 1.25, chestH * 0.75, bagD, color, [0.92, 0.85]);
    chest.box(0, chestH * 0.3, back + bagD + 0.012, shoulderHalf * 0.8, chestH * 0.28, 0.025, shade(color, -0.15));
    if (close) {
      // A raised zipper and two pulls on the rear pocket, visible in chase view.
      const z = back + bagD + 0.025 * s;
      chest.box(0, chestH * 0.39, z, shoulderHalf * 0.76, 0.009 * s, 0.007 * s, shade(color, -0.41));
      for (const sign of [-1, 1]) {
        chest.cylinder([sign * 0.011 * s, chestH * 0.39, z], [sign * 0.017 * s, chestH * 0.32, z + 0.007 * s],
          0.005 * s, 0.006 * s, 5, 0xd5c8b1);
      }
    }
    for (const side of [-1, 1]) chest.box(side * shoulderHalf * 0.55, chestH * 0.55, front * 1.02, 0.035 * s, chestH * 0.85, 0.012, shade(color, -0.25));
  }

  // Head: the skull from planes, then the face's features and the hair. Its top lands on `H`.
  const head = new MeshData();
  const { ring, yAt, faceZ, widen } = headShape(b);
  const skull = new ShellBuilder();
  skull.tube(
    headRings.map(([u, w, f, k], i): Ring => ({ at: [0, yAt(u), ((k - f) / 2) * face], along: up, width: w * face * widen, depth: ((k + f) / 2) * face, round: skullRound, bones: [Hd, Hd, 1], crease: i === 1 })),
    close ? 18 : skullSides,
    () => look.skin,
  );
  head.append(skull.mesh);
  const skullCount = head.vertexCount;
  const skinShade = (k: number) => shade(look.skin, k);
  // Ears, eyes (whites with pupils), eyebrows, the nose and the mouth, on the face's surface.
  const spans: [number, number][] = [], brows: [number, number][] = [];
  const eye = (child ? 0.06 : 0.05) * s;
  // Match the skull's superellipse at the temple. A circular cross section
  // left the outer edges of the eye whites buried in the cheek.
  const eyeZ = (y: number, x: number) => {
    if (suitFace) return faceZ((y - chin) / face, x);
    const [w, front, back] = ring((y - chin) / face);
    const across = Math.min(1, Math.abs(x) / (w * widen));
    return (back - front - (front + back) * (1 - across ** skullRound) ** (1 / skullRound)) / 2;
  };
  /** A flat mark lying on the face (bent to it corner by corner), a little proud of it. */
  const decal = (x: number, y: number, w: number, h: number, proud: number, color: Color, layer: number) => {
    const corner = (dx: number, dy: number): Vec3 => [x + dx, y + dy, eyeZ(y + dy, x + dx) - proud];
    // Shaded bottom to top like the other pieces (and wound to face forward: x runs right to left).
    const g = gradient(color);
    head.polygon([corner(w / 2, -h / 2), corner(-w / 2, -h / 2), corner(-w / 2, h / 2), corner(w / 2, h / 2)], [g.bottom, g.bottom, g.top, g.top], layer);
  };
  for (const sign of [-1, 1]) {
    const [w] = ring(0.5);
    head.blob(sign * w * widen * 0.98, yAt(0.5), face * 0.04, face * 0.06, face * 0.13, face * 0.07, skinShade(-0.06), close ? 8 : 4);
    if (close) {
      head.blob(sign * (w * widen * 0.98 + face * 0.048), yAt(0.5), face * 0.04,
        face * 0.014, face * 0.074, face * 0.041, skinShade(-0.18), 6);
    }
    if (look.monster) continue;
    const ex = sign * rx * 0.38,
      ey = yAt(0.56);
    const brow = look.hairStyle === 'bald' ? shade(look.skin, -0.35) : look.hair;
    // The masks and Classic paint variants fit the original head geometry.
    if (suitFace) {
      decal(ex, ey, eye, eye * 0.8, 0.003, eyeWhite, 1);
      decal(ex + sign * eye * 0.08, ey - eye * 0.05, eye * 0.5, eye * 0.62, 0.005, eyePupil, 2);
      head.box(ex, yAt(0.66), faceZ(0.66, ex) - 0.003, eye * 1.15, eye * 0.22, 0.02, brow);
      continue;
    }
    // Shape the pupil against the cheek. A single catchlight toward the
    // same side of both eyes keeps the gaze readable in the shade of a cap.
    const at = (dx: number, dy: number, proud: number): Vec3 => {
      const x = ex + dx * eye, y = ey + dy * eye;
      return [x, y, eyeZ(y, x) - proud];
    };
    // Clip the corners of the whites and let the top lid shade them.
    const eyeStart = head.vertexCount;
    const white = gradient(eyeWhite);
    for (const half of [-1, 1]) {
      const outline = [at(0, -0.36, 0.003), at(half * 0.36, -0.32, 0.003), at(half * 0.5, -0.1, 0.003),
        at(half * 0.47, 0.19, 0.003), at(half * 0.29, 0.34, 0.003), at(0, 0.36, 0.003)];
      const points = orientToward(outline, [0, ey, -1]);
      head.polygon(points, points.map(p => p[1] > ey ? white.bottom : white.top), 1);
    }
    if (close) {
      // Keep the limbal ring, pupil and highlight inside the same blinking span.
      const iris = (radius: number, proud: number, color: number) => {
        const points = Array.from({ length: 10 }, (_, i) => {
          const a = 2 * Math.PI * i / 10;
          return at(radius * Math.sin(a), radius * Math.cos(a), proud);
        });
        head.polygon(points, color, 2);
      };
      iris(0.32, 0.0045, 0x291f1a);
      iris(0.27, 0.0057, 0x865834);
      iris(0.175, 0.007, eyePupil);
    } else {
      const pupil = gradient(eyePupil);
      head.polygon([
        at(0.26, -0.12, 0.006), at(0.13, -0.3, 0.006), at(-0.13, -0.3, 0.006),
        at(-0.26, -0.12, 0.006), at(-0.26, 0.27, 0.006), at(0.26, 0.27, 0.006),
      ], [pupil.bottom, pupil.bottom, pupil.bottom, pupil.bottom, pupil.top, pupil.top], 2);
    }
    head.polygon([at(0.17, 0.05, 0.008), at(0.01, 0.05, 0.008), at(0.11, 0.21, 0.008)], 0xfffdf5, 3);
    spans.push([eyeStart, head.vertexCount]);
    const browStart = head.vertexCount;
    // Two planes over each eye replace the straight rectangular brow.
    const start = at(-sign * 0.49, 0.44, 0.005), end = at(sign * 0.59, 0.39, 0.004);
    const low = at(sign * 0.12, 0.53, 0.005), high = at(sign * 0.12, 0.66, 0.005);
    head.polygon(orientToward([start, low, high, at(-sign * 0.49, 0.55, 0.005)], [0, ey, -1]), brow);
    head.polygon(orientToward([low, end, high], [0, ey, -1]), brow);
    brows.push([browStart, head.vertexCount]);
  }
  if (look.monster) {
    const own = monsterFace(head, look.monster, {
      at: (x, u, proud) => [x * face, yAt(u), eyeZ(yAt(u), x * face) - proud],
      eye: { x: (rx * 0.4) / face, u: 0.55, size: eye / face },
      skin: look.skin,
    });
    spans.push(...own.spans);
    brows.push(...own.brows);
  }
  const nose = [
    [0, yAt(0.6), faceZ(0.6, 0) + 0.004],
    [-face * 0.075, yAt(0.38), faceZ(0.38, face * 0.075) + 0.002],
    [0, yAt(0.4), faceZ(0.4, 0) - face * 0.1],
    [face * 0.075, yAt(0.38), faceZ(0.38, face * 0.075) + 0.002],
    [0, yAt(0.36), faceZ(0.36, 0) - face * 0.015],
  ] as Vec3[];
  const noseColor = skinShade(-0.04);
  for (const [a, b2, c] of [
    [0, 1, 2],
    [0, 2, 3],
    [1, 4, 2],
    [2, 4, 3],
  ])
    head.polygon(orientToward([nose[a], nose[b2], nose[c]], [0, yAt(0.45), -1]), noseColor);
  if (suitFace) decal(0, yAt(0.22), face * 0.24, 0.014 * s, 0.003, shade(look.skin, -0.3), 1);
  // A short crease that rises slightly at the corners.
  else if (!look.monster) for (const side of [-1, 1]) {
    const lip = (x: number, u: number): Vec3 => [side * x * face, yAt(u), faceZ(u, x * face) - 0.004];
    head.polygon(orientToward([lip(0, 0.2), lip(0.123, 0.235), lip(0.123, 0.253), lip(0, 0.238)], [0, yAt(0.22), -1]), skinShade(-0.43), 1);
  }
  const hair = look.hair;
  // A helmet takes a hat's place, and flattens all but long hair.
  const helmeted = look.helmet === 'army' || look.helmet === 'crew' || look.uniform === 'fire';
  const style = helmeted && !['long', 'ponytail', 'bald'].includes(look.hairStyle) ? 'buzz' : look.hairStyle;
  const hat = look.cap ?? shade(look.shirt, -0.25);
  // Under a helmet the hair stops inside it.
  const underHelmet = helmeted ? { crown: 0.6 } : {};
  const hairCap = b.hairCap;
  /**
   * Hair lofted over the skull (see `skullCover`), `grow` proud of it, cut at a hairline (below 0,
   * long hair falls past the chin, straight down from the skull's widest). Under a hat it stops
   * at `crown`, inside the hat. Darker underneath, where the light doesn't reach.
   */
  const hairShell = (grow: number, cut: CoverCut = {}) => {
    const { front = 0.8, side = 0.5, nape = 0.22 } = cut;
    const sweep = suitFace ? 0 : style === 'short' ? rx * 0.28 : style === 'long' ? -rx * 0.17 : 0;
    skullCover(head, b, grow, { front, side, nape, sweep, fall: Math.min(side, nape) < 0.2 ? 0.42 : 0, ...cut },
      u => u < 0.45 ? shade(hair, suitFace ? -0.08 : -0.16) : u > 0.85 && !suitFace ? shade(hair, 0.16) : hair, close ? 18 : skullSides);
  };
  /** A hat lofted over the hair, `over` proud of the skull: it covers everything above its hem. */
  const hatShell = (over: number, cut: CoverCut, color: Color) => skullCover(head, b, over, cut, color, close ? 18 : skullSides);
  /** A hat's crown: a cylinder squashed to the skull's oval, a little behind the neck's line like it. */
  const oval = (y0: number, y1: number, r0: number, r1: number, sides: number, color: Color) => {
    const ring = new MeshData().cylinder([0, y0, 0], [0, y1, 0], r0, r1, sides, color);
    head.append(ring, ([x, y, z]) => [x, y, z * (rz / rx) + rz * 0.06]);
  };
  if (style === 'short' || style === 'long' || style === 'ponytail' || style === 'mohawk') {
    // Hair over the skull, clear of the face; long hair falls to the shoulders.
    if (style === 'mohawk') hairShell(0.004 * s, { front: 0.82, nape: 0.25 });
    else hairShell(hairCap, { ...(style === 'long' ? { side: -0.25, nape: -0.45 } : {}), ...underHelmet });
    if (style === 'ponytail') {
      head.blob(0, cy + ry * 0.2, rz * 1.02, rx * 0.32, ry * 0.3, rz * 0.3, hair, 5);
      // Gather at the tie, bow out behind the neck, then taper toward the shoulder.
      const lock = (h: number, back: number, radius: number): Vec3[] =>
        Array.from({ length: 5 }, (_, i) => {
          const a = -i * 2 * Math.PI / 5;
          return [rx * radius * Math.cos(a), cy + ry * h, rz * (back + radius * Math.sin(a))];
        });
      head.loft([lock(0.13, 1.15, 0.15), lock(-0.31, 1.38, 0.28), lock(-0.96, 1.26, 0.09)], hair);
    }
    if (style === 'mohawk') head.box(0, cy + ry + hairCap, rz * 0.1, rx * 0.32, 0.12 * s, rz * 1.7, shade(hair, 0.08), [0.6, 0.9]);
  } else if (style === 'buzz') {
    hairShell(hairCap * 0.4, { front: 0.82, nape: 0.25, ...underHelmet });
  } else if (style === 'curly') {
    // Curls: a thicker, ruffled shell.
    hairShell(hairCap * 1.6, { side: 0.4, nape: 0.15, bump: 0.5 });
  } else if (style === 'cap') {
    // A baseball cap: the crown down to the brow and round above the ears, and a brim off the front.
    const hem = { front: 0.74, side: 0.6, nape: 0.46 };
    hatShell(hairCap, hem, hat);
    const zf = -ring(hem.front)[1] - hairCap;
    // Round the leading edge and shade the underside of the bill.
    const y = yAt(hem.front);
    // Bow the bill across the forehead. Split the narrow front edge at
    // the ridge too so the underside follows the same curve as the top.
    const brim = (z: number, w: number, drop: number): Vec3[] => {
      const corner = y - drop - 0.011 * s * w;
      const rise = y - drop + 0.004 * s;
      const thick = 0.009 * s;
      return [[-rx * w, corner, z], [0, rise, z], [rx * w, corner, z],
        [rx * w, corner - thick, z], [0, rise - thick, z], [-rx * w, corner - thick, z]];
    };
    const bill = [brim(zf + rz * 0.31, 0.66, 0), brim(zf - rz * 0.54, 0.76, 0), brim(zf - rz * 0.81, 0.49, 0.006 * s)];
    // Keep the shorter two-section bill on uniform caps under headsets.
    if (look.uniform) bill.splice(1, 1);
    head.tube(bill, (_, side) => side === 3 || side === 4 ? shade(hat, -0.28) : hat, { caps: false });
    for (const end of [0, bill.length - 1]) {
      const r = bill[end], toward: Vec3 = [0, y, end === 0 ? 1 : -1];
      for (const i of [0, 1]) head.polygon(orientToward([r[i], r[i + 1], r[4 - i], r[5 - i]], toward), shade(hat, -0.14));
    }
    // Hair showing under it, behind and over the ears.
    hairShell(hairCap * 0.5, { front: 0.9, side: 0.45, nape: 0.22, crown: 0.66 });
  } else if (style === 'beanie') {
    // A knit hat pulled down to the brows, with a folded band.
    const hem = { front: 0.72, side: 0.52, nape: 0.38 };
    hatShell(hairCap * 1.25, { ...hem, peak: 0.012 * s }, hat);
    hatShell(hairCap * 1.7, { ...hem, band: 0.13 }, shade(hat, -0.1));
    // Hair showing under it, behind and over the ears.
    hairShell(hairCap * 0.5, { front: 0.9, side: 0.45, nape: 0.22, crown: 0.55 });
  } else if (style === 'sunhat') {
    // A round crown with a dark ribbon, and a wide, drooping brim.
    const hem = { front: 0.62, side: 0.62, nape: 0.62 };
    hatShell(hairCap * 1.1, hem, hat);
    hatShell(hairCap * 1.4, { front: 0.645, side: 0.645, nape: 0.645, band: 0.1 }, shade(hat, -0.3));
    oval(yAt(0.53), yAt(0.645), rx * 2.2, rx * 1.18, 10, shade(hat, -0.06));
    // Hair showing under it, behind and over the ears.
    hairShell(hairCap * 0.5, { front: 0.9, side: 0.45, nape: 0.22, crown: 0.6 });
  }

  // Facial hair, in the hair color.
  const beard = look.beard ?? 'none';
  if (beard !== 'none') {
    // Wrap around the jaw, dipping under the smile and rising at the sideburns.
    const point = (x: number, u: number, depth: number): Vec3 => [x * rx, yAt(u), -depth * face];
    for (const sign of [-1, 1]) {
      const toward: Vec3 = [sign, 0, -1];
      if (beard === 'full' || beard === 'mustache') {
        head.polygon(orientToward([point(0, 0.34, 0.48), point(sign * 0.34, 0.32, 0.45),
          point(sign * 0.48, 0.245, 0.421), point(0, 0.277, 0.475)], toward), hair);
      }
      if (beard === 'mustache') continue;
      const full = beard === 'full';
      const dye = full ? hair : skinShade(-0.22);
      const upper = [point(0, 0.16, 0.46), point(sign * 0.48, 0.21, 0.417),
        point(sign * 0.92, 0.36, 0.285), point(sign * 1.04, 0.52, 0.04)];
      const lower = [point(0, full ? -0.065 : 0, 0.38), point(sign * 0.47, 0.008, 0.32),
        point(sign * 0.84, 0.09, 0.22), point(sign * 0.96, 0.21, 0.03)];
      for (let i = 0; i < 3; i++) {
        head.polygon(orientToward([upper[i], upper[i + 1], lower[i + 1], lower[i]], toward), shade(dye, -0.05 * i));
        head.polygon(orientToward([lower[i], lower[i + 1], point(0, 0.075, 0.06)], [0, -1, 0]), shade(dye, -0.24));
      }
    }
  }
  // Glasses over the eyes.
  const glasses = look.glasses ?? 'none';
  if (glasses !== 'none') {
    const frame = glasses === 'sunglasses' ? 0x111214 : 0x2a2522;
    const ey = yAt(0.56),
      ez = faceZ(0.56, rx * 0.38) - 0.016;
    for (const side of [-1, 1]) {
      const ex = side * rx * 0.38;
      // An open rim lets the eyes show without a transparent material or a second pass.
      const round = glasses === 'round';
      const rim = (i: number, scale: number): Vec3 => {
        const a = (i + 0.5) * Math.PI / 4;
        const edge = (v: number) => round ? v : Math.sign(v) * Math.abs(v) ** 0.46;
        return [ex + edge(Math.cos(a)) * scale * 0.036 * s, ey + edge(Math.sin(a)) * scale * (round ? 0.035 : 0.027) * s, ez];
      };
      for (let i = 0; i < 8; i++) {
        head.polygon([rim(i, 1), rim(i, 0.79), rim(i + 1, 0.79), rim(i + 1, 1)], frame);
      }
      if (glasses === 'sunglasses') head.polygon(Array.from({ length: 8 }, (_, i) => rim(7 - i, 0.79)), 0x1d2730);
      const hinge = ex + side * 0.03 * s;
      const temple = side * rx * 1.02;
      head.box((temple + hinge) / 2, ey, ez, Math.abs(temple - hinge) + 0.007 * s, 0.01 * s, 0.008 * s, frame);
      head.box(temple, ey, (ez + rz * 0.05) / 2, 0.008 * s, 0.01 * s, rz * 0.05 - ez, frame);
    }
    head.box(0, ey + 0.005, ez, rx * 0.28, 0.012, 0.015, frame);
  }
  headGear(head, look, b);
  crewHeadGear(head, look, b);

  // Hands: a rounded mitten palm with its thumb forward, over the wrist.
  const forearm = new MeshData();
  const hand = new ShellBuilder();
  const palm = (y: number, w: number, d: number): Ring => ({ at: [0, y, 0], along: [0, -1, 0], width: w * armR, depth: d * armR, bones: [0, 0, 1] });
  hand.tube([palm(-armL * 0.35, 0.62, 0.55), palm(-armL * 0.4, 0.62, 1.0), palm(-armL * 0.46, 0.6, 1.02), palm(-armL * 0.53, 0.45, 0.72)], close ? 10 : 6, skin, [false, true]);
  hand.tube(
    [
      { at: [0, -armL * 0.41, -armR * 0.75], along: [0, -0.6, -0.8], width: armR * 0.3, depth: armR * 0.32, bones: [0, 0, 1] },
      { at: [0, -armL * 0.46, -armR * 1.12], along: [0, -0.8, -0.6], width: armR * 0.27, depth: armR * 0.28, bones: [0, 0, 1] },
    ],
    4,
    skin,
    [false, true],
  );
  forearm.append(hand.mesh);
  if (racing) forearm.cylinder([0,-armL*.36,0],[0,-armL*.31,0],armR*.84,armR*.9,8,racing.glove);

  // Shoes: a heel, the instep, the ball of the foot and the toe springing up, over a darker sole.
  const shin = new MeshData();
  const boots = look.boots === 'army';
  const shoes = !boots ? look.shoes : camo === 'desert' ? 0x9c7a4f : 0x25221e;
  const sole = -shinL;
  const soleH = 0.022 * s;
  const { footL, footW } = b;
  // Stations heel to toe: [share of the foot's length, half-width, height of the upper over the sole].
  const stations: [number, number, number][] = [
    [0, 0.62, 0.05],
    [0.3, 0.86, 0.062],
    [0.5, 0.96, 0.05],
    [0.72, 1, 0.036],
    [0.9, 0.86, 0.026],
    [1, 0.5, 0.017],
  ];
  const heelZ = footL * 0.21;
  const spring = (f: number) => (f > 0.72 ? (f - 0.72) * 0.05 * s : 0);
  // A ring's corners fall short of its half-sizes by `reach` when there's none on the axis (four sides).
  const station = (f: number, w: number, lo: number, hi: number, reach = 1): Ring => ({ at: [0, (lo + hi) / 2, heelZ - footL * f], along: [0, 0, -1], width: w / reach, depth: (hi - lo) / 2 / reach, round: 2.6, bones: [0, 0, 1] });
  const corner = Math.SQRT1_2 ** (2 / 2.6);
  const shoe = new ShellBuilder();
  const trainer = everyday && (!look.boots || look.boots === 'none');
  const upper = (band: number) => {
    if (!trainer) return shoes;
    if (band === 0) return shade(shoes, -0.18);
    return band === 3 ? shade(shoes, -0.09) : shoes;
  };
  const upperRings = stations.map(([f, w, h]) => station(f, w * footW * (boots ? 1.08 : 1), sole + soleH + spring(f), sole + soleH + h * s + spring(f)));
  shoe.tube(upperRings, 6, upper);
  shoe.tube(stations.map(([f, w]) => station(f, w * footW * (boots ? 1.14 : 1.05), sole + spring(f), sole + soleH + spring(f) + 0.002, corner)), 4, () => soleOf(shoes));
  shin.append(shoe.mesh);
  if (trainer && !look.uniform) {
    // Follow both sloping faces of the six-sided upper from instep to toe.
    const ridge = upperRings.map(r => ringPoints(r, 6));
    const point = (f: number, side: number): Vec3 => {
      const i = f < 0.5 ? 1 : 2;
      const t = (f - stations[i][0]) / (stations[i + 1][0] - stations[i][0]);
      const at = (row: number, axis: number) => {
        const center = ridge[row][1][axis];
        return center + 0.65 * (ridge[row][1 + side][axis] - center);
      };
      const axis = (k: number) => at(i, k) * (1 - t) + at(i + 1, k) * t;
      return [axis(0), axis(1) + 0.0015 * s, axis(2)];
    };
    const lace = shade(shoes, -0.42);
    for (const f of [0.405, 0.49, 0.575]) for (const side of [-1, 1]) {
      shin.polygon(orientToward([point(f, 0), point(f, side), point(f + 0.027, side), point(f + 0.027, 0)], [0, 1, 0]), lace);
    }
  }
  if (look.boots === 'snowshoes') {
    // Snowshoes strapped under the shoes (specs/48-seasons.md#clothes): a wide rounded frame
    // with a dark deck, an aluminum rim and a binding over the toes.
    const y = sole + 0.008;
    shin.box(0, y, -0.06 * s, 0.24 * s, 0.016, 0.56 * s, 0x30343a, [0.7, 1]);
    shin.box(0, y + 0.009, -0.06 * s, 0.26 * s, 0.012, 0.04, 0xb9bec6);
    shin.box(0, y + 0.009, -0.32 * s, 0.17 * s, 0.012, 0.03, 0xb9bec6);
    shin.box(0, y + 0.035 * s, -0.08 * s, legW * 1.15, 0.03 * s, 0.12 * s, 0x1d1f22);
  }
  if (boots) {
    // The boot's top up the calf, with a padded collar and laces up the front.
    const bootTop = shoeH + shinL * 0.34;
    shin.box(0, sole + (shoeH * 0.7 + bootTop) / 2, 0, legW * 0.72, bootTop - shoeH * 0.7, legW * 0.76, shoes);
    shin.box(0, sole + bootTop, 0, legW * 0.78, 0.03 * s, legW * 0.82, shade(shoes, 0.18));
    for (let i = 0; i < 3; i++) shin.box(0, sole + shoeH + ((bootTop - shoeH) * (i + 0.5)) / 3, -legW * 0.39, legW * 0.36, 0.012 * s, 0.01, shade(shoes, 0.45));
  }

  crewKit(look, { chest, torso, forearm, shin }, { s, chestHalf, chestH, depth: D, hipW, armR, armL, legW, shinL });
  // Halloween costumes and candy bags (specs/52-autumn.md#costumes): shapes riding the joints the
  // body already has, so no costume needs its own animation. A ghost's hands are under the sheet.
  if (look.costume && look.costume !== 'none') dressCostume({ look, b, torso, chest, head, decal, hatShell, yAt, faceZ, ring, widen });
  const hands = look.costume === 'ghost' && !look.hatOnly ? new MeshData() : forearm;
  const candyBag = look.candyBag && look.candyBag !== 'none' ? look.candyBag : null;
  const rightForearm = new MeshData().append(hands);
  // Held out from the leg (farther out from under a ghost's sheet).
  if (candyBag) rightForearm.append(candyBagModel(candyBag, b, look.colorway ?? 0, look.costume === 'ghost' && !look.hatOnly ? 0.2 : 0.06));

  for (const m of [head, forearm, rightForearm, shin]) m.smooth();
  const shoulder = shoulderJ - hipY - waist;
  const helmet = gear.helmet === undefined ? null : new MeshData().append(racingHelmet(gear.helmet),
    ([x,y,z]) => [x*s, cy+y*s, z*s]);
  if (racing) {
    shin.cylinder([0,sole+shoeH*.7,0],[0,sole+.154*s,0],legW*.36,legW*.34,8,racing.glove);
    shin.box(0,sole+.134*s,0,legW*.71,.018*s,legW*.73,racing.belt);
  }
  // Left and right share their pieces (suits add to them once for both).
  const upperArm = new MeshData(),
    thigh = new MeshData();
  const parts: PersonModel['parts'] = {
    torso: { mesh: torso, pivot: [0, hipY, 0], parent: null },
    chest: { mesh: chest, pivot: [0, waist, 0], parent: 'torso' },
    head: { mesh: helmet ?? head, pivot: [0, shoulderY - hipY - waist, 0], parent: 'chest' },
    leftUpperArm: { mesh: upperArm, pivot: [-armX, shoulder, 0], parent: 'chest' },
    rightUpperArm: { mesh: upperArm, pivot: [armX, shoulder, 0], parent: 'chest' },
    leftForearm: { mesh: hands, pivot: [0, -upperArmL, 0], parent: 'leftUpperArm' },
    rightForearm: { mesh: candyBag ? rightForearm : hands, pivot: [0, -upperArmL, 0], parent: 'rightUpperArm' },
    leftThigh: { mesh: thigh, pivot: [-hx, hipY, 0], parent: null },
    rightThigh: { mesh: thigh, pivot: [hx, hipY, 0], parent: null },
    leftShin: { mesh: shin, pivot: [0, -thighL, 0], parent: 'leftThigh' },
    rightShin: { mesh: shin, pivot: [0, -thighL, 0], parent: 'rightThigh' },
  };
  return {
    parts,
    shell: { mesh: shell.mesh, joints: shell.joints, weights: shell.weights, roots, rings, body: [torsoStart, torsoEnd] },
    eyes: !helmet && spans.length ? { y: yAt(0.56), spans, brows, lift: eye * 0.19 } : undefined,
    skull: helmet ? 0 : skullCount,
    height: H,
    arm: { upper: upperArmL, lower: armL * 0.45 },
    stoop: look.senior ? 9 : 0,
  };
}
