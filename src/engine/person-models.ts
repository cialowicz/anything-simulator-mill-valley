// People's models, built once per look and shared (specs/07-low-poly-look.md#people): the
// skinned mesh is cached by the same name, so building the model again for each person who
// comes into view only made garbage.
import type { Season } from '../gameplay/seasons';
import { costumes, lookCostume, plainLook, type LookCostume } from '../gameplay/halloween';
import { personModel, type PersonLook, type PersonModel } from '../world/models';

const models = new Map<string, PersonModel>();

/** The model for the look named `key`, built the first time it's asked for. A name always means one look. */
export function personModelFor(key: string, look: PersonLook): PersonModel {
  let model = models.get(key);
  if (!model) models.set(key, (model = personModel(look)));
  return model;
}

/** A townsperson's look name: the same for a cyclist and a walker, and apart by season. */
export function townsfolkKey(season: Season, kind: 'adult' | 'kid' | 'officer', index: number) {
  return `${season === 'summer' ? '' : `${season}-`}${kind}-${index}`;
}

/**
 * A townsperson in costume on Halloween night (specs/52-autumn.md#r4--halloween-night): their
 * look name and which of the `looks` everyday looks is under the costume, or null for everyday
 * clothes. Costumed people share a small set of models, so the iPad never caches a skinned mesh
 * per person: a child's look under a costume and colorway is one of two (42 in all, the candy
 * bag going with them), an adult's one per costume and colorway (21), and a parent's hat goes
 * on one of four looks (8).
 */
export function townsfolkCostume(season: Season, child: boolean, look: number, looks: number): { key: string; index: number; costume: LookCostume } | null {
  const c = lookCostume(look);
  if (!c) return null;
  const plain = plainLook(look);
  if (c.hat !== 'none') {
    const index = plain % Math.max(1, Math.min(4, looks));
    return { key: `${townsfolkKey(season, 'adult', index)}-hat-${c.hat}`, index, costume: c };
  }
  const ci = costumes.indexOf(c.costume);
  const index = (child ? c.colorway * 2 + (plain % 2) + ci : ci * 3 + c.colorway) % Math.max(1, looks);
  return { key: `${townsfolkKey(season, child ? 'kid' : 'adult', index)}-${c.costume}-${c.colorway}-${c.bag}`, index, costume: c };
}
