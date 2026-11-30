// What the ambience hears of where you are (specs/10-sound.md#ambience): how busy the town is,
// by the traffic about, and how near open, breaking sea is, by the water in a ring round you
// and how open to the ocean's swell it lies.

/** The rings of samples round you (m) and how many on each, and how many cars make a busy town. */
export const surroundingRules = { rings: [35, 80], samples: 8, townRadius: 250, busy: 12 };

export function surroundingsAt(
  at: { x: number; z: number },
  world: { height: (x: number, z: number) => number; waterLevel: number; exposure: (x: number, z: number) => number; cars: { x: number; z: number }[] },
) {
  const r = surroundingRules;
  let wet = 0,
    open = 0;
  for (const ring of r.rings) {
    let here = 0;
    for (let k = 0; k < r.samples; k++) {
      const a = (k / r.samples) * Math.PI * 2;
      const x = at.x + Math.cos(a) * ring,
        z = at.z + Math.sin(a) * ring;
      if (world.height(x, z) >= world.waterLevel - 0.3) continue;
      here++;
      open = Math.max(open, world.exposure(x, z));
    }
    wet = Math.max(wet, here);
  }
  // Three samples of a ring in the water (the sea filling the side of it toward the water, as
  // on a beach) is the shore itself, fading as you go inland; a sheltered bay only laps.
  const coast = Math.min(1, wet / 3) * (0.15 + 0.85 * Math.min(1, open));
  const near = world.cars.filter((c) => Math.hypot(c.x - at.x, c.z - at.z) <= r.townRadius).length;
  return { coast: wet ? coast : 0, town: Math.min(1, near / r.busy) };
}
