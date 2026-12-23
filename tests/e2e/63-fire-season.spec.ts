import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, drawNow, skipDrawing, startPlaying } from './controls';
// @ts-expect-error The build scripts are plain JavaScript modules.
import { decodePng } from '../../scripts/png.mjs';
import type { Simulation } from '../../src/gameplay/simulation';
import type { RedFlag } from '../../src/gameplay/red-flag';
import type { HaveTheRadio } from '../../src/gameplay/have-the-radio';
import type { Backburn } from '../../src/gameplay/backburn';
import type { FirstSmoke } from '../../src/gameplay/first-smoke';
import type { Smokejumpers } from '../../src/gameplay/smokejumpers';
import type { Activities } from '../../src/gameplay/activities';

test.use({ deviceScaleFactor: 0.5 });

type Sim = { clock: { hour: number; override: number | null }; game: Simulation; activities: Activities; plumes: { drawn: { puffs: number } | null }[]; fireActors: { drawn: number; puffs: { puffs: number; draws: number } }; dangerActors: { drawn: { torch: boolean; canopies: number; crew: number; panels: number; shelters: number; ring: 'line' | 'crew' | 'off' | null; hold: 'red' | 'green' | null } } };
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
  // Short of the line, level over it. For the picture, high enough to see the fire's foot over any
  // ridge on the way: where the line goes depends on the map, and a rise can hide the flames.
  const shortOfLine = (seeFire: boolean) =>
    page.evaluate((seeFire) => {
      const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
      const { stretch: s, site } = activities.danger!;
      const ground = (x: number, z: number) => game.world.ground(x, z, 1e4).y;
      const h = Math.max(...[0, 110, 220].map((d) => ground(s.from.x + s.dir.x * d, s.from.z + s.dir.z * d)));
      const x = s.from.x - s.dir.x * 420, z = s.from.z - s.dir.z * 420;
      const foot = ground(site.fire.x, site.fire.z) + 3;
      const sees = (y: number) =>
        Array.from({ length: 45 }, (_, i) => i / 50).every((t) => y + (foot - y) * t > ground(x + (site.fire.x - x) * t, z + (site.fire.z - z) * t) + 5);
      let y = h + 90;
      while (seeFire && !sees(y) && y < h + 400) y += 10;
      game.startFlight('cargo', { x, z, y, yaw: Math.atan2(-s.dir.x, -s.dir.z), speed: 75 });
    }, seeFire);
  await shortOfLine(true);
  // With the half-scale browser, draw at 800 × 480 physical pixels. The
  // distant flames on the ridge flicker below a pixel at 400 × 240.
  await page.setViewportSize({ width: 1600, height: 960 });
  await advanceTime(page, 500);
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn)).toMatchObject({ crew: 8, panels: 12, shelters: 0, ring: 'off' });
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
  // Back down to drop from: hold the click from one end of the line to the other.
  await shortOfLine(false);
  await advanceTime(page, 500);
  // The compass shows the way you point, and the two ways to fly the line.
  await expect(page.locator('#compass')).toHaveAttribute('aria-label', /^Heading \d{3}, to fly \d{3} or \d{3}$/);
  await page.mouse.down();
  for (let i = 0; i < 24 && (await sim(page, ({ activities }) => activities.danger!.drop)) === 0; i++) await advanceTime(page, 500);
  await page.mouse.up();
  expect(await sim(page, ({ activities }) => activities.danger!.share(0))).toBeGreaterThan(0.6);
  // Quitting puts the fire out and sends the crew home.
  await sim(page, ({ game, activities }) => activities.quit(game));
  await advanceTime(page, 200);
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn)).toMatchObject({ crew: 0, panels: 0, shelters: 0, ring: null });
});

