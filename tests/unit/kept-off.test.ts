// Keeping monsters off a fire crew's ground (specs/63-fire-season.md#smokejumpers).
import { expect, it } from 'vitest';
import { KeptOff } from '../../src/gameplay/kept-off';

it('clears a piece of ground and holds it, once, and lets go of only its own', () => {
  const town = { x: 0, z: 0, radius: 10 };
  const safe = [town];
  const cleared: boolean[] = [];
  const wildlife = { shy: false };
  const kept = new KeptOff({ options: { safe }, clear: (within: (x: number, z: number) => boolean) => void cleared.push(within(150, 0), within(400, 0)) } as unknown as ConstructorParameters<typeof KeptOff>[0], wildlife);
  kept.hold(null);
  expect(safe).toEqual([town]);
  kept.hold({ x: 100, z: 0, radius: 200 });
  kept.hold({ x: 100, z: 0, radius: 200 });
  expect(cleared).toEqual([true, false]);
  expect(safe).toEqual([town, { x: 100, z: 0, radius: 200 }]);
  expect(wildlife.shy).toBe(true);
  kept.hold({ x: 900, z: 0, radius: 200 });
  expect(safe).toEqual([town, { x: 900, z: 0, radius: 200 }]);
  kept.hold(null);
  expect(safe).toEqual([town]);
  expect(wildlife.shy).toBe(false);
});
