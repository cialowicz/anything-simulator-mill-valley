// Which call each dinosaur gives as it starts on something
// (specs/45-mesozoic-mountain.md#dinosaurs). The renderer listens for these.
import type { Dino, DinoCall } from './dinosaurs';
import { dinoModel, footfalls } from './dino-motion';

/** Seconds between a circling pteranodon's shrieks. */
const shriekEvery = 2.4;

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
      // A raptor running someone down shrieks; a T. rex roars.
      return d.species === 'raptor' ? 'screech' : 'roar';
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
  return d.species === 'ptero' && d.state === 'circle' ? shriekEvery : null;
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