test('Burnover: from Vega, fire on every side, a side closed at an angle, boxed in, Delete from the checkpoint, and the way out', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear&season=summer');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await sim(page, ({ game, activities }) => {
    const v = activities.map.vega;
    game.travel({ x: v.x + 1.5, z: v.z, yaw: Math.PI / 2 });
  });
  await advanceTime(page, 600);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await page.locator('#dialogue-choices button', { hasText: 'Burnover' }).click();
  await expect(page.locator('#dialogue')).toContainText('four minutes');
  await page.locator('#dialogue-choices button', { hasText: "Let's fly!" }).click();
  await expect(page.locator('#cut')).toHaveText(/^Over .+ · Tanker 122$/);
  await captureMouse(page, 'Resume');
  // Hands off in the black: E would bail you out, and the mouse turn her over.
  const held = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.cut(document.querySelector('#cut strong')!.textContent!);
    const was = { yaw: game.aimYaw, held: game.handsOff };
    for (const code of ['KeyE', 'KeyG']) for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mousemove', { movementX: 400, movementY: 300 }));
    return { ...was, mode: game.mode, turned: game.aimYaw !== was.yaw };
  });
  expect(held).toMatchObject({ held: true, mode: 'cargo', turned: false });
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  // The title gone, they're yours.
  expect(await sim(page, ({ game }) => game.handsOff)).toBe(false);
  await advanceTime(page, 300);
  // The clock waits till you get there.
  await expect(page.locator('#objective')).toHaveText(/Burnover 0 \/ 4 closed · 4:00 · \w+ side, try \d{3} or \d{3}/);
  /** In the air `back` m short of a line from `a` to `b`, level at 90 m over it. */
  const lineUp = (which: 'side' | 'out', turn: number) =>
    page.evaluate(
      ([which, turn]) => {
        const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
        const b = activities.burnover!;
        const s = which === 'out' ? b.site.out : b.site.sides[b.current];
        const a = Math.atan2(s.dir.z, s.dir.x) + (turn as number);
        const dir = { x: Math.cos(a), z: Math.sin(a) };
        const mid = { x: (s.from.x + s.to.x) / 2, z: (s.from.z + s.to.z) / 2 };
        const h = Math.max(...[-110, 0, 110].map((d) => game.world.ground(mid.x + dir.x * d, mid.z + dir.z * d, 1e4).y));
        game.startFlight('cargo', { x: mid.x - dir.x * 560, z: mid.z - dir.z * 560, y: h + 90, yaw: Math.atan2(-dir.x, -dir.z), speed: 65, throttle: 0.52 });
      },
      [which, turn] as const,
    );
  // The worst side, flown 12° off the way suggested: the click held while the ring is green.
  await lineUp('side', 0.2);
  await advanceTime(page, 500);
  const drawn = await sim(page, ({ dangerActors }) => dangerActors.drawn);
  expect(drawn).toMatchObject({ crew: 8, shelters: 0 });
  expect(drawn.panels).toBeGreaterThan(24);
  expect(await sim(page, ({ fireActors }) => fireActors.drawn)).toBeGreaterThan(25);
  await page.mouse.down();
  for (let i = 0; i < 30 && (await sim(page, ({ activities }) => activities.burnover!.ring.closed.filter(Boolean).length)) === 0; i++) await advanceTime(page, 500);
  await page.mouse.up();
  await expect(page.locator('#objective')).toHaveText(/Burnover 1 \/ 4 closed · 3:\d\d/);
  // The other three, laid for you.
  await sim(page, ({ activities }) => {
    for (const s of activities.burnover!.site.sides) for (let d = 0; d <= Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z); d += 8) activities.retardant(s.from.x + s.dir.x * d, s.from.z + s.dir.z * d, 12);
  });
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText(/Burnover · The way out · 1:\d\d · Fly \d{3} or \d{3}/);
  // Delete is the checkpoint: boxed in already, and lined up on the way out.
  await page.keyboard.press('Delete');
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText(/The way out · 1:30/);
  expect(await sim(page, ({ activities }) => activities.burnover!.ring.closed.every(Boolean))).toBe(true);
  await lineUp('out', 0);
  await page.mouse.down();
  for (let i = 0; i < 30 && (await sim(page, ({ activities }) => activities.burnover?.phase)) === 'out'; i++) await advanceTime(page, 500);
  await page.mouse.up();
  await expect(page.locator('#objective')).toHaveText(/They're coming out!/);
  // Off they run, and that's all eight. (You climb away.)
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const { pose } = activities.burnover!.site.starts[0];
    game.startFlight('cargo', { ...pose, y: pose.y + 300 });
  });
  for (let i = 0; i < 40 && (await sim(page, ({ activities }) => !!activities.burnover)); i++) await advanceTime(page, 1000);
  expect(await sim(page, ({ activities }) => activities.progress.fireSeason?.burnover?.runs)).toBe(1);
  // And out of time instead, they're under their silver shelters, and everyone walks out.
  await sim(page, ({ game, activities }) => activities.retry(game));
  await advanceTime(page, 300);
  await sim(page, ({ activities }) => {
    const b = activities.burnover!;
    activities.retardant(b.site.sides[0].from.x, b.site.sides[0].from.z, 1);
    b.left = 0.5;
  });
  await advanceTime(page, 1500);
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn)).toMatchObject({ crew: 0, shelters: 8, panels: 0 });
  for (let i = 0; i < 10 && (await sim(page, ({ activities }) => !!activities.burnover)); i++) await advanceTime(page, 500);
  expect(await sim(page, ({ activities }) => ({ running: activities.running, runs: activities.progress.fireSeason?.burnover?.runs }))).toEqual({ running: null, runs: 1 });
});

