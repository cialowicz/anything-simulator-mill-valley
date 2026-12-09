// Which call each dinosaur gives as it starts on something
// (specs/45-mesozoic-mountain.md#dinosaurs). The renderer listens for these.
import type { Dino, DinoCall } from './dinosaurs';
import type { DinoSpecies } from '../world/models/dinosaurs';
import { dinoModel, footfalls } from './dino-motion';
import { ambientCalls } from '../net/objects';

/** Seconds between a circling pteranodon's shrieks, a hunting T. rex's snarls and a chasing one's roars. */
const shriekEvery = 2.4;
const snarlEvery = 4;
const roarEvery = 7;

export function voiceOf(d: Pick<Dino, 'species' | 'state'>): DinoCall['what'] | null {
  if (d.species === 'ptero' && (d.state === 'circle' || d.state === 'dive' || d.state === 'flee')) return 'shriek';
  switch (d.state) {
    case 'call':
      return 'honk';
    case 'warn':
      return 'stamp';
    case 'swing':
      return 'swish';
    case 'eat':
      return 'grunt';
    case 'flee':
      return d.species === 'compy' ? 'chirp' : d.species === 'raptor' ? 'snarl' : 'bellow';
    case 'hunt':
      // A raptor running someone down shrieks; a T. rex snarls as it comes for you.
      return d.species === 'raptor' ? 'screech' : d.species === 'rex' ? 'snarl' : 'roar';
    case 'chase':
      // After your car, it roars.
      return 'roar';
    case 'roar':
      return 'roar';
    case 'stalk':
      return d.species === 'compy' ? 'chirp' : 'snarl';
    case 'lunge':
      return 'screech';
    case 'graze':
      // Prowling, a T. rex gives itself away.
      return d.species === 'rex' ? 'growl' : null;
    default:
      return null;
  }
}

/** How often it calls again while it keeps at it, or null for only once. */
export function callRepeat(d: Pick<Dino, 'species' | 'state'>) {
  if (d.species === 'ptero' && d.state === 'circle') return shriekEvery;
  if (d.species === 'rex' && d.state === 'hunt') return snarlEvery;
  if (d.species === 'rex' && d.state === 'chase') return roarEvery;
  return null;
}

export const dinoAmbientRules = {
  /** A grazing plant eater within `reach` m grunts about once in each `period` s. */
  graze: { period: 30, chance: 0.9, reach: 150 },
  /** A T. rex out of its paddock cries about once a minute, heard from `near` m to `reach` m. */
  cry: { period: 60, chance: 0.85, near: 150, reach: 900 },
};

const grazing = new Set(['graze', 'walk', 'watch']);
const plantEaters = new Set<DinoSpecies>(['brachio', 'parasaur', 'trike', 'stego']);

/**
 * The calls dinosaurs make now and then after `from` up to `to` on the shared clock, heard at
 * `ear` (specs/45-mesozoic-mountain.md#calls): grazing plant eaters near you grunting, and a T.
 * rex that's `out` of its paddock crying from far off. The same moments on every device.
 */
export function dinoAmbient<T extends { key: string; x: number; z: number; species: DinoSpecies; state: string; out: boolean }>(from: number, to: number, things: readonly T[], ear: { x: number; z: number }) {
  const out: { at: number; what: 'grunt' | 'cry'; thing: T }[] = [];
  for (const thing of things) {
    const d = Math.hypot(thing.x - ear.x, thing.z - ear.z);
    if (plantEaters.has(thing.species) && grazing.has(thing.state) && d <= dinoAmbientRules.graze.reach) {
      const r = dinoAmbientRules.graze;
      for (const at of ambientCalls(thing.key, from, to, r.period, r.chance)) out.push({ at, what: 'grunt', thing });
    } else if (thing.species === 'rex' && thing.out && d >= dinoAmbientRules.cry.near && d <= dinoAmbientRules.cry.reach) {
      const r = dinoAmbientRules.cry;
      for (const at of ambientCalls(`${thing.key}:cry`, from, to, r.period, r.chance)) out.push({ at, what: 'cry', thing });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * What a dinosaur makes heard between two looks at it, the same on every device
 * (docs/object-model-design.md): its call when its state changes or comes round again, and a
 * T. rex's footfall as each of its feet plants. Nothing on first sight.
 */
export function dinoSounds(prev: Pick<Dino, 'state' | 'since' | 'distance'> | null, d: Pick<Dino, 'species' | 'state' | 'since' | 'distance' | 'speed'>): { what: 'call' | 'step'; n: number }[] {
  const out: { what: 'call' | 'step'; n: number }[] = [];
  if (!prev) return out;
  // Each numbered by which call of the state, or which step, so every device picks the same recording.
  const repeat = callRepeat(d);
  const calls = repeat === null ? 0 : Math.floor(d.since / repeat);
  if (d.state !== prev.state || (repeat !== null && calls > Math.floor(prev.since / repeat))) out.push({ what: 'call', n: calls });
  if (d.species === 'rex' && footfalls(dinoModel('rex'), prev.distance, d.distance, d.speed) > 0) out.push({ what: 'step', n: Math.floor((2 * d.distance) / dinoModel('rex').stride) });
  return out;
}
