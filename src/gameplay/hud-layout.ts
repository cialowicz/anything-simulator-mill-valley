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

/**
 * The throttle gauge beside the speed, flying with the keys (specs/05-flight.md#the-hud-in-the-air):
 * the throttle's share (or a helicopter's collective), and BRK in place of the reading while the
 * wheel brakes are on, on the ground. Nothing for a hang glider or a canopy, which have no engine.
 */
export function powerGauge(p: { throttle: number; collective?: number; brake: number; onGround: boolean; feet?: boolean }) {
  if (p.feet) return null;
  const share = Math.min(1, Math.max(0, p.collective ?? p.throttle));
  const braking = p.collective === undefined && p.onGround && p.brake > 0;
  const text = braking ? 'BRK' : share > 0 ? `${Math.round(share * 100)}%` : 'IDLE';
  return { label: p.collective === undefined ? 'Throttle' : 'Collective', share, text, braking };
}

/** Whether `box` overlaps none of `blockers`. */
export const clearOf = (box: Box, blockers: readonly Box[]) =>
  !blockers.some((b) => box.left < b.right && box.right > b.left && box.top < b.bottom && box.bottom > b.top);

/**
 * Where a panel of `size` can go: over, under or beside the first of `anchors` with room for it
 * there, clear of the `blockers` and on the screen. Null with room by none of them.
 */
export function freeSpot(size: { width: number; height: number }, anchors: readonly Box[], blockers: readonly Box[], screen: { width: number; height: number }) {
  const { width, height } = size;
  const edge = 4;
  for (const a of anchors) {
    const right = a.right - width,
      over = a.top - panelGap - height,
      under = a.bottom + panelGap;
    const spots = [[right, over], [right, under], [a.left, over], [a.left, under], [a.left - panelGap - width, a.bottom - height], [a.right + panelGap, a.top]];
    for (const [left, top] of spots) {
      if (left < edge || top < edge || left + width > screen.width - edge || top + height > screen.height - edge) continue;
      if (clearOf({ left, top, right: left + width, bottom: top + height }, blockers)) return { left, top };
    }
  }
  return null;
}

/** The leading shortcut in each hint. Leave prose such as "Look up and hold to swing" alone. */
export function controlHints(text: string): [string, string][] {
  return text.split(' · ').map((hint) => {
    const shortcut = /^(D-pad [↑↓←→]|(?:LT|RT|LB|RB|ZL|ZR|[LR][123]?)(?: \/ (?:LT|RT|LB|RB|ZL|ZR|[LR][12]?))?|Left stick|Right stick|Back|Start|Create|Options|[✕○□△+−]|Wheel or \[ \]|Right button|(?:Left|Right|Hold) click|Shift\+W|Shift|Space|Tab|Esc|Delete|Click|Wheel|Mouse|Arcade yoke|WASD|[A-Z]\/([A-Z]|mouse)|[A-Z]|↓\/↑|1–5|\d)(?= |:)/.exec(hint);
    return shortcut ? [shortcut[0], hint.slice(shortcut[0].length).trimStart()] : ['', hint];
  });
}