test('Red Flag Day: from Vega, three fires with their smoke and marks, one dropped on and out, and more called in', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear&season=summer');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await sim(page, ({ game, activities }) => {
    const v = activities.map.vega;
    game.travel({ x: v.x + 1.5, z: v.z, yaw: Math.PI / 2 });
  });
  await advanceTime(page, 600);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await page.locator('#dialogue-choices button', { hasText: 'Red Flag Day' }).click();
  await expect(page.locator('#dialogue')).toContainText('more fires than airplanes');
  await page.locator('#dialogue-choices button', { hasText: "Let's fly!" }).click();
  await expect(page.locator('#cut')).toHaveText(/^Over .+ · Tanker 122$/);
  await captureMouse(page, 'Resume');
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  await advanceTime(page, 500);
  await expect(page.locator('#objective')).toHaveText(/Red Flag Day 0 \/ 6 out · .+ · \d:\d\d left/);
  const smoke = () => sim(page, ({ plumes }) => plumes.filter((p) => p.drawn).length);
  expect(await smoke()).toBe(3);
  // The others have tabs off the edge of the small map, with how long they've got.
  await expect(page.locator('.map-edge-tag', { hasText: /\d:\d\d/ }).first()).toBeAttached();
  // Short of the first, level over it, the click held across it.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const { line, ...at } = (activities.fireRun as RedFlag).site.fires[0];
    const { dir } = line;
    const h = Math.max(...[-110, 0, 110].map((d) => game.world.ground(at.x + dir.x * d, at.z + dir.z * d, 1e4).y));
    game.startFlight('cargo', { x: at.x - dir.x * 560, z: at.z - dir.z * 560, y: h + 90, yaw: Math.atan2(-dir.x, -dir.z), speed: 75 });
  });
  await page.mouse.down();
  for (let i = 0; i < 30 && (await sim(page, ({ activities }) => (activities.fireRun as RedFlag).blazes[0].state)) === 'burning'; i++) await advanceTime(page, 500);
  await page.mouse.up();
  await expect(page.locator('#objective')).toHaveText(/Red Flag Day 1 \/ 6 out/);
  // Off and up, and the next is called in.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const { start } = (activities.fireRun as RedFlag).site;
    game.startFlight('cargo', { ...start, y: start.y + 300 });
  });
  for (let i = 0; i < 60 && (await sim(page, ({ activities }) => (activities.fireRun as RedFlag).blazes[3].state)) === 'later'; i++) await advanceTime(page, 1000);
  expect(await smoke()).toBe(3);
  // Quit, and it's all out.
  await sim(page, ({ game, activities }) => activities.quit(game));
  await advanceTime(page, 200);
  expect(await smoke()).toBe(0);
});

