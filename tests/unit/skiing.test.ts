// Skiing (specs/48-seasons.md#skiing).
import { describe, expect, it } from 'vitest';
import { ski, skiClimb, skiRules, winterGearRules } from '../../src/gameplay/winter-gear';
import { healthRules } from '../../src/gameplay/simulation';
import { hold, testGame } from './helpers';
import { parsePose, type FootPose } from '../../src/net/presence';
import { localPose } from '../../src/engine/remote-players';

const deg = Math.PI / 180;
/** A slope `angle` down toward −z (north). */
const slope = (angle: number) => ({ x: 0, y: Math.cos(angle * deg), z: Math.sin(angle * deg) * -1 });

describe('the ski model', () => {
  it('runs you down a slope, faster the steeper', () => {
    let gentle = { vx: 0, vz: 0 },
      steep = { vx: 0, vz: 0 };
    for (let t = 0; t < 5; t += 0.01) {
      gentle = ski(gentle, 0, -1, slope(12), 0, 0, false, true, 0.01);
      steep = ski(steep, 0, -1, slope(30), 0, 0, false, true, 0.01);
    }
    expect(gentle.vz).toBeLessThan(-3);
    expect(Math.abs(steep.vz)).toBeGreaterThan(Math.abs(gentle.vz) * 1.5);
  });

  it('slows you in a snowplow, stops you on bare ground, and poles you along the flat', () => {
    let v = { vx: 0, vz: -10 };
    for (let t = 0; t < 2; t += 0.01) v = ski(v, 0, -1, slope(12), 0, 0, true, true, 0.01);
    expect(Math.abs(v.vz)).toBeLessThan(7);
    let bare = { vx: 0, vz: -10 };
    for (let t = 0; t < 2; t += 0.01) bare = ski(bare, 0, -1, slope(0), 0, 0, false, false, 0.01);
    expect(bare.vz).toBe(0);
    let flat = { vx: 0, vz: 0 };
    for (let t = 0; t < 6; t += 0.01) flat = ski(flat, 0, -1, slope(0), 1, 0, false, true, 0.01);
    expect(Math.abs(flat.vz)).toBeGreaterThan(3);
    expect(Math.abs(flat.vz)).toBeLessThanOrEqual(skiRules.poleTop + 0.1);
  });

  it('holds you to where the skis point, scrubbing speed in a turn: the harder the turn, the more', () => {
    const turned = (angle: number) => {
      // Going north at 12 m/s on the flat, the skis turned `angle` right of it.
      let v: { vx: number; vz: number } = { vx: 0, vz: -12 };
      let scrub = 0;
      for (let t = 0; t < 1; t += 0.01) {
        const step = ski(v, Math.sin(angle * deg), -Math.cos(angle * deg), slope(0), 0, 0, false, true, 0.01);
        v = step;
        scrub = Math.max(scrub, step.scrub);
      }
      return { speed: Math.hypot(v.vx, v.vz), heading: (Math.atan2(v.vx, -v.vz) * 180) / Math.PI, scrub };
    };
    const gentle = turned(15),
      hard = turned(90);
    // The way comes round to the skis.
    expect(gentle.heading).toBeGreaterThan(13);
    expect(hard.heading).toBeGreaterThan(80);
    // A gentle turn keeps most of the speed; skis across the way (a hockey stop) take most of it.
    expect(gentle.speed).toBeGreaterThan(10.5);
    expect(hard.speed).toBeLessThan(6);
    expect(hard.scrub).toBeGreaterThan(gentle.scrub * 3);
  });

  it('drags a little more in a held turn', () => {
    let held = { vx: 0, vz: -10 },
      free = { vx: 0, vz: -10 };
    for (let t = 0; t < 1; t += 0.01) {
      held = ski(held, 0, -1, slope(0), 0, 1, false, true, 0.01);
      free = ski(free, 0, -1, slope(0), 0, 0, false, true, 0.01);
    }
    expect(Math.abs(held.vz)).toBeLessThan(Math.abs(free.vz) * 0.9);
  });

  it('stops you in a snowplow on a moderate slope, and holds you slow on a steep one', () => {
    for (const [angle, most] of [
      [15, 0.3],
      [30, 6],
    ]) {
      let v = { vx: 0, vz: -12 };
      for (let t = 0; t < 8; t += 0.01) v = ski(v, 0, -1, slope(angle), 0, 0, true, true, 0.01);
      expect(Math.hypot(v.vx, v.vz), `${angle}°`).toBeLessThan(most);
    }
  });

  it('keeps you slow across the slope: gravity pulls you sideways and the edges hold', () => {
    // Skis pointing east across a 20° slope down to the north.
    let v = { vx: 0, vz: 0 };
    for (let t = 0; t < 3; t += 0.01) v = ski(v, 1, 0, slope(20), 0, 0, false, true, 0.01);
    expect(Math.hypot(v.vx, v.vz)).toBeLessThan(1.5);
  });
});

