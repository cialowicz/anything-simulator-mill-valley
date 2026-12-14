import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, drawNow, skipDrawing, startPlaying } from './controls';
// @ts-expect-error The build scripts are plain JavaScript modules.
import { decodePng } from '../../scripts/png.mjs';
import type { Simulation } from '../../src/gameplay/simulation';
import type { Activities } from '../../src/gameplay/activities';

test.use({ deviceScaleFactor: 0.5 });

type Sim = { game: Simulation; activities: Activities; fireActors: { drawn: number; puffs: { puffs: number; draws: number } }; dangerActors: { drawn: { crew: number; panels: number; ring: 'line' | 'crew' | 'off' | null } } };
const sim = <T>(page: Page, f: (s: Sim) => T) => page.evaluate(`(${f.toString()})(window.simulator)`) as Promise<T>;

test('Danger Close: from Vega, the cut to Tanker 122 in the air, the crew clearing the line, and retardant coating it', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear&season=summer');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await sim(page, ({ game, activities }) => {
    const v = activities.map.vega;
    game.travel({ x: v.x + 1.5, z: v.z, yaw: Math.PI / 2 });
  });
  await advanceTime(page, 600);
  // Vega asks which job.
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-speaker')).toHaveText('Air Boss Vega');
  await page.locator('#dialogue-choices button', { hasText: 'Danger Close' }).click();
  await expect(page.locator('#dialogue')).toContainText("Teo Tran's hotshots");
  await page.locator('#dialogue-choices button', { hasText: "Let's fly!" }).click();
  // The cut: where you are, on black, gone again after.
  await expect(page.locator('#cut')).toHaveText(/^Over .+ · Tanker 122$/);
  // Over everything: the map's tabs once showed through it.
  expect(await page.evaluate(() => Number(getComputedStyle(document.getElementById('cut')!).zIndex) > 0 && getComputedStyle(document.querySelector('.map-edge')!).isolation === 'isolate')).toBe(true);
  await captureMouse(page, 'Resume');
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('C-130 Cal Fire tanker');
  await expect(page.locator('#objective')).toHaveText(/Danger Close 1 \/ 3 · HOLD, crew on the line/);
  expect(await sim(page, ({ game }) => game.plane!.airborne)).toBe(true);
  // Flying in, they clear the line.
  await advanceTime(page, 25_000);
  await expect(page.locator('#objective')).toHaveText(/CLEARED, fly \d{3} or \d{3}/);
  // Short of the line, level over it: hold the click from one end to the other.
  await sim(page, ({ game, activities }) => {
    const s = activities.danger!.stretch;
    const h = Math.max(...[0, 110, 220].map((d) => game.world.ground(s.from.x + s.dir.x * d, s.from.z + s.dir.z * d, 1e4).y));
    const yaw = Math.atan2(-s.dir.x, -s.dir.z);
    game.startFlight('cargo', { x: s.from.x - s.dir.x * 420, z: s.from.z - s.dir.z * 420, y: h + 90, yaw, speed: 75 });
  });
  await advanceTime(page, 500);
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn)).toEqual({ crew: 8, panels: 12, ring: 'off' });
  // The burning hillside's puffs are drawn together, a draw for each kind, not one by one.
  const fire = await sim(page, ({ fireActors }) => ({ patches: fireActors.drawn, ...fireActors.puffs }));
  expect(fire.patches).toBeGreaterThanOrEqual(9);
  expect(fire.puffs).toBeGreaterThan(50);
  expect(fire.draws).toBeLessThanOrEqual(3);
  // And they're really in the picture: the flames and the smoke columns, each cloud hidden in turn.
  // (Drawn together, they were once all culled by a box round one puff, with every count right.)
  const picture = async () => {
    await drawNow(page);
    return decodePng(await page.locator('#game').screenshot()) as { pixels: Uint8Array; channels: number };
  };
  const whole = await picture();
  for (const i of [0, 1]) {
    const show = (on: boolean) =>
      page.evaluate(([i, on]) => {
        const { app } = (window as unknown as { simulator: { app: { root: { children: { name: string; enabled: boolean }[] } } } }).simulator;
        app.root.children.filter((e) => e.name === 'Puffs')[i as number].enabled = on as boolean;
      }, [i, on]);
    await show(false);
    const without = await picture();
    await show(true);
    let changed = 0;
    for (let k = 0; k < whole.pixels.length; k += whole.channels) if (Math.abs(whole.pixels[k] - without.pixels[k]) + Math.abs(whole.pixels[k + 2] - without.pixels[k + 2]) > 40) changed++;
    expect(changed, i ? 'smoke columns' : 'the hillside’s fire').toBeGreaterThan(15);
  }
  // The compass shows the way you point, and the two ways to fly the line.
  await expect(page.locator('#compass')).toHaveAttribute('aria-label', /^Heading \d{3}, to fly \d{3} or \d{3}$/);
  await page.mouse.down();
  for (let i = 0; i < 24 && (await sim(page, ({ activities }) => activities.danger!.drop)) === 0; i++) await advanceTime(page, 500);
  await page.mouse.up();
  expect(await sim(page, ({ activities }) => activities.danger!.share(0))).toBeGreaterThan(0.6);
  // Quitting puts the fire out and sends the crew home.
  await sim(page, ({ game, activities }) => activities.quit(game));
  await advanceTime(page, 200);
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn)).toEqual({ crew: 0, panels: 0, ring: null });
});
