// One-off sounds the world makes, as plain choices: which recordings a crash layers up, and
// which cry a townsperson, an animal or a monster lets out. sound.ts plays them.
import type { AnySampleName, SampleName } from './samples';
import { attenuate } from './mix';
import type { Call, Species } from '../gameplay/animals';
import type { DinoCall } from '../gameplay/dinosaurs';
import type { DinoSpecies } from '../world/models/dinosaurs';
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
  sample: AnySampleName;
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

/**
 * A dinosaur's recorded call (specs/45-mesozoic-mountain.md#calls): one or more recordings played
 * together, or null for those made in code (the swish and all but a triceratops' stamp).
 * Each kind has its own: a T. rex's snarl is a raptor's, deeper; its cry a screech and a growl
 * together; each plant eater's grunt and bellow pitched to its size, some borrowed from a horse's
 * snort and the reindeer; a parasaur's honk a trumpeting call.
 */
export function dinoVoice(what: DinoCall['what'], species: DinoSpecies): Voice[] | null {
  const voice = dinoVoiceOf(what, species);
  return species === 'rex' && voice ? voice.map((v) => ({ ...v, level: v.level * rexLoud })) : voice;
}

/** A T. rex is heard this much louder than its calls' levels say: 3 dB (specs/45-mesozoic-mountain.md#calls). */
export const rexLoud = 10 ** (3 / 20);

function dinoVoiceOf(what: DinoCall['what'], species: DinoSpecies): Voice[] | null {
  const one = (sample: Voice['sample'], level: number, pitch: number, range: number): Voice[] => [{ sample, level, pitch, range }];
  switch (what) {
    case 'roar':
      // Keep the sharp call out front, with a lower rumble underneath.
      if (species === 'rex') return [
        { sample: 'dinoScreech', level: 1, pitch: 1.1, range: 500 },
        { sample: 'dinoRoar', level: 0.4, pitch: 0.92, range: 500 },
      ];
      return one('dinoRoar', 1, 0.92, 500);
    case 'growl':
      if (species === 'raptor') return [
        { sample: 'dinoGrowl', level: 0.7, pitch: 1.12, range: 200 },
        { sample: 'dinoSnarl', level: 0.55, pitch: 0.96, range: 200 },
      ];
      return one('dinoGrowl', 0.6, 1, 150);
    case 'honk':
      // A parasaur's trumpet through its crest, deep and carrying.
      return one('dinoHonk', 0.85, 0.82, 450);
    case 'cry':
      return [
        { sample: 'dinoScreech', level: 0.75, pitch: 0.72, range: 700 },
        { sample: 'dinoGrowl', level: 0.8, pitch: 0.85, range: 700 },
      ];
    case 'bellow':
      switch (species) {
        case 'brachio':
          return one('dinoBellow', 0.9, 0.72, 500);
        case 'trike':
          return one('dinoBellow', 0.75, 0.85, 400);
        case 'parasaur':
          // Fleeing, its call quick and high.
          return one('dinoHonk', 0.8, 1.15, 350);
        default:
          return one('dinoBellow', 0.8, 1, 400);
      }
    case 'grunt':
      switch (species) {
        case 'trike':
          return one('snort', 0.8, 0.55, 150);
        case 'stego':
          return one('reindeer', 0.7, 0.6, 150);
        case 'parasaur':
          return one('reindeer', 0.6, 0.78, 150);
        case 'brachio':
          return one('dinoBellow', 0.45, 0.9, 250);
        default:
          return one('dinoBellow', 0.4, 1.3, 150);
      }
    case 'stamp':
      // A triceratops snorts as it stamps its warning.
      return species === 'trike' ? one('snort', 0.9, 0.5, 150) : null;
    case 'snarl':
      return species === 'rex' ? one('dinoSnarl', 0.9, 0.68, 250) : one('dinoSnarl', 0.75, 1, 150);
    case 'bite':
      // The T. rex's jaws closing on its kill (specs/45-mesozoic-mountain.md#the-chase): a deep snarl with a growl under it.
      return [
        { sample: 'dinoSnarl', level: 1, pitch: 0.6, range: 400 },
        { sample: 'dinoGrowl', level: 0.7, pitch: 0.8, range: 400 },
      ];
    case 'shriek':
      return one('dinoShriek', 0.85, 1, 300);
    case 'chirp':
      return one('dinoShriek', 0.25, 1.7, 80);
    case 'step':
      return one('dinoStep', 1, 1, stompRules.range);
    default:
      return null;
  }
}