test('Smokejumpers: from Vega, lined up and handed over, on your feet in the hold, out the back with all eight, and Teo, who stays', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear&season=summer');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await sim(page, ({ game, activities }) => {
    const v = activities.map.vega;
    game.travel({ x: v.x + 1.5, z: v.z, yaw: Math.PI / 2 });
  });
  await advanceTime(page, 600);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await page.locator('#dialogue-choices button', { hasText: 'Smokejumpers' }).click();
  await expect(page.locator('#dialogue')).toContainText('by parachute');
  await page.locator('#dialogue-choices button', { hasText: "Let's fly!" }).click();
  await expect(page.locator('#cut')).toHaveText(/^Over .+ · Tanker 122$/);
  await captureMouse(page, 'Resume');
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText(/^Smokejumpers · Turn to \d{3}° · hold [\d,]+ ft$/);
  /** In line with the jump point and 2 km short of it, `low` m under the height to fly. */
  const line = (low: number) =>
    page.evaluate((low) => {
      const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
      const r = activities.fireRun as Smokejumpers;
      const s = r.site.start(game.wind)!;
      const p = r.objective().target!;
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      const u = { x: (p.x - s.x) / d, z: (p.z - s.z) / d };
      game.startFlight('cargo', { ...s, y: s.y - low, x: p.x - u.x * 2000, z: p.z - u.z * 2000, yaw: Math.atan2(-u.x, -u.z) });
    }, low);
  await line(200);
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/^Smokejumpers · Climb to [\d,]+ ft$/);
  await line(0);
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText('Smokejumpers · Lined up! Give her to Vega');
  await expect(page.locator('#prompt')).toHaveText('Q · Go to the back');
  await page.keyboard.press('q');
  await advanceTime(page, 100);
  await expect(page.locator('#cut')).toHaveText('In the back · Tanker 122');
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('Tanker 122 · In the hold');
  await expect(page.locator('#objective')).toHaveText('Smokejumpers · Wait for the green light');
  // Drawn round you in the airplane, not down on the ground.
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn)).toMatchObject({ crew: 8, canopies: 0, hold: 'red' });
  for (let i = 0; i < 80 && !(await sim(page, ({ activities }) => (activities.fireRun as Smokejumpers).green)); i++) await advanceTime(page, 500);
  await advanceTime(page, 100);
  await expect(page.locator('#objective')).toHaveText('Smokejumpers · Follow them out the back!');
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn.hold)).toBe('green');
  // W, and you're out behind them.
  await page.keyboard.down('w');
  for (let i = 0; i < 40 && !(await sim(page, ({ game }) => game.falling)); i++) await advanceTime(page, 250);
  await page.keyboard.up('w');
  expect(await sim(page, ({ game, activities }) => ({ mode: game.mode, falling: game.falling, aboard: (activities.fireRun as Smokejumpers).crew.filter((m) => m.state === 'aboard').length }))).toEqual({ mode: 'foot', falling: true, aboard: 0 });
  await advanceTime(page, 1500);
  await expect(page.locator('#objective')).toHaveText('Smokejumpers · Land by the orange smoke');
  await expect(page.locator('#direction')).toContainText('Fly to Clearing');
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn.canopies)).toBeGreaterThan(4);
  await page.keyboard.press('e');
  await advanceTime(page, 2500);
  await expect(page.locator('#mode')).toHaveText('Parachute');
  // The last of the way down, over the clearing.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const r = activities.fireRun as Smokejumpers;
    const c = r.site.clearing;
    Object.assign(game.walker, { x: c.x - 15, z: c.z, y: game.groundAt(c.x - 15, c.z) + 12 });
  });
  for (let i = 0; i < 40 && (await sim(page, ({ game }) => game.falling)); i++) await advanceTime(page, 500);
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText('Smokejumpers · Meet Teo');
  // They come down and gather round Teo.
  const gathered = () => sim(page, ({ activities }) =>
    (activities.fireRun as Smokejumpers).crew.every((m) => m.state === 'down' && m.speed === 0));
  for (let i = 0; i < 60 && !(await gathered()); i++) await advanceTime(page, 3000);
  expect(await gathered()).toBe(true);
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const m = (activities.fireRun as Smokejumpers).crew[0];
    Object.assign(game.walker, { x: m.x + 2, z: m.z + 2, y: game.groundAt(m.x + 2, m.z + 2) });
  });
  await advanceTime(page, 500);
  await expect(page.locator('#prompt')).toContainText("I'm Teo");
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn)).toMatchObject({ crew: 8, canopies: 0, panels: 0 });
  for (let i = 0; i < 40 && (await sim(page, ({ activities }) => !!activities.fireRun)); i++) await advanceTime(page, 500);
  expect(await sim(page, ({ activities }) => activities.progress.fireSeason?.smokejumpers?.runs)).toBe(1);
  // Off to work, not gone.
  await advanceTime(page, 2000);
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn.crew)).toBe(8);
});

