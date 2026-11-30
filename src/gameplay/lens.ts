// The camera's field of view on a screen taller than it is wide (specs/30-touch-controls.md#held-upright).
// The game's lens is set by its vertical angle, which on a phone held upright left only about
// 37° across: a telephoto view. There it opens up to see as far across as a square screen would.

export const lensRules = {
  /** The most it opens up to, vertically, degrees. */
  tallest: 80,
};

const rad = Math.PI / 180;

/** The vertical field of view, degrees, for one of `vertical` on a screen `aspect` (width / height) wide. */
export function fitFov(vertical: number, aspect: number) {
  if (aspect >= 1) return vertical;
  const square = (2 * Math.atan(Math.tan((vertical * rad) / 2) / aspect)) / rad;
  return Math.min(square, Math.max(vertical, lensRules.tallest));
}