/** What plays for a borrowed call until its recording loads (the reindeer's, outside winter): a grunt from the bellow. */
export function fallbackVoice(v: Voice): Voice {
  return v.sample === 'reindeer' ? { ...v, sample: 'dinoBellow', pitch: 1.3, level: v.level * 0.6 } : v;
}

export const stompRules = {
  /** The thud is heard this far, m; its echo farther. */
  range: 450,
  echoRange: 700,
  /** The echo takes over between these distances, m, from this share of the sound to that one. */
  wetFrom: 25,
  wetTo: 120,
  wetLeast: 0.06,
  wetMost: 0.85,
  /** The echo's low-pass, Hz, close and far: deeper far off. */
  cutoff: [1400, 320] as [number, number],
  /** A step at a standstill pace lands this hard; a running one (`hard` m/s and up) fully. */
  soft: 0.85,
  hard: 12,
};

/**
 * A T. rex's stomp `distance` m away at `speed` m/s (specs/45-mesozoic-mountain.md#footfalls):
 * how loud its thud (`dry`) and its echo (`wet`), and the echo's low-pass (Hz). Close up it's
 * nearly all thud; far off, mostly a deep echo.
 */
export function stompMix(distance: number, speed: number) {
  const r = stompRules;
  const t = Math.max(0, Math.min(1, (distance - r.wetFrom) / (r.wetTo - r.wetFrom)));
  const share = r.wetLeast + (r.wetMost - r.wetLeast) * t * t * (3 - 2 * t);
  const hard = r.soft + (1 - r.soft) * Math.min(1, Math.max(0, speed) / r.hard);
  return {
    dry: hard * attenuate(distance, r.range) * (1 - share),
    wet: hard * attenuate(distance, r.echoRange) * share,
    cutoff: r.cutoff[0] + (r.cutoff[1] - r.cutoff[0]) * t,
  };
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

export const thunderRules = {
  /** Under `near` m it's the close clap; under `mid`, a middling strike; past that, a distant roll. */
  near: 350,
  mid: 1600,
  /**
   * Full loudness out to `full` m, then this many dB softer at each doubling of the distance: thunder
   * is loud, and a distant roll still carries over the rain.
   */
  full: 400,
  perDoubling: 2.5,
  /** How loud it plays close by, on top of its recording's loudness: 3 dB up. */
  loud: 10 ** (3 / 20),
  /** The highs left in it (low-pass, Hz) out to `clear` m, falling off with distance, never under `floor`. */
  clear: 250,
  bright: 9000,
  floor: 550,
  /** How much of it goes to the hills' long echo, from `echoFrom` m to the most at `echoTo`. */
  echoFrom: 300,
  echoTo: 3000,
  echoMost: 0.5,
};

/**
 * Thunder from a strike `distance` m off (specs/45-mesozoic-mountain.md#thunder): which recording,
 * how loud, how muffled (low-pass, Hz) and how much echo. Close, a sharp clap at full loudness;
 * far off, a low, soft roll mostly echo.
 */
export function thunderMix(distance: number): { sample: 'thunderNear' | 'thunderMid' | 'thunderFar'; level: number; cutoff: number; echo: number } {
  const r = thunderRules;
  const d = Math.max(1, distance);
  const sample = d < r.near ? 'thunderNear' : d < r.mid ? 'thunderMid' : 'thunderFar';
  const doublings = Math.max(0, Math.log2(d / r.full));
  const level = r.loud * 10 ** ((-r.perDoubling * doublings) / 20);
  const cutoff = Math.max(r.floor, r.bright * Math.min(1, (r.clear / d) ** 0.75));
  const echo = r.echoMost * Math.max(0, Math.min(1, (d - r.echoFrom) / (r.echoTo - r.echoFrom)));
  return { sample, level, cutoff, echo };
}
