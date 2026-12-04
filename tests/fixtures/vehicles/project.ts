import type { VehicleModel } from '../../../src/world/models/types';
import { assemble } from '../../../src/gallery-parts';
export { assemble, vertices } from '../../../src/gallery-parts';

export function budget(m: VehicleModel) {
  const parts = assemble(m);
  return { body: m.body.triangleCount, total: parts.reduce((n, p) => n + p.mesh.triangleCount, 0), passes: parts.length };
}
