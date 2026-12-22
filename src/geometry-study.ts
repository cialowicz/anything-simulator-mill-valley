// Development gallery only. Author in the shipping joints' local frames. Never edit
// a cached source mesh (some of them are shared by several limbs).
import { assemble, type Part } from './gallery-parts';
import { specs } from './gameplay/vehicles';
import { animalModel } from './world/models/animals';
import { closeDinosaur } from './world/models/close-dinosaur';
import { dinoModel } from './world/models/dinosaurs';
import { planeModel, vehicleModel } from './world/models/vehicles';

export type Subject = 'rex' | 'brachio' | 'chestnut' | 'plane';
export type Level = 'current' | 'rich' | 'maximum';
type Joint = Part & { parent?: string | null };

export function studyParts(subject: Subject, level: Level): Joint[] {
  const max = level === 'maximum';
  if (subject === 'plane') {
    if (level === 'current' || specs.plane.kind !== 'plane') return assemble(vehicleModel(specs.plane));
    return assemble(planeModel(specs.plane, undefined, true));
  }
  if (subject === 'chestnut') {
    return Object.entries(animalModel(subject, level !== 'current', max).parts).map(([name, p]) => ({
      name, at: p.pivot, parent: p.parent, pitch: 0, mesh: p.mesh,
    }));
  }
  const base = dinoModel(subject);
  const model = level === 'current' ? base : closeDinosaur(base, max);
  return model.parts.map(({ name, pivot, parent, mesh }) => ({ name, at: pivot, parent, pitch: 0, mesh }));
}