describe('climbing on skis', () => {
  it('scoots up a gentle slope, herringbones up a steeper one, and sidesteps up the steepest', () => {
    expect(skiClimb(6 * deg).kind).toBe('scoot');
    expect(skiClimb(18 * deg).kind).toBe('herringbone');
    expect(skiClimb(30 * deg).kind).toBe('sidestep');
    for (const angle of [6, 18, 30]) {
      // Skis pointing south, up a slope that falls to the north.
      let v = { vx: 0, vz: 0 },
        climb = null as string | null;
      for (let t = 0; t < 3; t += 0.01) {
        const step = ski(v, 0, 1, slope(angle), 1, 0, false, true, 0.01);
        v = step;
        climb = step.climb;
      }
      expect(v.vz, `${angle}°`).toBeCloseTo(skiClimb(angle * deg).speed, 1);
      expect(climb).toBe(skiClimb(angle * deg).kind);
    }
  });

  it('never slides you back down: pointing uphill, the skis hold you where you stop', () => {
    // Coasting up a 12° slope at 5 m/s, then letting go.
    let v = { vx: 0, vz: 5 };
    let least = Infinity;
    for (let t = 0; t < 5; t += 0.01) {
      v = ski(v, 0, 1, slope(12), 0, 0, false, true, 0.01);
      least = Math.min(least, v.vz);
    }
    expect(least).toBeGreaterThanOrEqual(0);
    expect(v.vz).toBe(0);
  });
});

