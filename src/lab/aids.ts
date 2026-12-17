// All maneuvers run the game's tire and body model. Only the aids vary.
import { defaultAids, type Aids } from '../physics/car';

export type Setup = Aids;
export const physicalAids = (): Setup => defaultAids();
export const physicalRaw = (): Setup => defaultAids(false);
