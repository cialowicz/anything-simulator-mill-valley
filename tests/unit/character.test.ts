import { describe, expect, it } from 'vitest';
import { bags, beards, bottoms, defaultHero, glassesKinds, hairStyles, loadHero, palettes, randomHero, saveHero, tops, type Hero } from '../../src/gameplay/character';
import { personModel } from '../../src/world/models';
import { testGame } from './helpers';

function memory(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
}
const throwing = {
  getItem: () => {
    throw new Error('no');
  },
  setItem: () => {
    throw new Error('no');
  },
};

describe('saving your character', () => {
  it('starts as the hero with empty, broken or blocked storage', () => {
    expect(loadHero(memory())).toEqual(defaultHero);
    expect(loadHero(memory({ 'anything-simulator:hero': '{oops' }))).toEqual(defaultHero);
    expect(loadHero(throwing)).toEqual(defaultHero);
    expect(() => saveHero(throwing, defaultHero)).not.toThrow();
  });

  it('clamps, falls back, trims names, and round-trips', () => {
    const store = memory({
      'anything-simulator:hero': JSON.stringify({
        name: '  Super<Kid>!! the Great and Powerful ',
        look: { ...defaultHero.look, height: 3, build: -2, hairStyle: 'afro?', beard: 'full', skin: 'red' },
      }),
    });
    const hero = loadHero(store);
    expect(hero.name).toBe('SuperKid the Gre');
    expect(hero.name.length).toBeLessThanOrEqual(16);
    expect(hero.look.height).toBe(1.95);
    expect(hero.look.build).toBe(0);
    expect(hero.look.hairStyle).toBe(defaultHero.look.hairStyle);
    expect(hero.look.beard).toBe('full');
    expect(hero.look.skin).toBe(defaultHero.look.skin);
    const changed: Hero = { name: 'Max', look: { ...hero.look, glasses: 'sunglasses', shirt: palettes.shirt[3], top: 'hoodie', bottom: 'shorts', bag: 'backpack', jacket: palettes.jacket[2] } };
    saveHero(store, changed);
    expect(loadHero(store)).toEqual(changed);
  });

  it('dresses an older save in a T-shirt and pants, and falls back from unknown clothes', () => {
    const { top, bottom, bag, jacket, ...old } = defaultHero.look;
    void [top, bottom, bag, jacket];
    const store = memory({ 'anything-simulator:hero': JSON.stringify({ name: 'Old', look: old }) });
    const hero = loadHero(store);
    expect(hero.look.top).toBe('tee');
    expect(hero.look.bottom).toBe('pants');
    expect(hero.look.bag).toBe('none');
    expect(palettes.jacket).toContain(hero.look.jacket);
    const odd = memory({ 'anything-simulator:hero': JSON.stringify({ name: 'Odd', look: { ...old, top: 'cape', bottom: 'kilt', bag: 'suitcase', jacket: 7 } }) });
    expect(loadHero(odd).look).toEqual(defaultHero.look);
  });

  it('rolls random looks from the menus', () => {
    let seed = 3;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 20; i++) {
      const h = randomHero(random, 'Max');
      expect(h.name).toBe('Max');
      expect(hairStyles).toContain(h.look.hairStyle);
      expect(palettes.shirt).toContain(h.look.shirt);
      expect(tops).toContain(h.look.top);
      expect(bottoms).toContain(h.look.bottom);
      expect(bags).toContain(h.look.bag);
    }
  });
});

