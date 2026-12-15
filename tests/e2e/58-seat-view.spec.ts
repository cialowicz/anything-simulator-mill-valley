import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, drawNow, look, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

// specs/58-seat-view.md: from the seat, the glass isn't drawn and the vehicle's inside is; the
// tank's commander looks out of the hatch on its turret, and the view turns with it.

type Seat = { rig: { seated: boolean; model: import('../../src/world/models/types').VehicleModel }; inside?: { enabled: boolean } | null };
type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  vehicles: Map<string, Seat>;
  cameraRig: { camera: { getPosition(): { x: number; y: number; z: number } } };
};

const seat = (page: Page) =>
  page.evaluate(() => {
    const { game, vehicles } = (window as unknown as { simulator: Sim }).simulator;
    const v = vehicles.get(game.mode)!;
    return { first: game.firstPerson, glassHidden: v.rig.seated, inside: v.inside === undefined ? 'unbuilt' : v.inside === null ? 'none' : v.inside.enabled ? 'shown' : 'hidden' };
  });

/** Presses V until the view is (or isn't) from the seat. */
async function view(page: Page, first: boolean) {
  for (let i = 0; i < 4 && (await seat(page)).first !== first; i++) {
    await page.keyboard.press('v');
    await advanceTime(page, 50);
  }
  expect((await seat(page)).first).toBe(first);
  await advanceTime(page, 50);
}

test('from the driver’s seat the glass isn’t drawn and the dash is; from the chase camera it’s the other way round', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await view(page, true);
  expect(await seat(page)).toEqual({ first: true, glassHidden: true, inside: 'shown' });
  // The solid exterior deck below the windows used to hide the wheel.
  expect(await page.evaluate(() => {
    const { game, vehicles } = (window as unknown as { simulator: Sim }).simulator;
    const { body } = vehicles.get(game.mode)!.rig.model;
    return body.colors.some((value, i, colors) => i % 4 === 3 && value < 128
      && colors[i - 3] > colors[i - 1] && body.normals[(i >> 2) * 3 + 1] > 0.8);
  })).toBe(true);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('seat.png') });
  const rotation = () => page.evaluate(() => {
    const { game, vehicles } = (window as unknown as { simulator: Sim }).simulator;
    const interior = vehicles.get(game.mode)!.inside as import('playcanvas').Entity;
    return interior.findByName('Driver control')!.getLocalRotation().z;
  });
  await page.keyboard.down('d');
  await advanceTime(page, 350);
  expect(await rotation()).toBeLessThan(-0.1);
  await page.keyboard.up('d');
  await advanceTime(page, 650);
  expect(Math.abs(await rotation())).toBeLessThan(0.03);
  await view(page, false);
  expect(await seat(page)).toEqual({ first: false, glassHidden: false, inside: 'hidden' });
});

test('the tank’s commander looks out of the open hatch, and the view swings round with the turret', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Mesa Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('base-tank-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('M1 Abrams tank');
  await view(page, true);
  // Head out of the hatch: nothing inside to draw.
  expect((await seat(page)).inside).toBe('none');
  const eye = () =>
    page.evaluate(() => {
      const { game, cameraRig } = (window as unknown as { simulator: Sim }).simulator;
      const c = cameraRig.camera.getPosition();
      const b = game.current!.physics.body.position;
      // The body sits at the center of mass, cgHeight over the ground.
      const cg = game.current!.spec.kind === 'car' ? game.current!.spec.cgHeight : 0;
      return { up: c.y - b.y + cg, x: c.x - b.x, z: c.z - b.z, yaw: game.current!.turret?.yaw ?? 0 };
    });
  const ahead = await eye();
  // On the turret roof, 1.6 m over the ring (itself 1.55 m up), well above the gun.
  expect(ahead.up).toBeGreaterThan(3);
  // Look right: the turret follows, and the hatch (off its axis) carries the eye round with it.
  await look(page, 400, 0);
  await advanceTime(page, 2500);
  const turned = await eye();
  expect(turned.yaw).toBeLessThan(-0.3);
  expect(Math.hypot(turned.x - ahead.x, turned.z - ahead.z)).toBeGreaterThan(0.2);
  expect(turned.up).toBeGreaterThan(3);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('hatch.png') });
});
