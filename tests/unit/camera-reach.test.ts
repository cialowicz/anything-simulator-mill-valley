// The third-person camera near walls (specs/01-browser-prototype.md#camera-and-mouse).
import { describe, expect, it } from 'vitest';
import { clearReach, easeReach } from '../../src/gameplay/camera-reach';
import { flatWorld } from '../../src/physics/world';

describe('the camera near a wall', () => {
  // It stopped at the last of 16 fixed points, so on foot it moved in 27 cm jumps (finding 2.16).
  it('comes in smoothly as a wall gets closer behind you, with no steps', () => {
    let last: number | null = null;
    for (let wall = 4.6; wall >= 1.5; wall -= 0.01) {
      // A wall `wall` m behind the focus, which looks out 4.4 m behind you.
      const world = flatWorld({ boxes: [[-10, wall, 10, wall + 5, 10]] });
      const reach = clearReach(world, { x: 0, y: 1.45, z: 0 }, { x: 0, y: 1.45, z: 4.4 }) * 4.4;
      // Clear of it by about the camera's 0.3 m.
      if (wall < 4.4) expect(Math.abs(reach - (wall - 0.3)), `wall at ${wall.toFixed(2)} m`).toBeLessThan(0.03);
      if (last !== null) expect(Math.abs(reach - last), `wall at ${wall.toFixed(2)} m`).toBeLessThan(0.03);
      last = reach;
    }
  });

  it('pulls in at once and eases back out', () => {
    expect(easeReach(null, 0.4, 1 / 60)).toBe(0.4);
    expect(easeReach(1, 0.4, 1 / 60)).toBe(0.4);
    const out = easeReach(0.4, 1, 1 / 60);
    expect(out).toBeGreaterThan(0.4);
    expect(out).toBeLessThan(0.5);
    let r = 0.4;
    for (let t = 0; t < 1; t += 1 / 60) r = easeReach(r, 1, 1 / 60);
    expect(r).toBe(1);
  });
});
