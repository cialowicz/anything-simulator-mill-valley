import { expect, it } from 'vitest';
import { FormulaRace } from '../../src/gameplay/formula';
import { PracticeGhost } from '../../src/gameplay/formula-ghost';
import { resetProgress, saveKeys } from '../../src/gameplay/saves';
import { Profile } from '../../src/world/ridge-profile';

const lap = new Profile(true);
function setup() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
  const ghost = new PracticeGhost(storage);
  const race = new FormulaRace(lap, 'Practice', ghost);
  race.join('me', 0);
  race.start('me', 0, false);
  const d = race.state.drivers[0];
  const go = (s: number, time: number, lane = 0) => race.move(d, lap.at(s, lane), time);
  go(638, 5);
  let t = 5.1;
  go(648, t + 0.1);
  const run = (duration: number, cut = false) => {
    for (let s = 10; s < lap.length - 5; s += 5)
      go(643 + s, t + duration * s / lap.length, cut && s === 500 ? 12 : Math.sin(s / 160) * 3);
    t += duration;
    go(643 + lap.length - 5, t - 0.1);
    go(648, t + 0.1);
  };
  return { ghost, race, d, run, storage };
}

it('records exact crossings and replays the driven path by elapsed time at either frame rate', () => {
  const { ghost, run, d } = setup();
  expect(ghost.at(0)).toBeUndefined();
  run(105);
  expect(ghost.best).toBeCloseTo(105, 3);
  expect(ghost.best).toBe(d.best);
  for (const fps of [30, 60]) {
    const time = Math.round(20.1 * fps) / fps;
    const s = time / 105 * lap.length;
    const expected = lap.at(643 + s, Math.sin(s / 160) * 3);
    const p = ghost.at(time)!;
    expect(Math.hypot(p.x - expected.x, p.y - expected.y, p.z - expected.z)).toBeLessThan(0.2);
    expect(ghost.at(time)).toEqual(p);
  }
  expect(ghost.at(106)).toBeUndefined();
});

it('persists only faster clean laps and clears time and replay together', () => {
  const { ghost, race, run, d, storage } = setup();
  run(105);
  const saved = storage.getItem(saveKeys.formula.key);
  expect(saved).toBeTruthy();
  run(105);
  run(110);
  run(102, true);
  race.recover(d, d.since + 0.11);
  run(100);
  expect(storage.getItem(saveKeys.formula.key)).toEqual(saved);
  run(99);
  expect(ghost.best).toBeCloseTo(99);
  const loaded = new PracticeGhost(storage);
  expect(loaded.best).toBeCloseTo(99);
  expect(loaded.at(40)).toEqual(ghost.at(40));
  resetProgress(storage);
  expect(new PracticeGhost(storage).at(0)).toBeUndefined();
});

it('ignores incompatible or corrupt saves and keeps a best with storage blocked', () => {
  const { storage, run, ghost } = setup();
  for (const raw of ['bad', '{}', '{"version":2}', '{"version":1,"samples":[0,1,2,3,4,1,1,2,3,4]}', '{"version":1,"samples":[0,1,2,3,4,0,0,0,0,0]}']) {
    storage.setItem(saveKeys.formula.key, raw);
    expect(new PracticeGhost(storage).best).toBe(0);
  }
  storage.setItem = () => { throw new Error('quota'); };
  run(105);
  expect(ghost.at(4)).toBeDefined();
});
