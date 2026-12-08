// People's models, built once per look and shared (specs/07-low-poly-look.md#people): the
// skinned mesh is cached by the same name, so building the model again for each person who
// comes into view only made garbage.
import type { Season } from '../gameplay/seasons';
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
