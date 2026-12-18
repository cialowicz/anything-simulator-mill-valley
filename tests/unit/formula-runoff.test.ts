import { expect, it } from 'vitest';
import { FormulaRace, type Pace } from '../../src/gameplay/formula';
import { Profile } from '../../src/world/ridge-profile';

const lap = new Profile(true);
function drive(pace: Pace = 'Club') {
  const race = new FormulaRace(lap, pace);
  race.join('me', 0);
  race.start('me', 0, false);
  const d = race.state.drivers[0];
  const go = (s: number, offset = 0, height = 0) => {
    const p = lap.at(s, offset);
    race.move(d, { ...p, y: p.y + height }, 6 + (s - 643) / 45);
  };
  go(640);
  return { d, go, start: race.state.start! };
}

it('keeps racing through two consecutive left runoff gates and the right pit opening', () => {
  const { d, go } = drive();
  go(660);
  go(716, -12.4);
  go(815, -12.4);
  expect(d).toMatchObject({ lap: 1, gate: 2, missed: false, clean: false });
  go(881, 12.4);
  go(900, 12.4);
  expect(d).toMatchObject({ gate: 3, missed: false });
});

it.each([[-19.1, 0, 7], [19.1, 0, 6], [-22, 0, 6], [0, -7, 6]])(
  'checks each side of the asymmetric gravel bed and deck height at offset %i, height %i', (side, y, credited) => {
    const { d, go } = drive();
    for (let s = 650; s <= 1230; s += 5) go(s, s > 1180 ? side : 0, s > 1180 ? y : 0);
    expect(d).toMatchObject({ gate: credited, missed: credited !== 7, clean: false });
  });

it('uses the interpolated race finish even when the third lap ends in the runoff', () => {
  const { d, go, start } = drive();
  const end = 643 + 3 * lap.length;
  for (let s = 650; s < end + 10; s += 10) go(s, s > end - 45 ? -12 : 0);
  expect(d.finish).toBeCloseTo(6 + 3 * lap.length / 45 - start, 2);
  expect(d.clean).toBe(false);
  expect(d.best).toBeCloseTo(lap.length / 45, 2);
});

it('keeps the tighter timing corridor for Practice', () => {
  const { d, go } = drive('Practice');
  go(660);
  go(716, -12);
  go(735, -12);
  expect(d).toMatchObject({ gate: 0, missed: true, clean: false });
});

it('keeps Practice effects available after recovery without waiting for race contact', () => {
  const race = new FormulaRace(lap, 'Practice');
  race.join('me', 0);
  race.start('me', 0, false);
  const d = race.state.drivers[0];
  race.recover(d, 5);
  race.step(6);
  expect(d.protected).toBeFalsy();
});
