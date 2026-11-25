import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';

test('the game ships no image textures or model files', async ({ page }) => {
  await page.goto('/?quality=low');
  await expect(page.getByRole('status')).toHaveText('PlayCanvas ready', { timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name));
  expect(resources.filter((url) => /\.(jpe?g|png|webp|ktx2|glb|gltf|wasm)(\?|$)/.test(url))).toEqual([]);
});

test('buildings near you are drawn in full detail, and simple ones farther away', async ({ page }) => {
  await page.goto('/?quality=low&traffic=off');
  await expect(page.getByRole('status')).toHaveText('PlayCanvas ready', { timeout: 30_000 });
  const counts = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const named = (name: string) => app.root.find((e) => e.name === name) as import('playcanvas').Entity[];
    return {
      detailed: named('Detailed buildings').filter((e) => e.enabled).length,
      far: named('Far buildings').filter((e) => e.enabled).length,
      hidden: named('Far buildings').filter((e) => !e.enabled).length,
    };
  });
  expect(counts.detailed).toBeGreaterThan(0);
  // Where detailed buildings show, the simple ones are hidden, and the rest stay simple.
  expect(counts.hidden).toBeGreaterThan(0);
  expect(counts.far).toBeGreaterThan(0);
});

test('road surfaces hold still as the camera creeps over a junction', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?quality=low&traffic=off');
  await expect(page.getByRole('status')).toHaveText('PlayCanvas ready', { timeout: 30_000 });
  const flicker = await page.evaluate(async () => {
    type Sim = { app: import('playcanvas').AppBase; world: import('../../src/world/map').MillValley };
    const { app, world } = (window as unknown as { simulator: Sim }).simulator;
    const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
    const start = camera.getPosition().clone();
    const g = (x: number, z: number) => world.terrain.heightAt(x, z);
    // Street junctions near the start, nearest first. The fourth is where the video showed it.
    const roads = new Map<number, number>();
    for (const e of world.edges) if (e.kind <= 4) for (const n of [e.a, e.b]) roads.set(n, (roads.get(n) ?? 0) + 1);
    const junctions = [...roads].filter(([, c]) => c >= 3).map(([n]) => world.nodes[n]);
    junctions.sort((p, q) => Math.hypot(p.x - start.x, p.z - start.z) - Math.hypot(q.x - start.x, q.z - start.z));
    const n = junctions[3];
    const a = 3 * 1.7;
    const eye = { x: n.x + Math.sin(a) * 14, z: n.z + Math.cos(a) * 14 };
    let nudge = 0;
    app.timeScale = 0;
    app.on('update', () => {
      camera.setPosition(eye.x + nudge, g(eye.x, eye.z) + 2.6 + nudge * 0.7, eye.z - nudge * 0.4);
      camera.lookAt(n.x, g(n.x, n.z), n.z);
    });
    const gl = (app.graphicsDevice as unknown as { gl: WebGL2RenderingContext }).gl;
    const frame = (count: number) =>
      new Promise<Uint8Array>((resolve) => {
        const after = () => {
          if (--count > 0) return;
          app.off('postrender', after);
          // Read what reached the screen, not whatever target the engine left bound.
          const bound = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
          const px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
          gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, bound);
          resolve(px);
        };
        app.on('postrender', after);
      });
    await frame(20);
    // Creep a millimeter at a time. A pixel that flickers changes with almost every step.
    const shots: Uint8Array[] = [];
    for (let k = 0; k < 6; k++) {
      nudge = k * 0.0013;
      shots.push(await frame(3));
    }
    const pixels = shots[0].length / 4;
    // A blank read would pass for no flicker.
    if (!shots[0].some((v, i) => i % 4 !== 3 && v > 0)) return -1;
    let flickering = 0;
    for (let i = 0; i < pixels; i++) {
      let changes = 0;
      for (let k = 1; k < shots.length; k++) {
        const d = Math.max(...[0, 1, 2].map((c) => Math.abs(shots[k][i * 4 + c] - shots[k - 1][i * 4 + c])));
        if (d > 12) changes++;
      }
      if (changes >= 2) flickering++;
    }
    return flickering / pixels;
  });
  // Edges shimmer a little as they move, a fraction of a percent. Fighting road surfaces flickered
  // across about 3% of the view.
  expect(flicker).toBeGreaterThanOrEqual(0);
  expect(flicker).toBeLessThan(0.01);
});

test('the camera keeps a close near plane only in first person', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  const near = () =>
    page.evaluate(() => {
      const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
      return (app.root.findByName('Camera') as import('playcanvas').Entity).camera!.nearClip;
    });
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toContainText('Maluch');
  expect(await near()).toBeCloseTo(0.3, 5);
  await page.keyboard.press('v');
  await advanceTime(page, 160);
  expect(await near()).toBeCloseTo(0.12, 5);
  await page.keyboard.press('v');
  await advanceTime(page, 160);
  expect(await near()).toBeCloseTo(0.3, 5);
});
