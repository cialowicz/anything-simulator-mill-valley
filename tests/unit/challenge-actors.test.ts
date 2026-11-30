import { describe, expect, it } from 'vitest';
import type { AppBase } from 'playcanvas';
import { ChallengeRenderer } from '../../src/engine/challenge-actors';
import type { MillValley } from '../../src/world/map';
import type { Activities } from '../../src/gameplay/activities';

describe("a challenge's markers after a graphics reset", () => {
  // The landing target lets go of its copy of the geometry once it's on the chip, so a reset
  // left it lost until the challenge was started again.
  it('are dropped, to be drawn afresh on the next frame', () => {
    const handlers = new Map<string, () => void>();
    const app = { graphicsDevice: { on: (name: string, f: () => void) => void handlers.set(name, f) } } as unknown as AppBase;
    const actors = new ChallengeRenderer(app, {} as MillValley, {} as Activities);
    let destroyed = 0;
    const entity = { destroy: () => void destroyed++ };
    Object.assign(actors as unknown as Record<string, unknown>, {
      shown: { course: {}, rings: [entity], balloons: [], motes: [], sacks: [], floats: [], target: entity, sock: null },
    });
    handlers.get('devicerestored')!();
    expect((actors as unknown as { shown: unknown }).shown).toBeNull();
    expect(destroyed).toBe(2);
  });
});
