// What the HUD's objective shows in an aircraft (specs/05-flight.md#the-hud-in-the-air).
import { describe, expect, it } from 'vitest';
import { aircraftObjective } from '../../src/gameplay/air-objective';

const story = { text: 'Talk to Dr. Patel at the library', target: { x: 30, z: 10, label: 'Dr. Patel' } };
const roam = { text: 'Explore · 3 / 40 places · 2 / 25 acorns', target: null };

describe("an aircraft's objective", () => {
  it('leaves the take-off hints on the ground, and shows the story or park objective once in the air', () => {
    const grounded = { airborne: false };
    const flying = { airborne: true };
    expect(aircraftObjective(grounded, false, () => story)).toBeNull();
    expect(aircraftObjective(flying, false, () => story)).toBe(story);
  });

  it('shows a flying job or a mission flown from the runway on', () => {
    expect(aircraftObjective({ airborne: false }, true, () => story)).toBe(story);
  });

  it('keeps the flying hints in the air when there is nowhere to point', () => {
    expect(aircraftObjective({ airborne: true }, false, () => roam)).toBeNull();
    expect(aircraftObjective({ airborne: true }, false, () => null)).toBeNull();
    // A flying job's own words show even without a target.
    expect(aircraftObjective({ airborne: true }, true, () => roam)).toBe(roam);
  });

  it('is the objective itself out of an aircraft', () => {
    expect(aircraftObjective(undefined, false, () => roam)).toBe(roam);
    expect(aircraftObjective(undefined, false, () => null)).toBeNull();
  });
});
