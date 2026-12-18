import { expect, test } from '@playwright/test';
import { advanceTime, drawNow, pickGraphics, skipDrawing, startPlaying } from './controls';

type Sim = {
  app: import('playcanvas').AppBase;
  game: import('../../src/gameplay/simulation').Simulation;
  vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
  remotes: import('../../src/engine/remote-players').RemotePlayers;
  exhaustHeat: import('../../src/engine/exhaust-heat').ExhaustHeat;
};

test('exhaust distorts local pixels, shares one copy, and releases it on Low', async ({ page, browserName }) => {
  test.setTimeout(180000);
  await startPlaying(page, browserName, '?quality=medium&traffic=off&flight=pro&weather=clear&time=noon');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const b = game.entry('cargo')!.physics.body.position;
    game.startFlight('cargo', { x: b.x, z: b.z, y: 380, yaw: 0, speed: 110, throttle: 1 });
  });
  await advanceTime(page, 320);
  const testView = await page.evaluate(() => {
    const { game, app, vehicles, remotes, exhaustHeat: fx } = (window as unknown as { simulator: Sim }).simulator;
    const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
    const gl = (app.graphicsDevice as import('playcanvas').WebglGraphicsDevice).gl;
    const { x, y, z } = game.plane!.body.position;
    camera.setPosition(x + 17, y + 18, z + 32);
    camera.lookAt(x, y, z);
    const draw = (level: 'low' | 'medium', time: number) => {
      const copies = fx.copies;
      fx.update(level, time, vehicles.values(), remotes);
      app.render();
      const previous = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous);
      return { pixels, draw: [fx.count, fx.copies - copies] };
    };
    const a = draw('medium', 1),
      b = draw('medium', 1.2);
    let changed = 0;
    for (let i = 0; i < a.pixels.length; i += 4)
      if (Math.abs(a.pixels[i] - b.pixels[i]) + Math.abs(a.pixels[i + 1] - b.pixels[i + 1]) + Math.abs(a.pixels[i + 2] - b.pixels[i + 2]) > 2)
        changed++;
    camera.rotateLocal(0, 0, 180);
    const inverted = draw('medium', 1.3).draw;
    camera.rotateLocal(0, 0, 180);
    const low = draw('low', 2).draw;
    const released = !app.root.findByName('Exhaust heat');
    const again = draw('medium', 3).draw;
    camera.lookAt(x + 50, y + 50, z + 50);
    const behind = draw('medium', 3).draw;
    game.plane!.engine = 0;
    camera.lookAt(x, y, z);
    const stopped = draw('medium', 3).draw;
    const expired = draw('medium', 5.1).draw;
    const cleaned = !app.root.findByName('Exhaust heat');
    game.plane!.engine = 1;
    draw('medium', 6);
    return {
      inverted,
      active: a.draw,
      low,
      released,
      again,
      behind,
      stopped,
      expired,
      cleaned,
      changed,
      pixels: a.pixels.length / 4,
      error: gl.getError(),
    };
  });
  await page.screenshot({ path: test.info().outputPath('daylight.png') });
  expect(testView.cleaned).toBe(true);
  expect(testView.expired).toEqual([0, 0]);
  expect(testView.error).toBe(0);
  expect(testView.active).toEqual([4, 1]);
  expect(testView.inverted).toEqual([4, 1]);
  expect(testView.again).toEqual([4, 1]);
  expect(testView.low).toEqual([0, 0]);
  expect(testView.released).toBe(true);
  expect(testView.behind).toEqual([0, 0]);
  expect(testView.stopped).toEqual([0, 0]);
  expect(testView.changed).toBeGreaterThan(5);
  expect(testView.changed).toBeLessThan(testView.pixels * 0.05);
});

test('night flight keeps each turbine plume outside the forward cockpit view', async ({ page, browserName }) => {
  test.setTimeout(180000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro&weather=clear&time=night', () => pickGraphics(page, 'High'));
  await skipDrawing(page);
  for (const [i, model] of ['md500', 'apache', 'jet', 'f16'].entries()) {
    const started = await page.evaluate(
      ({ model, i }) => {
        const { game } = (window as unknown as { simulator: Sim }).simulator;
        const vehicle = game.vehicles.find((e) => e.model === model)!;
        const { x, z } = game.entry('cargo')!.physics.body.position;
        // Leave enough space for the last helicopter to spool down out of view.
        return game.startFlight(vehicle.id, { x, y: 380 + 200 * i, z, yaw: 0, speed: 40, throttle: 1 });
      },
      { model, i },
    );
    expect(started).toBe(true);
    await advanceTime(page, 320);
    const view = await page.evaluate(() => {
      const { app, exhaustHeat: fx } = (window as unknown as { simulator: Sim }).simulator;
      const before = fx.copies;
      app.render();
      return [fx.count, fx.copies - before, (app.graphicsDevice as import('playcanvas').WebglGraphicsDevice).gl.getError()];
    });
    expect(view, model).toEqual([model === 'apache' ? 2 : 1, 1, 0]);
    await page.screenshot({ path: test.info().outputPath(model + '.png') });
  }
  await page.keyboard.press('v');
  await advanceTime(page, 320);
  await drawNow(page);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.exhaustHeat.count)).toBe(0);
  await expect(page.locator('#g-load')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('cockpit.png') });
});
