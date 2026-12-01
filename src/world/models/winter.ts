// Winter's gear racks (specs/48-seasons.md): a wooden rack with a sign, holding pairs of skates,
// snowshoes or skis, and the gear itself.
import { MeshData } from '../lowpoly';
import type { GearKind } from '../../gameplay/winter-gear';

const wood = 0x8a5a36;
const darkWood = 0x5e3c23;

/** A wooden rack about 2 m wide with a crossbar and a sign, and `kind` hanging or leaning on it. */
export function gearRackModel(kind: GearKind): MeshData {
  const m = new MeshData();
  for (const x of [-0.95, 0.95]) {
    m.box(x, 0.65, 0, 0.1, 1.3, 0.1, wood);
    m.box(x, 0.03, 0, 0.14, 0.06, 0.6, darkWood);
  }
  m.box(0, 1.25, 0, 2.0, 0.09, 0.09, wood);
  m.box(0, 0.35, -0.12, 2.0, 0.07, 0.07, wood);
  // The sign: winter blue with a white band.
  m.box(0, 1.5, 0, 0.9, 0.3, 0.04, 0x2e5c8a);
  m.box(0, 1.5, -0.025, 0.9, 0.06, 0.01, 0xf4f1ea);
  for (let i = 0; i < 4; i++) {
    const x = -0.7 + i * 0.47;
    if (kind === 'skates') {
      // A pair hanging by their laces: white boots on silver blades.
      for (const dx of [-0.07, 0.07]) {
        m.box(x + dx, 0.95, 0.06, 0.09, 0.18, 0.24, 0xf2f0ea);
        m.box(x + dx, 0.84, 0.06, 0.02, 0.03, 0.3, 0xc8ccd2);
      }
    } else if (kind === 'snowshoes') {
      // Leaning against the rack: wide aluminum frames with dark decks.
      for (const dx of [-0.09, 0.09]) m.box(x + dx, 0.6, -0.22, 0.2, 0.62, 0.04, 0x30343a);
    } else {
      // Skis standing on their tails, tips up, in bright colors.
      const paint = [0xc8362e, 0x2d6fb8, 0xe0a82a, 0x2f8f4e][i];
      for (const dx of [-0.05, 0.05]) m.box(x + dx, 0.85, -0.18, 0.07, 1.7, 0.03, paint);
    }
  }
  return m;
}
