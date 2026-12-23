import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying, openSettings, jumpTo, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  monsters: import('../../src/gameplay/monsters').Monsters;
};

test('monsters roam the Old Railroad Grade at night, and a rifle shot makes one disappear', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  // Fast travel appears once the game has run a frame.
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.getByLabel('Time of day').selectOption('night');
  await jumpTo(page, 'Old Railroad Grade');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.monsters.groups.length)).toBeGreaterThan(0);

  // A zombie shambles up 14 m away, the first way round from ahead with a clear line of fire to
  // it (no slope, tree or rock in between): you turn to face it.
  const id = await page.evaluate(() => {
    const { game, monsters } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const V = game.vehicles[0].physics.body.position.constructor as new (x: number, y: number, z: number) => import('../../src/physics/math').V3;
    for (let k = 0; k < 12; k++) {
      const yaw = w.yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6);
      const fx = -Math.sin(yaw),
        fz = -Math.cos(yaw);
      const x = w.x + fx * 14,
        z = w.z + fz * 14;
      const eye = new V(w.x, w.y + 1.5, w.z);
      const to = new V(x, game.world.ground(x, z, w.y + 50).y + 1.1, z);
      const d = to.sub(eye);
      const hit = game.raycast(eye, d.normalize(), d.length() - 1);
      if (hit) continue;
      w.yaw = yaw;
      const [m] = monsters.addGroup('zombie', x, z, 1);
      game.lookPitch = Math.atan2(m.y + 1.1 - (w.y + 1.5), 14);
      return m.id;
    }
    throw new Error('No clear line of fire anywhere round');
  });
  await advanceTime(page, 300);
  await expect(page.locator('#threat')).toBeVisible();
  await page.keyboard.press('2');
  // First person, so the crosshair looks straight out from the eyes.
  await page.keyboard.press('v');
  await advanceTime(page, 200);
  // Aim at it, wherever it has shambled to.
  const aimAt = async (height: number) => {
    await page.evaluate(([zid, up]) => {
      const { game, monsters } = (window as unknown as { simulator: Sim }).simulator;
      const z = monsters.monsters.find((m) => m.id === zid)!;
      const w = game.walker;
      const dx = z.x - w.x,
        dz = z.z - w.z;
      w.yaw = Math.atan2(-dx, -dz);
      game.lookPitch = Math.atan2(z.y + up - (w.y + 1.5), Math.hypot(dx, dz));
    }, [id, height]);
    await advanceTime(page, 50);
  };
  // A pistol round to the head: double, marked at the crosshair, and it staggers
  // (specs/18-weapons.md#what-happens-when-you-hit-something).
  await aimAt(1.62);
  await page.mouse.down();
  await advanceTime(page, 50);
  await page.mouse.up();
  await advanceTime(page, 50);
  const shot = await page.evaluate((zid) => {
    const { game, monsters } = (window as unknown as { simulator: Sim }).simulator;
    return { mark: game.hitMark?.kind, health: monsters.monsters.find((m) => m.id === zid)?.health };
  }, id);
  expect(shot).toEqual({ mark: 'head', health: 20 });
  // A bar over it shows what's left: a third, so amber.
  const amber = await page.evaluate(() => {
    const c = document.getElementById('overlay') as HTMLCanvasElement;
    const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 230 && Math.abs(data[i + 1] - 201) < 14 && Math.abs(data[i + 2] - 77) < 14 && data[i + 3] > 200) n++;
    return n;
  });
  expect(amber).toBeGreaterThan(5);
  // The rifle finishes it.
  await page.keyboard.press('4');
  await advanceTime(page, 300);
  await aimAt(1.1);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 100);
  const state = await page.evaluate((zid) => (window as unknown as { simulator: Sim }).simulator.monsters.monsters.find((m) => m.id === zid)?.state, id);
  expect(state).toBe('defeated');
  await advanceTime(page, 2400);
  const gone = await page.evaluate((zid) => !(window as unknown as { simulator: Sim }).simulator.monsters.monsters.some((m) => m.id === zid), id);
  expect(gone).toBe(true);

  // The warning counts height: with one 20 m off, it shows, and 200 m up above it, it doesn't.
  await page.evaluate(() => {
    const { game, monsters } = (window as unknown as { simulator: Sim }).simulator;
    monsters.addGroup('zombie', game.walker.x + 20, game.walker.z, 1);
  });
  await advanceTime(page, 100);
  await expect(page.locator('#threat')).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.game.walker.y += 200;
  });
  await advanceTime(page, 100);
  await expect(page.locator('#threat')).toBeHidden();
});
