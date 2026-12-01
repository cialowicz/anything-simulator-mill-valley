// The flight HUD's layout: where the yoke gauge (a square with the slip ball's tube under it)
// sits, clear of the prompt and the key list at the bottom of the screen.

export const gaugeRules = {
  /** The gauge's square (px), how far up from the bottom it usually sits, and how far its slip ball's tube and a gap reach below it. */
  size: 64,
  bottom: 120,
  below: 32,
};

/** The gauge's top (px down the screen `h` px tall), above any of the `blockers`' tops (the prompt, the keys) that reach higher than its usual place. */
export function gaugeTop(h: number, blockers: readonly number[]) {
  const r = gaugeRules;
  const usual = h - r.size - r.bottom;
  const highest = Math.min(Infinity, ...blockers);
  return Math.min(usual, highest - r.below - r.size);
}
