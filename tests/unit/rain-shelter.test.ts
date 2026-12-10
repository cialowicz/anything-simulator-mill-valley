// No rain, snow or hail falls round the camera under a roof (specs/20-water.md#weather): the
// Viewtower's lobby, garage and Mission Room are dry; its forecourt and helipad aren't.
import { describe, expect, it } from 'vitest';
import { sheltered, shelterRules } from '../../src/gameplay/weather';
import { heroHQCeiling, heroHQMissionRoom, heroHQRules as r, toSite } from '../../src/world/hero-hq-site';

const eye = 1.7;
const dry = (x: number, y: number, z: number) => sheltered(heroHQCeiling(x, z, y), y);

describe('rain under a roof', () => {
  it('stops under a ceiling close overhead, and not under one far above', () => {
    expect(sheltered(Infinity, 10)).toBe(false);
    expect(sheltered(14, 10)).toBe(true);
    expect(sheltered(10 + shelterRules.reach + 1, 10)).toBe(false);
  });

  it('is dry in the lobby, the garage and the Mission Room', () => {
    expect(dry(-30, eye, -15)).toBe(true);
    expect(dry(0, r.garage.floor + eye, 7)).toBe(true);
    const room = heroHQMissionRoom();
    expect(dry(room.nova.x, r.observation + eye, room.nova.z)).toBe(true);
    expect(dry(0, r.observation + eye, 0)).toBe(true);
  });

  it('rains on the forecourt and the helipad', () => {
    expect(dry(-70, r.forecourt.y + eye, 0)).toBe(false);
    const [px, , pz] = toSite([r.helipad.pads[0][0], 0, r.helipad.pads[0][1]]);
    expect(dry(px, r.deck + eye, pz)).toBe(false);
  });
});
