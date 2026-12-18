import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, skipDrawing, startPlaying, waitForPlay } from './controls';

type GameWindow = {
  simulator: {
    hero(): import('../../src/gameplay/character').Hero;
    app: import('playcanvas').AppBase;
    game: import('../../src/gameplay/simulation').Simulation;
    world: import('../../src/world/map').MillValley;
    formula: { step(): void; grid(): import('../../src/gameplay/formula').Grid };
  };
};

test('Formula driver gear follows the car, mixes pieces and changes during Practice', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await advanceTime(page, 250);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'You' }).click();
  await page.locator('#racing-gear').click();
  const picker = page.locator('#gear-picker');
  const helmet = picker.getByRole('group', { name: 'Helmet' });
  const suit = picker.getByRole('group', { name: 'Racing suit' });
  const look = () => page.evaluate(() => (window as unknown as GameWindow).simulator.hero().look);
  await expect(picker.getByRole('button', { name: 'Match car', pressed: true })).toHaveCount(2);
  await helmet.getByRole('button', { name: 'Golden yellow' }).click();
  await page.keyboard.press('Escape');
  expect((await look()).raceHelmet).toBeUndefined();
  await page.locator('#racing-gear').click();
  await helmet.getByRole('button', { name: 'Black and gold' }).click();
  await picker.getByLabel('Wear suit outside the car').check();
  await picker.getByRole('button', { name: 'Apply' }).click();
  expect(await look()).toMatchObject({ raceHelmet: 5, raceSuit: -1, wearHelmet: false, wearSuit: true });
  await page.getByRole('tab', { name: 'Activities' }).click();
  await page.getByRole('button', { name: 'Garage: Formula racing', exact: true }).click();
  const garage = page.locator('#formula-garage');
  await garage.getByRole('button', { name: /Scarlet/ }).click();
  await garage.getByRole('button', { name: 'Racing gear' }).click();
  await expect(picker).toContainText('Car · Scarlet');
  await expect(helmet.getByRole('button', { name: 'Black and gold' })).toHaveAttribute('aria-pressed', 'true');
  await picker.getByRole('button', { name: 'Cancel' }).click();
  expect((await look()).racePaint).toBe(0);
  await garage.locator('[data-drive=practice]').click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  const driver = (name: string) => page.evaluate((name) => (window as unknown as GameWindow).simulator.app.root.findByName(name)?.enabled, name);
  expect(await driver('Driver 5/3')).toBe(true);
  await page.keyboard.press('v');
  await advanceTime(page, 100);
  expect(await driver('Driver 5/3')).toBe(false);
  await page.keyboard.press('v');
  await advanceTime(page, 100);
  const state = () =>
    page.evaluate(() => {
      const { game, formula } = (window as unknown as GameWindow).simulator;
      const car = game.car!;
      return [game.time, car.speed, car.heat, car.body.position, formula.grid().drivers[0]];
    });
  // Cross the timing line and make the mid-lap assertions non-trivial.
  await page.evaluate(() => {
    const { game, world, formula } = (window as unknown as GameWindow).simulator;
    const car = game.car!;
    for (const station of [638, 648, 658]) {
      const p = world.lagunitas!.lap.at(station);
      car.place(world, p.x, p.z, p.yaw, p.y + 1.5);
      game.time += 0.5;
      formula.step();
    }
    car.heat = 0.78;
    car.body.velocity = car.body.forward.scale(12);
  });
  await page.keyboard.press('g');
  const before = await state();
  expect(before[4]).toMatchObject({ lap: 1 });
  await picker.getByRole('button', { name: 'Match both to car' }).click();
  await suit.getByRole('button', { name: 'Four colors' }).click();
  await picker.getByRole('button', { name: 'Apply' }).click();
  expect(await state()).toEqual(before);
  await captureMouse(page, 'Resume');
  await advanceTime(page, 100);
  expect(await driver('Driver 3/2')).toBe(true);
  expect(await driver('Driver 5/3')).toBeUndefined();
  await page.reload();
  await waitForPlay(page);
  expect(await look()).toMatchObject({ raceHelmet: -1, raceSuit: 2, wearSuit: true, racePaint: 3 });
});
