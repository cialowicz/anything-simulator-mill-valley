import { isPet, type Pet } from './pets';
import { isPlayDino, type PlayDino } from './play-dino';
// The player's character: a name and a look, chosen in the creator or at shops in town,
// saved in local storage.
import { heroLook, suitPaintNames, type PersonLook } from '../world/models';
import { heroIds, isHero, type HeroId } from './heroes';
import { savedGear } from './formula-gear';
import { saveKeys } from './saves';
import { candyBags, costumes } from './halloween';
export { candyBags, costumes };

export const hairStyles = ['short', 'long', 'buzz', 'curly', 'ponytail', 'mohawk', 'bald', 'cap', 'beanie', 'sunhat'] as const satisfies readonly PersonLook['hairStyle'][];
export const tops = ['tee', 'long', 'tank', 'hoodie', 'jacket'] as const satisfies readonly NonNullable<PersonLook['top']>[];
export const bottoms = ['pants', 'shorts', 'skirt'] as const satisfies readonly NonNullable<PersonLook['bottom']>[];
export const bags = ['none', 'backpack'] as const satisfies readonly NonNullable<PersonLook['bag']>[];
export const camos = ['none', 'woodland', 'desert', 'snow'] as const satisfies readonly NonNullable<PersonLook['camo']>[];
/** Army boots, belt and helmet: each worn or not (specs/16-character.md#army-gear). */
export const armyKinds = ['none', 'army'] as const;
/** Helmets: the army's, and the hotshot crew's once you've earned it (specs/63-fire-season.md#the-story). */
export const helmetKinds = ['none', 'army', 'crew'] as const satisfies readonly NonNullable<PersonLook['helmet']>[];
/** Footwear: shoes, army boots, or snowshoes (specs/48-seasons.md#clothes) worn in any season. */
export const bootKinds = ['none', 'army', 'snowshoes'] as const satisfies readonly NonNullable<PersonLook['boots']>[];
export const nvgKinds = ['none', 'goggles'] as const satisfies readonly NonNullable<PersonLook['nvg']>[];
export const beards = ['none', 'stubble', 'mustache', 'full'] as const;
export const glassesKinds = ['none', 'round', 'square', 'sunglasses'] as const;

/** The color choices offered in the creator. */
export const palettes = {
  skin: [0xf6d5b8, 0xefc39c, 0xd8a37f, 0xc68a5c, 0xa66c43, 0x7d4e2f, 0x5c3a24],
  hair: [0x1b1b1d, 0x4a3224, 0x6e4526, 0xa8743d, 0xd9b56c, 0x9b3d1f, 0x8e8e8c, 0x3f6fd1],
  shirt: [0x7cc04b, 0xc0392b, 0x2e7d5b, 0x3a6ea5, 0xf2c14e, 0xebe6da, 0x7b5ea7, 0xe07b2c, 0x4fa3a5, 0xd96c8a],
  pants: [0x34506e, 0x41536b, 0xb39b72, 0x5b5f45, 0x3b3b3e, 0x7a5b3e],
  shoes: [0xe8e2d6, 0x3a2a1e, 0x222326, 0x8b5a2b, 0xb8412f],
  cap: [0x5d8f37, 0xb33a35, 0x2f5f9e, 0xe6b532, 0x2b2f36, 0xebe6da],
  jacket: [0x3e5f8a, 0x2b2b2e, 0x5b6b3a, 0xa8835a, 0x23324d, 0x9e3b32],
};

export interface Hero {
  pet?: Pet;
  dino?: PlayDino;
  name: string;
  look: PersonLook &
    Required<Pick<PersonLook, 'beard' | 'glasses' | 'cap' | 'top' | 'bottom' | 'bag' | 'jacket' | 'camo' | 'boots' | 'belt' | 'helmet' | 'nvg' | 'costume' | 'candyBag'>>;
  /**
   * Each hero's suit colors from the Suit Station (specs/56-suit-station.md#saving-and-multiplayer),
   * as `look.paint` carries them: 'red,navy,classic'. A hero left out is in Classic.
   */
  paints?: Partial<Record<HeroId, string>>;
}

/** Three paint names, each Classic or a shared color; Classic for any it doesn't know, null if all are Classic or it isn't a list of three. */
export function cleanPaint(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const names = v.split(',');
  if (names.length !== 3) return null;
  const clean = names.map((n) => ((suitPaintNames as readonly string[]).includes(n) ? n : 'classic'));
  return clean.every((n) => n === 'classic') ? null : clean.join(',');
}

/** Each hero's paints that aren't all Classic; undefined when none are. */
function cleanPaints(v: unknown): Hero['paints'] {
  if (!v || typeof v !== 'object') return undefined;
  const out: Partial<Record<HeroId, string>> = {};
  for (const id of heroIds) {
    const paint = cleanPaint((v as Record<string, unknown>)[id]);
    if (paint) out[id] = paint;
  }
  return Object.keys(out).length ? out : undefined;
}

