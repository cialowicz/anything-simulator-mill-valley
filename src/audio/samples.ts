// The recorded sounds: short, sharp sounds that synthesis struggles to make real. Each is a set
// of variants in public/audio/, built from CC0 recordings by scripts/build-sounds.mjs.
import type { Surface } from '../physics/world';

const variants = (name: string, count: number) => Array.from({ length: count }, (_, i) => `${name}-${i + 1}.wav`);
const gun = 32000;
const other = 22050;

export const samples = {
  pistol: { rate: gun, files: variants('pistol', 3) },
  shotgun: { rate: gun, files: variants('shotgun', 2) },
  rifle: { rate: gun, files: variants('rifle', 2) },
  guns: { rate: gun, files: variants('guns', 2) },
  boom: { rate: other, files: variants('boom', 1) },
  batHit: { rate: other, files: variants('bat-hit', 3) },
  thud: { rate: other, files: variants('thud', 3) },
  crash: { rate: other, files: variants('crash', 3) },
  stepHard: { rate: other, files: variants('step-hard', 6) },
  stepSoft: { rate: other, files: variants('step-soft', 6) },
} satisfies Record<string, { rate: number; files: string[] }>;

export type SampleName = keyof typeof samples;

/** The source packs, as credited in ASSET_CREDITS.md. */
export const sampleCredits = ['The Free Firearm Sound Library', 'Fantozzi', 'Independent.nu', 'qubodup'];

/** Which footsteps a surface takes; none in water. */
export function stepsOn(surface: Surface): SampleName | null {
  if (surface === 'water') return null;
  return surface === 'pavement' ? 'stepHard' : 'stepSoft';
}

/** A playback rate up to 6% either way, so repeats don't sound mechanical. */
export const pitchFor = (random: () => number = Math.random) => 1 + (random() * 2 - 1) * 0.06;

/** Picks variants at random, never the same one twice in a row. */
export class Picker {
  private readonly last = new Map<SampleName, number>();
  constructor(private readonly random: () => number = Math.random) {}

  pick(name: SampleName) {
    const count = samples[name].files.length;
    const last = this.last.get(name) ?? -1;
    let v = Math.floor(this.random() * (count > 1 && last >= 0 ? count - 1 : count));
    // Skip over the last one.
    if (count > 1 && last >= 0 && v >= last) v++;
    this.last.set(name, v);
    return v;
  }
}