test('Backburn: from Hollis, on the road with the torch, the click lights the grass, and the two fires meet', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear&season=summer');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await sim(page, ({ game, activities }) => {
    const h = activities.map.hollis;
    game.travel({ x: h.x - Math.sin(h.yaw) * 1.6, z: h.z - Math.cos(h.yaw) * 1.6, yaw: h.yaw + Math.PI });
  });
  await advanceTime(page, 600);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue')).toContainText('Captain Hollis');
  for (let i = 0; i < 4 && !(await page.locator('#dialogue-choices button', { hasText: 'Backburn' }).isVisible()); i++) {
    await page.keyboard.press('e');
    await advanceTime(page, 100);
  }
  await page.locator('#dialogue-choices button', { hasText: 'Backburn' }).click();
  await expect(page.locator('#dialogue')).toContainText('drip torch');
  await page.locator('#dialogue-choices button', { hasText: "I'm ready!" }).click();
  await expect(page.locator('#cut')).toHaveText(/^The last ridge · /);
  await captureMouse(page, 'Resume');
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText(/^Backburn · 0 \/ 33 lit · fire’s here in 0:4\d$/);
  await expect(page.locator('#ammo')).toHaveText('Drip torch');
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn)).toMatchObject({ crew: 3, panels: 33, torch: true });
  // Holding the click lights it, panel by panel, and throws no punches.
  await page.mouse.down();
  await advanceTime(page, 2500);
  const done = () => sim(page, ({ activities }) => (activities.fireRun as Backburn).done);
  expect(await done()).toBeGreaterThan(0);
  for (let i = 0; i < 33; i++) {
    await page.evaluate((i) => {
      const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
      const p = (activities.fireRun as Backburn).line.pieces[i];
      Object.assign(game.walker, { x: p.x, z: p.z, y: game.groundAt(p.x, p.z) });
    }, i);
    await advanceTime(page, 2100);
  }
  await page.mouse.up();
  expect(await done()).toBe(33);
  await expect(page.locator('#objective')).toHaveText(/^Backburn · All lit · (Watch them meet|Put out the last spark)/);
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn.panels)).toBe(0);
  for (let i = 0; i < 40 && (await sim(page, ({ activities }) => !!activities.fireRun)); i++) await advanceTime(page, 2000);
  expect(await sim(page, ({ activities }) => activities.progress.fireSeason?.backburn?.runs)).toBe(1);
  await advanceTime(page, 100);
  expect(await sim(page, ({ game, dangerActors }) => ({ tool: game.tool, torch: dangerActors.drawn.torch }))).toEqual({ tool: null, torch: false });
});

