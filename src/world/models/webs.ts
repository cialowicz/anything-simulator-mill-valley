// Webshot's webs (specs/37-superheroes.md): a cocoon wrapped round whatever a web ties up,
// a web net stuck over a car's windshield, and a strand for swing lines and web shots.
import { MeshData, shade } from '../lowpoly';

const web = 0xf3f3ee;
const strand = shade(web, -0.12);

/**
 * A cocoon one unit across and one unit tall, from its base at y = 0: a faceted white wrap
 * with strands round it. Scale it to what it ties up (x and z half its width and length).
 */
export function cocoonModel(): MeshData {
  const m = new MeshData();
  m.blob(0, 0.5, 0, 1.08, 0.52, 1.08, { bottom: shade(web, -0.08), top: web }, 6);
  // Strands wound round, tilting one way and the other.
  for (const [y, tilt] of [
    [0.18, 0.06],
    [0.38, -0.08],
    [0.58, 0.07],
    [0.78, -0.05],
  ] as const)
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI * 2,
        a1 = ((i + 1) / 8) * Math.PI * 2;
      const r = 1.12 * Math.sqrt(Math.max(0.05, 1 - ((y - 0.5) / 0.55) ** 2));
      m.cylinder(
        [Math.cos(a0) * r, y + Math.cos(a0) * tilt, Math.sin(a0) * r],
        [Math.cos(a1) * r, y + Math.cos(a1) * tilt, Math.sin(a1) * r],
        0.025,
        0.025,
        3,
        strand,
      );
    }
  return m;
}

/** A web net one unit across in the x–y plane, facing -z: spokes and rings, as stuck over a windshield. */
export function webNetModel(): MeshData {
  const m = new MeshData();
  const spokes = 8;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    m.cylinder([0, 0, 0], [Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0], 0.012, 0.008, 3, web);
  }
  for (const r of [0.14, 0.27, 0.4])
    for (let i = 0; i < spokes; i++) {
      const a0 = (i / spokes) * Math.PI * 2,
        a1 = ((i + 1) / spokes) * Math.PI * 2;
      m.cylinder([Math.cos(a0) * r, Math.sin(a0) * r, 0], [Math.cos(a1) * r * 0.92, Math.sin(a1) * r * 0.92, 0], 0.008, 0.008, 3, web);
    }
  m.blob(0, 0, 0, 0.06, 0.06, 0.02, web, 4);
  return m;
}

/** A strand one unit long along -z from the origin, for swing lines and web shots. */
export function webStrandModel(): MeshData {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0, -1], 0.018, 0.018, 4, web);
  return m;
}

/** Eyeblast's eye beam, one unit long along -z: a bright red beam. */
export function beamModel(): MeshData {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0, -1], 0.07, 0.07, 6, 0xff3340);
  return m;
}

/** A red glow, a unit across: at Eyeblast's visor and where his beam hits. */
export function beamGlowModel(): MeshData {
  const m = new MeshData();
  m.blob(0, 0, 0, 0.5, 0.5, 0.5, 0xff3b45, 5);
  m.blob(0, 0, 0, 0.28, 0.28, 0.28, 0xffe4e6, 4);
  return m;
}

/** A wingblade, flat in the x–z plane and about 30 cm across: a black bat with scalloped wings. */
export function wingbladeModel(): MeshData {
  const m = new MeshData();
  const black = 0x15161a;
  m.box(0, 0, 0, 0.06, 0.02, 0.08, black);
  for (const side of [-1, 1]) {
    m.box(side * 0.08, 0, 0.01, 0.12, 0.018, 0.06, black, [1, 0.6]);
    m.box(side * 0.14, 0, -0.01, 0.05, 0.016, 0.07, shade(black, 0.15));
  }
  return m;
}

/** A dark grappling line, one unit long along -z. */
export function cableModel(): MeshData {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0, -1], 0.012, 0.012, 4, 0x24262b);
  return m;
}
