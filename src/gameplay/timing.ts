// Game time per rendered frame. The world advances by each frame's own duration, split into
// steps no longer than 1/60 s, so every frame the camera sees has moved. A fixed 60 Hz step
// on a 120 Hz screen would leave every other frame standing still, which makes fast
// vehicles shudder against a smoothly moving camera.
export const maxStep = 1 / 60;
export const maxFrame = 0.1;

export function frameSteps(dt: number): number[] {
  const total = Math.min(Math.max(dt, 0), maxFrame);
  if (total <= 1e-9) return [];
  // Equal steps, as few as fit under the limit.
  const count = Math.ceil(total / maxStep - 1e-9);
  return Array.from({ length: count }, () => total / count);
}
