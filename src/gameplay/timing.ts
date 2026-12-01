// Game time per rendered frame. The world advances by each frame's own duration, split into
// steps no longer than 1/50 s, so every frame the camera sees has moved. A fixed 60 Hz step
// on a 120 Hz screen would leave every other frame standing still, which makes fast
// vehicles shudder against a smoothly moving camera. The limit sits above 1/60 s because
// 60 Hz frames are often stamped a little long (16.7–17.5 ms), and a 1/60 s limit split each
// of those into two steps, running the whole town twice. Vehicle physics substeps at 1/120 s
// and ragdolls at 1/55 s on their own, so a longer step doesn't loosen them.
export const maxStep = 1 / 50;
export const maxFrame = 0.1;

export function frameSteps(dt: number): number[] {
  const total = Math.min(Math.max(dt, 0), maxFrame);
  if (total <= 1e-9) return [];
  // Equal steps, as few as fit under the limit.
  const count = Math.ceil(total / maxStep - 1e-9);
  return Array.from({ length: count }, () => total / count);
}
