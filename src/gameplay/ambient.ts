// Ambient calls — a dog's bark, a monster's growl, a coyote's howl — that every device hears
// from the same animal at the same moment, from its key and the shared clock alone: nothing is
// sent (docs/object-model-design.md).
import { ambientCalls } from '../net/objects';

/** Each call: how often an animal gets the chance (s), the chance, and how near you must be to hear it (m). */
export const ambientRules = {
  bark: { period: 4, chance: 0.25, reach: 30 },
  growl: { period: 2.5, chance: 0.5, reach: 40 },
  howl: { period: 25, chance: 0.15, reach: Infinity },
};

/** The calls `things` (each with its key) make after `from` up to `to` on the shared clock, within reach of `ear`. */
export function ambientSounds<T extends { key: string; x: number; z: number }>(
  from: number,
  to: number,
  things: readonly T[],
  ear: { x: number; z: number },
  rule: { period: number; chance: number; reach: number },
): { key: string; at: number; thing: T }[] {
  const out: { key: string; at: number; thing: T }[] = [];
  for (const thing of things) {
    if (Math.hypot(thing.x - ear.x, thing.z - ear.z) > rule.reach) continue;
    for (const at of ambientCalls(thing.key, from, to, rule.period, rule.chance)) out.push({ key: thing.key, at, thing });
  }
  return out.sort((a, b) => a.at - b.at);
}
