import { describe, expect, it } from 'vitest';
import { defaultHero, loadHero, sanitizeHero, saveHero } from '../../src/gameplay/character';
import { carOnly, gearChoice, gearCover, outsideGear, racingGear } from '../../src/gameplay/formula-gear';
import { formulaPaints } from '../../src/gameplay/vehicles';
import { parseLook } from '../../src/net/presence';
import { racingHelmet, seatedDriver } from '../../src/world/models/racing-gear';
import { personModel } from '../../src/world/models/people';

const look = { ...defaultHero.look, raceHelmet: 5, raceSuit: -1, wearHelmet: true, wearSuit: true, racePaint: 2 };

describe('Formula driver gear', () => {
  it('matches independently, using the current car before the last driven car', () => {
    expect(racingGear(defaultHero.look)).toEqual({ helmet: 0, suit: 0 });
    expect(racingGear(look)).toEqual({ helmet: 5, suit: 2 });
    expect(racingGear(look, 0)).toEqual({ helmet: 5, suit: 0 });
    expect(racingGear({ ...look, raceHelmet: -1, raceSuit: 3 }, 4)).toEqual({ helmet: 4, suit: 3 });
    expect(gearChoice(look)).toEqual({ raceHelmet: 5, raceSuit: -1, wearHelmet: true, wearSuit: true });
  });

  it('saves a flat validated look, even with a superhero, and ignores invalid LAN choices', () => {
    let data = '';
    const storage = {
      getItem: () => data,
      setItem: (_: string, value: string) => {
        data = value;
      },
    };
    const hero = sanitizeHero({ look: { ...look, suit: 'hangreen', colorway: 1, paint: 'red,navy,classic' } });
    saveHero(storage, hero);
    expect(loadHero(storage).look).toMatchObject(look);
    expect(parseLook(hero.look)).toEqual(hero.look);
    expect(() =>
      saveHero(
        {
          ...storage,
          setItem: () => {
            throw Error();
          },
        },
        hero,
      ),
    ).not.toThrow();
    for (const bad of [6, -2, 1.2, '1', null, Infinity]) {
      const raw = { raceHelmet: bad, raceSuit: 4, racePaint: bad, wearSuit: 'yes' };
      expect(racingGear(raw)).toEqual({ helmet: 0, suit: 4 });
      expect(gearChoice(sanitizeHero({ look: raw }).look)).toEqual({ raceHelmet: -1, raceSuit: 4, wearHelmet: false, wearSuit: false });
    }
  });

  it('takes off both pieces on foot and preserves the car designs and everyday clothes', () => {
    for (const wear of [{ wearHelmet: false }, { wearSuit: false }, {}]) {
      const worn = { ...look, ...wear, raceSuit: 3, helmet: 'army' as const, top: 'hoodie' as const };
      const changed = sanitizeHero({ look: carOnly(worn) }).look;
      expect(outsideGear(changed)).toEqual({});
      expect(racingGear(changed)).toEqual({ helmet: 5, suit: 3 });
      expect(changed).toEqual({ ...worn, wearHelmet: false, wearSuit: false });
      expect(outsideGear(worn)).not.toEqual({});
    }
  });

  it('identifies only the controls covered by the visible racing pieces', () => {
    const helmet = { ...look, wearSuit: false };
    const suit = { ...look, wearHelmet: false };
    for (const key of ['hairStyle', 'hair', 'beard', 'cap', 'glasses', 'helmet', 'nvg'] as const) {
      expect(gearCover(helmet, key)).toBe('Race helmet');
      expect(gearCover(suit, key)).toBeUndefined();
    }
    for (const key of ['top', 'shirt', 'jacket', 'bottom', 'pants', 'shoes', 'bag', 'camo', 'belt', 'boots'] as const) {
      expect(gearCover(suit, key)).toBe('Racing suit');
      expect(gearCover(helmet, key)).toBeUndefined();
    }
    expect(gearCover(look, 'height')).toBeUndefined();
    expect(gearCover(look, 'costume')).toBeUndefined();
    expect(gearCover({ ...look, costume: 'ghost' }, 'shirt')).toBeUndefined();
    expect(gearCover(carOnly(look), 'hair')).toBeUndefined();
  });

  it('covers equipment independently and yields to costumes and uniforms', () => {
    expect(outsideGear(defaultHero.look)).toEqual({});
    expect(outsideGear({ ...look, wearHelmet: false })).toEqual({ suit: 2 });
    expect(outsideGear({ ...look, wearSuit: false })).toEqual({ helmet: 5 });
    expect(outsideGear({ ...look, suit: 'hangreen' })).toEqual({});
    expect(outsideGear({ ...look, costume: 'ghost' })).toEqual({});
    expect(outsideGear({ ...look, uniform: 'police' })).toEqual({});
    const head = personModel(look).parts.head.mesh;
    expect(personModel({ ...look, helmet: 'army', glasses: 'round' }).parts.head.mesh.positions).toEqual(head.positions);
    expect(head.positions).not.toEqual(personModel(defaultHero.look).parts.head.mesh.positions);
  });

  it('faces both sides of the helmet shell outwards at the visor hinges', () => {
    const { positions, normals } = racingHelmet(0);
    // First eleven bands of twelve quads, before the crown and attachments.
    for (let i = 0; i < 11 * 12 * 18; i += 9) {
      expect(positions[i] * normals[i] + positions[i + 2] * normals[i + 2]).toBeGreaterThan(0);
    }
  });

  it('renders six distinct helmets and suits with finite vertices', () => {
    const colors = (helmet: boolean) =>
      new Set(
        formulaPaints.map((_, i) => {
          const m = helmet ? racingHelmet(i) : seatedDriver(0, i);
          expect(m.positions.every(Number.isFinite)).toBe(true);
          expect(m.vertexCount).toBeGreaterThan(100);
          return m.colors.join(',');
        }),
      );
    expect(colors(true).size).toBe(6);
    expect(colors(false).size).toBe(6);
  });
});