test('You Have the Radio: from Vega, at dusk, the click throws the smoke, Q gives the word, and her drop holds the fire', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear&season=summer');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await sim(page, ({ game, activities }) => {
    const v = activities.map.vega;
    game.travel({ x: v.x + 1.5, z: v.z, yaw: Math.PI / 2 });
  });
  await advanceTime(page, 600);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await page.locator('#dialogue-choices button', { hasText: 'You Have the Radio' }).click();
  await page.locator('#dialogue-choices button', { hasText: "I'm on it!" }).click();
  await expect(page.locator('#cut')).toHaveText(/^Dusk · /);
  await captureMouse(page, 'Resume');
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText(/^You Have the Radio · 0 \/ 4 held · fire’s here in 1:(1\d|20)$/);
  await expect(page.locator('#ammo')).toHaveText('Marker smoke');
  // Just after sunset, whatever the clock said.
  expect(await sim(page, ({ clock }) => clock.hour)).toBeGreaterThan(20);
  await advanceTime(page, 25_000);
  // Aims at the hill in front of the nearest head: the ring goes green, and the click throws it.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const r = activities.fireRun as HaveTheRadio;
    const h = r.heads[0];
    const out = r.front(h) - 14;
    const at = { x: h.piece.x + h.piece.out.x * out, z: h.piece.z + h.piece.out.z * out };
    const from = { x: h.piece.x - h.piece.out.x * 2, z: h.piece.z - h.piece.out.z * 2 };
    Object.assign(game.walker, { x: from.x, z: from.z, y: game.groundAt(from.x, from.z) });
    game.throwAim = () => ({ ...at, y: game.groundAt(at.x, at.z) });
  });
  await advanceTime(page, 200);
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn.ring)).toBe('line');
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 4500);
  const drop = () => sim(page, ({ game, activities }) => { const d = (activities.fireRun as HaveTheRadio).drop; return d && { left: d.left, cleared: d.cleared, flown: !!game.entry('cargo')!.flown, clear: (activities.fireRun as HaveTheRadio).allClear }; });
  expect(await drop()).toMatchObject({ cleared: false, flown: true });
  await expect(page.locator('#prompt')).toHaveText(/^Q · Clear to drop/);
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn.panels)).toBe(7);
  for (let i = 0; i < 80 && !(await drop())?.clear; i++) await advanceTime(page, 500);
  await page.keyboard.press('q');
  await advanceTime(page, 200);
  expect(await drop()).toMatchObject({ cleared: true });
  await expect(page.locator('#prompt')).toHaveText('Q · Wave her off');
  for (let i = 0; i < 80 && (await drop()); i++) await advanceTime(page, 500);
  await expect(page.locator('#objective')).toHaveText(/^You Have the Radio · 1 \/ 4 held/);
  // Ending it sends her home, and the clock goes on from there: no jump back to the afternoon.
  const dusk = await sim(page, ({ clock }) => clock.hour);
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    activities.quit(game);
  });
  await advanceTime(page, 300);
  expect(await sim(page, ({ game, clock }) => ({ tool: game.tool, flown: !!game.entry('cargo')!.flown, held: clock.override }))).toEqual({ tool: null, flown: false, held: null });
  expect(Math.abs((await sim(page, ({ clock }) => clock.hour)) - dusk)).toBeLessThan(0.1);
});

