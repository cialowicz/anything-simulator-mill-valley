// What the HUD's objective shows in an aircraft (specs/05-flight.md#the-hud-in-the-air): on the
// ground the take-off hints, and once in the air the story's or the park's objective with its
// beacon. A flying job, or a mission flown (Glow Watch), leads from the runway on.

/**
 * The objective to show flying `plane` (null: the flying hints instead). `flyingJob`: a flying
 * job or a mission flown is running, whose objective always shows. Out of an aircraft, the
 * objective itself.
 */
export function aircraftObjective<T extends { target: unknown }>(plane: { airborne: boolean } | undefined, flyingJob: boolean, objective: () => T | null): T | null {
  if (!plane || flyingJob) return objective();
  if (!plane.airborne) return null;
  // In the air, one with somewhere to go; with nowhere to point, "Fly anywhere" and the runway.
  const o = objective();
  return o?.target ? o : null;
}
