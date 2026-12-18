import { expect, test } from '@playwright/test';
import { advanceTime, skipDrawing, startPlaying } from './controls';
import type { Simulation } from '../../src/gameplay/simulation';

test.use({ hasTouch: true, deviceScaleFactor: 0.5 });

test('flight switches stay reachable with full power and weapons on tablet and phone', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&input=touch');
  await page.locator('#touch-tip-ok').tap();
  await skipDrawing(page);
  await advanceTime(page, 200);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Use').tap();
  await advanceTime(page, 200);
  await expect(button('Handbrake')).toBeVisible();
  await expect(button('Gear')).toBeHidden();
  await button('Use').tap();
  await advanceTime(page, 200);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: Simulation } }).simulator;
    game.startFlight('base-f16-0', { x: 100, z: 0, y: 1500, yaw: 0, speed: 100, throttle: 1 });
  });
  for (const [width, height] of [[1232, 720], [390, 844], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await advanceTime(page, 150);
    for (const name of ['Flaps', 'Gear', 'Fire', 'Missile', 'AB', 'View', 'Brake']) await expect(button(name)).toBeVisible();
    const issues = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll<HTMLElement>('#touch .tb, #touch .touch-top button, #pause, #full-screen-corner, .lever, .stick, .map, .mission, .telemetry')]
        .map(el => ({ name: el.id || el.className, box: el.getBoundingClientRect() })).filter(e => e.box.width);
      const issues: string[] = [];
      for (const [i, a] of boxes.entries()) {
        const r = a.box;
        if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) issues.push(a.name + ' clipped');
        for (const b of boxes.slice(i + 1))
          if (r.left < b.box.right && r.right > b.box.left && r.top < b.box.bottom && r.bottom > b.box.top) issues.push(a.name + ' / ' + b.name);
      }
      return issues;
    });
    expect(issues, String(width)).toEqual([]);
  }
  await button('Flaps').tap();
  await button('Gear').tap();
  await advanceTime(page, 100);
  expect(await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: Simulation } }).simulator;
    return [game.plane!.flapNotch, game.plane!.gearDown];
  })).toEqual([1, false]);
});