test('First Smoke: from Hollis, at the lookout, B and a steady look call the gray smoke in, and the cut puts you in the engine', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear&season=summer');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await sim(page, ({ game, activities }) => {
    const h = activities.map.hollis;
    game.travel({ x: h.x - Math.sin(h.yaw) * 1.6, z: h.z - Math.cos(h.yaw) * 1.6, yaw: h.yaw + Math.PI });
  });
  await advanceTime(page, 600);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue')).toContainText('Captain Hollis');
  for (let i = 0; i < 4 && !(await page.locator('#dialogue-choices button', { hasText: 'First Smoke' }).isVisible()); i++) {
    await page.keyboard.press('e');
    await advanceTime(page, 100);
  }
  await page.locator('#dialogue-choices button', { hasText: 'First Smoke' }).click();
  await expect(page.locator('#dialogue')).toContainText('Gardner Lookout');
  await page.locator('#dialogue-choices button', { hasText: "I'll go!" }).click();
  await expect(page.locator('#cut')).toHaveText('Gardner Lookout · East Peak');
  await captureMouse(page, 'Resume');
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText('First Smoke · Find the gray smoke with your binoculars');
  /** Round the cabin to the side that faces one of the smokes, looking at it. */
  const face = (k: number) =>
    page.evaluate((k) => {
      const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
      const { site } = activities.fireRun as FirstSmoke;
      const p = [site.smoke, ...site.others][k];
      const c = site.cabin;
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      const x = c.x + ((p.x - c.x) / d) * 7,
        z = c.z + ((p.z - c.z) / d) * 7;
      const y = game.groundAt(x, z);
      Object.assign(game.walker, { x, z, y, yaw: Math.atan2(-(p.x - x), -(p.z - z)) });
      game.lookPitch = Math.atan2(game.groundAt(p.x, p.z) + 70 - y - 1.7, d - 7);
    }, k);
  const phase = () => sim(page, ({ activities }) => (activities.fireRun as FirstSmoke).phase);
  // Not with the naked eye.
  await face(0);
  await advanceTime(page, 2500);
  expect(await phase()).toBe('look');
  await face(1);
  await page.keyboard.press('b');
  await advanceTime(page, 2000);
  expect(await sim(page, ({ activities }) => (activities.fireRun as FirstSmoke).crossed)).toEqual([true, false]);
  await expect(page.locator('#prompt')).toContainText('Keep looking');
  await face(0);
  await advanceTime(page, 2000);
  expect(await phase()).toBe('called');
  await expect(page.locator('#prompt')).toContainText('Throckmorton, Gardner Lookout. Smoke, bearing');
  await advanceTime(page, 5000);
  await expect(page.locator('#cut')).toHaveText(/^Ten minutes later · /);
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  await advanceTime(page, 300);
  expect(await sim(page, ({ game }) => ({ mode: game.mode, glass: game.binoculars }))).toEqual({ mode: 'wildland-engine', glass: 0 });
  await expect(page.locator('#objective')).toHaveText(/^First Smoke · Put it out · \d patches burning$/);
  // Delete's from here, not the lookout.
  await page.keyboard.press('Delete');
  await advanceTime(page, 500);
  expect(await sim(page, ({ game, activities }) => ({ mode: game.mode, phase: (activities.fireRun as FirstSmoke).phase }))).toEqual({ mode: 'wildland-engine', phase: 'engine' });
  // Out (as the water cannon does it: specs/42-jobs.md#wildfires).
  await sim(page, ({ game }) => void (game.fires!.burning = []));
  await advanceTime(page, 300);
  expect(await sim(page, ({ activities }) => activities.progress.fireSeason?.firstSmoke)).toEqual({ runs: 1, stars: 3, best: 3 });
  await expect(page.locator('#prompt')).toContainText('First Smoke! 3 stars');
});

