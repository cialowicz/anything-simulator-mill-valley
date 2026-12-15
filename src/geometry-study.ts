// Development gallery only. Author in the shipping joints' local frames. Never edit
// a cached source mesh (some of them are shared by several limbs).
import { closeCessna } from './world/models/close-vehicle';
import { assemble, type Part } from './gallery-parts';
import { specs } from './gameplay/vehicles';
import { MeshData, type Vec3 } from './world/lowpoly';
import { animalModel } from './world/models/animals';
import { closeDinosaur } from './world/models/close-dinosaur';
import { dinoModel } from './world/models/dinosaurs';
import { vehicleModel } from './world/models/vehicles';

export type Subject = 'rex' | 'brachio' | 'chestnut' | 'plane';
export type Level = 'current' | 'rich' | 'maximum';
type Joint = Part & { parent?: string | null };
function aircraftWheel(max: boolean) {
  const m = new MeshData();
  const n = max ? 24 : 16;
  // Lathe the tyre shoulder, bead and inset wheel rim along the axle.
  const profile = [[-0.069, 0.068], [-0.071, 0.116], [-0.066, 0.163], [-0.046, 0.192],
    [-0.025, 0.2], [0.025, 0.2], [0.046, 0.192], [0.066, 0.163], [0.071, 0.116], [0.069, 0.068]];
  m.tube(profile.map(([x, r]) => Array.from({ length: n }, (_, i): Vec3 =>
    [x, r * Math.cos(i * 2 * Math.PI / n), r * Math.sin(i * 2 * Math.PI / n)])),
  i => i <= 0 || i >= profile.length - 2 ? 0xc9ccca : 0x25272c);
  m.smooth(44);
  m.cylinder([-0.082, 0, 0], [0.082, 0, 0], 0.045, 0.045, n, 0x737e87);
  return m;
}

export function studyParts(subject: Subject, level: Level): Joint[] {
  const max = level === 'maximum';
  if (subject === 'plane') {
    const plane = vehicleModel(specs.plane);
    if (level === 'current') return assemble(plane);
    return assemble({ ...closeCessna(plane, max), wheel: aircraftWheel(max) });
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
