import { describe, expect, it } from 'vitest';
import { bags, beards, bootKinds, bottoms, camos, defaultHero, glassesKinds, hairStyles, loadHero, palettes, randomHero, sanitizeHero, saveHero, tops, type Hero } from '../../src/gameplay/character';
import { camoColors, personModel } from '../../src/world/models';
import { partSurface } from '../../src/gameplay/skinning';
import { shade } from '../../src/world/lowpoly';
import { nightVisionBrightness, nightVisionSky, skyAt } from '../../src/gameplay/sky';
import { parseLook } from '../../src/net/presence';
import { touchActions, touchPrompt, type TouchSituation } from '../../src/controls/touch-layout';
import { hold, testGame } from './helpers';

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

describe('suit colors (specs/56-suit-station.md#saving-and-multiplayer)', () => {
  const memory = () => {
    const items = new Map<string, string>();
    return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
  };

  it('keeps each hero’s paints through a save, and dresses the hero you play in his', () => {
    const store = memory();
    const hero = sanitizeHero({ ...defaultHero, look: { ...defaultHero.look, suit: 'steelsuit' }, paints: { steelsuit: 'blue,white,classic', webshot: 'black,gold,white' } });
    expect(hero.look.paint).toBe('blue,white,classic');
    saveHero(store, hero);
    const back = loadHero(store);
    expect(back.paints).toEqual({ steelsuit: 'blue,white,classic', webshot: 'black,gold,white' });
    expect(back.look.paint).toBe('blue,white,classic');
    // Switching hero puts on that hero's paints; Human wears none.
    expect(sanitizeHero({ ...back, look: { ...back.look, suit: 'webshot' } }).look.paint).toBe('black,gold,white');
    expect(sanitizeHero({ ...back, look: { ...back.look, suit: 'eyeblast' } }).look.paint).toBeUndefined();
    const { suit: _s, ...human } = back.look;
    expect(sanitizeHero({ ...back, look: human }).look.paint).toBeUndefined();
  });

  it('loads Classic from an old save, unknown names and unknown heroes, and forgets all-Classic paints', () => {
    expect(sanitizeHero({ ...defaultHero, look: { ...defaultHero.look, suit: 'webshot' } }).paints).toBeUndefined();
    const odd = sanitizeHero({ ...defaultHero, look: { ...defaultHero.look, suit: 'webshot' }, paints: { webshot: 'plaid,red,classic', robot: 'red,red,red', hangreen: 'classic,classic,classic', wolfclaw: 7 } });
    expect(odd.paints).toEqual({ webshot: 'classic,red,classic' });
    expect(odd.look.paint).toBe('classic,red,classic');
  });

  it('draws a friend’s look in the paints it carries, and sends yours in one short entry', () => {
    expect(sanitizeHero({ look: { suit: 'billionaire', paint: 'purple,navy,gold' } }).look.paint).toBe('purple,navy,gold');
    expect(sanitizeHero({ look: { suit: 'billionaire', paint: 'purple,mauve,gold' } }).look.paint).toBe('purple,classic,gold');
    expect(sanitizeHero({ look: { paint: 'purple,navy,gold' } }).look.paint).toBeUndefined();
    const longest = sanitizeHero({ ...defaultHero, look: { ...defaultHero.look, camo: 'woodland', boots: 'army', belt: 'army', helmet: 'army', nvg: 'goggles', suit: 'hangreen', colorway: 2 }, paints: { hangreen: 'purple,orange,yellow' } }).look;
    expect(longest.paint!.length).toBeLessThanOrEqual(32);
    expect(parseLook(longest)).toEqual(longest);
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
    const key = (o: object, names: string[]) => {
      const m = personModel({ ...defaultHero.look, ...o });
      return JSON.stringify(names.map((n) => partSurface(m, n as 'chest')).map((s) => s.positions.length + ':' + s.colors.join()));
    };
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

describe('army gear', () => {
  const geared = { ...defaultHero.look, camo: 'woodland', boots: 'army', belt: 'army', helmet: 'army', nvg: 'goggles' } as const;
  const lowest = (positions: number[]) => Math.min(...positions.filter((_, i) => i % 3 === 1));
  const highest = (positions: number[]) => Math.max(...positions.filter((_, i) => i % 3 === 1));
  const colorsOf = (mesh: { colors: number[] }) => {
    const out = new Set<number>();
    for (let i = 0; i < mesh.colors.length; i += 4) out.add((mesh.colors[i] << 16) | (mesh.colors[i + 1] << 8) | mesh.colors[i + 2]);
    return out;
  };

  it('starts with none, saves each piece and falls back from unknown ones', () => {
    for (const key of ['camo', 'boots', 'belt', 'helmet', 'nvg'] as const) expect(defaultHero.look[key]).toBe('none');
    const store = memory();
    saveHero(store, { name: 'Max', look: geared });
    expect(loadHero(store).look).toEqual(geared);
    const odd = sanitizeHero({ look: { ...defaultHero.look, camo: 'pink', boots: 'moon', belt: 3, helmet: 'viking', nvg: true } });
    expect(odd.look).toEqual(defaultHero.look);
  });

  it('passes the lobby check with everything on, suit too', () => {
    const look = { ...geared, suit: 'webshot' };
    expect(Object.keys(look).length).toBeGreaterThan(20);
    expect(parseLook(look)).toEqual(look);
  });

  it('now and then turns up in a surprise look', () => {
    let seed = 11;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const { look } = randomHero(random, 'Max');
      for (const key of ['camo', 'boots', 'belt', 'helmet', 'nvg'] as const) seen.add(`${key}:${look[key]}`);
    }
    for (const want of ['camo:none', 'camo:woodland', 'camo:desert', 'boots:army', 'belt:army', 'helmet:army', 'nvg:goggles']) expect(seen).toContain(want);
  });

  it('builds every piece at every size, standing on its soles', () => {
    for (const camo of camos)
      for (const hairStyle of hairStyles)
        for (const [height, build] of [
          [1.3, 0],
          [1.95, 1],
        ]) {
          const look = { ...geared, camo, hairStyle, height, build };
          const m = personModel(look);
          const head = m.parts.head;
          const top = m.parts.torso.pivot[1] + m.parts.chest.pivot[1] + head.pivot[1] + highest(head.mesh.positions);
          expect(top).toBeGreaterThan(height - 0.08);
          expect(top).toBeLessThan(height + 0.08);
          const shin = m.parts.leftShin;
          expect(m.parts.leftThigh.pivot[1] + shin.pivot[1] + lowest(shin.mesh.positions)).toBeCloseTo(0, 3);
          for (const part of Object.values(m.parts)) {
            expect(part.mesh.positions.every(Number.isFinite)).toBe(true);
            expect(part.mesh.colors.length).toBe(part.mesh.vertexCount * 4);
          }
          expect(Object.values(m.parts).reduce((n, p) => n + p.mesh.triangleCount, 0)).toBeLessThan(8000);
          expect(personModel(look).parts.chest.mesh.colors).toEqual(m.parts.chest.mesh.colors);
        }
  });

  it('has winter’s snow camouflage: white with grey and pale blue blotches (specs/48-seasons.md#clothes)', () => {
    expect(camos).toContain('snow');
    const m = personModel({ ...defaultHero.look, camo: 'snow', top: 'long' });
    const colors = colorsOf(partSurface(m, 'chest'));
    expect(camoColors.snow.filter((c) => colors.has(c)).length).toBeGreaterThanOrEqual(3);
    expect(sanitizeHero({ ...defaultHero, look: { ...defaultHero.look, camo: 'snow' } })?.look.camo).toBe('snow');
  });

  it('paints camouflage over the clothes, not the skin', () => {
    for (const camo of ['woodland', 'desert'] as const) {
      const m = personModel({ ...defaultHero.look, camo, top: 'long' });
      for (const part of ['chest', 'leftUpperArm', 'leftThigh', 'leftShin'] as const) {
        const colors = colorsOf(partSurface(m, part));
        expect(camoColors[camo].filter((c) => colors.has(c)).length).toBeGreaterThanOrEqual(3);
      }
      const head = colorsOf(m.parts.head.mesh);
      expect(camoColors[camo].some((c) => head.has(c))).toBe(false);
    }
    const bare = personModel({ ...defaultHero.look, camo: 'woodland', top: 'tank', bottom: 'shorts' });
    for (const part of ['leftUpperArm', 'leftForearm', 'leftShin'] as const) {
      const colors = colorsOf(partSurface(bare, part));
      expect(camoColors.woodland.some((c) => colors.has(c))).toBe(false);
    }
  });

  it('wears tall boots, a belt, a helmet and goggles that flip down', () => {
    const plain = personModel(defaultHero.look).parts;
    const one = (o: object) => personModel({ ...defaultHero.look, ...o }).parts;
    /** The highest point of the shin's geometry that's wider than the leg itself. */
    const ankle = (parts: typeof plain) => {
      const p = parts.leftShin.mesh.positions;
      const leg = Math.max(...p.filter((_, i) => i % 3 === 0 && p[i + 1] > -0.1).map(Math.abs));
      let top = -Infinity;
      for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) > leg + 0.002) top = Math.max(top, p[i + 1]);
      return top;
    };
    expect(ankle(one({ boots: 'army' }))).toBeGreaterThan(ankle(plain) + 0.08);
    expect(one({ belt: 'army' }).torso.mesh.positions.length).toBeGreaterThan(plain.torso.mesh.positions.length);
    expect(one({ helmet: 'army' }).head.mesh.positions).not.toEqual(plain.head.mesh.positions);
    // The helmet takes a hat's place: the cap's color is gone.
    const hat = palettes.cap[1];
    const capped = personModel({ ...defaultHero.look, hairStyle: 'cap', cap: hat }).parts.head.mesh;
    const helmeted = personModel({ ...defaultHero.look, hairStyle: 'cap', cap: hat, helmet: 'army' }).parts.head.mesh;
    // A cap's lowest points are painted the gradient's darker end.
    const brim = shade(hat, -0.2);
    expect(colorsOf(capped)).toContain(brim);
    expect(colorsOf(helmeted)).not.toContain(brim);
    const up = one({ nvg: 'goggles' }).head.mesh.positions;
    const down = one({ nvg: 'goggles', nvgDown: true }).head.mesh.positions;
    expect(up.length).toBeGreaterThan(plain.head.mesh.positions.length);
    expect(down).not.toEqual(up);
  });
});

describe('snowshoes in the creator', () => {
  it('are a choice of footwear, kept by the save, drawn wide under the shoes', () => {
    expect(bootKinds).toContain('snowshoes');
    expect(sanitizeHero({ look: { ...defaultHero.look, boots: 'snowshoes' } }).look.boots).toBe('snowshoes');
    const width = (look: object) => {
      const p = personModel({ ...defaultHero.look, ...look }).parts.leftShin.mesh.positions;
      return Math.max(...p.filter((_, i) => i % 3 === 0)) - Math.min(...p.filter((_, i) => i % 3 === 0));
    };
    expect(width({ boots: 'snowshoes' })).toBeGreaterThan(width({}) * 1.6);
  });

  it('keep you at pace in deep snow, as the rack’s do', () => {
    const pace = (boots: 'none' | 'snowshoes') => {
      const game = testGame({ surface: 'grass', snow: { condition: 'powder', depth: 0.6 } });
      game.wearSnowshoes(boots === 'snowshoes');
      game.resume();
      const z0 = game.walker.z;
      hold(game, ['KeyW'], 2);
      return z0 - game.walker.z;
    };
    expect(pace('snowshoes')).toBeGreaterThan(pace('none') * 1.4);
  });
});

describe('night vision', () => {
  it('works only with goggles on, and goes off with them', () => {
    const game = testGame();
    game.resume();
    game.toggleNightVision();
    expect(game.nightVision).toBe(false);
    game.wearGoggles(true);
    game.toggleNightVision();
    expect(game.nightVision).toBe(true);
    game.pause();
    game.toggleNightVision();
    expect(game.nightVision).toBe(true);
    game.resume();
    game.toggleNightVision();
    expect(game.nightVision).toBe(false);
    game.toggleNightVision();
    game.wearGoggles(false);
    expect(game.nightVision).toBe(false);
  });

  it('glares by day', () => {
    expect(nightVisionBrightness(0)).toBeCloseTo(1.1);
    expect(nightVisionBrightness(1)).toBeGreaterThanOrEqual(nightVisionBrightness(0) * 2);
    expect(nightVisionBrightness(0.5)).toBeGreaterThan(nightVisionBrightness(0));
    expect(nightVisionBrightness(0.5)).toBeLessThan(nightVisionBrightness(1));
  });

  it('lights up the night, and adds no light by day', () => {
    for (const hour of [0, 5.8, 12, 20.2]) {
      const sky = skyAt(hour),
        seen = nightVisionSky(sky);
      for (const key of ['ambient', 'horizon', 'skyTint'] as const) for (let i = 0; i < 3; i++) expect(seen[key][i]).toBeGreaterThanOrEqual(sky[key][i]);
      expect(seen.daylight).toBe(sky.daylight);
      expect(seen.lightsOn).toBe(sky.lightsOn);
    }
    expect(nightVisionSky(skyAt(12))).toEqual(skyAt(12));
    const night = skyAt(0),
      seen = nightVisionSky(night);
    expect(Math.min(...seen.ambient)).toBeGreaterThan(0.8);
    expect(seen.lightsOn).toBe(true);
    expect(Math.max(...seen.horizon)).toBeGreaterThan(Math.max(...night.horizon) * 1.5);
  });

  it('is in the touch actions menu only with goggles on', () => {
    const s: TouchSituation = { mode: 'foot', swimming: false, freeFall: false, weapon: null, mounted: false, police: false, ramp: false, bicycle: false, lobby: false };
    for (const mode of ['foot', 'car', 'plane', 'passenger'] as const) {
      expect(touchActions({ ...s, mode }).map((i) => i.id)).not.toContain('nightvision');
      expect(touchActions({ ...s, mode, goggles: true })).toContainEqual({ id: 'nightvision', label: 'Night vision', key: 'KeyN' });
    }
    expect(touchPrompt('Press N for night vision')).toBe('Night vision is in ⋯');
  });
});
