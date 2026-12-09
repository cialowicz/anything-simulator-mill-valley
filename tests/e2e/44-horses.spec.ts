import { expect, test, type Page } from '@playwright/test';
import { advanceTime, startPlaying, skipDrawing } from './controls';

// Horses (specs/44-horses.md): the stable at Horse Hill, riding, creeping up and taming.
test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  app: import('playcanvas').AppBase;
};

/** Stands you `south` meters south of horse `id` facing it, with it held still where it is. */
async function standBy(page: Page, id: string, south: number) {
  await page.evaluate(
    ([id, south]) => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const h = game.horses!.horse(id as string)!;
      Object.assign(h, { state: 'graze', speed: 0, wariness: 0, left: { x: h.x, z: h.z }, drift: { x: h.x, z: h.z, time: 1e9 } });
      game.travel({ x: h.x, z: h.z + (south as number), yaw: 0 });
    },
    [id, south] as const,
  );
  await advanceTime(page, 200);
}

const herd = (page: Page) =>
  page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const horses = game.horses!;
    return { riding: horses.riding?.id ?? null, speed: horses.riding?.speed ?? 0, struggle: horses.struggle !== null, tamed: horses.tamed, comet: horses.horse('comet')!.state };
  });

test('ride at Horse Hill Stables, then creep up on Comet and tame him', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  // A fast-travel place, with the stable's horses drawn.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.travel(game.layout.places.find((p) => p.name === 'Horse Hill Stables')!.place);
  });
  await advanceTime(page, 600);
  const drawn = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Sim }).simulator;
    return app.root.find((e) => e.name === 'Horse' && e.enabled).length;
  });
  expect(drawn).toBeGreaterThanOrEqual(3);

  // Clover is gentle: E and you're on.
  await standBy(page, 'clover', 1.6);
  await expect(page.locator('#prompt')).toHaveText('E · Ride Clover');
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText('On horseback');
  await page.keyboard.down('w');
  await advanceTime(page, 2500);
  await expect(page.locator('#speed')).toHaveText(/1[01] mph/);
  await expect(page.locator('#details')).toContainText('Clover');
  await page.keyboard.up('w');
  await page.keyboard.down('s');
  await advanceTime(page, 700);
  await page.keyboard.up('s');
  await advanceTime(page, 1200);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText('On foot');

  // Comet is wild: creep up with C.
  await standBy(page, 'comet', 9);
  await expect(page.locator('#prompt')).toHaveText('Comet is wild · hold C to creep up');
  await page.keyboard.down('c');
  await page.keyboard.down('w');
  await advanceTime(page, 4800);
  await page.keyboard.up('w');
  await page.keyboard.up('c');
  await advanceTime(page, 200);
  expect((await herd(page)).comet).not.toBe('bolt');
  await expect(page.locator('#prompt')).toHaveText('E · Swing up onto Comet');
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  expect((await herd(page)).struggle).toBe(true);
  await expect(page.locator('#taming')).toBeVisible();
  for (let i = 0; i < 25 && (await herd(page)).struggle; i++) {
    await page.keyboard.down('Space');
    await advanceTime(page, 100);
    await page.keyboard.up('Space');
    await advanceTime(page, 200);
  }
  const after = await herd(page);
  expect(after.tamed).toContain('comet');
  expect(after.riding).toBe('comet');
  await expect(page.locator('#taming')).toBeHidden();
  await expect(page.locator('#prompt')).toHaveText('Comet trusts you now!');
});
