// The climb up the Old Railroad Grade to the nest: four fights on the way (the Wreck, the
// Hairpin, the Goo and the Guardian), worked out the same on every device and the server from
// the story's map and the party's progress. See specs/22-story.md#the-climb.
import { boxCollider, placeColliders, type Obstacle } from '../physics/world';
import type { Place, Progress, StoryMap } from './story';

export const climbRules = {
  /** Where each fight is, as a share of the grade's length. */
  at: [0.2, 0.45, 0.7, 0.9],
  names: ['The Wreck', 'The Hairpin', 'The Goo', 'The Guardian'],
  /** A fight's monsters turn up within this of it, m, and go with nobody within `gone`. */
  appear: 250,
  gone: 600,
  /** The Hairpin's runners spring when anyone comes within this of the bend, m. */
  spring: 45,
  /** The Hairpin's second bunch: this many runners, once no more than `left` of the first are up. */
  second: { left: 2, runners: 5 },
  /** The Guardian: its brute's health, and the runners that answer its call at half of it, from this far up the road, m. */
  guardian: { health: 800, runners: 4, from: 20 },
  /** The Goo: three slicks along this much road, m, each this far across (radius), and the grip on them. */
  slick: { spread: 60, radius: 7, grip: 0.25 },
  /** The Wreck's barricade, across the road: this wide and high, m. */
  barricade: { width: 12, height: 1.8 },
  /** Where a knockout wakes you past a fight won, m up the road. */
  past: 15,
};

/** One fight on the climb: where on the road, which way is up the grade, and where its ambush lurks. */
export interface ClimbFight extends Place {
  name: string;
  dx: number;
  dz: number;
  lurk: Place;
  /** The Goo: where its slicks lie, following the road; by default along a straight road. */
  slicks?: Place[];
}

/** What Ranger Kai says as you come up on each fight, and once it's won. */
export const climbLines: { call: string; more?: string; won: string }[] = [
  { call: "Kai: Zombies piled junk across the road! Clear them out and I'll winch it aside.", won: 'Kai: Road’s clear! Hang on... There. The tree’s off the road.' },
  { call: 'Kai: The hairpin’s coming up. It’s too quiet. Watch the trees above the bend!', more: 'Kai: More of them, coming down through the trees!', won: 'Kai: Ha! Nobody sneaks up on a ranger.' },
  { call: 'Kai: Goo all over the road! Easy on the gas, it’s slippery.', won: 'Kai: The goo’s drying up. Gross, but drying.' },
  { call: 'Kai: A brute is guarding the road. The nest must be close!', more: 'Kai: It’s calling for help! Runners!', won: 'Kai: That’s the last of them. The nest is just ahead!' },
];

/** The fights won so far, while the climb is on. */
const wonOf = (p: Progress) => (p.step === 'nest' ? (p.climb ?? []) : null);

/** Fight `i` is still to win (its barricade or goo still lies on the road). */
export const standing = (p: Progress, i: number) => p.step === 'nest' && !(p.climb ?? []).includes(i);

/** The Goo's three slicks, along the road through it. */
export function slicks(map: StoryMap) {
  const g = map.climb[2];
  if (!g) return [];
  const { spread, radius } = climbRules.slick;
  if (g.slicks) return g.slicks.map((s) => ({ x: s.x, z: s.z, radius }));
  return [-0.5, 0, 0.5].map((k) => ({ x: g.x + g.dx * spread * k, z: g.z + g.dz * spread * k, radius }));
}

/** How well a tire grips at (x, z), as a share of what it otherwise would: a quarter on the Goo's slicks until it's won. */
export function slickGrip(map: StoryMap, progress: Progress): (x: number, z: number) => number {
  const won = wonOf(progress);
  if (!won || won.includes(2)) return () => 1;
  const list = slicks(map);
  return (x, z) => (list.some((s) => Math.hypot(x - s.x, z - s.z) <= s.radius) ? climbRules.slick.grip : 1);
}

/**
 * The Wreck's barricade, solid across the road until it's won: a fallen redwood, and two
 * burnt-out cars against it. `ground` gives the height to stand them on.
 */
export function barricade(map: StoryMap, progress: Progress, ground: (x: number, z: number) => number): Obstacle[] {
  const won = wonOf(progress);
  const w = map.climb[0];
  if (!won || won.includes(0) || !w) return [];
  // Across the road: the model's x along the road's sideways (cos yaw, −sin yaw) = (dz, −dx).
  const yaw = Math.atan2(-w.dx, -w.dz);
  const { width, height } = climbRules.barricade;
  return placeColliders([boxCollider(0, 0, width, 1.6, height), boxCollider(-2.6, 1.6, 4.2, 2, height - 0.3), boxCollider(2.8, -1.5, 4.2, 2, height - 0.3)], w.x, w.z, yaw, ground(w.x, w.z));
}

/** Where a knockout wakes you during the climb, with no car to wake beside: past the highest fight won. */
export function climbCheckpoint(map: StoryMap, progress: Progress): { x: number; z: number; yaw: number; name: string } | null {
  const won = wonOf(progress);
  if (!won?.length) return null;
  const f = map.climb[Math.max(...won)];
  if (!f) return null;
  // Facing on up the grade: forward is (−sin yaw, −cos yaw).
  return { x: f.x + f.dx * climbRules.past, z: f.z + f.dz * climbRules.past, yaw: Math.atan2(-f.dx, -f.dz), name: f.name };
}