describe('skiing in the game', () => {
  it('carries you down a snowy slope on skis, and walks you on it without them', () => {
    const run = (skis: boolean) => {
      const game = testGame({ slope: 0.36, surface: 'grass', snow: { condition: 'powder', depth: 0.3 } });
      game.resume();
      const w = game.walker;
      if (skis) {
        game.gearRacks = [{ kind: 'skis', name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
        game.interact();
        expect(game.gear?.kind).toBe('skis');
      }
      // Face downhill (south, +z) and let go.
      w.yaw = Math.PI;
      const z0 = w.z;
      hold(game, [], 4);
      return w.z - z0;
    };
    expect(run(true)).toBeGreaterThan(15);
    expect(Math.abs(run(false))).toBeLessThan(0.5);
  });

  it('steers the skis with A and D, and the S snowplow slows you', () => {
    const ride = (keys: string[]) => {
      const game = testGame({ slope: 0.36, surface: 'grass', snow: { condition: 'powder', depth: 0.3 } });
      game.resume();
      const w = game.walker;
      game.gearRacks = [{ kind: 'skis', name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
      game.interact();
      w.yaw = Math.PI;
      hold(game, [], 2);
      const yaw = w.yaw;
      hold(game, keys, 2);
      return { turned: w.yaw - yaw, speed: Math.hypot(w.slide?.vx ?? 0, w.slide?.vz ?? 0), stance: w.stance };
    };
    const straight = ride([]);
    // D turns right: the yaw falls (forward is (−sin, −cos)).
    expect(ride(['KeyD']).turned).toBeLessThan(-1);
    expect(ride(['KeyA']).turned).toBeGreaterThan(1);
    expect(ride(['KeyS']).speed).toBeLessThan(straight.speed * 0.6);
    // The body poses on its skis rather than running down the hill.
    expect(straight.stance).toMatchObject({ gear: 'skis', brake: false });
  });
});

describe('jumping on skis', () => {
  it('carries your speed through the air', () => {
    const game = testGame({ surface: 'grass', snow: { condition: 'packed', depth: 0.2 } });
    game.resume();
    const w = game.walker;
    game.gearRacks = [{ kind: 'skis', name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
    game.interact();
    w.yaw = 0;
    w.slide = { vx: 0, vz: -8 };
    const z0 = w.z;
    hold(game, ['Space'], 0.3);
    expect(w.airborne).toBe(true);
    expect(z0 - w.z).toBeGreaterThan(1.8);
  });
});

describe('landing on skis', () => {
  /** A 31° slope down to the south (+z), with a trail's level bed 4 m across cut into it at z = 0. */
  const terrace = (z: number) => (z < 0 ? -0.6 * z : z < 4 ? 0 : -0.6 * (z - 4));
  const offTheTrail = (speed: number) => {
    const game = testGame({ surface: 'grass', snow: { condition: 'packed', depth: 0.2 }, height: (_x, z) => terrace(z) });
    game.resume();
    const w = game.walker;
    game.gearRacks = [{ kind: 'skis', name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
    game.interact();
    // Facing downhill on the bed at `speed`, jumping off its lip.
    Object.assign(w, { x: 0, z: 2.5, y: terrace(2.5), yaw: Math.PI });
    w.slide = { vx: 0, vz: speed };
    hold(game, ['Space'], 1 / 60);
    let flew = false;
    for (let t = 0; t < 6; t += 1 / 60) {
      hold(game, [], 1 / 60);
      flew ||= w.airborne;
    }
    return { flew, health: game.health, speed: Math.hypot(w.slide?.vx ?? 0, w.slide?.vz ?? 0), down: w.tumble !== null || w.getUp < 1 };
  };

  it('lands a jump off a trail across the run onto the slope below, keeping your speed: only what you hit the slope with counts, and the snow and your knees take some', () => {
    for (const speed of [12, 20]) {
      const r = offTheTrail(speed);
      expect(r.flew, `${speed} m/s`).toBe(true);
      expect(r.health, `${speed} m/s`).toBeGreaterThan(healthRules.max - 15);
      expect(r.down, `${speed} m/s`).toBe(false);
      expect(r.speed, `${speed} m/s`).toBeGreaterThan(speed * 0.8);
    }
  });

  it('leaves a crest going the way the slope went, so you hardly leave the snow', () => {
    // 15° steepening to 31° at z = 0: straight down the slope at 15 m/s, you drop with it.
    const crest = (z: number) => (z < 0 ? -0.27 * z : -0.6 * z);
    const game = testGame({ surface: 'grass', snow: { condition: 'packed', depth: 0.2 }, height: (_x, z) => crest(z) });
    game.resume();
    const w = game.walker;
    game.gearRacks = [{ kind: 'skis', name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
    game.interact();
    Object.assign(w, { x: 0, z: -3, y: crest(-3), yaw: Math.PI });
    w.slide = { vx: 0, vz: 15 };
    let air = 0;
    for (let t = 0; t < 3; t += 1 / 60) {
      hold(game, [], 1 / 60);
      if (w.airborne) air += 1 / 60;
    }
    expect(air).toBeLessThan(0.8);
    expect(game.health).toBe(healthRules.max);
  });
});

describe('taking your skis off', () => {
  const onSkis = () => {
    const game = testGame({ surface: 'grass', snow: { condition: 'packed', depth: 0.2 } });
    game.resume();
    const w = game.walker;
    game.gearRacks = [{ kind: 'skis', name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
    game.interact();
    expect(game.gear?.kind).toBe('skis');
    return game;
  };

  it('G sets them down where you stand, and E puts them back on', () => {
    const game = onSkis();
    const w = game.walker;
    w.x += 30;
    game.toggleGear();
    expect(game.gear).toBeNull();
    expect(game.gearDown).toMatchObject({ kind: 'skis', x: w.x, z: w.z });
    // Walking away and back, they're there to put on.
    w.x += 10;
    hold(game, [], 0.2);
    expect(game.eAction()).toBeNull();
    w.x -= 9;
    expect(game.eAction()).toMatchObject({ kind: 'gear', gear: 'skis', on: true });
    game.interact();
    expect(game.gear?.kind).toBe('skis');
    expect(game.gearDown).toBeNull();
  });

  it('G at the rack hangs them back on it', () => {
    const game = onSkis();
    game.toggleGear();
    expect(game.gear).toBeNull();
    expect(game.gearDown).toBeNull();
  });

  it('waits until you land, and sends them home once you’re 400 m from where they lie', () => {
    const game = onSkis();
    const w = game.walker;
    w.x += 30;
    w.airborne = true;
    game.toggleGear();
    expect(game.gear?.kind).toBe('skis');
    w.airborne = false;
    game.toggleGear();
    expect(game.gearDown).not.toBeNull();
    w.x += 300;
    hold(game, [], 0.1);
    expect(game.gearDown).not.toBeNull();
    w.x += winterGearRules.home;
    hold(game, [], 0.1);
    expect(game.gearDown).toBeNull();
  });
});

describe('your gear going home', () => {
  const far = (kind: 'skis' | 'skates', distance: number) => {
    const game = testGame({ surface: 'grass', snow: { condition: 'packed', depth: 0.2 } });
    game.resume();
    const w = game.walker;
    game.gearRacks = [{ kind, name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
    game.interact();
    w.x += distance;
    hold(game, [], 0.2);
    return game.gear?.kind ?? null;
  };

  it('keeps your skis on down the longest run, and sends them home past it', () => {
    expect(far('skis', 2500)).toBe('skis');
    expect(far('skis', winterGearRules.skisHome + 50)).toBeNull();
  });

  it('sends skates home 400 m from their rack', () => {
    expect(far('skates', 300)).toBe('skates');
    expect(far('skates', 450)).toBeNull();
  });
});

describe('falling on skis', () => {
  it('knocks you over when you ski into something fast, but slides you along it when slow', () => {
    const crash = (speed: number) => {
      const game = testGame({ surface: 'grass', snow: { condition: 'packed', depth: 0.2 }, boxes: [[-20, -12, 20, -8, 5]] });
      game.resume();
      const w = game.walker;
      game.gearRacks = [{ kind: 'skis', name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
      game.interact();
      w.yaw = 0;
      w.slide = { vx: 0, vz: -speed };
      hold(game, [], 3);
      return w.tumble !== null || w.getUp < 1;
    };
    expect(crash(14)).toBe(true);
    expect(crash(3)).toBe(false);
  });
});

describe('skiing in multiplayer', () => {
  it('sends your gear and how you ski on it, and drops a bad one', () => {
    const game = testGame({ slope: 0.36, surface: 'grass', snow: { condition: 'powder', depth: 0.3 } });
    game.resume();
    const w = game.walker;
    game.gearRacks = [{ kind: 'skis', name: 'Here', x: w.x + 1, z: w.z, yaw: 0 }];
    game.interact();
    w.yaw = Math.PI;
    hold(game, ['KeyD', 'KeyS'], 0.5);
    const pose = localPose(game, () => null, undefined) as FootPose;
    expect(pose.gr).toEqual([1, 1, 1, 0, 0]);
    expect(parsePose(pose)).toMatchObject({ gr: [1, 1, 1, 0, 0] });
    expect(parsePose({ ...pose, gr: [4, 0, 0, 0, 0] } as unknown as FootPose)).not.toHaveProperty('gr');
    expect(parsePose({ ...pose, gr: [1, 2, 0, 0, 0] } as unknown as FootPose)).not.toHaveProperty('gr');
  });
});
