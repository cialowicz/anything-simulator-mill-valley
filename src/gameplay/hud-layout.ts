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

/** The gap (px) kept between the status panel and a panel under it. */
export const panelGap = 6;

type Box = { left: number; top: number; right: number; bottom: number };

/**
 * How far (px) to push `below` down so it starts `panelGap` under `above`, given it's drawn pushed
 * by `pushed` now: 0 when it's clear anyway or in another column (the ammo panel under the status
 * panel on a phone, which grows with the Vehicle bar and the Aboard list).
 */
export function clearBelow(above: Box, below: Box, pushed: number) {
  if (below.left >= above.right || below.right <= above.left) return 0;
  const top = below.top - pushed;
  if (top < above.top) return 0;
  return Math.max(0, Math.ceil(above.bottom + panelGap - top));
}