export const defaultHero: Hero = Object.freeze({
  name: 'Hero',
  look: Object.freeze({ ...heroLook, beard: 'none', glasses: 'none', cap: 0x5d8f37, top: 'tee', bottom: 'pants', bag: 'none', jacket: 0x3e5f8a, camo: 'none', boots: 'none', belt: 'none', helmet: 'none', nvg: 'none', costume: 'none', candyBag: 'none' }),
}) as Hero;

const key = saveKeys.hero.key;

export interface HeroStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const choice = <T>(v: unknown, options: readonly T[], fallback: T) => (options.includes(v as T) ? (v as T) : fallback);
const number = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;

/** Letters, numbers and single spaces, at most 16 characters. */
export function cleanName(v: unknown) {
  if (typeof v !== 'string') return defaultHero.name;
  const name = v
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16)
    .trim();
  return name || defaultHero.name;
}

export function sanitizeHero(raw: unknown): Hero {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { pet?: unknown; dino?: unknown; name?: unknown; look?: Record<string, unknown>; paints?: unknown };
  const l = r.look && typeof r.look === 'object' ? r.look : {};
  const d = defaultHero.look;
  const paints = cleanPaints(r.paints);
  // The hero you play wears his paints: from your own per-hero colors, or (a friend's look, which
  // carries only the one) from the look itself.
  const dino = isPlayDino(r.dino) ? r.dino : null;
  const suit = !dino && isHero(l.suit) ? l.suit : null;
  const paint = suit ? ('paints' in r ? (paints?.[suit] ?? null) : cleanPaint(l.paint)) : null;
  return {
    name: cleanName(r.name),
    ...(isPet(r.pet) ? { pet: r.pet } : {}),
    ...(dino ? { dino } : {}),
    ...(paints ? { paints } : {}),
    look: {
      ...savedGear(l),
      skin: choice(l.skin, palettes.skin, d.skin),
      hair: choice(l.hair, palettes.hair, d.hair),
      shirt: choice(l.shirt, palettes.shirt, d.shirt),
      pants: choice(l.pants, palettes.pants, d.pants),
      shoes: choice(l.shoes, palettes.shoes, d.shoes),
      cap: choice(l.cap, palettes.cap, d.cap),
      height: number(l.height, d.height, 1.3, 1.95),
      build: number(l.build, d.build, 0, 1),
      hairStyle: choice(l.hairStyle, hairStyles, d.hairStyle),
      beard: choice(l.beard, beards, d.beard),
      glasses: choice(l.glasses, glassesKinds, d.glasses),
      top: choice(l.top, tops, d.top),
      bottom: choice(l.bottom, bottoms, d.bottom),
      bag: choice(l.bag, bags, d.bag),
      jacket: choice(l.jacket, palettes.jacket, d.jacket),
      camo: choice(l.camo, camos, d.camo),
      boots: choice(l.boots, bootKinds, d.boots),
      belt: choice(l.belt, armyKinds, d.belt),
      helmet: choice(l.helmet, helmetKinds, d.helmet),
      nvg: choice(l.nvg, nvgKinds, d.nvg),
      costume: choice(l.costume, costumes, d.costume),
      candyBag: choice(l.candyBag, candyBags, d.candyBag),
      // Which of the costume's three colorways (specs/52-autumn.md#r4--halloween-night), kept only past the first.
      ...(l.colorway === 1 || l.colorway === 2 ? { colorway: l.colorway } : {}),
      // Playing as a superhero (specs/37-superheroes.md); anything else is Human.
      ...(suit ? { suit } : {}),
      ...(paint ? { paint } : {}),
    },
  };
}

export function loadHero(storage: HeroStorage | undefined): Hero {
  try {
    const text = storage?.getItem(key);
    return text ? sanitizeHero(JSON.parse(text)) : sanitizeHero(defaultHero);
  } catch {
    return sanitizeHero(defaultHero);
  }
}

export function saveHero(storage: HeroStorage | undefined, hero: Hero) {
  try {
    storage?.setItem(key, JSON.stringify(sanitizeHero(hero)));
  } catch {
    // Storage blocked: the look lasts for this visit.
  }
}

export function randomHero(random: () => number, name: string): Hero {
  const pick = <T>(list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  return {
    name,
    look: {
      skin: pick(palettes.skin),
      hair: pick(palettes.hair),
      shirt: pick(palettes.shirt),
      pants: pick(palettes.pants),
      shoes: pick(palettes.shoes),
      cap: pick(palettes.cap),
      height: Math.round((1.35 + random() * 0.5) * 100) / 100,
      build: Math.round(random() * 100) / 100,
      hairStyle: pick(hairStyles),
      beard: random() < 0.7 ? 'none' : pick(beards),
      glasses: random() < 0.6 ? 'none' : pick(glassesKinds),
      top: pick(tops),
      bottom: pick(bottoms),
      bag: random() < 0.7 ? 'none' : 'backpack',
      jacket: pick(palettes.jacket),
      camo: random() < 0.85 ? 'none' : random() < 0.5 ? 'woodland' : 'desert',
      boots: random() < 0.85 ? 'none' : 'army',
      belt: random() < 0.85 ? 'none' : 'army',
      helmet: random() < 0.9 ? 'none' : 'army',
      nvg: random() < 0.92 ? 'none' : 'goggles',
      costume: 'none',
      candyBag: 'none',
    },
  };
}