test('The story: its card starts First Smoke, a win moves it on, Continue cuts to the next in the rain, and Homecoming gives you the helmet', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  page.on('dialog', (d) => void d.accept());
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=stormy&season=summer');
  await skipDrawing(page);
  await advanceTime(page, 300);
  const fromCard = async (button: string, status: string) => {
    await page.keyboard.press('Escape');
    await page.locator('#tab-stories').click();
    const card = page.locator('#story-cards .story-card').filter({ has: page.getByRole('heading', { name: 'Fire Season' }) });
    await expect(card).toContainText(status);
    await card.getByRole('button', { name: button }).click();
  };
  /** The creator's helmets, one press of Next after another, from the menu in the game and back to it. */
  const helmets = async () => {
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'You' }).click();
    await page.getByRole('button', { name: 'Character' }).click();
    await page.locator('#creator-categories').getByText('Gear').click();
    const seen: unknown[] = [];
    for (let i = 0; i < 3; i++) {
      await page.getByRole('button', { name: 'Next helmet' }).click();
      seen.push(await page.evaluate(() => Object.values(localStorage).map((v) => /"helmet":"(\w+)"/.exec(v)?.[1]).find(Boolean)));
    }
    await page.getByRole('button', { name: 'Done' }).click();
    await captureMouse(page, 'Resume');
    return seen;
  };
  // Not the crew's: that's to be earned.
  expect(await helmets()).toEqual(['army', 'none', 'army']);
  await fromCard('Start', 'Not started');
  await expect(page.locator('#cut')).toHaveText('Gardner Lookout · East Peak');
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  await advanceTime(page, 1000);
  await expect(page.locator('#objective')).toContainText('First Smoke');
  // Dry for the story, in the middle of the storm the Weather setting asks for.
  expect(await sim(page, ({ activities }) => activities.storyWeather)).toBe('dry');
  // Called in and put out, as its own test plays it.
  await sim(page, ({ activities }) => void (activities.fireRun!.ended = { won: true, stars: 3, said: 'First Smoke! 3 stars' }));
  await advanceTime(page, 300);
  expect(await sim(page, ({ activities }) => activities.progress.fireStory)).toEqual({ step: 1 });
  await fromCard('Continue', 'Mission 2 of 8 · Red Flag Day');
  await expect(page.locator('#cut')).toHaveText(/^Two days later · Over .+ · Tanker 122$/);
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  await advanceTime(page, 1000);
  expect(await sim(page, ({ game }) => ({ mode: game.mode, up: game.plane!.airborne }))).toEqual({ mode: 'cargo', up: true });
  await expect(page.locator('#objective')).toContainText('Red Flag Day');
  // To the last: out of the tanker's seat, into the square.
  await sim(page, ({ activities }) => void (activities.progress.fireStory = { step: 7 }));
  await fromCard('Continue', 'Mission 8 of 8 · Homecoming');
  await expect(page.locator('#cut')).toHaveText('A week later · Lytton Square');
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  await advanceTime(page, 1000);
  await expect(page.locator('#mode')).toHaveText('On foot');
  await expect(page.locator('#objective')).toContainText('Go and see Teo');
  expect(await sim(page, ({ dangerActors }) => dangerActors.drawn.crew)).toBe(8);
  await sim(page, ({ game, activities }) => {
    const teo = activities.map.homecoming()!.crew[0];
    game.travel({ x: teo.x + 2, z: teo.z, yaw: Math.PI / 2 });
  });
  await advanceTime(page, 32_000);
  expect(await sim(page, ({ activities }) => activities.progress.fireStory)).toEqual({ step: 8, helmet: true });
  // They're still there, and so's the evening.
  expect(await sim(page, ({ dangerActors, clock }) => ({ crew: dangerActors.drawn.crew, evening: clock.hour > 17 && clock.hour < 21 }))).toEqual({ crew: 8, evening: true });
  // It's on your head, and saved with your look.
  expect(await page.evaluate(() => Object.values(localStorage).some((v) => v.includes('"helmet":"crew"')))).toBe(true);
  expect(await helmets()).toEqual(['none', 'army', 'crew']);
  await page.keyboard.press('Escape');
  await page.locator('#tab-stories').click();
  await expect(page.locator('#story-cards')).toContainText('Finished · Crew helmet earned');
});

// No menu between missions (specs/63-fire-season.md#the-story).
test('On to the next with Y: after a win it says what’s next, and after a loss Y tries it again', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear&season=summer');
  await skipDrawing(page);
  await advanceTime(page, 300);
  /** Starts the story's mission `step`, and ends it, won or not, as its own test plays it. */
  const play = async (step: number, won: boolean) => {
    await page.evaluate((step) => {
      const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
      activities.progress.fireStory = { step };
      activities.startStory(game);
    }, step);
    await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
    await advanceTime(page, 500);
    await expect(page.locator('#record')).not.toContainText('Y · ');
    await page.evaluate((won) => {
      const { activities } = (window as unknown as { simulator: Sim }).simulator;
      activities.fireRun!.ended = { won, stars: won ? 3 : 0, said: won ? 'Won!' : 'Lost!' };
    }, won);
    await advanceTime(page, 300);
  };
  await play(0, true);
  await expect(page.locator('#objective')).toHaveText('Fire Season · Next: Red Flag Day');
  await expect(page.locator('#record')).toHaveText('Y · Go on');
  await page.keyboard.press('y');
  await expect(page.locator('#cut')).toHaveText(/^Two days later · Over .+ · Tanker 122$/);
  await expect(page.locator('#cut')).toBeHidden({ timeout: 10_000 });
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('C-130 Cal Fire tanker');
  await play(5, false);
  await expect(page.locator('#objective')).toHaveText('Fire Season · Backburn');
  await expect(page.locator('#record')).toHaveText('Y · Try again');
  await page.keyboard.press('y');
  await expect(page.locator('#cut')).toHaveText(/^The last ridge · /);
  await advanceTime(page, 300);
  expect(await sim(page, ({ activities }) => activities.running?.kind)).toBe('backburn');
});