describe('every look builds', () => {
  const lowest = (positions: number[]) => Math.min(...positions.filter((_, i) => i % 3 === 1));
  const highest = (positions: number[]) => Math.max(...positions.filter((_, i) => i % 3 === 1));

  it('builds every hair, beard and glasses choice at every size', () => {
    for (const hairStyle of hairStyles)
      for (const beard of beards)
        for (const glasses of glassesKinds)
          for (const [height, build] of [
            [1.3, 0],
            [1.62, 0.5],
            [1.95, 1],
          ]) {
            const look = { ...defaultHero.look, hairStyle, beard, glasses, height, build };
            const m = personModel(look);
            const head = m.parts.head;
            const top = m.parts.torso.pivot[1] + m.parts.chest.pivot[1] + head.pivot[1] + highest(head.mesh.positions);
            expect(top).toBeGreaterThan(height - 0.08);
            expect(top).toBeLessThan(height + 0.08);
            const shin = m.parts.leftShin;
            const sole = m.parts.leftThigh.pivot[1] + shin.pivot[1] + lowest(shin.mesh.positions);
            expect(sole).toBeCloseTo(0, 3);
            expect(personModel(look).parts.head.mesh.positions).toEqual(head.mesh.positions);
          }
  });

  it('builds every top, bottoms and backpack, standing on its soles', () => {
    for (const top of tops)
      for (const bottom of bottoms)
        for (const bag of bags)
          for (const [height, build] of [
            [1.3, 0],
            [1.95, 1],
          ]) {
            const look = { ...defaultHero.look, top, bottom, bag, height, build };
            const m = personModel(look);
            const shin = m.parts.leftShin;
            expect(m.parts.leftThigh.pivot[1] + shin.pivot[1] + lowest(shin.mesh.positions)).toBeCloseTo(0, 3);
            expect(personModel(look).parts.chest.mesh.positions).toEqual(m.parts.chest.mesh.positions);
          }
  });

  it('changes the chest and arms for each top, the hips and legs for bottoms, and the chest for a backpack', () => {
    const parts = (o: object) => personModel({ ...defaultHero.look, ...o }).parts;
    const key = (o: object, names: string[]) => JSON.stringify(names.map((n) => parts(o)[n as 'chest'].mesh.positions.length + ':' + parts(o)[n as 'chest'].mesh.colors.join()));
    expect(new Set(tops.map((top) => key({ top }, ['chest', 'leftUpperArm', 'leftForearm']))).size).toBe(tops.length);
    expect(new Set(bottoms.map((bottom) => key({ bottom }, ['torso', 'leftThigh', 'leftShin']))).size).toBe(bottoms.length);
    expect(key({ bag: 'backpack' }, ['chest'])).not.toBe(key({ bag: 'none' }, ['chest']));
  });

  it('changes the head for each hair style, beard and pair of glasses', () => {
    const head = (o: object) => personModel({ ...defaultHero.look, ...o }).parts.head.mesh.positions.length;
    const heads = new Set<string>();
    for (const hairStyle of hairStyles) heads.add(JSON.stringify(personModel({ ...defaultHero.look, hairStyle }).parts.head.mesh.positions));
    expect(heads.size).toBe(hairStyles.length);
    expect(head({ beard: 'full' })).not.toBe(head({ beard: 'none' }));
    expect(head({ glasses: 'round' })).not.toBe(head({ glasses: 'none' }));
    const tall = personModel({ ...defaultHero.look, height: 1.9 }).parts.torso.pivot[1];
    const short = personModel({ ...defaultHero.look, height: 1.4 }).parts.torso.pivot[1];
    expect(tall).toBeGreaterThan(short * 1.2);
  });
});

describe('visiting shops', () => {
  it('names the shop on foot and asks to open its section on E', () => {
    const game = testGame();
    game.resume();
    const visits: string[] = [];
    game.spots = [{ kind: 'barber', name: "Russ' Barber Shop", x: 40, z: 40, yaw: 0 }];
    game.onVisit = (spot) => visits.push(spot.kind);
    Object.assign(game.walker, { x: 41, z: 40 });
    expect(game.nearbySpot()?.name).toBe("Russ' Barber Shop");
    game.interact();
    expect(visits).toEqual(['barber']);
    // Far away, nothing.
    Object.assign(game.walker, { x: 60, z: 40 });
    expect(game.nearbySpot()).toBeUndefined();
  });

  it('prefers a closer vehicle, and does nothing from inside a car', () => {
    const game = testGame();
    game.resume();
    const visits: string[] = [];
    game.onVisit = (spot) => visits.push(spot.kind);
    // The Maluch is parked at (2.5, 0); its door is about 1.4 m left of it.
    game.spots = [{ kind: 'clothes', name: '', x: 5 + 2.9, z: 0, yaw: 0 }];
    expect(game.nearbySpot()).toBeUndefined();
    game.interact();
    expect(game.mode).toBe('maluch');
    Object.assign(game.walker, { x: 7.9, z: 0 });
    game.interact();
    expect(visits).toEqual([]);
  });
});
