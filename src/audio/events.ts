// One-off sounds the world makes, as plain choices: which recordings a crash layers up, and
// which cry a townsperson, an animal or a monster lets out. sound.ts plays them.
import type { SampleName } from './samples';
import type { Call, Species } from '../gameplay/animals';
import type { DinoCall } from '../gameplay/dinosaurs';
import type { MonsterKind } from '../gameplay/monsters';
import type { PersonLook } from '../world/models';

/** A recording to play: how loud, and how long after the moment, s. */
export interface Hit {
  sample: SampleName;
  level: number;
  delay: number;
}

/**
 * A crash at `impact` m/s: metal crunching over a low body thud, then, as hits get harder,
 * breaking glass, a second crumple and debris falling after it.
 */
// eslint-disable-next-line no-restricted-properties -- still to move: crashes are each device's own (docs/object-model-inventory.md)
export function crashLayers(impact: number, random: () => number = Math.random): { hits: Hit[]; thud: number } {
  const force = Math.min(1, impact / 15);
  const hits: Hit[] = [{ sample: 'crash', level: 0.95 * force, delay: 0 }];
  if (impact > 8) hits.push({ sample: 'debris', level: Math.min(1, 0.25 + 0.35 * force), delay: 0.12 + 0.12 * random() });
  if (impact > 12) hits.push({ sample: 'glass', level: Math.min(0.9, 0.3 + (impact - 12) / 15), delay: 0.01 + 0.02 * random() });
  if (impact > 18) hits.push({ sample: 'crash', level: 0.7, delay: 0.05 + 0.05 * random() });
  return { hits, thud: Math.min(1, 0.35 + 0.65 * force) * 0.8 };
}

/** A cry to play where it happens: the recording, loudness, playback rate, and how far it carries (m). */
export interface Voice {
  sample: SampleName;
  level: number;
  pitch: number;
  range: number;
}

/** A townsperson's voice: higher or lower, and a pitch of its own. */
export function voiceOf(look: PersonLook, child: boolean): { high: boolean; pitch: number } {
  if (child) return { high: true, pitch: 1.3 + (1.4 - look.height) * 0.4 };
  const high = look.beard !== undefined && look.beard !== 'none' ? false : look.hairStyle === 'long' || look.hairStyle === 'ponytail' ? true : look.height < 1.68;
  // Shorter people sound a little higher.
  return { high, pitch: Math.min(1.15, Math.max(0.88, 1 + (1.72 - look.height) * 0.4)) };
}

/** A townsperson hit, or jumping out of a vehicle's way. */
export function personCry(what: 'hurt' | 'startled', voice: { high: boolean; pitch: number }): Voice {
  const sample = what === 'hurt' ? (voice.high ? 'hurtHigh' : 'hurtLow') : voice.high ? 'startledHigh' : 'startledLow';
  return { sample, level: what === 'hurt' ? 0.55 : 0.45, pitch: voice.pitch, range: 60 };
}

/** A dog's bark, or its yelp when hit. */
export function dogCry(what: 'bark' | 'yelp'): Voice {
  return what === 'bark' ? { sample: 'bark', level: 0.45, pitch: 1, range: 80 } : { sample: 'yelp', level: 0.5, pitch: 1, range: 60 };
}

/** A wild animal's call: a fright, an attack, a cry when hit, or a coyote's howl at night. */
export function animalCall(species: Species, what: Call['what'] | 'howl'): Voice {
  switch (species) {
    case 'doe':
    case 'buck':
    case 'fawn': {
      const pitch = species === 'fawn' ? 1.3 : species === 'buck' ? 0.9 : 1;
      return { sample: 'deer', level: what === 'alarm' ? 0.5 : 0.6, pitch, range: 100 };
    }
    case 'coyote':
      if (what === 'howl') return { sample: 'howl', level: 0.5, pitch: 1, range: 500 };
      if (what === 'hurt') return { sample: 'yelp', level: 0.55, pitch: 1.1, range: 80 };
      return { sample: 'coyote', level: 0.6, pitch: 1, range: 90 };
    case 'lion':
      return { sample: 'lion', level: what === 'hurt' ? 0.6 : 0.75, pitch: what === 'hurt' ? 1.15 : 1, range: 120 };
  }
}

/** A dinosaur's recorded call, or null for those made in code (the honk, stamps and footfalls). */
export function dinoVoice(what: DinoCall['what']): Voice | null {
  switch (what) {
    case 'roar':
      return { sample: 'dinoRoar', level: 0.95, pitch: 0.92, range: 400 };
    case 'growl':
      return { sample: 'dinoGrowl', level: 0.6, pitch: 1, range: 150 };
    case 'bellow':
      return { sample: 'dinoBellow', level: 0.8, pitch: 1, range: 400 };
    case 'grunt':
      return { sample: 'dinoBellow', level: 0.4, pitch: 1.3, range: 150 };
    case 'snarl':
      return { sample: 'dinoSnarl', level: 0.75, pitch: 1, range: 150 };
    case 'screech':
      return { sample: 'dinoScreech', level: 0.7, pitch: 1.1, range: 200 };
    case 'shriek':
      return { sample: 'dinoShriek', level: 0.85, pitch: 1, range: 300 };
    case 'chirp':
      return { sample: 'dinoShriek', level: 0.25, pitch: 1.7, range: 80 };
    default:
      return null;
  }
}

/** A monster's groan, roar or squelch. */
export function monsterCall(kind: Exclude<MonsterKind, 'nest' | 'pod' | 'clutch' | 'barnacle'>): Voice {
  switch (kind) {
    case 'zombie':
      return { sample: 'zombie', level: 0.55, pitch: 1, range: 120 };
    case 'runner':
      return { sample: 'zombie', level: 0.55, pitch: 1.2, range: 120 };
    case 'brute':
      return { sample: 'brute', level: 0.85, pitch: 1, range: 120 };
    case 'slime':
      return { sample: 'slime', level: 0.5, pitch: 1, range: 120 };
    case 'smallSlime':
      return { sample: 'slime', level: 0.4, pitch: 1.4, range: 120 };
    // A wet clicking squelch, high and quick.
    case 'scuttler':
      return { sample: 'slime', level: 0.35, pitch: 1.9, range: 100 };
    // A deep wet gurgle off the water.
    case 'swimmer':
      return { sample: 'slime', level: 0.5, pitch: 0.7, range: 120 };
    // A roar from deep in the bay.
    case 'mother':
      return { sample: 'brute', level: 1, pitch: 0.5, range: 900 };
  }
}
