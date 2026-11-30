// Mesozoic Mountain's cast in the shared town (specs/45-mesozoic-mountain.md#the-people,
// docs/object-model-design.md): one Jamie and Officer Brooks, and one Dr. Vance, each with one
// player. That player's device runs them and sends where they are; everyone else draws them.

/** Another player must be this much nearer Dr. Vance than the one he's with to take him, m. */
export const castRules = { handover: 20 };

/**
 * Whose a companion is to this device (`me`), from the shared value naming who has them
 * (null playing alone): its own to run, another player's to draw, or nobody's yet.
 */
export function castRole(holder: string | null, me: string | null): 'alone' | 'free' | 'mine' | 'theirs' {
  if (holder === null) return 'alone';
  if (holder === '') return 'free';
  return holder === me ? 'mine' : 'theirs';
}

/**
 * Who Dr. Vance should go with, as the device of the player he's with (`me`) sees it: the
 * nearest of the `others` that's clearly nearer to him, or null to stay.
 */
export function vanceTo(vance: { x: number; z: number }, me: { x: number; z: number }, others: readonly { id: string; x: number; z: number }[]): string | null {
  const mine = Math.hypot(me.x - vance.x, me.z - vance.z);
  let best: { id: string; d: number } | null = null;
  for (const o of others) {
    const d = Math.hypot(o.x - vance.x, o.z - vance.z);
    if (d + castRules.handover < mine && (!best || d < best.d)) best = { id: o.id, d };
  }
  return best?.id ?? null;
}
