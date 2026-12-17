import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, drawNow, skipDrawing, startPlaying, state, waitForPlay } from './controls';

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  activities: import('../../src/gameplay/activities').Activities;
  app: import('playcanvas').AppBase;
};

const query = '?quality=low&traffic=off&weather=clear&season=summer';

async function atDock(page: Page) {
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const d = activities.map.dot;
    game.travel({ x: d.x + Math.sin(d.yaw) * 1.8, z: d.z + Math.cos(d.yaw) * 1.8, yaw: d.yaw });
  });
  await advanceTime(page, 500);
}

// Move the real hull between sampled positions. The unit test drives the complete route with the rudder.
async function arrive(page: Page) {
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const r = activities.running;
    if (r?.kind !== 'challenge') throw new Error('No run');
    const target = r.run.course.target!;
    game.boat!.place(game.world, target.x, target.z, 0);
  });
  await advanceTime(page, 300);
}

async function through(page: Page, first: number, last: number, seconds: number) {
  await page.evaluate(({ first, last, seconds }) => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const r = activities.running;
    if (r?.kind !== 'challenge') throw new Error('No run');
    const dt = (seconds - r.run.clock) / (2 * (last - first + 1));
    for (const g of r.run.course.rings.slice(first - 1, last)) {
      for (const side of [-1, 1]) {
        game.boat!.place(game.world, g.x + side * g.dx, g.z + side * g.dz, Math.atan2(-g.dx, -g.dz));
        activities.step(dt, game);
      }
    }
  }, { first, last, seconds });
  await advanceTime(page, 200);
}

const visible = (page: Page, name: string) => page.evaluate(name =>
  (window as unknown as { simulator: Sim }).simulator.app.root.find(e => e.name === name && e.enabled).length, name);

test.use({ deviceScaleFactor: 1 });

test('sugar, the tin and a new record without returning to Dot', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, query);
  await atDock(page);
  const choice = (label: string) => page.locator('#dialogue-choices button', { hasText: label }).click();
  const launch = async () => {
    await choice("Let's go!");
    await captureMouse(page, 'Resume');
    await advanceTime(page, 300);
  };
  await page.keyboard.press('e');
  await choice('Sugar Run');
  await launch();
  await arrive(page);
  await expect(page.locator('#objective')).toContainText('Y · Next leg → Ayala Cove');
  const before = await state(page);
  await page.keyboard.press('y');
  await choice('Stay here');
  await captureMouse(page, 'Resume');
  expect((await state(page)).x).toBeCloseTo(before.x, 0);
  await page.keyboard.press('y');
  await expect(page.locator('#dialogue-text')).toContainText('Raccoon Strait');
  await launch();
  expect(await visible(page, 'Cookie tin')).toBe(1);
  expect(await visible(page, 'Sugar sack')).toBe(0);
  await through(page, 1, 8, 85);
  await arrive(page);
  expect(await visible(page, 'Ruth')).toBe(1);
  expect(await visible(page, 'Cookie tin')).toBe(0);
  const lid = page.locator('#challenge-card .tin-lid');
  await expect(lid).toContainText('Dot & Ruth · 1968');
  await expect(lid).toContainText('0:53.0 · 1:43.0 · 2:42.0');
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('handoff.png') });
  await page.keyboard.press('y');
  await expect(page.locator('#dialogue-text')).toContainText('2:42.0');
  await launch();
  expect(await visible(page, 'Dot and Ruth')).toBe(1);
  // Both water and the pace boat are transparent. Check the rendered hull,
  // since counting the entity alone misses water drawing over it.
  const changed = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Sim }).simulator;
    const boat = app.root.findByName('Dot and Ruth')!;
    const gl = (app.graphicsDevice as unknown as { gl: WebGL2RenderingContext }).gl;
    const frame = (show: boolean) => {
      boat.enabled = show;
      app.render();
      const bound = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const pixels = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, bound);
      return pixels;
    };
    const off = frame(false), on = frame(true);
    let count = 0;
    for (let i = 0; i < on.length; i += 4) if (on[i + 2] - off[i + 2] > 15 && on[i + 2] > on[i + 1] + 25) count++;
    return count;
  });
  await page.screenshot({ path: test.info().outputPath('dash-start.png') });
  expect(changed).toBeGreaterThan(100);
  await through(page, 1, 3, 51.6);
  await expect(page.locator('#prompt')).toContainText('1.4 s ahead');
  await page.keyboard.press('Delete');
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText('gate 1 / 7');
  await through(page, 1, 5, 103.8);
  await expect(page.locator('#prompt')).toContainText('0.8 s behind');
  await through(page, 6, 7, 161.9);
  expect(await visible(page, 'Dot and Ruth')).toBe(0);
  await expect(lid).toContainText('2:41.9');
  await expect(page.locator('#challenge-card')).toContainText('third name');
  await expect(page.locator('#objective')).not.toContainText('Next leg');
  await page.clock.resume();
  await page.reload();
  await waitForPlay(page);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.dashRecord?.time)).toBe(161.9);
});

test.describe('touch', () => {
  test.use({ hasTouch: true, viewport: { width: 844, height: 390 } });
  test('deliver the tin, tap Next leg, then leave the pace boat behind on exit', async ({ page }) => {
    test.setTimeout(180_000);
    await page.clock.install({ time: new Date('2026-11-23T12:00:00Z') });
    await page.goto('/' + query + '&input=touch');
    await waitForPlay(page);
    await page.clock.pauseAt(new Date('2026-11-23T12:01:00Z'));
    await page.getByRole('button', { name: 'Play' }).tap();
    await page.locator('#touch-tip-ok').tap();
    await atDock(page);
    const tap = (label: string) => page.locator('#dialogue-choices button', { hasText: label }).tap();
    await page.locator('.tb-use').tap();
    await tap('Cookie Tin Slalom');
    await tap("Let's go!");
    await advanceTime(page, 400);
    await through(page, 1, 8, 90);
    await arrive(page);
    await expect(page.locator('#objective')).toHaveText('Next leg → Horseshoe Cove');
    await drawNow(page);
    await page.screenshot({ path: test.info().outputPath('touch-handoff.png') });
    await page.locator('.tb-next-leg').tap();
    await tap("Let's go!");
    await advanceTime(page, 300);
    expect(await visible(page, 'Dot and Ruth')).toBe(1);
    await page.locator('.tb-use').tap();
    await advanceTime(page, 400);
    expect(await visible(page, 'Dot and Ruth')).toBe(0);
    await expect(page.locator('.tb-next-leg')).toHaveCount(0);
  });
});
