// The seaplane base's dock, drawn: a plank deck on pilings, with cleats along its edges.
import { MeshData } from './lowpoly';
import type { Dock } from './map';

const deckColor = 0x8b6b4a,
  seam = 0x5e4630,
  piling = 0x5a4a3a,
  cleat = 0x2e3033;

/**
 * The dock in its own frame: the deck's top at y = 0, running from its shore end at the origin
 * along −z. Pilings reach down to `floorAt(along)`, the ground under the dock (relative to the
 * deck), `along` meters out.
 */
export function dockModel(dock: Dock, floorAt: (along: number) => number): MeshData {
  const m = new MeshData();
  const length = Math.hypot(dock.b.x - dock.a.x, dock.b.z - dock.a.z);
  const w = dock.width;
  m.box(0, -0.08, -length / 2, w, 0.16, length, deckColor);
  // Seams between the planks, across the deck.
  for (let z = 1.2; z < length; z += 1.2) m.box(0, 0.002, -z, w, 0.004, 0.03, seam);
  // Pilings in pairs every 4 m, down to the bed (or the bank).
  for (let z = 1; z < length; z += 4) {
    const floor = Math.min(-0.3, floorAt(z));
    for (const side of [-1, 1]) m.cylinder([(side * w) / 2, 0.25, -z], [(side * w) / 2, floor, -z], 0.12, 0.12, 6, piling);
  }
  // Cleats to tie the airplanes to, along both edges near the end.
  for (let z = length - 3; z > length - 20 && z > 2; z -= 6)
    for (const side of [-1, 1]) m.box((side * (w - 0.2)) / 2, 0.06, -z, 0.08, 0.1, 0.3, cleat);
  return m;
}
